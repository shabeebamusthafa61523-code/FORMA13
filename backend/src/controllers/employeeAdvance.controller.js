import mongoose from 'mongoose';
import EmployeeAdvance from '../models/employeeAdvance.model.js';
import Expense from '../models/expense.model.js';
import ExpenseCategory from '../models/expenseCategory.model.js';
import SalaryPayment from '../models/salaryPayment.model.js';
import User from '../models/user.model.js';
import {
  resolveEmployeeIdentity,
  getEmployeePendingAdvanceSummary,
  normalizeEmployeeNameKey
} from '../services/employeeAdvance.service.js';

const resolveSalaryCategory = async () => {
  let salaryCategory = await ExpenseCategory.findOne({ name: { $regex: /^Salary$/i } });
  if (!salaryCategory) {
    salaryCategory = await ExpenseCategory.create({
      name: 'Salary',
      description: 'Employee salary & advance payments',
      isSystemDefault: true
    });
  }
  return salaryCategory;
};

const normalizeAllowedPaymentMode = (mode) => {
  const m = String(mode || 'Cash').trim();
  if (['Cash', 'UPI', 'Bank', 'Bank Transfer', 'Cheque'].includes(m)) return m;
  return 'Cash';
};

/**
 * GET /api/v1/accounts/employee-advances
 * Returns KPI summary, per-employee advance balances, and chronological ledger.
 */
export const getEmployeeAdvances = async (req, res) => {
  try {
    const { employeeKey, type, paymentMode, startDate, endDate, search } = req.query;

    const [allRows, users] = await Promise.all([
      EmployeeAdvance.find({}).populate('employee', 'name designation department employeeId phone salary').sort({ date: -1, createdAt: -1 }).lean(),
      User.find({ isActive: { $ne: false } }).select('_id name designation department employeeId phone salary').lean()
    ]);

    const userById = {};
    users.forEach(u => { userById[String(u._id)] = u; });

    // Build per-employee balance rollup across all records
    const employeeMap = {};
    let totalGivenAll = 0;
    let totalRecoveredWageAll = 0;
    let totalRepaidDirectAll = 0;

    for (const row of allRows) {
      const empIdStr = row.employee?._id ? String(row.employee._id) : (row.employee ? String(row.employee) : null);
      const canonicalKey = empIdStr ? `user:${empIdStr}` : `name:${normalizeEmployeeNameKey(row.employeeName)}`;
      const matchedUser = empIdStr ? (typeof row.employee === 'object' ? row.employee : userById[empIdStr]) : null;

      if (!employeeMap[canonicalKey]) {
        employeeMap[canonicalKey] = {
          employeeKey: canonicalKey,
          employee: empIdStr,
          employeeName: matchedUser?.name || row.employeeName,
          designation: matchedUser?.designation || '',
          department: matchedUser?.department || '',
          phone: matchedUser?.phone || '',
          employeeCode: matchedUser?.employeeId || '',
          totalGiven: 0,
          totalRecovered: 0,
          totalRepaidDirect: 0,
          pendingBalance: 0,
          transactionCount: 0,
          lastTransactionDate: row.date || row.createdAt
        };
      }

      const bucket = employeeMap[canonicalKey];
      const amt = Number(row.amount || 0);
      bucket.transactionCount += 1;
      if (new Date(row.date || row.createdAt) > new Date(bucket.lastTransactionDate)) {
        bucket.lastTransactionDate = row.date || row.createdAt;
      }

      if (row.type === 'ADVANCE_GIVEN') {
        bucket.totalGiven += amt;
        totalGivenAll += amt;
      } else if (row.type === 'ADVANCE_RECOVERED') {
        bucket.totalRecovered += amt;
        totalRecoveredWageAll += amt;
      } else if (row.type === 'DIRECT_REPAYMENT') {
        bucket.totalRepaidDirect += amt;
        totalRepaidDirectAll += amt;
      }
    }

    const employeeSummaries = Object.values(employeeMap)
      .map(emp => ({
        ...emp,
        totalGiven: Math.round(emp.totalGiven * 100) / 100,
        totalRecovered: Math.round(emp.totalRecovered * 100) / 100,
        totalRepaidDirect: Math.round(emp.totalRepaidDirect * 100) / 100,
        totalSettled: Math.round((emp.totalRecovered + emp.totalRepaidDirect) * 100) / 100,
        pendingBalance: Math.max(0, Math.round((emp.totalGiven - emp.totalRecovered - emp.totalRepaidDirect) * 100) / 100)
      }))
      .sort((a, b) => b.pendingBalance - a.pendingBalance || new Date(b.lastTransactionDate) - new Date(a.lastTransactionDate));

    const pendingAdvanceBalance = Math.max(
      0,
      Math.round((totalGivenAll - totalRecoveredWageAll - totalRepaidDirectAll) * 100) / 100
    );

    // Filter chronological ledger based on query parameters
    const filteredLedger = allRows.filter(row => {
      if (employeeKey) {
        const empIdStr = row.employee?._id ? String(row.employee._id) : (row.employee ? String(row.employee) : null);
        const rowKey = empIdStr ? `user:${empIdStr}` : `name:${normalizeEmployeeNameKey(row.employeeName)}`;
        if (rowKey !== employeeKey && row.employeeKey !== employeeKey) return false;
      }
      if (type && type !== 'ALL' && row.type !== type) return false;
      if (paymentMode && paymentMode !== 'ALL' && row.paymentMode !== paymentMode) return false;
      if (startDate && new Date(row.date) < new Date(startDate)) return false;
      if (endDate && new Date(row.date) > new Date(`${endDate}T23:59:59.999Z`)) return false;
      if (search) {
        const q = search.toLowerCase().trim();
        const hay = `${row.employeeName || ''} ${row.notes || ''} ${row.fabricationJobId || ''} ${row.referenceNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return res.status(200).json({
      success: true,
      summary: {
        totalGiven: Math.round(totalGivenAll * 100) / 100,
        totalRecovered: Math.round((totalRecoveredWageAll + totalRepaidDirectAll) * 100) / 100,
        totalRecoveredInWages: Math.round(totalRecoveredWageAll * 100) / 100,
        totalRepaidDirect: Math.round(totalRepaidDirectAll * 100) / 100,
        pendingAdvanceBalance,
        employeesWithPending: employeeSummaries.filter(e => e.pendingBalance > 0).length
      },
      employeeSummaries,
      ledger: filteredLedger
    });
  } catch (error) {
    console.error('getEmployeeAdvances Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/v1/accounts/employee-advances/pending
 * Query params: employeeId, employeeName, excludeDailyWageId
 */
export const getPendingEmployeeAdvance = async (req, res) => {
  try {
    const { employeeId, employeeName, excludeDailyWageId } = req.query;
    const summary = await getEmployeePendingAdvanceSummary({
      employeeId,
      employeeName,
      excludeDailyWageId
    });
    return res.status(200).json({ success: true, data: summary });
  } catch (error) {
    console.error('getPendingEmployeeAdvance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/v1/accounts/employee-advances
 * Give a new advance (cash-basis: creates SalaryPayment + Expense so P&L & Cash/UPI drop immediately).
 */
export const createEmployeeAdvance = async (req, res) => {
  try {
    const { employeeId, employeeName, amount, date, paymentMode, referenceNo, notes } = req.body;
    const numericAmount = Math.round(Number(amount || 0) * 100) / 100;

    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Advance amount must be greater than 0.' });
    }

    const identity = await resolveEmployeeIdentity({ employeeId, employeeName });
    if (!identity.employeeName) {
      return res.status(400).json({ success: false, message: 'Employee or worker name is required.' });
    }

    const txDate = date ? new Date(date) : new Date();
    const resolvedMonth = txDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const mode = normalizeAllowedPaymentMode(paymentMode);
    const recordedByName = req.user?.name || req.user?.email || 'System User';

    const salaryCategory = await resolveSalaryCategory();

    // 1. Create SalaryPayment row so P&L salaryTotal includes this immediate advance payout
    const salaryPayment = await SalaryPayment.create({
      employee: identity.employee,
      employeeName: identity.employeeName,
      month: resolvedMonth,
      basicSalary: 0,
      paidAmount: numericAmount,
      paymentDate: txDate,
      paymentMode: mode,
      department: identity.userDoc?.department || 'Operations',
      designation: identity.userDoc?.designation || 'Employee / Worker',
      remarks: `Employee Advance${notes ? `: ${String(notes).trim()}` : ''}`,
      status: 'COMPLETED',
      actionBy: req.user?.id || null,
      actionByName: recordedByName,
      actionAt: new Date(),
      addedBy: req.user?.id || null,
      addedByName: recordedByName,
      syncSource: {
        module: 'EmployeeAdvance',
        isAutoSynced: true
      }
    });

    // 2. Create Expense row so Monthly P&L & Day Book immediately record Cash/UPI outflow
    const expense = await Expense.create({
      date: txDate,
      category: salaryCategory._id,
      categoryName: 'Salary',
      isPurchase: false,
      type: 'Salary',
      amount: numericAmount,
      totalAmount: numericAmount,
      paymentMode: mode,
      paidTo: identity.employeeName,
      description: `Employee Advance: ${identity.employeeName}${notes ? ` (${String(notes).trim()})` : ''}`,
      salaryPaymentId: salaryPayment._id,
      addedBy: req.user?.id || null,
      addedByName: recordedByName,
      status: 'APPROVED',
      syncSource: {
        module: 'EmployeeAdvance',
        isAutoSynced: true
      }
    });

    salaryPayment.expenseId = expense._id;
    await salaryPayment.save();

    // 3. Create EmployeeAdvance ledger entry
    const advance = await EmployeeAdvance.create({
      employee: identity.employee,
      employeeName: identity.employeeName,
      employeeKey: identity.employeeKey,
      type: 'ADVANCE_GIVEN',
      amount: numericAmount,
      date: txDate,
      paymentMode: mode,
      referenceNo: String(referenceNo || '').trim(),
      linkedSalaryPaymentId: salaryPayment._id,
      linkedExpenseId: expense._id,
      notes: String(notes || '').trim(),
      recordedBy: req.user?.id || null,
      recordedByName
    });

    const updatedSummary = await getEmployeePendingAdvanceSummary({
      employeeId: identity.employee,
      employeeName: identity.employeeName
    });

    return res.status(201).json({
      success: true,
      message: `₹${numericAmount.toLocaleString('en-IN')} advance recorded for ${identity.employeeName} and deducted from P&L.`,
      data: advance,
      pendingBalance: updatedSummary.pendingBalance
    });
  } catch (error) {
    console.error('createEmployeeAdvance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/v1/accounts/employee-advances/repay
 * Record a direct cash/UPI repayment from an employee.
 * Pending Advance drops & P&L / Cash Book recover the repaid cash.
 */
export const recordDirectAdvanceRepayment = async (req, res) => {
  try {
    const { employeeId, employeeName, amount, date, paymentMode, referenceNo, notes } = req.body;
    const numericAmount = Math.round(Number(amount || 0) * 100) / 100;

    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Repayment amount must be greater than 0.' });
    }

    const summary = await getEmployeePendingAdvanceSummary({ employeeId, employeeName });
    if (!summary.employeeName) {
      return res.status(400).json({ success: false, message: 'Employee or worker name is required.' });
    }
    if (numericAmount > summary.pendingBalance) {
      return res.status(400).json({
        success: false,
        message: `Repayment (₹${numericAmount.toLocaleString('en-IN')}) cannot exceed pending advance balance (₹${summary.pendingBalance.toLocaleString('en-IN')}).`
      });
    }

    const repayment = await EmployeeAdvance.create({
      employee: summary.employee,
      employeeName: summary.employeeName,
      employeeKey: summary.employeeKey,
      type: 'DIRECT_REPAYMENT',
      amount: numericAmount,
      date: date ? new Date(date) : new Date(),
      paymentMode: normalizeAllowedPaymentMode(paymentMode),
      referenceNo: String(referenceNo || '').trim(),
      notes: String(notes || '').trim(),
      recordedBy: req.user?.id || null,
      recordedByName: req.user?.name || req.user?.email || 'System User'
    });

    return res.status(201).json({
      success: true,
      message: `₹${numericAmount.toLocaleString('en-IN')} repayment recorded for ${summary.employeeName}.`,
      data: repayment,
      pendingBalance: Math.max(0, Math.round((summary.pendingBalance - numericAmount) * 100) / 100)
    });
  } catch (error) {
    console.error('recordDirectAdvanceRepayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/v1/accounts/employee-advances/:id
 * Edit an ADVANCE_GIVEN or DIRECT_REPAYMENT record and sync P&L / Day Book.
 */
export const updateEmployeeAdvance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid advance ID.' });
    }

    const entry = await EmployeeAdvance.findById(id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Advance transaction not found.' });
    }

    if (entry.type === 'ADVANCE_RECOVERED') {
      return res.status(400).json({
        success: false,
        message: entry.fabricationJobId
          ? `This recovery is linked to Daily Wage in job ${entry.fabricationJobId}. Edit or delete that daily wage entry instead.`
          : 'This recovery is linked to a Salary Payslip. Edit or delete that payslip instead.'
      });
    }

    const { amount, date, paymentMode, referenceNo, notes } = req.body;
    const numericAmount = amount !== undefined
      ? Math.round(Number(amount || 0) * 100) / 100
      : Number(entry.amount || 0);

    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be greater than 0.' });
    }

    const summary = await getEmployeePendingAdvanceSummary({
      employeeId: entry.employee,
      employeeName: entry.employeeName
    });

    if (entry.type === 'ADVANCE_GIVEN') {
      const minAllowed = Math.max(0, Math.round((Number(entry.amount || 0) - summary.pendingBalance) * 100) / 100);
      if (numericAmount + 0.01 < minAllowed) {
        return res.status(400).json({
          success: false,
          message: `Cannot reduce advance below ₹${minAllowed.toLocaleString('en-IN')} because ₹${minAllowed.toLocaleString('en-IN')} has already been recovered in wages or repayments.`
        });
      }
    } else if (entry.type === 'DIRECT_REPAYMENT') {
      const maxAllowed = Math.round((summary.pendingBalance + Number(entry.amount || 0)) * 100) / 100;
      if (numericAmount > maxAllowed + 0.01) {
        return res.status(400).json({
          success: false,
          message: `Repayment cannot exceed ₹${maxAllowed.toLocaleString('en-IN')} pending balance.`
        });
      }
    }

    const nextDate = date ? new Date(date) : entry.date;
    const nextMode = paymentMode !== undefined ? normalizeAllowedPaymentMode(paymentMode) : entry.paymentMode;
    const nextRef = referenceNo !== undefined ? String(referenceNo || '').trim() : entry.referenceNo;
    const nextNotes = notes !== undefined ? String(notes || '').trim() : entry.notes;

    entry.amount = numericAmount;
    entry.date = nextDate;
    entry.paymentMode = nextMode;
    entry.referenceNo = nextRef;
    entry.notes = nextNotes;
    await entry.save();

    if (entry.type === 'ADVANCE_GIVEN') {
      const resolvedMonth = new Date(nextDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      if (entry.linkedSalaryPaymentId) {
        await SalaryPayment.findByIdAndUpdate(entry.linkedSalaryPaymentId, {
          paidAmount: numericAmount,
          paymentDate: nextDate,
          month: resolvedMonth,
          paymentMode: nextMode,
          remarks: `Employee Advance${nextNotes ? `: ${nextNotes}` : ''}`
        });
      }
      if (entry.linkedExpenseId) {
        await Expense.findByIdAndUpdate(entry.linkedExpenseId, {
          amount: numericAmount,
          totalAmount: numericAmount,
          date: nextDate,
          paymentMode: nextMode,
          description: `Employee Advance: ${entry.employeeName}${nextNotes ? ` (${nextNotes})` : ''}`
        });
      }
    }

    const updatedSummary = await getEmployeePendingAdvanceSummary({
      employeeId: entry.employee,
      employeeName: entry.employeeName
    });

    return res.status(200).json({
      success: true,
      message: 'Advance transaction updated and synced.',
      data: entry,
      pendingBalance: updatedSummary.pendingBalance
    });
  } catch (error) {
    console.error('updateEmployeeAdvance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/v1/accounts/employee-advances/:id
 */
export const deleteEmployeeAdvance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid advance ID.' });
    }

    const entry = await EmployeeAdvance.findById(id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Advance transaction not found.' });
    }

    if (entry.type === 'ADVANCE_RECOVERED') {
      return res.status(400).json({
        success: false,
        message: entry.fabricationJobId
          ? `This recovery is linked to Daily Wage in job ${entry.fabricationJobId}. Edit or delete that daily wage entry instead.`
          : 'This recovery is linked to a Salary Payslip. Edit or delete that payslip instead.'
      });
    }

    if (entry.type === 'ADVANCE_GIVEN') {
      const summary = await getEmployeePendingAdvanceSummary({
        employeeId: entry.employee,
        employeeName: entry.employeeName
      });
      if (summary.pendingBalance + 0.01 < Number(entry.amount || 0)) {
        const alreadyRecovered = Math.round((Number(entry.amount || 0) - summary.pendingBalance) * 100) / 100;
        return res.status(400).json({
          success: false,
          message: `Cannot delete this advance because ₹${alreadyRecovered.toLocaleString('en-IN')} of it has already been recovered in wages or repayments. Reverse/delete those recoveries first.`
        });
      }

      if (entry.linkedSalaryPaymentId) {
        await SalaryPayment.findByIdAndDelete(entry.linkedSalaryPaymentId);
      }
      if (entry.linkedExpenseId) {
        await Expense.findByIdAndDelete(entry.linkedExpenseId);
      }
    }

    await EmployeeAdvance.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Advance record deleted and accounts reversed cleanly.'
    });
  } catch (error) {
    console.error('deleteEmployeeAdvance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
