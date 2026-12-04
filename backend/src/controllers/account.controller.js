import { syncPurchaseOrExpense } from '../services/fabricationAccountsSync.service.js';
import mongoose from 'mongoose';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import ExpenseCategory from '../models/expenseCategory.model.js';
import Expense from '../models/expense.model.js';
import SalaryPayment from '../models/salaryPayment.model.js';
import User from '../models/user.model.js';
import Income from '../models/income.model.js';
import OpeningBalance from '../models/openingBalance.model.js';
import Capital from '../models/capital.model.js';
import OperationAccount from '../models/operationAccount.model.js';
import Vendor from '../models/vendor.model.js';
import SupplierPayment from '../models/supplierPayment.model.js';
import SupplierCredit from '../models/supplierCredit.model.js';
import FabricationJob from '../models/fabricationJob.model.js';
import AdditionalIncome from '../models/additionalIncome.model.js';
import AppSetting from '../models/appSetting.model.js';
import EmployeeAdvance from '../models/employeeAdvance.model.js';
import {
  syncSalaryAdvanceRecovery,
  deleteAdvanceRecoveryBySalaryId,
  deleteAdvanceRecoveryByWageId,
  getEmployeePendingAdvanceSummary
} from '../services/employeeAdvance.service.js';
import { sendEmail } from '../services/emailService.js';

const DEFAULT_CATEGORIES = [
  'Salary',
  'Tea & Refreshments',
  'Stationery',
  'Electricity',
  'Internet',
  'Rent',
  'Travel',
  'Maintenance',
  'Miscellaneous'
];

/**
 * Checks whether a purchase expense represents unpaid/pending supplier credit.
 * Settled Credit/Pay Later bills (status === 'APPROVED') must count as paid cost.
 */
const isUnsettledPurchaseCredit = (e) => (
  (/credit/i.test(e.paymentMode || '') && e.status !== 'APPROVED') ||
  e.status === 'PENDING'
);

/**
 * Matches SalesTab.jsx active sales filter: excludes proforma quotes & invoice-less direct receipts.
 */
const isSalesRecord = (inc) => {
  if (!inc || inc.isDirectReceipt) return false;
  if (String(inc.status || '').toLowerCase() === 'proforma') return false;
  const hasInvoiceNo = Boolean(
    (inc.referenceNo && String(inc.referenceNo).trim() && String(inc.referenceNo).trim() !== '-') ||
    (inc.invoiceNo && String(inc.invoiceNo).trim())
  );
  if (!hasInvoiceNo && inc.receiptNo) return false;
  return true;
};

/**
 * Auto-seed default master expense categories if none exist
 */
const seedDefaultCategoriesIfNeeded = async () => {
  try {
    const count = await ExpenseCategory.countDocuments();
    if (count === 0) {
      const docs = DEFAULT_CATEGORIES.map(name => ({
        name,
        description: `Default category for ${name}`,
        openingBalance: 0,
        isActive: true,
        isSystemDefault: true
      }));
      await ExpenseCategory.insertMany(docs);
      console.log('🌱 Successfully seeded default expense categories.');
    }
  } catch (err) {
    console.error('Error seeding default expense categories:', err.message);
  }
};

// ==========================================
// CATEGORY CONTROLLERS
// ==========================================

export const getCategories = async (req, res) => {
  try {
    await seedDefaultCategoriesIfNeeded();
    const categories = await ExpenseCategory.find().sort({ name: 1 });
    return res.status(200).json({
      success: true,
      data: categories
    });
  } catch (error) {
    console.error('getCategories Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createCategory = async (req, res) => {
  try {
    const { name, description, openingBalance } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }

    const cleanName = name.trim();
    const escapedName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let category = await ExpenseCategory.findOne({ name: { $regex: new RegExp(`^${escapedName}$`, 'i') } });
    
    if (category) {
      // Category already exists: update its opening balance and description directly!
      const updateData = {};
      if (typeof openingBalance !== 'undefined') {
        updateData.openingBalance = Math.max(0, Number(openingBalance) || 0);
      }
      if (description !== undefined) updateData.description = description.trim();

      const updatedCategory = await ExpenseCategory.findByIdAndUpdate(
        category._id,
        { $set: updateData },
        { new: true, returnDocument: 'after', runValidators: true }
      );

      return res.status(200).json({
        success: true,
        message: 'Category opening balance updated successfully.',
        data: updatedCategory
      });
    }

    category = await ExpenseCategory.create({
      name: cleanName,
      description: description ? description.trim() : '',
      openingBalance: typeof openingBalance !== 'undefined' ? Math.max(0, Number(openingBalance) || 0) : 0,
      isActive: true,
      isSystemDefault: false
    });

    return res.status(201).json({
      success: true,
      message: 'Expense category created successfully.',
      data: category
    });
  } catch (error) {
    console.error('createCategory Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, isActive, openingBalance } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    }

    const objectId = new mongoose.Types.ObjectId(id);
    const category = await ExpenseCategory.findById(objectId);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }

    if (name && name.trim().toLowerCase() !== (category.name || '').toLowerCase()) {
      const cleanName = name.trim();
      const escapedName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const existing = await ExpenseCategory.findOne({ 
        _id: { $ne: objectId }, 
        name: { $regex: new RegExp(`^${escapedName}$`, 'i') } 
      });
      if (existing) {
        return res.status(400).json({ success: false, message: 'Another category with this name already exists.' });
      }
    }

    const updateFields = {};
    if (name) updateFields.name = name.trim();
    if (description !== undefined) updateFields.description = description ? description.trim() : '';
    if (isActive !== undefined) updateFields.isActive = Boolean(isActive);
    if (openingBalance !== undefined) updateFields.openingBalance = Math.max(0, Number(openingBalance) || 0);

    const updated = await ExpenseCategory.findByIdAndUpdate(
      objectId,
      { $set: updateFields },
      { new: true, returnDocument: 'after', runValidators: true }
    );

    if (name && name.trim() !== category.name) {
      await Expense.updateMany({ category: objectId }, { $set: { categoryName: name.trim() } });
    }

    return res.status(200).json({
      success: true,
      message: 'Category updated successfully.',
      data: updated
    });
  } catch (error) {
    console.error('updateCategory Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateBatchCategoryOpeningBalances = async (req, res) => {
  try {
    const { balances } = req.body; // array of { id, openingBalance }
    if (!Array.isArray(balances)) {
      return res.status(400).json({ success: false, message: 'balances array is required.' });
    }

    const bulkOps = balances
      .filter(item => item && item.id && mongoose.Types.ObjectId.isValid(item.id))
      .map(item => ({
        updateOne: {
          filter: { _id: new mongoose.Types.ObjectId(item.id) },
          update: { $set: { openingBalance: Math.max(0, Number(item.openingBalance) || 0) } }
        }
      }));

    if (bulkOps.length > 0) {
      await ExpenseCategory.bulkWrite(bulkOps);
    }

    const updatedCategories = await ExpenseCategory.find().sort({ name: 1 });

    return res.status(200).json({
      success: true,
      message: 'All category opening balances updated successfully.',
      data: updatedCategories
    });
  } catch (error) {
    console.error('updateBatchCategoryOpeningBalances Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const category = await ExpenseCategory.findById(id);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }

    // Check if used in expenses
    const usedInExpenses = await Expense.countDocuments({ category: id });
    if (usedInExpenses > 0) {
      return res.status(400).json({ 
        success: false, 
        message: `Cannot delete category because it is used in ${usedInExpenses} expense record(s).` 
      });
    }

    await ExpenseCategory.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Category deleted successfully.'
    });
  } catch (error) {
    console.error('deleteCategory Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// EXPENSE CONTROLLERS
// ==========================================

export const getExpenses = async (req, res) => {
  try {
    const { category, type, startDate, endDate, search, paymentMode, status, generalOnly, module } = req.query;
    const query = {};

    if (category) {
      query.category = category;
    }

    if (paymentMode) {
      query.paymentMode = paymentMode;
    }

    // Do not filter by status so all expense records (APPROVED, PENDING, REJECTED) are always returned
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(String(status).toUpperCase())) {
      query.status = String(status).toUpperCase();
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59.999Z');
    }

    if (generalOnly === 'true' || module === 'General') {
      query['syncSource.module'] = { $ne: 'Fabrication' };
      query['syncSource.fabricationJobId'] = { $in: [null, ''] };
    }

    if (search) {
      query.$or = [
        { paidTo: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { categoryName: { $regex: search, $options: 'i' } }
      ];
    }

    const expenses = await Expense.find(query)
      .populate('category', 'name openingBalance')
      .populate('addedBy', 'name email')
      .populate('salaryPaymentId', 'paidAmount customNetPay basicSalary status')
      .sort({ date: -1, createdAt: -1 });

    const normalizedExpenses = expenses
      .map(exp => {
        const expObj = exp.toObject();
        if (expObj.salaryPaymentId && typeof expObj.salaryPaymentId === 'object') {
          const sp = expObj.salaryPaymentId;
          const netPaid = sp.paidAmount !== undefined ? sp.paidAmount : (sp.customNetPay !== undefined ? sp.customNetPay : expObj.amount);
          expObj.amount = netPaid;
          expObj.totalAmount = netPaid;
          if (sp.status) {
            expObj.status = sp.status;
          }
        }
        if (!expObj.status) {
          expObj.status = 'APPROVED';
        }
        return expObj;
      });

    return res.status(200).json({
      success: true,
      data: normalizedExpenses
    });
  } catch (error) {
    console.error('getExpenses Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createExpense = async (req, res) => {
  try {
    const { 
      date, 
      category, 
      categoryName,
      isPurchase,
      amount, 
      paymentMode, 
      paidTo, 
      description,
      taxOption,
      gstCategory,
      gstRate,
      gstAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalAmount
    } = req.body;

    const expAmount = Number(amount || 0);

    if (!expAmount || !paymentMode) {
      return res.status(400).json({
        success: false,
        message: 'Amount and Payment Mode fields are required.'
      });
    }

    let catObj = null;
    let resolvedCategoryName = categoryName || '';

    if (category && mongoose.Types.ObjectId.isValid(category)) {
      catObj = await ExpenseCategory.findById(category);
      if (catObj) {
        resolvedCategoryName = catObj.name;
      }
    }

    if (!resolvedCategoryName) {
      if (isPurchase) {
        resolvedCategoryName = 'Inventory & Purchase';
      } else {
        resolvedCategoryName = 'General';
      }
    }

    // Auto-seed category if missing
    if (!catObj && resolvedCategoryName) {
      catObj = await ExpenseCategory.findOne({ name: { $regex: new RegExp(`^${resolvedCategoryName.trim()}$`, 'i') } });
      if (!catObj) {
        catObj = await ExpenseCategory.create({
          name: resolvedCategoryName.trim(),
          description: `Auto created category for ${resolvedCategoryName.trim()}`
        });
      }
    }

    let attachmentUrl = '';
    if (req.file) {
      attachmentUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    }

    let addedByName = req.user?.name || req.user?.email || 'System User';
    if (req.user?.id) {
      const user = await User.findById(req.user.id).select('name');
      if (user) addedByName = user.name;
    }

    const userRole = String(req.user?.role || '').toLowerCase();
    const isMdUser = req.user?.isSuperAdmin === true ||
      ['0', 'superadmin', 'md', 'coo', 'executive_director'].includes(userRole);
    const isSalary = resolvedCategoryName.toLowerCase() === 'salary';
    const isPur = isPurchase === true || resolvedCategoryName.toLowerCase().includes('purchase') || resolvedCategoryName.toLowerCase().includes('inventory') || resolvedCategoryName.toLowerCase().includes('vendor');

    const expense = await Expense.create({
      date: date ? new Date(date) : new Date(),
      category: catObj ? catObj._id : null,
      categoryName: resolvedCategoryName,
      isPurchase: isPur,
      amount: expAmount,
      paymentMode,
      paidTo: paidTo ? paidTo.trim() : '',
      description: description ? description.trim() : '',
      attachment: attachmentUrl,
      addedBy: req.user?.id || null,
      addedByName,
      type: isSalary ? 'Salary' : (isPur ? 'Purchase' : 'Expense'),
      taxOption: taxOption || 'No GST',
      gstCategory: gstCategory || 'NONE',
      gstRate: parseFloat(gstRate || 0),
      gstAmount: parseFloat(gstAmount || 0),
      cgstAmount: parseFloat(cgstAmount || 0),
      sgstAmount: parseFloat(sgstAmount || 0),
      igstAmount: parseFloat(igstAmount || 0),
      totalAmount: parseFloat(totalAmount || expAmount),
      status: 'APPROVED',
      syncSource: {
        module: req.body.module || 'General',
        fabricationJobId: null,
        fabricationItemId: null,
        isAutoSynced: false
      }
    });

    return res.status(201).json({
      success: true,
      message: 'Expense recorded successfully.',
      data: expense
    });
  } catch (error) {
    console.error('createExpense Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const { date, category, amount, paymentMode, paidTo, description, deleteAttachment, removeAttachment } = req.body;

    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    if (category) {
      const catObj = await ExpenseCategory.findById(category);
      if (catObj) {
        expense.category = catObj._id;
        expense.categoryName = catObj.name;
        expense.type = catObj.name.toLowerCase() === 'salary' ? 'Salary' : 'Expense';
      }
    }

    if (date) expense.date = new Date(date);
    if (amount !== undefined) {
      expense.amount = Number(amount);
      expense.totalAmount = Number(amount);
    }
    if (paymentMode) {
      expense.paymentMode = paymentMode;
      if (/credit/i.test(paymentMode)) {
        expense.status = 'PENDING';
      } else {
        expense.status = 'APPROVED';
      }
    }
    if (expense.syncSource?.fabricationJobId && expense.syncSource?.fabricationItemId) {
      try {
        const job = await FabricationJob.findOne({ jobId: expense.syncSource.fabricationJobId });
        if (job) {
          const jobItem = job.purchasesAndExpenses.id(expense.syncSource.fabricationItemId);
          if (jobItem) {
            if (paymentMode) {
              jobItem.paymentMode = paymentMode;
              jobItem.isCreditPurchase = /credit/i.test(paymentMode);
              if (jobItem.creditSettlement) {
                jobItem.creditSettlement.isSettled = !/credit/i.test(paymentMode);
              }
            }
            if (amount !== undefined) jobItem.amount = Number(amount);
            if (paidTo !== undefined) jobItem.vendorName = paidTo.trim();
            await job.save();
          }
        }
      } catch (err) {
        console.warn('Sync back to FabricationJob error:', err);
      }
    }
    if (paidTo !== undefined) expense.paidTo = paidTo ? paidTo.trim() : '';
    if (description !== undefined) expense.description = description.trim();

    if (req.file) {
      expense.attachment = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    } else if (deleteAttachment || removeAttachment || req.body.attachment === '' || req.body.attachment === null) {
      expense.attachment = '';
    }

    await expense.save();

    return res.status(200).json({
      success: true,
      message: 'Expense updated successfully.',
      data: expense
    });
  } catch (error) {
    console.error('updateExpense Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    // Handle linked EmployeeAdvance safely (prevent deleting advance if partially recovered)
    if (expense.syncSource?.module === 'EmployeeAdvance') {
      const advEntry = await EmployeeAdvance.findOne({ linkedExpenseId: expense._id });
      if (advEntry) {
        const advSummary = await getEmployeePendingAdvanceSummary({
          employeeId: advEntry.employee,
          employeeName: advEntry.employeeName
        });
        if (advSummary.pendingBalance + 0.01 < Number(advEntry.amount || 0)) {
          const recovered = Math.round((Number(advEntry.amount || 0) - advSummary.pendingBalance) * 100) / 100;
          return res.status(400).json({
            success: false,
            message: `Cannot delete this Employee Advance expense because ₹${recovered.toLocaleString('en-IN')} has already been recovered in wages/repayments.`
          });
        }
        await EmployeeAdvance.findByIdAndDelete(advEntry._id);
      }
    }

    // Clean up linked SalaryPayment (and any advance recovery tied to that payslip)
    if (expense.salaryPaymentId) {
      await SalaryPayment.findByIdAndDelete(expense.salaryPaymentId);
      await deleteAdvanceRecoveryBySalaryId(expense.salaryPaymentId);
    }

    // Clean up linked FabricationJob purchase/expense or daily wage and recalculate job financials
    if (expense.syncSource?.fabricationJobId && expense.syncSource?.fabricationItemId) {
      const fabJob = await FabricationJob.findOne({ jobId: expense.syncSource.fabricationJobId });
      if (fabJob) {
        if (expense.type === 'Salary') {
          fabJob.dailyWages.pull(expense.syncSource.fabricationItemId);
          await deleteAdvanceRecoveryByWageId(expense.syncSource.fabricationItemId);
        } else {
          fabJob.purchasesAndExpenses.pull(expense.syncSource.fabricationItemId);
        }
        await fabJob.save();
      }
    }

    await Expense.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Expense deleted successfully.'
    });
  } catch (error) {
    console.error('deleteExpense Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// SALARY PAYMENT CONTROLLERS
// ==========================================

export const getSalaryPayments = async (req, res) => {
  try {
    const { month, employeeId } = req.query;
    const query = {};

    if (month) query.month = month;
    if (employeeId) query.employee = employeeId;

    const payments = await SalaryPayment.find(query)
      .populate('employee', 'name email designation salary employeeId')
      .populate('addedBy', 'name email')
      .sort({ paymentDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: payments
    });
  } catch (error) {
    console.error('getSalaryPayments Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createSalaryPayment = async (req, res) => {
  try {
    const {
      employeeId, month, basicSalary, paidAmount, paymentDate, paymentMode, remarks, status,
      kbEmployeeId, department, designation, location, payPeriod, payDateStr, workingDays, daysWorked, daysInLeave,
      hra, medicalAllowance, specialAllowance, transportAllowance, otherAllowance, otherAllowanceRemark, integrityAward, bonus, totalEarnings,
      pf, professionalTax, incomeTax, unpaidLeave, advanceSalary, otherDeductions, otherDeductionsRemark, totalDeductions
    } = req.body;

    const parsedPaymentDate = paymentDate ? new Date(paymentDate) : new Date();
    const resolvedMonth = month || parsedPaymentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    if (!employeeId || !resolvedMonth || (paidAmount === undefined && totalEarnings === undefined) || !paymentMode) {
      return res.status(400).json({
        success: false,
        message: 'Employee, Amount, Payment Date, and Payment Mode are required.'
      });
    }

    // Extract valid 24-character ObjectId if embedded in string
    let cleanEmployeeId = String(employeeId || '').trim();
    const hexMatch = cleanEmployeeId.match(/[a-fA-F0-9]{24}/);
    if (hexMatch) {
      cleanEmployeeId = hexMatch[0];
    }

    if (!cleanEmployeeId || !mongoose.Types.ObjectId.isValid(cleanEmployeeId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Employee ID selected.'
      });
    }

    const employeeObj = await User.findById(cleanEmployeeId).populate('departmentId', 'name');
    if (!employeeObj) {
      return res.status(404).json({ success: false, message: 'Selected Employee not found in database.' });
    }

    let addedByName = req.user?.name || req.user?.email || 'System User';
    if (req.user?.id) {
      const adminUser = await User.findById(req.user.id).select('name');
      if (adminUser) addedByName = adminUser.name;
    }

    const computedBasic = Number(basicSalary !== undefined ? basicSalary : (employeeObj.salary || 0));
    const computedTotalEarnings = Number(totalEarnings !== undefined ? totalEarnings : (computedBasic + Number(hra || 0) + Number(medicalAllowance || 0) + Number(specialAllowance || 0) + Number(transportAllowance || 0) + Number(otherAllowance || 0) + Number(integrityAward || 0) + Number(bonus || 0)));
    const computedTotalDeductions = Number(totalDeductions || (Number(pf || 0) + Number(professionalTax || 0) + Number(incomeTax || 0) + Number(unpaidLeave || 0) + Number(advanceSalary || 0) + Number(otherDeductions || 0)));
    const calculatedNetPay = Math.max(0, computedTotalEarnings - computedTotalDeductions);

    const initialStatus = ['COMPLETED', 'PARTIALLY_PAID', 'PENDING', 'APPROVED', 'REJECTED'].includes(status) ? status : 'PENDING';

    let finalPaidAmount = 0;
    if (initialStatus === 'COMPLETED' || initialStatus === 'APPROVED') {
      finalPaidAmount = Number(paidAmount !== undefined ? paidAmount : calculatedNetPay);
    } else if (initialStatus === 'PARTIALLY_PAID') {
      finalPaidAmount = Number(paidAmount !== undefined ? paidAmount : Math.round(computedBasic / 2));
    } else { // PENDING
      finalPaidAmount = Number(paidAmount || 0);
    }
    let resolvedDepartment = department ? String(department).trim() : '';
    if (!resolvedDepartment && employeeObj) {
      if (employeeObj.departmentId && typeof employeeObj.departmentId === 'object' && employeeObj.departmentId.name) {
        resolvedDepartment = employeeObj.departmentId.name;
      } else if (employeeObj.department) {
        resolvedDepartment = String(employeeObj.department);
      }
    }
    if (!resolvedDepartment) resolvedDepartment = 'GENERAL';

    let resolvedDesignation = designation ? String(designation).trim() : '';
    if (!resolvedDesignation && employeeObj) {
      if (employeeObj.designationName) {
        resolvedDesignation = String(employeeObj.designationName);
      } else if (employeeObj.designation) {
        resolvedDesignation = String(employeeObj.designation);
      }
    }
    if (!resolvedDesignation) resolvedDesignation = 'STAFF MEMBER';

    // 1. Create Salary Payment
    const salaryPayment = new SalaryPayment({
      employee: employeeObj._id,
      employeeName: employeeObj.name,
      month: resolvedMonth,
      basicSalary: computedBasic,
      paidAmount: finalPaidAmount,
      paymentDate: parsedPaymentDate,
      paymentMode,
      remarks: remarks ? remarks.trim() : '',
      status: initialStatus,
      actionBy: initialStatus !== 'PENDING' ? (req.user?.id || null) : null,
      actionByName: initialStatus !== 'PENDING' ? addedByName : '',
      actionAt: initialStatus !== 'PENDING' ? new Date() : null,
      kbEmployeeId: kbEmployeeId || employeeObj.employeeId || `KB-${(employeeObj.name || '').slice(0, 2).toUpperCase()}-001`,
      department: resolvedDepartment,
      designation: resolvedDesignation,
      location: location || 'HEAD OFFICE',
      payPeriod: payPeriod || `${resolvedMonth}`,
      payDateStr: payDateStr || `On or Before 10th ${resolvedMonth}`,
      workingDays: Number(workingDays || 27),
      daysWorked: Number(daysWorked || 27),
      daysInLeave: Number(daysInLeave || 0),
      hra: Number(hra || 0),
      medicalAllowance: Number(medicalAllowance || 0),
      specialAllowance: Number(specialAllowance || 0),
      transportAllowance: Number(transportAllowance || 0),
      otherAllowance: Number(otherAllowance || 0),
      otherAllowanceRemark: otherAllowanceRemark ? String(otherAllowanceRemark).trim() : '',
      integrityAward: Number(integrityAward || 0),
      bonus: Number(bonus || 0),
      totalEarnings: computedTotalEarnings,
      pf: Number(pf || 0),
      professionalTax: Number(professionalTax || 0),
      incomeTax: Number(incomeTax || 0),
      unpaidLeave: Number(unpaidLeave || 0),
      advanceSalary: Number(advanceSalary || 0),
      otherDeductions: Number(otherDeductions || 0),
      otherDeductionsRemark: otherDeductionsRemark ? String(otherDeductionsRemark).trim() : '',
      totalDeductions: computedTotalDeductions,
      addedBy: req.user?.id || null,
      addedByName
    });

    await salaryPayment.save();

    // 2. Automatically create corresponding Expense Entry under "Salary" Category!
    await seedDefaultCategoriesIfNeeded();
    let salaryCategory = await ExpenseCategory.findOne({ 
      name: { $regex: /^Salary$/i } 
    });

    if (!salaryCategory) {
      salaryCategory = await ExpenseCategory.create({
        name: 'Salary',
        description: 'Employee salary payments',
        isSystemDefault: true
      });
    }

    const autoExpense = await Expense.create({
      date: salaryPayment.paymentDate,
      category: salaryCategory._id,
      categoryName: 'Salary',
      amount: salaryPayment.paidAmount,
      paymentMode: salaryPayment.paymentMode,
      paidTo: employeeObj.name,
      description: `Employee Wage Payment for ${resolvedMonth}${remarks ? ' (' + remarks.trim() + ')' : ''}`,
      addedBy: req.user?.id || null,
      addedByName,
      type: 'Salary',
      salaryPaymentId: salaryPayment._id,
      status: salaryPayment.status
    });

    // Link back expense ID to salary payment
    salaryPayment.expenseId = autoExpense._id;
    await salaryPayment.save();

    // Sync Advance Recovery if advanceSalary > 0
    await syncSalaryAdvanceRecovery({
      salaryPayment,
      recordedBy: req.user?.id || null,
      recordedByName: addedByName
    });

    return res.status(201).json({
      success: true,
      message: 'Salary payment recorded and auto expense entry created successfully.',
      data: salaryPayment
    });
  } catch (error) {
    console.error('createSalaryPayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update a Salary Payment (edit payslip fields)
 * PUT /api/v1/accounts/salary-payments/:id
 */
export const updateSalaryPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const payment = await SalaryPayment.findById(id);
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Salary payment record not found.' });
    }

    // Fields that can be updated
    const allowedFields = [
      'month', 'payPeriod', 'payDateStr', 'location', 'status',
      'kbEmployeeId', 'employeeName', 'designation', 'department',
      'workingDays', 'daysWorked', 'daysInLeave',
      'basicSalary', 'hra', 'medicalAllowance', 'specialAllowance',
      'transportAllowance', 'otherAllowance', 'otherAllowanceRemark', 'integrityAward', 'bonus',
      'totalEarnings', 'pf', 'professionalTax', 'incomeTax',
      'unpaidLeave', 'advanceSalary', 'otherDeductions', 'otherDeductionsRemark', 'totalDeductions',
      'paidAmount', 'paymentMode', 'remarks',
      'companyName', 'companyAddressLine1', 'companyAddressLine2', 'companyAddressLine3',
      'signatoryName', 'signatoryTitle', 'customNetPay'
    ];

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        payment[field] = req.body[field];
      }
    });

    // Recompute Net Paid Amount (Total Earnings - Total Deductions or Custom Net Pay)
    const calcEarnings = Number(payment.totalEarnings || (
      Number(payment.basicSalary || 0) + Number(payment.hra || 0) + Number(payment.medicalAllowance || 0) +
      Number(payment.specialAllowance || 0) + Number(payment.transportAllowance || 0) + Number(payment.otherAllowance || 0) +
      Number(payment.integrityAward || 0) + Number(payment.bonus || 0)
    ));
    const calcDeductions = Number(payment.totalDeductions || (
      Number(payment.pf || 0) + Number(payment.professionalTax || 0) + Number(payment.incomeTax || 0) +
      Number(payment.unpaidLeave || 0) + Number(payment.advanceSalary || 0) + Number(payment.otherDeductions || 0)
    ));

    const finalNetPay = (payment.status === 'COMPLETED' || payment.status === 'APPROVED')
      ? (payment.customNetPay !== undefined && payment.customNetPay !== null && !isNaN(Number(payment.customNetPay))
          ? Number(payment.customNetPay)
          : (req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : Math.max(0, calcEarnings - calcDeductions)))
      : (payment.status === 'PARTIALLY_PAID'
          ? (req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : Number(payment.paidAmount || 0))
          : (payment.status === 'PENDING'
              ? (req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : 0)
              : Number(payment.paidAmount || 0)));

    payment.paidAmount = finalNetPay;
    await payment.save();

    // Sync linked expense entry amount and status
    if (payment.expenseId) {
      await Expense.findByIdAndUpdate(payment.expenseId, {
        amount: finalNetPay,
        totalAmount: finalNetPay,
        paidTo: payment.employeeName,
        paymentMode: payment.paymentMode,
        status: payment.status,
        description: `Employee Wage Payment for ${payment.month}${payment.remarks ? ' (' + payment.remarks.trim() + ')' : ''}`
      });
    } else {
      await Expense.updateMany(
        { salaryPaymentId: payment._id },
        {
          amount: finalNetPay,
          totalAmount: finalNetPay,
          paidTo: payment.employeeName,
          paymentMode: payment.paymentMode,
          status: payment.status,
          description: `Employee Wage Payment for ${payment.month}${payment.remarks ? ' (' + payment.remarks.trim() + ')' : ''}`
        }
      );
    }

    await syncSalaryAdvanceRecovery({
      salaryPayment: payment,
      recordedBy: req.user?.id || null,
      recordedByName: req.user?.name || req.user?.email || ''
    });

    return res.status(200).json({
      success: true,
      message: 'Salary payment record updated successfully.',
      data: payment
    });
  } catch (error) {
    console.error('updateSalaryPayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteSalaryPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const payment = await SalaryPayment.findById(id);
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Salary payment record not found.' });
    }

    // Automatically remove synced expense entry
    if (payment.expenseId) {
      await Expense.findByIdAndDelete(payment.expenseId);
    } else {
      await Expense.deleteMany({ salaryPaymentId: id });
    }

    await SalaryPayment.findByIdAndDelete(id);
    if (payment.syncSource?.module === 'EmployeeAdvance') {
      await EmployeeAdvance.deleteMany({ linkedSalaryPaymentId: id });
    } else {
      await deleteAdvanceRecoveryBySalaryId(id);
    }

    return res.status(200).json({
      success: true,
      message: 'Salary payment and synced expense record removed successfully.'
    });
  } catch (error) {
    console.error('deleteSalaryPayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// CASH BOOK CONTROLLER
// ==========================================

export const getCashBook = async (req, res) => {
  try {
    const { startDate, endDate, entryType, type, category, paymentMode } = req.query;
    const expenseQuery = {};
    const incomeQuery = { isDeleted: { $ne: true }, status: { $ne: 'Inactive' } };

    if (paymentMode) {
      if (paymentMode === 'UPI_BANK' || paymentMode === 'UPI/BANK') {
        expenseQuery.paymentMode = { $in: ['UPI', 'Bank', 'upi', 'bank'] };
        incomeQuery.$or = [
          { paymentMethod: { $in: ['Bank Transfer', 'UPI / QR Code', 'Credit/Debit Card', 'Online Payment Gateway', 'UPI', 'Bank', 'bank transfer', 'bank', 'upi'] } },
          { 'payments.paymentMethod': { $in: ['Bank Transfer', 'UPI / QR Code', 'Credit/Debit Card', 'Online Payment Gateway', 'UPI', 'Bank', 'bank transfer', 'bank', 'upi'] } }
        ];
      } else if (paymentMode === 'Cash' || paymentMode === 'CASH') {
        expenseQuery.paymentMode = { $regex: '^cash$', $options: 'i' };
        incomeQuery.$or = [
          { paymentMethod: { $regex: '^cash$', $options: 'i' } },
          { 'payments.paymentMethod': { $regex: '^cash$', $options: 'i' } }
        ];
      } else {
        expenseQuery.paymentMode = paymentMode;
        incomeQuery.paymentMethod = paymentMode;
      }
    }

    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) dateFilter.$gte = new Date(startDate);
      if (endDate) dateFilter.$lte = new Date(endDate + 'T23:59:59.999Z');
      expenseQuery.date = dateFilter;
      incomeQuery.date = dateFilter;
    }

    if (category) {
      expenseQuery.category = category;
    }

    if (type) {
      expenseQuery.type = type;
    }

    let expenses = [];
    let incomes = [];

    // Fetch Expenses if entryType is 'all' or 'EXPENSE' or 'PURCHASE'
    if (!entryType || entryType === 'all' || entryType === 'EXPENSE' || entryType === 'PURCHASE') {
      const expList = await Expense.find(expenseQuery)
        .populate('category', 'name')
        .populate('addedBy', 'name email')
        .populate('salaryPaymentId', 'paidAmount status')
        .sort({ date: -1, createdAt: -1 });

      expenses = expList.map(e => {
        const cat = String(e.categoryName || e.category?.name || '').toLowerCase();
        const isPur = e.isPurchase === true || cat.includes('purchase') || cat.includes('inventory') || cat.includes('vendor');
        let outflowAmount = e.amount || 0;
        if (e.type === 'Salary' && e.salaryPaymentId && typeof e.salaryPaymentId.paidAmount === 'number') {
          outflowAmount = e.salaryPaymentId.paidAmount;
        }
        return {
          _id: e._id,
          entryType: 'EXPENSE', // Outflow
          isPurchase: isPur,
          type: isPur ? 'Purchase' : (e.type || 'Expense'),
          categoryName: e.type === 'Salary' ? 'Employee Salary' : (isPur ? 'Inventory & Purchase' : (e.categoryName || e.category?.name || 'General')),
          paidTo: e.paidTo || 'N/A',
          paymentMode: e.paymentMode || 'Cash',
          amount: outflowAmount,
          date: e.date || e.createdAt,
          referenceNo: e.receiptNo || e.billNo || e._id,
          description: e.description || '',
          status: e.status || 'APPROVED',
          billNo: e.billNo || '',
          syncSource: e.syncSource || null
        };
      }).filter(e => Number(e.amount || 0) > 0);

      if (entryType === 'PURCHASE') {
        expenses = expenses.filter(e => e.isPurchase);
      }
    }

    // Fetch Incomes if entryType is 'all' or 'INCOME'
    if (!entryType || entryType === 'all' || entryType === 'INCOME') {
      const incList = await Income.find(incomeQuery)
        .sort({ date: -1, createdAt: -1 });

      incomes = incList.map(i => {
        let paid = 0;
        const hasPayments = Array.isArray(i.payments) && i.payments.length > 0;
        if (hasPayments) {
          if (paymentMode === 'Cash' || paymentMode === 'CASH') {
            paid = i.payments
              .filter(p => String(p.paymentMethod || '').toLowerCase() === 'cash')
              .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
          } else if (paymentMode === 'UPI_BANK' || paymentMode === 'UPI/BANK') {
            paid = i.payments
              .filter(p => !String(p.paymentMethod || '').toLowerCase().includes('cash'))
              .reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
          } else {
            paid = i.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
          }
        }
        if (paid <= 0 && (!hasPayments || (!paymentMode || String(i.paymentMethod || '').toLowerCase() === (paymentMode.toLowerCase().includes('cash') ? 'cash' : 'bank transfer')))) {
          if (typeof i.receiptAmount === 'number' && i.receiptAmount > 0) {
            paid = i.receiptAmount;
          } else if ((i.status || '').toLowerCase() === 'paid') {
            paid = parseFloat(i.totalAmount || i.amount || 0);
          } else {
            paid = parseFloat(i.amount || 0);
          }
        }

        const billed = parseFloat(i.totalAmount || i.amount || 0);

        return {
          _id: i._id,
          entryType: 'INCOME', // Inflow
          isPurchase: false,
          type: i.sourceType || 'Income',
          categoryName: i.department || 'Income',
          paidTo: i.clientName ? `${i.title} (${i.clientName})` : i.title,
          paymentMode: (paymentMode === 'Cash' || paymentMode === 'CASH') ? 'Cash' : (i.paymentMethod || 'Bank Transfer'),
          amount: paid, // Actual Cash Received (Paid Amount)
          billedAmount: billed,
          status: i.status || 'Pending',
          date: i.date || i.createdAt,
          referenceNo: i.referenceNo || i.receiptNo || '',
          description: i.description || ''
        };
      }).filter(inc => inc.amount > 0);

      // Also query Additional Income records
      const aiQuery = { isDeleted: { $ne: true } };
      if (paymentMode) {
        if (paymentMode === 'UPI_BANK' || paymentMode === 'UPI/BANK') {
          aiQuery.paymentMode = { $in: ['UPI', 'Bank', 'Bank Transfer', 'upi', 'bank'] };
        } else if (paymentMode === 'Cash' || paymentMode === 'CASH') {
          aiQuery.paymentMode = { $regex: '^cash$', $options: 'i' };
        } else {
          aiQuery.paymentMode = paymentMode;
        }
      }
      if (startDate || endDate) {
        aiQuery.date = incomeQuery.date;
      }

      const aiList = await AdditionalIncome.find(aiQuery).sort({ date: -1, createdAt: -1 }).lean();
      const aiEntries = aiList.map(ai => ({
        _id: ai._id,
        entryType: 'INCOME',
        isPurchase: false,
        type: 'Additional Income',
        categoryName: 'Additional Income',
        paidTo: ai.source,
        paymentMode: ai.paymentMode || 'Bank Transfer',
        amount: Number(ai.amount) || 0,
        billedAmount: Number(ai.amount) || 0,
        status: 'Received',
        date: ai.date || ai.createdAt,
        referenceNo: ai.referenceNo || '',
        description: ai.notes ? `${ai.source} - ${ai.notes}` : `Additional Income: ${ai.source}`
      }));

      incomes = [...incomes, ...aiEntries];

      // Also query Direct Employee Advance Repayments (cash/UPI returned directly)
      const advRepayQuery = { type: 'DIRECT_REPAYMENT' };
      if (paymentMode) {
        if (paymentMode === 'UPI_BANK' || paymentMode === 'UPI/BANK') {
          advRepayQuery.paymentMode = { $in: ['UPI', 'Bank', 'Bank Transfer', 'upi', 'bank'] };
        } else if (paymentMode === 'Cash' || paymentMode === 'CASH') {
          advRepayQuery.paymentMode = { $regex: '^cash$', $options: 'i' };
        } else {
          advRepayQuery.paymentMode = paymentMode;
        }
      }
      if (startDate || endDate) {
        advRepayQuery.date = incomeQuery.date;
      }
      const advRepayments = await EmployeeAdvance.find(advRepayQuery).sort({ date: -1, createdAt: -1 }).lean();
      const advRepayEntries = advRepayments.map(adv => ({
        _id: adv._id,
        entryType: 'INCOME',
        isPurchase: false,
        type: 'Advance Repayment',
        categoryName: 'Employee Advance Repayment',
        paidTo: adv.employeeName,
        paymentMode: adv.paymentMode || 'Cash',
        amount: Number(adv.amount) || 0,
        billedAmount: Number(adv.amount) || 0,
        status: 'Received',
        date: adv.date || adv.createdAt,
        referenceNo: adv.referenceNo || '',
        description: adv.notes ? `Advance Repayment (${adv.employeeName}) - ${adv.notes}` : `Advance Repayment: ${adv.employeeName}`
      }));
      incomes = [...incomes, ...advRepayEntries];
    }

    // Combine and sort by date descending
    const combinedLedger = [...incomes, ...expenses].sort((a, b) => new Date(b.date) - new Date(a.date));

    // Fetch active Opening Balance
    const obRecord = await OpeningBalance.findOne().sort({ updatedAt: -1 });
    const incomeOpeningBalance = obRecord ? (obRecord.incomeAmount ?? obRecord.amount ?? 0) : 0;
    const baseExpenseOpeningBalance = obRecord ? (obRecord.expenseAmount ?? 0) : 0;

    // Calculate total Category Opening Balances
    const allCategories = await ExpenseCategory.find();
    const categoryOpeningBalanceTotal = allCategories.reduce((sum, c) => sum + (Number(c.openingBalance) || 0), 0);

    // The categories OB is added to the expense OB in cashbook
    const expenseOpeningBalance = baseExpenseOpeningBalance + categoryOpeningBalanceTotal;

    // Calculate Summary Stats (Income, General Expense, Purchase Outflow, Net Profit/Loss)
    // When a purchase or expense is on Credit/Pay Later and pending, deduct it so it does not falsely count as cash outflow
    const isCreditExpense = (e) => e.paymentMode === 'Credit/Pay Later' && e.status !== 'APPROVED';
    const totalIncome = incomes.reduce((sum, item) => sum + (item.amount || 0), 0);
    const grossPurchase = expenses.filter(e => e.isPurchase).reduce((sum, item) => sum + (item.amount || 0), 0);
    const pendingPurchaseCredit = expenses.filter(e => e.isPurchase && isCreditExpense(e)).reduce((sum, item) => sum + (item.amount || 0), 0);
    const totalPurchase = Math.max(0, grossPurchase - pendingPurchaseCredit);
    const totalGeneralExpense = expenses.filter(e => !e.isPurchase && !isCreditExpense(e)).reduce((sum, item) => sum + (item.amount || 0), 0);
    const totalExpense = totalGeneralExpense + totalPurchase; // Total Paid Cash Outflow

    const effectiveTotalIncome = incomeOpeningBalance + totalIncome;
    const effectiveTotalOutflow = expenseOpeningBalance + totalExpense;
    const netBalance = totalIncome - totalExpense;
    const closingBalance = effectiveTotalIncome - effectiveTotalOutflow;

    return res.status(200).json({
      success: true,
      summary: {
        incomeOpeningBalance,
        baseExpenseOpeningBalance,
        expenseOpeningBalance,
        categoryOpeningBalance: categoryOpeningBalanceTotal,
        openingBalance: incomeOpeningBalance - expenseOpeningBalance,
        totalIncome,
        effectiveTotalIncome,
        grossPurchase,
        pendingPurchaseCredit,
        totalGeneralExpense,
        totalPurchase,
        totalExpense,
        totalOutflow: totalExpense,
        effectiveTotalOutflow,
        netBalance,
        closingBalance,
        totalEntries: combinedLedger.length
      },
      data: combinedLedger
    });
  } catch (error) {
    console.error('getCashBook Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// LIQUID POSITION SETTING CONTROLLERS
// ==========================================

const resolveLiquidBalances = async (reportData) => {
  const retainedSurplus = Number(reportData?.summary?.retainedSurplus || 0);
  const rawLedgerCash = Number(reportData?.summary?.rawLedgerCash || 0);

  const [offsetSetting, legacyCashSetting] = await Promise.all([
    AppSetting.findOne({ key: 'cashAdjustmentOffset' }),
    AppSetting.findOne({ key: 'currentCashInHand' })
  ]);

  let cashOffset = 0;
  if (offsetSetting && typeof offsetSetting.value === 'number' && !isNaN(offsetSetting.value)) {
    cashOffset = Number(offsetSetting.value);
  } else if (legacyCashSetting && typeof legacyCashSetting.value === 'number' && !isNaN(legacyCashSetting.value)) {
    // One-time seamless migration from static currentCashInHand to reconciliation offset
    cashOffset = Math.round((Number(legacyCashSetting.value) - rawLedgerCash) * 100) / 100;
    await AppSetting.findOneAndUpdate(
      { key: 'cashAdjustmentOffset' },
      {
        value: cashOffset,
        updatedAt: new Date(),
        description: 'Reconciliation offset applied on top of ledger Cash balance so future Cash & Bank transactions track independently'
      },
      { upsert: true, returnDocument: 'after' }
    );
  }

  const cashAmount = Math.round((rawLedgerCash + cashOffset) * 100) / 100;
  const bankAmount = Math.round((retainedSurplus - cashAmount) * 100) / 100;
  const totalLiquid = Math.round((cashAmount + bankAmount) * 100) / 100;

  return {
    cashAmount,
    bankAmount,
    totalLiquid,
    retainedSurplus,
    rawLedgerCash,
    cashAdjustmentOffset: cashOffset
  };
};

export const getLiquidPositionSetting = async (req, res) => {
  try {
    const reportData = await computeTotalReportData();
    const balances = await resolveLiquidBalances(reportData);

    return res.status(200).json({
      success: true,
      amount: balances.cashAmount,
      ...balances
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message,
      amount: 0,
      cashAmount: 0,
      bankAmount: 0,
      totalLiquid: 0,
      retainedSurplus: 0
    });
  }
};

export const updateLiquidPositionSetting = async (req, res) => {
  try {
    const { amount, cashAmount, bankAmount, type } = req.body;
    const reportData = await computeTotalReportData();
    const retainedSurplus = Number(reportData?.summary?.retainedSurplus || 0);
    const rawLedgerCash = Number(reportData?.summary?.rawLedgerCash || 0);

    let finalCash = 0;
    let finalBank = 0;

    if (type === 'bank' || bankAmount !== undefined) {
      finalBank = Math.round((Number(bankAmount !== undefined ? bankAmount : amount) || 0) * 100) / 100;
      finalCash = Math.round((retainedSurplus - finalBank) * 100) / 100;
    } else {
      finalCash = Math.round((Number(cashAmount !== undefined ? cashAmount : amount) || 0) * 100) / 100;
      finalBank = Math.round((retainedSurplus - finalCash) * 100) / 100;
    }

    const cashOffset = Math.round((finalCash - rawLedgerCash) * 100) / 100;

    await Promise.all([
      AppSetting.findOneAndUpdate(
        { key: 'cashAdjustmentOffset' },
        {
          value: cashOffset,
          updatedAt: new Date(),
          description: 'Reconciliation offset applied on top of ledger Cash balance'
        },
        { upsert: true, returnDocument: 'after' }
      ),
      AppSetting.findOneAndUpdate(
        { key: 'currentCashInHand' },
        { value: finalCash, updatedAt: new Date(), description: 'Latest reconciled physical cash in hand' },
        { upsert: true, returnDocument: 'after' }
      ),
      AppSetting.findOneAndUpdate(
        { key: 'currentBankInHand' },
        { value: finalBank, updatedAt: new Date(), description: 'Latest reconciled cash in Bank / UPI' },
        { upsert: true, returnDocument: 'after' }
      )
    ]);

    const totalLiquid = Math.round((finalCash + finalBank) * 100) / 100;

    return res.status(200).json({
      success: true,
      amount: finalCash,
      cashAmount: finalCash,
      bankAmount: finalBank,
      totalLiquid,
      retainedSurplus,
      rawLedgerCash,
      cashAdjustmentOffset: cashOffset
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ==========================================
// OPENING BALANCE CONTROLLERS
// ==========================================

export const getOpeningBalance = async (req, res) => {
  try {
    const activeBalance = await OpeningBalance.findOne().sort({ updatedAt: -1 }).populate('updatedBy', 'name email');
    return res.status(200).json({
      success: true,
      data: activeBalance || { incomeAmount: 0, expenseAmount: 0, amount: 0, asOfDate: new Date(), paymentMode: 'ALL', note: '' }
    });
  } catch (error) {
    console.error('getOpeningBalance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const setOpeningBalance = async (req, res) => {
  try {
    const { incomeAmount, expenseAmount, amount, asOfDate, paymentMode, note } = req.body;

    let obRecord = await OpeningBalance.findOne();
    if (!obRecord) {
      obRecord = new OpeningBalance();
    }

    if (incomeAmount !== undefined && incomeAmount !== null && incomeAmount !== '') {
      const parsedIncome = parseFloat(incomeAmount);
      if (!isNaN(parsedIncome)) {
        obRecord.incomeAmount = parsedIncome;
        obRecord.amount = parsedIncome;
      }
    } else if (amount !== undefined && amount !== null && amount !== '' && expenseAmount === undefined) {
      const parsedAmount = parseFloat(amount);
      if (!isNaN(parsedAmount)) {
        obRecord.incomeAmount = parsedAmount;
        obRecord.amount = parsedAmount;
      }
    }

    if (expenseAmount !== undefined && expenseAmount !== null && expenseAmount !== '') {
      const parsedExpense = parseFloat(expenseAmount);
      if (!isNaN(parsedExpense)) {
        obRecord.expenseAmount = parsedExpense;
      }
    }

    if (asOfDate) obRecord.asOfDate = new Date(asOfDate);
    if (paymentMode) obRecord.paymentMode = paymentMode;
    if (note !== undefined) obRecord.note = note;
    if (req.user?.id || req.user?._id) obRecord.updatedBy = req.user?.id || req.user?._id;

    await obRecord.save();

    return res.status(200).json({
      success: true,
      message: 'Income and Expense opening balances configured successfully.',
      data: obRecord
    });
  } catch (error) {
    console.error('setOpeningBalance Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// EXPENSE REPORTS CONTROLLERS
// ==========================================

export const getDailyReport = async (req, res) => {
  try {
    const { date } = req.query;
    const targetDate = date ? new Date(date) : new Date();
    
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const [expenses, incomes, obRecord, allCategories, supplierCredits, jobsWithCredits, additionalIncomes] = await Promise.all([
      Expense.find({ date: { $gte: startOfDay, $lte: endOfDay } }).sort({ date: -1 }),
      Income.find({ date: { $gte: startOfDay, $lte: endOfDay } }).sort({ date: -1 }),
      OpeningBalance.findOne().sort({ updatedAt: -1 }),
      ExpenseCategory.find(),
      SupplierCredit.find({ date: { $gte: startOfDay, $lte: endOfDay } }).lean(),
      FabricationJob.find({ 'wageCredits.0': { $exists: true } }, 'wageCredits').lean(),
      AdditionalIncome.find({ isDeleted: { $ne: true }, date: { $gte: startOfDay, $lte: endOfDay } }).sort({ date: -1 }).lean()
    ]);

    const incomeOpeningBalance = obRecord ? (obRecord.incomeAmount ?? obRecord.amount ?? 0) : 0;
    const baseExpenseOpeningBalance = obRecord ? (obRecord.expenseAmount ?? 0) : 0;
    const categoryOpeningBalanceTotal = allCategories.reduce((sum, c) => sum + (Number(c.openingBalance) || 0), 0);
    const expenseOpeningBalance = baseExpenseOpeningBalance + categoryOpeningBalanceTotal;

    const getPaidIncomeAmt = (inc) => {
      let paid = 0;
      if (Array.isArray(inc.payments) && inc.payments.length > 0) {
        paid = inc.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      }
      if (paid <= 0 && typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
        paid = inc.receiptAmount;
      }
      if (paid <= 0 && (inc.status || '').toLowerCase() === 'paid') {
        paid = parseFloat(inc.totalAmount || inc.amount || 0);
      }
      return paid;
    };

    const totalAdditionalIncome = (additionalIncomes || []).reduce((sum, ai) => sum + (Number(ai.amount) || 0), 0);
    const primaryIncome = incomes.reduce((sum, i) => sum + getPaidIncomeAmt(i), 0);
    const totalIncome = primaryIncome + totalAdditionalIncome;
    const totalBilledIncome = incomes.reduce((sum, i) => sum + (i.totalAmount || i.amount || 0), 0);

    const isOwnerDrawing = (e) => {
      const cat = String(e.categoryName || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      return cat.includes('owner drawing') || cat.includes('partner drawing') || desc.includes('[owner 1]') || desc.includes('[owner 2]');
    };
    const isPur = (e) => e.isPurchase || String(e.categoryName || '').toLowerCase().includes('purchase') || String(e.categoryName || '').toLowerCase().includes('inventory');
    const isSalary = (e) => e.type === 'Salary' || String(e.categoryName || '').toLowerCase() === 'salary';

    const expensePurchaseTotal = expenses.filter(e => !isOwnerDrawing(e) && isPur(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const purchaseCreditExpenses = expenses.filter(e => !isOwnerDrawing(e) && isPur(e) && isUnsettledPurchaseCredit(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const directCreditTotal = (supplierCredits || []).reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
    const vendorOpeningCreditTotal = 0;
    const totalVendorCredit = directCreditTotal + vendorOpeningCreditTotal + purchaseCreditExpenses;
    const purchaseTotal = Math.max(0, expensePurchaseTotal - totalVendorCredit);
    const rawSalaryTotal = expenses.filter(e => !isOwnerDrawing(e) && isSalary(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const dailyWageCreditTotal = (jobsWithCredits || []).reduce((sum, j) => {
      const dayCredits = (j.wageCredits || []).filter(wc => {
        const d = new Date(wc.date || wc.createdAt);
        return d >= startOfDay && d <= endOfDay;
      });
      return sum + dayCredits.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    }, 0);
    const salaryTotal = Math.max(0, rawSalaryTotal - dailyWageCreditTotal);
    const generalExpenseTotal = expenses.filter(e => !isOwnerDrawing(e) && !isPur(e) && !isSalary(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const ownerDrawingTotal = expenses.filter(isOwnerDrawing).reduce((sum, e) => sum + (e.amount || 0), 0);
    
    const totalOutflow = generalExpenseTotal + salaryTotal + purchaseTotal;
    const effectiveTotalIncome = incomeOpeningBalance + totalIncome;
    const effectiveTotalOutflow = expenseOpeningBalance + totalOutflow;
    const netBalance = totalIncome - totalOutflow;
    const closingBalance = effectiveTotalIncome - effectiveTotalOutflow - ownerDrawingTotal;

    return res.status(200).json({
      success: true,
      date: startOfDay.toISOString().split('T')[0],
      summary: {
        incomeOpeningBalance,
        baseExpenseOpeningBalance,
        expenseOpeningBalance,
        categoryOpeningBalance: categoryOpeningBalanceTotal,
        openingBalance: incomeOpeningBalance - expenseOpeningBalance,
        totalAdditionalIncome,
        primaryIncome,
        totalIncome,
        totalBilledIncome,
        effectiveTotalIncome,
        totalAmount: totalOutflow,
        totalOutflow,
        effectiveTotalOutflow,
        grossSalaryTotal: rawSalaryTotal,
        wageCreditTotal: dailyWageCreditTotal,
        salaryTotal,
        purchaseTotal,
        grossPurchaseTotal: expensePurchaseTotal,
        purchaseCreditTotal: purchaseCreditExpenses,
        cashPurchaseTotal: purchaseTotal,
        directCreditTotal,
        vendorOpeningCreditTotal,
        totalVendorCredit,
        generalExpenseTotal,
        ownerDrawingTotal,
        netBalance,
        closingBalance,
        count: expenses.length + incomes.length + (supplierCredits || []).length
      },
      data: expenses,
      incomes,
      supplierCredits: supplierCredits || [],
      additionalIncomes: additionalIncomes || []
    });
  } catch (error) {
    console.error('getDailyReport Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getMonthlyReport = async (req, res) => {
  try {
    const { year, month } = req.query;
    const current = new Date();
    const targetYear = parseInt(year || current.getFullYear(), 10);
    const targetMonth = parseInt(month || current.getMonth() + 1, 10);

    const startOfMonth = new Date(targetYear, targetMonth - 1, 1);
    const endOfMonth = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);

    const [expenses, incomes, obRecord, allCategories, supplierCredits, jobsWithCredits, additionalIncomes] = await Promise.all([
      Expense.find({ date: { $gte: startOfMonth, $lte: endOfMonth } }).sort({ date: -1 }),
      Income.find({ date: { $gte: startOfMonth, $lte: endOfMonth } }).sort({ date: -1 }),
      OpeningBalance.findOne().sort({ updatedAt: -1 }),
      ExpenseCategory.find(),
      SupplierCredit.find({ date: { $gte: startOfMonth, $lte: endOfMonth } }).lean(),
      FabricationJob.find({ 'wageCredits.0': { $exists: true } }, 'wageCredits').lean(),
      AdditionalIncome.find({ isDeleted: { $ne: true }, date: { $gte: startOfMonth, $lte: endOfMonth } }).sort({ date: -1 }).lean()
    ]);

    const incomeOpeningBalance = obRecord ? (obRecord.incomeAmount ?? obRecord.amount ?? 0) : 0;
    const baseExpenseOpeningBalance = obRecord ? (obRecord.expenseAmount ?? 0) : 0;
    const categoryOpeningBalanceTotal = allCategories.reduce((sum, c) => sum + (Number(c.openingBalance) || 0), 0);
    const expenseOpeningBalance = baseExpenseOpeningBalance + categoryOpeningBalanceTotal;

    const getPaidIncomeAmt = (inc) => {
      let paid = 0;
      if (Array.isArray(inc.payments) && inc.payments.length > 0) {
        paid = inc.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      }
      if (paid <= 0 && typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
        paid = inc.receiptAmount;
      }
      if (paid <= 0 && (inc.status || '').toLowerCase() === 'paid') {
        paid = parseFloat(inc.totalAmount || inc.amount || 0);
      }
      return paid;
    };

    const totalAdditionalIncome = (additionalIncomes || []).reduce((sum, ai) => sum + (Number(ai.amount) || 0), 0);
    const primaryIncome = incomes.reduce((sum, i) => sum + getPaidIncomeAmt(i), 0);
    const totalIncome = primaryIncome + totalAdditionalIncome;
    const totalBilledIncome = incomes.reduce((sum, i) => sum + (i.totalAmount || i.amount || 0), 0);

    const isOwnerDrawing = (e) => {
      const cat = String(e.categoryName || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      return cat.includes('owner drawing') || cat.includes('partner drawing') || desc.includes('[owner 1]') || desc.includes('[owner 2]');
    };
    const isPur = (e) => e.isPurchase || String(e.categoryName || '').toLowerCase().includes('purchase') || String(e.categoryName || '').toLowerCase().includes('inventory');
    const isSalary = (e) => e.type === 'Salary' || String(e.categoryName || '').toLowerCase() === 'salary';

    const expensePurchaseTotal = expenses.filter(e => !isOwnerDrawing(e) && isPur(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const purchaseCreditExpenses = expenses.filter(e => !isOwnerDrawing(e) && isPur(e) && isUnsettledPurchaseCredit(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const directCreditTotal = (supplierCredits || []).reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
    const vendorOpeningCreditTotal = 0;
    const totalVendorCredit = directCreditTotal + vendorOpeningCreditTotal + purchaseCreditExpenses;
    const purchaseTotal = Math.max(0, expensePurchaseTotal - totalVendorCredit);
    const rawSalaryTotal = expenses.filter(e => !isOwnerDrawing(e) && isSalary(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const monthlyWageCreditTotal = (jobsWithCredits || []).reduce((sum, j) => {
      const monthCredits = (j.wageCredits || []).filter(wc => {
        const d = new Date(wc.date || wc.createdAt);
        return d >= startOfMonth && d <= endOfMonth;
      });
      return sum + monthCredits.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    }, 0);
    const salaryTotal = Math.max(0, rawSalaryTotal - monthlyWageCreditTotal);
    const generalExpenseTotal = expenses.filter(e => !isOwnerDrawing(e) && !isPur(e) && !isSalary(e)).reduce((sum, e) => sum + (e.amount || 0), 0);
    const ownerDrawingTotal = expenses.filter(isOwnerDrawing).reduce((sum, e) => sum + (e.amount || 0), 0);
    
    const totalOutflow = generalExpenseTotal + salaryTotal + purchaseTotal;
    const effectiveTotalIncome = incomeOpeningBalance + totalIncome;
    const effectiveTotalOutflow = expenseOpeningBalance + totalOutflow;
    const netBalance = totalIncome - totalOutflow;
    const closingBalance = effectiveTotalIncome - effectiveTotalOutflow - ownerDrawingTotal;

    return res.status(200).json({
      success: true,
      period: `${targetYear}-${String(targetMonth).padStart(2, '0')}`,
      summary: {
        incomeOpeningBalance,
        baseExpenseOpeningBalance,
        expenseOpeningBalance,
        categoryOpeningBalance: categoryOpeningBalanceTotal,
        openingBalance: incomeOpeningBalance - expenseOpeningBalance,
        totalAdditionalIncome,
        primaryIncome,
        totalIncome,
        totalBilledIncome,
        effectiveTotalIncome,
        totalAmount: totalOutflow,
        totalOutflow,
        effectiveTotalOutflow,
        salaryTotal,
        purchaseTotal,
        grossPurchaseTotal: expensePurchaseTotal,
        purchaseCreditTotal: purchaseCreditExpenses,
        cashPurchaseTotal: purchaseTotal,
        directCreditTotal,
        vendorOpeningCreditTotal,
        totalVendorCredit,
        generalExpenseTotal,
        ownerDrawingTotal,
        netBalance,
        closingBalance,
        count: expenses.length + incomes.length + (supplierCredits || []).length
      },
      data: expenses,
      incomes,
      supplierCredits: supplierCredits || [],
      additionalIncomes: additionalIncomes || []
    });
  } catch (error) {
    console.error('getMonthlyReport Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


export const getMonthlyPnLSummaryList = async (req, res) => {
  try {
    const { year } = req.query;
    const filterYear = year && year !== 'all' ? parseInt(year, 10) : null;

    const [expenses, incomes, supplierCredits, jobsWithCredits, additionalIncomes, directAdvanceRepayments] = await Promise.all([
      Expense.find({ status: { $ne: 'rejected' } }).lean(),
      Income.find({ isDeleted: { $ne: true }, status: { $ne: 'Inactive' } }).lean(),
      SupplierCredit.find({}).lean(),
      FabricationJob.find({ 'wageCredits.0': { $exists: true } }, 'wageCredits').lean(),
      AdditionalIncome.find({ isDeleted: { $ne: true } }).lean(),
      EmployeeAdvance.find({ type: 'DIRECT_REPAYMENT' }).lean()
    ]);

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    const getPaidIncomeAmt = (inc) => {
      let paid = 0;
      if (Array.isArray(inc.payments) && inc.payments.length > 0) {
        paid = inc.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      }
      if (paid <= 0 && typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
        paid = inc.receiptAmount;
      }
      if (paid <= 0 && (inc.status || '').toLowerCase() === 'paid') {
        paid = parseFloat(inc.totalAmount || inc.amount || 0);
      }
      return paid;
    };

    const isOwnerDrawing = (e) => {
      const cat = String(e.categoryName || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      return cat.includes('owner drawing') || cat.includes('partner drawing') || desc.includes('[owner 1]') || desc.includes('[owner 2]');
    };
    const isPur = (e) => e.isPurchase || String(e.categoryName || '').toLowerCase().includes('purchase') || String(e.categoryName || '').toLowerCase().includes('inventory');
    const isSalary = (e) => e.type === 'Salary' || String(e.categoryName || '').toLowerCase() === 'salary';
    const isSiteExpense = (e) => Boolean(
      e.syncSource?.module === 'Fabrication' || 
      e.syncSource?.fabricationJobId || 
      (e.description || '').startsWith('[FAB-') ||
      (e.type === 'Expense' && e.syncSource?.isAutoSynced)
    );

    const monthsMap = {};

    const getMonthKey = (dateVal) => {
      if (!dateVal) return null;
      try {
        const d = new Date(dateVal);
        if (isNaN(d.getTime())) return null;
        const y = d.getFullYear();
        if (filterYear && y !== filterYear) return null;
        const m = d.getMonth() + 1;
        return `${y}-${String(m).padStart(2, '0')}`;
      } catch (e) {
        return null;
      }
    };

    const initMonth = (key) => {
      if (!monthsMap[key]) {
        const [y, m] = key.split('-').map(Number);
        monthsMap[key] = {
          period: key,
          year: y,
          month: m,
          monthName: `${monthNames[m - 1]} ${y}`,
          salesTotal: 0,
          salesInvoicesTotal: 0,
          additionalIncomeTotal: 0,
          cashCollectedTotal: 0,
          incomeTotal: 0,
          grossPurchases: 0,
          supplierCredits: 0,
          netPurchases: 0,
          siteExpenses: 0,
          generalExpenses: 0,
          salaries: 0,
          wageCredits: 0,
          netSalaries: 0,
          totalSiteDirectCosts: 0,
          pnlWithoutGeneralExpense: 0,
          totalExpenses: 0,
          pnlWithGeneralExpense: 0,
          netProfit: 0,
          status: 'Profit',
          siteStatus: 'Profit'
        };
      }
      return monthsMap[key];
    };

    // 1. Total Sales (billed Sales Invoices matching /accounts/sales) + Cash Collected info
    incomes.forEach(inc => {
      const date = inc.date || inc.createdAt;
      const key = getMonthKey(date);
      if (key) {
        const m = initMonth(key);
        m.cashCollectedTotal += getPaidIncomeAmt(inc);
        if (isSalesRecord(inc)) {
          const billedAmt = Number(inc.totalAmount !== undefined && inc.totalAmount !== null ? inc.totalAmount : inc.amount) || 0;
          m.salesInvoicesTotal += billedAmt;
          m.salesTotal += billedAmt;
        }
      }
    });

    // 1B. Additional Incomes
    (additionalIncomes || []).forEach(ai => {
      const date = ai.date || ai.createdAt;
      const key = getMonthKey(date);
      if (key) {
        const m = initMonth(key);
        const amt = Number(ai.amount) || 0;
        m.additionalIncomeTotal += amt;
        m.salesTotal += amt;
        m.cashCollectedTotal += amt;
      }
    });

    // 2. Expenses (Purchases, Salaries, Site Expenses vs General Overheads)
    expenses.forEach(e => {
      if (isOwnerDrawing(e)) return;
      const date = e.date || e.createdAt;
      const key = getMonthKey(date);
      if (!key) return;
      const m = initMonth(key);
      const amt = Number(e.amount) || 0;
      if (isPur(e)) {
        m.grossPurchases += amt;
        if (isUnsettledPurchaseCredit(e)) {
          m.supplierCredits += amt;
        }
      } else if (isSalary(e)) {
        m.salaries += amt;
      } else if (isSiteExpense(e)) {
        m.siteExpenses += amt;
      } else {
        m.generalExpenses += amt;
      }
    });

    // 3. Supplier Credits (deducted from purchases)
    supplierCredits.forEach(sc => {
      const date = sc.date || sc.createdAt;
      const key = getMonthKey(date);
      if (key) {
        const m = initMonth(key);
        m.supplierCredits += Number(sc.amount) || 0;
      }
    });

    // 3B. Wage Credits (deducted from salaries)
    (jobsWithCredits || []).forEach(job => {
      (job.wageCredits || []).forEach(wc => {
        const date = wc.date || wc.createdAt;
        const key = getMonthKey(date);
        if (key) {
          const m = initMonth(key);
          m.wageCredits = (m.wageCredits || 0) + (Number(wc.amount) || 0);
        }
      });
    });

    // 3C. Direct Employee Advance Repayments (restore salary outflow)
    (directAdvanceRepayments || []).forEach(adv => {
      const date = adv.date || adv.createdAt;
      const key = getMonthKey(date);
      if (key) {
        const m = initMonth(key);
        m.advanceRepayments = (m.advanceRepayments || 0) + (Number(adv.amount) || 0);
      }
    });

    // 4. Calculate Net Profit & Loss (With & Without General Overheads)
    const resultList = Object.keys(monthsMap)
      .sort((a, b) => b.localeCompare(a))
      .map(key => {
        const item = monthsMap[key];
        item.salesTotal = Math.round(item.salesTotal * 100) / 100;
        item.salesInvoicesTotal = Math.round(item.salesInvoicesTotal * 100) / 100;
        item.additionalIncomeTotal = Math.round(item.additionalIncomeTotal * 100) / 100;
        item.cashCollectedTotal = Math.round(item.cashCollectedTotal * 100) / 100;
        item.incomeTotal = item.salesTotal;
        item.netPurchases = Math.max(0, item.grossPurchases - item.supplierCredits);
        item.netSalaries = Math.max(0, item.salaries - (item.wageCredits || 0) - (item.advanceRepayments || 0));
        
        // Site Operational Direct Costs = Net Purchases + Net Salaries + Direct Site Expenses
        item.totalSiteDirectCosts = Math.round((item.netPurchases + item.netSalaries + (item.siteExpenses || 0)) * 100) / 100;
        item.pnlWithoutGeneralExpense = Math.round((item.salesTotal - item.totalSiteDirectCosts) * 100) / 100;
        item.siteStatus = item.pnlWithoutGeneralExpense >= 0 ? 'Profit' : 'Loss';

        // Total Company Costs = Site Direct Costs + General Overhead Expenses
        item.totalExpenses = Math.round((item.totalSiteDirectCosts + (item.generalExpenses || 0)) * 100) / 100;
        item.pnlWithGeneralExpense = Math.round((item.salesTotal - item.totalExpenses) * 100) / 100;
        item.netProfit = item.pnlWithGeneralExpense;
        item.status = item.pnlWithGeneralExpense >= 0 ? 'Profit' : 'Loss';
        
        return item;
      });

    const totalNetProfitWithGeneralExpense = resultList.reduce((sum, item) => sum + item.pnlWithGeneralExpense, 0);
    const totalNetProfitWithoutGeneralExpense = resultList.reduce((sum, item) => sum + item.pnlWithoutGeneralExpense, 0);
    const availableYears = Array.from(new Set(Object.values(monthsMap).map(m => m.year))).sort((a, b) => b - a);

    return res.status(200).json({
      success: true,
      data: resultList,
      totalNetProfit: totalNetProfitWithGeneralExpense,
      totalNetProfitWithGeneralExpense,
      totalNetProfitWithoutGeneralExpense,
      availableYears: availableYears.length > 0 ? availableYears : [new Date().getFullYear()]
    });
  } catch (error) {
    console.error('getMonthlyPnLSummaryList Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getCategoryWiseReport = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const query = {};

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59.999Z');
    }

    const aggregation = await Expense.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$categoryName',
          totalAmount: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { totalAmount: -1 } }
    ]);

    const grandTotal = aggregation.reduce((sum, item) => sum + item.totalAmount, 0);

    const categories = await ExpenseCategory.find();
    const catMap = new Map();
    categories.forEach(c => {
      catMap.set((c.name || '').toLowerCase().trim(), c);
    });

    const formattedData = aggregation.map(item => {
      const catObj = catMap.get((item._id || '').toLowerCase().trim());
      return {
        category: item._id || 'Uncategorized',
        categoryId: catObj?._id || null,
        openingBalance: catObj?.openingBalance || 0,
        totalAmount: item.totalAmount,
        count: item.count,
        percentage: grandTotal > 0 ? ((item.totalAmount / grandTotal) * 100).toFixed(2) : 0
      };
    });

    // Also include any registered categories that have opening balances or are active even if 0 expenses in date range
    categories.forEach(c => {
      const catKey = (c.name || '').toLowerCase().trim();
      const alreadyInList = formattedData.some(f => (f.category || '').toLowerCase().trim() === catKey);
      if (!alreadyInList && (Number(c.openingBalance) > 0 || c.isActive)) {
        formattedData.push({
          category: c.name,
          categoryId: c._id,
          openingBalance: Number(c.openingBalance) || 0,
          totalAmount: 0,
          count: 0,
          percentage: '0.00'
        });
      }
    });

    return res.status(200).json({
      success: true,
      summary: {
        grandTotal,
        categoryCount: formattedData.length
      },
      data: formattedData
    });
  } catch (error) {
    console.error('getCategoryWiseReport Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getSalaryReport = async (req, res) => {
  try {
    const { month, year } = req.query;
    const query = {};

    if (month) {
      query.month = { $regex: month, $options: 'i' };
    }

    const payments = await SalaryPayment.find(query)
      .populate('employee', 'name email designation department salary employeeId')
      .sort({ paymentDate: -1 });

    const totalPaid = payments.reduce((sum, p) => sum + p.paidAmount, 0);
    const totalBasic = payments.reduce((sum, p) => sum + (p.basicSalary || 0), 0);

    return res.status(200).json({
      success: true,
      summary: {
        totalPaid,
        totalBasic,
        employeeCount: payments.length
      },
      data: payments
    });
  } catch (error) {
    console.error('getSalaryReport Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Computes authoritative all-time financial summary directly from MongoDB collections.
 * Shared by getTotalReport and liquid position endpoints so retainedSurplus is always consistent.
 */
const computeTotalReportData = async () => {
  const [expenses, incomes, capitals, obRecord, allCategories, salaryPayments, vendors, jobs, supplierPayments, supplierCredits, additionalIncomes, employeeAdvances] = await Promise.all([
    Expense.find().sort({ date: -1 }),
    Income.find().sort({ date: -1 }),
    Capital.find().sort({ date: -1 }),
    OpeningBalance.findOne().sort({ updatedAt: -1 }),
    ExpenseCategory.find(),
    SalaryPayment.find().populate('employee', 'name email designation department salary employeeId').sort({ paymentDate: -1 }),
    Vendor.find({ isActive: true }).sort({ name: 1 }).lean(),
    FabricationJob.find({ $or: [{ 'purchasesAndExpenses.0': { $exists: true } }, { 'wageCredits.0': { $exists: true } }] }, { purchasesAndExpenses: 1, wageCredits: 1 }).lean(),
    SupplierPayment.find({}).lean(),
    SupplierCredit.find({}).lean(),
    AdditionalIncome.find({ isDeleted: { $ne: true } }).sort({ date: -1 }).lean(),
    EmployeeAdvance.find({}).lean()
  ]);

  const incomeOpeningBalance = obRecord ? (obRecord.incomeAmount ?? obRecord.amount ?? 0) : 0;
  const baseExpenseOpeningBalance = obRecord ? (obRecord.expenseAmount ?? 0) : 0;
  const categoryOpeningBalanceTotal = allCategories.reduce((sum, c) => sum + (Number(c.openingBalance) || 0), 0);
  const expenseOpeningBalance = baseExpenseOpeningBalance + categoryOpeningBalanceTotal;

  const getPaidIncomeAmt = (inc) => {
    let paid = 0;
    if (Array.isArray(inc.payments) && inc.payments.length > 0) {
      paid = inc.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    }
    if (paid <= 0 && typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
      paid = inc.receiptAmount;
    }
    if (paid <= 0 && (inc.status || '').toLowerCase() === 'paid') {
      paid = parseFloat(inc.totalAmount || inc.amount || 0);
    }
    return paid;
  };

  // 1. Incomes
  const totalAdditionalIncome = (additionalIncomes || []).reduce((sum, ai) => sum + (Number(ai.amount) || 0), 0);
  const primaryIncome = incomes.reduce((sum, i) => sum + getPaidIncomeAmt(i), 0);
  const totalIncome = primaryIncome + totalAdditionalIncome;
  const totalBilledIncome = incomes.reduce((sum, i) => sum + (Number(i.totalAmount || i.amount) || 0), 0) + totalAdditionalIncome;

  // 2. Capital Inflows
  const totalCapital = capitals.reduce((sum, cap) => sum + (Number(cap.totalCapital || 0) || (Number(cap.amount || 0) + Number(cap.openingBalance || 0))), 0);

  // 3. Outflows & Expenses
  const isOwnerDrawing = (e) => {
    const cat = String(e.categoryName || '').toLowerCase();
    const desc = String(e.description || '').toLowerCase();
    return cat.includes('owner drawing') || cat.includes('partner drawing') || desc.includes('[owner 1]') || desc.includes('[owner 2]');
  };

  const isPur = (e) => {
    const cat = String(e.categoryName || '').toLowerCase();
    return e.isPurchase || cat.includes('purchase') || cat.includes('inventory');
  };

  const isSalary = (e) => e.type === 'Salary' || String(e.categoryName || '').toLowerCase() === 'salary';

  const drawingExpenses = expenses.filter(isOwnerDrawing);
  const purchaseExpenses = expenses.filter(e => !isOwnerDrawing(e) && isPur(e));
  const salaryExpenses = expenses.filter(e => !isOwnerDrawing(e) && isSalary(e));
  const generalExpenses = expenses.filter(e => !isOwnerDrawing(e) && !isPur(e) && !isSalary(e));

  const totalOwnerDrawings = drawingExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const ownerDrawingTotal = totalOwnerDrawings;
  const purchaseTotal = purchaseExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const salaryPaymentsTotal = salaryPayments.reduce((sum, p) => {
    const netPaid = p.paidAmount !== undefined ? p.paidAmount : (p.customNetPay !== undefined ? p.customNetPay : p.basicSalary);
    return sum + (Number(netPaid) || 0);
  }, 0);
  const salaryTotal = salaryPaymentsTotal > 0 ? salaryPaymentsTotal : salaryExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const generalExpenseTotal = generalExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  // 4. Supplier Credit (Accounts Payable)
  const paymentsByVendor = {};
  supplierPayments.forEach(p => {
    const vId = String(p.vendor);
    paymentsByVendor[vId] = (paymentsByVendor[vId] || 0) + Number(p.amount || 0);
  });

  const creditsByVendor = {};
  supplierCredits.forEach(c => {
    const vId = String(c.vendor);
    creditsByVendor[vId] = (creditsByVendor[vId] || 0) + Number(c.amount || 0);
  });

  const vendorStats = {};
  vendors.forEach(v => {
    vendorStats[String(v._id)] = { count: 0, totalAmount: 0, creditPurchases: 0 };
  });

  jobs.forEach(job => {
    (job.purchasesAndExpenses || []).forEach(item => {
      const vName = (item.vendorName || '').toLowerCase().trim();
      if (!vName) return;
      vendors.forEach(v => {
        const matchName = v.name.toLowerCase().trim();
        if (vName.includes(matchName) || matchName.includes(vName)) {
          const stats = vendorStats[String(v._id)];
          if (stats) {
            const amt = Number(item.amount || 0);
            stats.count += 1;
            stats.totalAmount += amt;
            const isCredit = item.paymentMode === 'Credit/Pay Later' || item.isCreditPurchase || Boolean(item.creditSettlement?.isSettled);
            if (isCredit) {
              stats.creditPurchases += amt;
            }
          }
        }
      });
    });
  });

  let supplierCreditTotal = 0;
  const enrichedVendors = vendors.map(v => {
    const vId = String(v._id);
    const ob = Number(v.openingBalance || 0);
    const stats = vendorStats[vId] || { count: 0, totalAmount: 0, creditPurchases: 0 };
    const totalPaid = paymentsByVendor[vId] || 0;
    const directCredit = creditsByVendor[vId] || 0;
    const totalCreditPurchases = stats.creditPurchases + directCredit;
    const balance = (ob + totalCreditPurchases) - totalPaid;
    if (balance > 0) {
      supplierCreditTotal += balance;
    }
    return {
      ...v,
      creditBalance: balance,
      totalPaidAmount: totalPaid,
      creditPurchasesAmount: totalCreditPurchases
    };
  });

  // 5. Operating Outflows & Profits (Credit value minused from total expenses)
  const purchaseCreditTotal = purchaseExpenses
    .filter(isUnsettledPurchaseCredit)
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const directCreditTotal = supplierCredits.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const vendorOpeningCreditTotal = 0;
  const totalVendorCredit = directCreditTotal + purchaseCreditTotal;
  const totalPurchases = Math.max(0, purchaseTotal - totalVendorCredit);
  const totalWageCreditAll = (jobs || []).reduce((sum, j) => sum + (j.wageCredits || []).reduce((s, c) => s + (Number(c.amount) || 0), 0), 0);
  let employeeAdvanceGivenTotal = 0;
  let employeeAdvanceRecoveredTotal = 0;
  let directAdvanceRepaymentTotal = 0;
  (employeeAdvances || []).forEach(adv => {
    const amt = Number(adv.amount || 0);
    if (adv.type === 'ADVANCE_GIVEN') employeeAdvanceGivenTotal += amt;
    else if (adv.type === 'ADVANCE_RECOVERED') employeeAdvanceRecoveredTotal += amt;
    else if (adv.type === 'DIRECT_REPAYMENT') directAdvanceRepaymentTotal += amt;
  });
  const employeeAdvancePendingBalance = Math.max(0, Math.round((employeeAdvanceGivenTotal - employeeAdvanceRecoveredTotal - directAdvanceRepaymentTotal) * 100) / 100);
  const netSalaryTotal = Math.max(0, salaryTotal - totalWageCreditAll - directAdvanceRepaymentTotal);
  const totalOperatingOutflow = totalPurchases + generalExpenseTotal + netSalaryTotal;
  const effectiveTotalIncome = incomeOpeningBalance + totalIncome + totalCapital;
  const effectiveTotalOutflow = expenseOpeningBalance + totalOperatingOutflow;

  const operatingNetProfit = (totalIncome + totalCapital) - totalOperatingOutflow;
  const retainedSurplus = operatingNetProfit - totalOwnerDrawings;
  const closingBalance = effectiveTotalIncome - effectiveTotalOutflow - totalOwnerDrawings;
  const trueNetPosition = closingBalance - supplierCreditTotal;

  // 6. Ledger Cash vs Bank/UPI Split (tracks Cash inflows & outflows by payment mode)
  const isCashMode = (mode) => /^cash$/i.test(String(mode || '').trim());
  const getCashPaidIncomeAmt = (inc) => {
    if (Array.isArray(inc.payments) && inc.payments.length > 0) {
      const paymentSum = inc.payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      if (paymentSum > 0) {
        return inc.payments.reduce(
          (s, p) => (isCashMode(p.paymentMethod) ? s + (parseFloat(p.amount) || 0) : s),
          0
        );
      }
    }
    if (typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
      return isCashMode(inc.paymentMethod) ? inc.receiptAmount : 0;
    }
    if ((inc.status || '').toLowerCase() === 'paid') {
      return isCashMode(inc.paymentMethod) ? parseFloat(inc.totalAmount || inc.amount || 0) : 0;
    }
    return 0;
  };

  const cashPrimaryIncome = incomes.reduce((sum, i) => sum + getCashPaidIncomeAmt(i), 0);
  const cashAdditionalIncome = (additionalIncomes || []).reduce(
    (sum, ai) => (isCashMode(ai.paymentMode) ? sum + (Number(ai.amount) || 0) : sum),
    0
  );
  const cashCapital = capitals.reduce(
    (sum, cap) => (isCashMode(cap.paymentMethod) ? sum + (Number(cap.totalCapital || 0) || (Number(cap.amount || 0) + Number(cap.openingBalance || 0))) : sum),
    0
  );
  const cashAdvanceRepayment = (employeeAdvances || []).reduce(
    (sum, adv) => (adv.type === 'DIRECT_REPAYMENT' && isCashMode(adv.paymentMode) ? sum + (Number(adv.amount) || 0) : sum),
    0
  );

  const cashOwnerDrawings = drawingExpenses.reduce(
    (sum, e) => (isCashMode(e.paymentMode) ? sum + (Number(e.amount) || 0) : sum),
    0
  );
  const cashPurchases = purchaseExpenses
    .filter(e => !isUnsettledPurchaseCredit(e) && isCashMode(e.paymentMode))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const cashGeneralExpenses = generalExpenses
    .filter(e => isCashMode(e.paymentMode))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const cashSalaries = salaryPaymentsTotal > 0
    ? salaryPayments.reduce((sum, p) => {
        if (!isCashMode(p.paymentMode)) return sum;
        const netPaid = p.paidAmount !== undefined ? p.paidAmount : (p.customNetPay !== undefined ? p.customNetPay : p.basicSalary);
        return sum + (Number(netPaid) || 0);
      }, 0)
    : salaryExpenses
        .filter(e => isCashMode(e.paymentMode))
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const rawLedgerCash = Math.round(
    ((cashPrimaryIncome + cashAdditionalIncome + cashCapital + cashAdvanceRepayment) -
      (cashPurchases + cashGeneralExpenses + cashSalaries + cashOwnerDrawings)) * 100
  ) / 100;
  const rawLedgerBank = Math.round((retainedSurplus - rawLedgerCash) * 100) / 100;

  return {
    summary: {
      incomeOpeningBalance,
      expenseOpeningBalance,
      baseExpenseOpeningBalance,
      categoryOpeningBalance: categoryOpeningBalanceTotal,
      totalAdditionalIncome,
      primaryIncome,
      totalBilledIncome,
      totalIncome,
      totalCapital,
      purchaseTotal: totalPurchases,
      grossPurchaseTotal: purchaseTotal,
      purchaseCreditTotal,
      cashPurchaseTotal: totalPurchases,
      directCreditTotal,
      vendorOpeningCreditTotal,
      totalVendorCredit,
      generalExpenseTotal,
      ownerDrawingTotal,
      grossSalaryTotal: salaryTotal,
      wageCreditTotal: totalWageCreditAll,
      directAdvanceRepaymentTotal,
      employeeAdvanceGivenTotal,
      employeeAdvanceRecoveredTotal,
      employeeAdvancePendingBalance,
      salaryTotal: netSalaryTotal,
      totalOwnerDrawings,
      supplierCreditTotal,
      totalOperatingOutflow,
      operatingNetProfit,
      retainedSurplus,
      rawLedgerCash,
      rawLedgerBank,
      closingBalance,
      trueNetPosition,
      counts: {
        incomes: incomes.length,
        additionalIncomes: (additionalIncomes || []).length,
        expenses: expenses.length,
        capitals: capitals.length,
        salaries: salaryPayments.length,
        vendors: vendors.length,
        supplierCredits: supplierCredits.length
      }
    },
    data: expenses,
    incomes,
    additionalIncomes: additionalIncomes || [],
    capitals,
    salaryPayments,
    vendors: enrichedVendors,
    supplierCredits
  };
};

export const getTotalReport = async (req, res) => {
  try {
    const report = await computeTotalReportData();
    return res.status(200).json({
      success: true,
      ...report
    });
  } catch (error) {
    console.error('getTotalReport Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Approve or Reject a specific Salary Payment (MD / Admin action)
 * PUT /api/v1/accounts/salary-payments/:id/action
 */
export const approveOrRejectSalaryPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, rejectionReason } = req.body; // action: 'APPROVED' | 'REJECTED'
    const actorId = req.user?.id || req.user?._id;

    if (!['APPROVED', 'REJECTED'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Action must be APPROVED or REJECTED.' });
    }

    const salaryPayment = await SalaryPayment.findById(id);
    if (!salaryPayment) {
      return res.status(404).json({ success: false, message: 'Salary payment record not found.' });
    }

    let actorName = req.user?.name || req.user?.email || 'Executive';
    if (actorId) {
      const u = await User.findById(actorId).select('name');
      if (u) actorName = u.name;
    }

    salaryPayment.status = action;
    salaryPayment.actionBy = actorId || null;
    salaryPayment.actionByName = actorName;
    salaryPayment.actionAt = new Date();

    if (action === 'REJECTED') {
      salaryPayment.rejectionReason = rejectionReason ? rejectionReason.trim() : '';
    } else {
      salaryPayment.rejectionReason = '';
    }

    await salaryPayment.save();

    // Sync status change to synced expense record in expenses collection
    await Expense.updateMany(
      { $or: [{ salaryPaymentId: id }, { _id: salaryPayment.expenseId }] },
      {
        $set: {
          status: action,
          actionBy: actorId || null,
          actionByName: actorName,
          actionAt: new Date(),
          rejectionReason: action === 'REJECTED' ? (rejectionReason ? rejectionReason.trim() : '') : ''
        }
      }
    );

    return res.status(200).json({
      success: true,
      message: `Salary payment ${action.toLowerCase()} successfully.`,
      data: salaryPayment
    });
  } catch (error) {
    console.error('approveOrRejectSalaryPayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Bulk Approve all pending Salary Payments in one click (MD / Executive action)
 * PUT /api/v1/accounts/salary-payments/approve-all
 */
export const approveAllSalaryPayments = async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    let actorName = req.user?.name || req.user?.email || 'Executive';
    if (actorId) {
      const u = await User.findById(actorId).select('name');
      if (u) actorName = u.name;
    }

    const pendingSalaries = await SalaryPayment.find({ status: 'PENDING' });
    const pendingIds = pendingSalaries.map(s => s._id);

    const result = await SalaryPayment.updateMany(
      { _id: { $in: pendingIds } },
      {
        $set: {
          status: 'APPROVED',
          actionBy: actorId || null,
          actionByName: actorName,
          actionAt: new Date(),
          rejectionReason: ''
        }
      }
    );

    await Expense.updateMany(
      { salaryPaymentId: { $in: pendingIds } },
      {
        $set: {
          status: 'APPROVED',
          actionBy: actorId || null,
          actionByName: actorName,
          actionAt: new Date(),
          rejectionReason: ''
        }
      }
    );

    return res.status(200).json({
      success: true,
      message: `Approved ${result.modifiedCount || 0} pending salary payment(s) successfully.`,
      modifiedCount: result.modifiedCount || 0
    });
  } catch (error) {
    console.error('approveAllSalaryPayments Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * MD Approval / Rejection for Expense (> 1000 INR)
 * PUT /api/v1/accounts/expenses/:id/action
 */
export const approveOrRejectExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, rejectionReason } = req.body;

    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense record not found.' });
    }

    let actionByName = req.user?.name || req.user?.email || 'Managing Director';
    if (req.user?.id) {
      const u = await User.findById(req.user.id).select('name');
      if (u) actionByName = u.name;
    }

    if (action === 'APPROVED') {
      expense.status = 'APPROVED';
      expense.actionBy = req.user?.id || null;
      expense.actionByName = actionByName;
      expense.actionAt = new Date();
      expense.rejectionReason = '';
    } else if (action === 'REJECTED') {
      expense.status = 'REJECTED';
      expense.actionBy = req.user?.id || null;
      expense.actionByName = actionByName;
      expense.actionAt = new Date();
      expense.rejectionReason = rejectionReason ? rejectionReason.trim() : 'Rejected by MD';
    } else {
      return res.status(400).json({ success: false, message: 'Invalid action. Must be APPROVED or REJECTED.' });
    }

    await expense.save();

    return res.status(200).json({
      success: true,
      message: `Expense ${action.toLowerCase()} successfully.`,
      data: expense
    });
  } catch (error) {
    console.error('approveOrRejectExpense Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Send official Salary Payslip to employee via email
 * POST /api/v1/accounts/salary-payments/:id/send-email
 */
export const sendSalaryPayslipEmail = async (req, res) => {
  try {
    const { id } = req.params;
    const { email, brevoApiKey, senderEmail, senderName } = req.body;
    const headerApiKey = req.headers['x-brevo-api-key'] || req.headers['x-api-key'] || brevoApiKey;
    const headerSenderEmail = req.headers['x-sender-email'] || senderEmail;
    const headerSenderName = req.headers['x-sender-name'] || senderName;

    const payment = await SalaryPayment.findById(id).populate('employee', 'name email designation employeeId');
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Salary payment record not found.' });
    }

    let recipientEmail = (email && typeof email === 'string' && email.trim()) || payment.employee?.email;
    if (!recipientEmail && payment.employee) {
      try {
        const u = await User.findById(payment.employee).select('email');
        if (u?.email) recipientEmail = u.email;
      } catch (e) {}
    }
    if (!recipientEmail && payment.employeeName) {
      try {
        const uByName = await User.findOne({ name: new RegExp(`^${payment.employeeName.trim()}$`, 'i') }).select('email');
        if (uByName?.email) recipientEmail = uByName.email;
      } catch (e) {}
    }

    if (!recipientEmail) {
      return res.status(400).json({ success: false, message: 'Recipient email address is required. Please specify a recipient email address.' });
    }

    const empName = payment.employeeName || payment.employee?.name || 'Employee';
    const month = payment.month || 'Current Month';
    const netPay = (payment.paidAmount || 0).toLocaleString('en-IN');
    const empId = payment.kbEmployeeId || payment.employee?.employeeId || 'KB-EMP-001';
    const payDate = payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A';

    const basicSalary = (payment.basicSalary || payment.basic || 0).toLocaleString('en-IN');
    const hra = (payment.hra || 0).toLocaleString('en-IN');
    const medicalAllowance = (payment.medicalAllowance || 0).toLocaleString('en-IN');
    const specialAllowance = (payment.specialAllowance || 0).toLocaleString('en-IN');
    const transportAllowance = (payment.transportAllowance || 0).toLocaleString('en-IN');
    const otherAllowance = (payment.otherAllowance || 0).toLocaleString('en-IN');
    const integrityAward = (payment.integrityAward || 0).toLocaleString('en-IN');
    const bonus = (payment.bonus || 0).toLocaleString('en-IN');
    const totalEarnings = (payment.totalEarnings || payment.paidAmount || 0).toLocaleString('en-IN');

    const pf = (payment.pf || 0).toLocaleString('en-IN');
    const professionalTax = (payment.professionalTax || 0).toLocaleString('en-IN');
    const incomeTax = (payment.incomeTax || 0).toLocaleString('en-IN');
    const unpaidLeave = (payment.unpaidLeave || 0).toLocaleString('en-IN');
    const advanceSalary = (payment.advanceSalary || 0).toLocaleString('en-IN');
    const otherDeductions = (payment.otherDeductions || 0).toLocaleString('en-IN');
    const totalDeductions = (payment.totalDeductions || 0).toLocaleString('en-IN');

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
        <div style="background-color: #0D1E4A; color: #ffffff; padding: 24px; text-align: center; border-bottom: 3px solid #65B32E;">
          <h2 style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 1px;">KOD.BRAND</h2>
          <p style="margin: 4px 0 0 0; font-size: 12px; opacity: 0.9; color: #65B32E; font-weight: bold; text-transform: uppercase;">Official Salary Payslip Statement — ${month}</p>
        </div>

        <div style="padding: 24px; color: #334155;">
          <p style="font-size: 14px; margin-top: 0;">Dear <strong>${empName}</strong>,</p>
          <p style="font-size: 13px; color: #64748b; line-height: 1.5;">
            Your official salary payslip for <strong>${month}</strong> has been generated and issued. Please review your complete earnings and deductions summary below:
          </p>

          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 12px; border: 1px solid #cbd5e1;">
            <tr style="background-color: #0D1E4A; color: #ffffff;">
              <th colspan="2" style="padding: 8px 12px; text-align: left; font-size: 11px; text-transform: uppercase;">EMPLOYEE & PAY DETAILS</th>
            </tr>
            <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569; width: 40%;">Employee Name</td>
              <td style="padding: 8px 12px; font-weight: bold; color: #0f172a;">${empName}</td>
            </tr>
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569;">Employee ID</td>
              <td style="padding: 8px 12px; color: #0f172a;">${empId}</td>
            </tr>
            <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569;">Pay Period</td>
              <td style="padding: 8px 12px; color: #0f172a;">${payment.payPeriod || month}</td>
            </tr>
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569;">Disbursal Date</td>
              <td style="padding: 8px 12px; color: #0f172a;">${payDate}</td>
            </tr>
            <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569;">Working Days / Worked / Leave</td>
              <td style="padding: 8px 12px; color: #0f172a;">${payment.workingDays ?? 27} Days / ${payment.daysWorked ?? 27} Days / ${payment.daysInLeave ?? 0} Leave Days</td>
            </tr>
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px 12px; font-weight: bold; color: #475569;">Payment Mode</td>
              <td style="padding: 8px 12px; color: #0f172a;">${payment.paymentMode || 'Bank Transfer'}</td>
            </tr>
          </table>

          <div style="display: flex; gap: 12px; margin-top: 16px;">
            <div style="flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;">
              <div style="background-color: #0D1E4A; color: #ffffff; padding: 6px 10px; font-size: 11px; font-weight: bold; text-transform: uppercase;">EARNINGS</div>
              <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Basic Salary</td><td style="padding: 6px 10px; text-align: right; font-weight: bold;">₹${basicSalary}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">HRA</td><td style="padding: 6px 10px; text-align: right;">₹${hra}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Medical Allowance</td><td style="padding: 6px 10px; text-align: right;">₹${medicalAllowance}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Special Allowance</td><td style="padding: 6px 10px; text-align: right;">₹${specialAllowance}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Transport Allowance</td><td style="padding: 6px 10px; text-align: right;">₹${transportAllowance}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Other Allowance${payment.otherAllowanceRemark ? `<br/><span style="font-size: 10px; color: #b45309; font-weight: 600;">(${payment.otherAllowanceRemark})</span>` : ''}</td><td style="padding: 6px 10px; text-align: right;">₹${otherAllowance}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Integrity Award</td><td style="padding: 6px 10px; text-align: right;">₹${integrityAward}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Bonus</td><td style="padding: 6px 10px; text-align: right;">₹${bonus}</td></tr>
                <tr style="background-color: #FFF4E6; font-weight: bold; color: #0D1E4A;"><td style="padding: 8px 10px;">TOTAL EARNINGS</td><td style="padding: 8px 10px; text-align: right;">₹${totalEarnings}</td></tr>
              </table>
            </div>

            <div style="flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;">
              <div style="background-color: #0D1E4A; color: #ffffff; padding: 6px 10px; font-size: 11px; font-weight: bold; text-transform: uppercase;">DEDUCTIONS</div>
              <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Provident Fund (PF)</td><td style="padding: 6px 10px; text-align: right;">₹${pf}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Professional Tax</td><td style="padding: 6px 10px; text-align: right;">₹${professionalTax}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Income Tax</td><td style="padding: 6px 10px; text-align: right;">₹${incomeTax}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Unpaid Leave</td><td style="padding: 6px 10px; text-align: right;">₹${unpaidLeave}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Advance Salary</td><td style="padding: 6px 10px; text-align: right;">₹${advanceSalary}</td></tr>
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 6px 10px; color: #475569;">Other Deductions${payment.otherDeductionsRemark ? `<br/><span style="font-size: 10px; color: #be123c; font-weight: 600;">(${payment.otherDeductionsRemark})</span>` : ''}</td><td style="padding: 6px 10px; text-align: right;">₹${otherDeductions}</td></tr>
                <tr style="background-color: #FFF4E6; font-weight: bold; color: #0D1E4A;"><td style="padding: 8px 10px;">TOTAL DEDUCTIONS</td><td style="padding: 8px 10px; text-align: right;">₹${totalDeductions}</td></tr>
              </table>
            </div>
          </div>

          <div style="margin-top: 20px; background-color: #f8fafc; border: 2px solid #0D1E4A; border-radius: 8px; padding: 16px; text-align: center;">
            <span style="font-size: 11px; font-weight: bold; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">NET SALARY DISBURSED</span>
            <div style="font-size: 24px; font-weight: 900; color: #0D1E4A; margin-top: 4px;">₹${netPay}</div>
          </div>

          <p style="font-size: 11px; color: #94a3b8; text-align: center; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 16px;">
            This is an official computer-generated salary advice statement issued by KODBRAND SOLUTIONS HR & Payroll Department.
          </p>
        </div>
      </div>
    `;

    const emailResult = await sendEmail({
      to: recipientEmail,
      subject: `Official Salary Payslip Statement — ${month} | ${empName}`,
      htmlContent,
      senderName: headerSenderName || 'KODBRAND',
      senderEmail: headerSenderEmail || null,
      apiKeyOverride: headerApiKey || null
    });

    if (emailResult?.success === false) {
      return res.status(500).json({
        success: false,
        message: emailResult.error || emailResult.message || 'Failed to dispatch payslip email.'
      });
    }

    const isSimulated = emailResult?.simulated || emailResult?.provider === 'simulated';
    const responseMsg = isSimulated
      ? `[Simulated Mode] Email generated for ${recipientEmail}. (To deliver real inbox emails, set BREVO_API_KEY or SMTP credentials in backend .env)`
      : `Payslip email sent successfully to ${recipientEmail}!`;

    return res.status(200).json({
      success: true,
      simulated: isSimulated,
      message: responseMsg,
      data: emailResult
    });
  } catch (error) {
    console.error('sendSalaryPayslipEmail Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// INCOME CONTROLLERS
// ==========================================

export const getIncomes = async (req, res) => {
  try {
    const { department, paymentMethod, startDate, endDate, search, status, isInactive } = req.query;
    const query = {};

    if (status === 'Inactive' || isInactive === 'true' || isInactive === true) {
      query.$or = [{ status: 'Inactive' }, { isDeleted: true }];
    } else {
      query.status = { $ne: 'Inactive' };
      query.isDeleted = { $ne: true };
    }

    if (department && department !== 'all') {
      query.department = { $regex: new RegExp(`^${department.trim()}$`, 'i') };
    }

    if (paymentMethod && paymentMethod !== 'all') {
      query.paymentMethod = paymentMethod;
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59.999Z');
    }

    if (search && search.trim()) {
      const q = search.trim();
      const searchConditions = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { referenceNo: { $regex: q, $options: 'i' } },
        { department: { $regex: q, $options: 'i' } },
        { createdByName: { $regex: q, $options: 'i' } },
        { clientName: { $regex: q, $options: 'i' } },
        { subject: { $regex: q, $options: 'i' } }
      ];

      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          { $or: searchConditions }
        ];
        delete query.$or;
      } else {
        query.$or = searchConditions;
      }
    }

    const incomes = await Income.find(query).sort({ date: -1, createdAt: -1 }).populate('client');

    const totalIncome = incomes.reduce((sum, item) => sum + (item.amount || 0), 0);

    // Group by department
    const deptBreakdown = incomes.reduce((acc, item) => {
      const d = item.department || 'General';
      acc[d] = (acc[d] || 0) + (item.amount || 0);
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      summary: {
        totalIncome,
        totalEntries: incomes.length,
        departmentBreakdown: deptBreakdown
      },
      data: incomes
    });
  } catch (error) {
    console.error('getIncomes Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getIncomeById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income record ID.' });
    }

    const income = await Income.findById(id).populate('client');
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    return res.status(200).json({ success: true, data: income });
  } catch (error) {
    console.error('getIncomeById Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Financial Year helper: returns "26-27" for 2026/2027
const getFinancialYearStr = (dateInput = new Date()) => {
  const d = new Date(dateInput);
  const year = isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const month = isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth();
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
};

// Generate Invoice Number in F13/26-27/0001 format
const generateInvoiceNumber = async (dateInput = new Date()) => {
  const fyStr = getFinancialYearStr(dateInput);
  const prefix = `F13/${fyStr}/`;
  
  const regex = new RegExp(`^(?:F13|KB)\\/${fyStr}\\/(\\d+)$`, 'i');
  const matchingRecords = await Income.find({ referenceNo: { $regex: regex } }).select('referenceNo').lean();
  
  let maxSeq = 0;
  matchingRecords.forEach(r => {
    const match = r.referenceNo && r.referenceNo.match(regex);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });

  if (maxSeq === 0) {
    const totalCount = await Income.countDocuments({ status: { $ne: 'Proforma' } });
    maxSeq = totalCount;
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  
  while (await Income.findOne({ referenceNo: candidate })) {
    nextSeq++;
    candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }
  return candidate;
};

// Generate Receipt Voucher Number in F13/26-27/0001 format
const generateReceiptNumber = async (dateInput = new Date()) => {
  const fyStr = getFinancialYearStr(dateInput);
  const prefix = `F13/${fyStr}/`;

  const regex = new RegExp(`^(?:F13|KBR)\\/${fyStr}\\/(\\d+)$`, 'i');
  const matchingRecords = await Income.find({ receiptNo: { $regex: regex } }).select('receiptNo').lean();

  let maxSeq = 0;
  matchingRecords.forEach(r => {
    const match = r.receiptNo && r.receiptNo.match(regex);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });

  if (maxSeq === 0) {
    const rCount = await Income.countDocuments({ receiptNo: { $ne: '' } });
    maxSeq = rCount;
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;

  while (await Income.findOne({ receiptNo: candidate })) {
    nextSeq++;
    candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }
  return candidate;
};

// Generate Proforma Invoice Number in PRO/26-27/0001 format
const generateProformaNumber = async (dateInput = new Date()) => {
  const fyStr = getFinancialYearStr(dateInput);
  const prefix = `PRO/${fyStr}/`;

  const regex = new RegExp(`^PRO\\/${fyStr}\\/(\\d+)$`, 'i');
  const matchingRecords = await Income.find({ referenceNo: { $regex: regex } }).select('referenceNo').lean();

  let maxSeq = 0;
  matchingRecords.forEach(r => {
    const match = r.referenceNo && r.referenceNo.match(regex);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;

  while (await Income.findOne({ referenceNo: candidate })) {
    nextSeq++;
    candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }
  return candidate;
};

export const createIncome = async (req, res) => {
  try {
    const { 
      title, 
      amount, 
      department, 
      paymentMethod, 
      date, 
      referenceNo, 
      description,
      sourceType,
      client,
      clientName,
      taxOption,
      gstCategory,
      gstRate,
      gstAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalAmount,
      lineItems
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Income title/description is required.' });
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({ success: false, message: 'Valid non-negative income amount is required.' });
    }

    if (!department || !department.trim()) {
      return res.status(400).json({ success: false, message: 'Department is required.' });
    }

    const creatorId = req.user?.id || req.user?._id;
    const creatorName = req.user?.name || 'Accountant';

    let finalSourceType = sourceType;
    if (!finalSourceType) {
      if (client && mongoose.Types.ObjectId.isValid(String(client))) {
        finalSourceType = 'Client';
      } else if (department && department.trim() === 'Academy & LMS') {
        finalSourceType = 'Academy';
      } else {
        finalSourceType = 'General';
      }
    }

    const inputStatus = req.body.status || 'Pending';
    const isDirectReceipt = req.body.isDirectReceipt === true;

    let finalReferenceNo = referenceNo ? referenceNo.trim() : '';
    if (finalReferenceNo) {
      const existingRef = await Income.findOne({ referenceNo: finalReferenceNo });
      if (existingRef) {
        return res.status(400).json({
          success: false,
          message: `Invoice No. '${finalReferenceNo}' already exists (in active or inactive records). Invoice numbers cannot be repeated.`
        });
      }
    } else if (inputStatus === 'Proforma') {
      finalReferenceNo = await generateProformaNumber(date ? new Date(date) : new Date());
    } else if (isDirectReceipt) {
      finalReferenceNo = '';
    } else {
      finalReferenceNo = await generateInvoiceNumber(date ? new Date(date) : new Date());
    }

    let finalReceiptNo = req.body.receiptNo ? req.body.receiptNo.trim() : '';
    if (finalReceiptNo) {
      const existingRec = await Income.findOne({ receiptNo: finalReceiptNo });
      if (existingRec) {
        return res.status(400).json({
          success: false,
          message: `Receipt No. '${finalReceiptNo}' already exists (in active or inactive records). Receipt numbers cannot be repeated.`
        });
      }
    } else if (inputStatus === 'Paid' || inputStatus === 'Partially Paid' || parseFloat(req.body.receiptAmount || 0) > 0) {
      finalReceiptNo = await generateReceiptNumber(date ? new Date(date) : new Date());
    }

    const income = new Income({
      title: title.trim(),
      amount: parsedAmount,
      department: department.trim(),
      paymentMethod: paymentMethod || 'Bank Transfer',
      date: date ? new Date(date) : new Date(),
      referenceNo: finalReferenceNo,
      description: description ? description.trim() : '',
      sourceType: finalSourceType,
      client: client && mongoose.Types.ObjectId.isValid(String(client)) ? client : null,
      clientName: clientName ? clientName.trim() : '',
      taxOption: taxOption || 'No GST',
      gstCategory: gstCategory || 'NONE',
      gstRate: parseFloat(gstRate || 0),
      gstAmount: parseFloat(gstAmount || 0),
      cgstAmount: parseFloat(cgstAmount || 0),
      sgstAmount: parseFloat(sgstAmount || 0),
      igstAmount: parseFloat(igstAmount || 0),
      totalAmount: parseFloat(totalAmount || parsedAmount),
      status: inputStatus,
      isDirectReceipt: Boolean(req.body.isDirectReceipt),
      dueDate: req.body.dueDate ? new Date(req.body.dueDate) : new Date(Date.now() + 15*24*60*60*1000),
      orderNumber: req.body.orderNumber ? req.body.orderNumber.trim() : '',
      paymentTerms: req.body.paymentTerms || 'Due on Receipt',
      accountsReceivable: req.body.accountsReceivable || 'Accounts Receivable',
      salesperson: req.body.salesperson ? req.body.salesperson.trim() : '',
      subject: req.body.subject ? req.body.subject.trim() : '',
      discountRate: parseFloat(req.body.discountRate || 0),
      discountType: req.body.discountType || 'percent',
      discountAmount: parseFloat(req.body.discountAmount || 0),
      tdsAmount: parseFloat(req.body.tdsAmount || 0),
      tcsAmount: parseFloat(req.body.tcsAmount || 0),
      adjustment: parseFloat(req.body.adjustment || 0),
      receiptNo: finalReceiptNo,
      receiptDate: req.body.receiptDate ? new Date(req.body.receiptDate) : (finalReceiptNo ? new Date() : null),
      receiptAmount: (inputStatus === 'Paid' || inputStatus === 'Partially Paid') 
        ? parseFloat(req.body.receiptAmount !== undefined ? req.body.receiptAmount : (totalAmount || parsedAmount))
        : 0,
      payments: ((inputStatus === 'Paid' || inputStatus === 'Partially Paid') && parseFloat(req.body.receiptAmount !== undefined ? req.body.receiptAmount : (totalAmount || parsedAmount)) > 0) ? [{
        receiptNo: finalReceiptNo || 'REC',
        receiptDate: req.body.receiptDate ? new Date(req.body.receiptDate) : (date ? new Date(date) : new Date()),
        amount: parseFloat(req.body.receiptAmount !== undefined ? req.body.receiptAmount : (totalAmount || parsedAmount)),
        paymentMethod: paymentMethod || 'Bank Transfer',
        notes: req.body.notes ? req.body.notes.trim() : 'Initial Payment Settlement',
        createdAt: new Date()
      }] : [],
      lineItems: Array.isArray(req.body.lineItems) && req.body.lineItems.length > 0 
        ? req.body.lineItems.map(item => ({
            description: item.description || title.trim(),
            quantity: parseFloat(item.quantity || 1),
            unitPrice: parseFloat(item.unitPrice || 0),
            amount: parseFloat(item.amount || 0)
          }))
        : [{ description: title.trim(), quantity: 1, unitPrice: parsedAmount, amount: parsedAmount }],
      notes: req.body.notes ? req.body.notes.trim() : 'Thanks for your business.',
      terms: req.body.terms ? req.body.terms.trim() : 'Payment due within 15 days.',
      createdBy: creatorId,
      createdByName: creatorName
    });

    await income.save();

    const populatedDoc = await Income.findById(income._id).populate('client');

    return res.status(201).json({
      success: true,
      message: 'Income record saved successfully.',
      data: populatedDoc || income
    });
  } catch (error) {
    console.error('createIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateIncome = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    const { 
      title, 
      amount, 
      department, 
      paymentMethod, 
      date, 
      referenceNo, 
      description,
      sourceType,
      client,
      clientName,
      taxOption,
      gstRate,
      gstAmount,
      totalAmount
    } = req.body;

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    if (title !== undefined) income.title = title.trim();
    if (amount !== undefined) {
      const parsed = parseFloat(amount);
      if (!isNaN(parsed) && parsed >= 0) {
        income.amount = parsed;
        if (Array.isArray(income.lineItems) && income.lineItems.length > 0) {
          income.lineItems[0].unitPrice = parsed;
          income.lineItems[0].amount = parsed * (income.lineItems[0].quantity || 1);
        }
      }
    }
    if (department !== undefined) income.department = department.trim();
    if (paymentMethod !== undefined) income.paymentMethod = paymentMethod;
    if (date !== undefined) income.date = new Date(date);
    const wasProforma = income.status === 'Proforma';
    const isNowProforma = req.body.status === 'Proforma';

    if (referenceNo !== undefined) {
      const trimmedRef = referenceNo.trim();
      if (wasProforma && !isNowProforma && (trimmedRef.startsWith('PRO/') || !trimmedRef)) {
        const newInvoiceNo = await generateInvoiceNumber(date ? new Date(date) : (income.date || new Date()));
        if (!income.orderNumber && income.referenceNo) {
          income.orderNumber = `Proforma Ref: ${income.referenceNo}`;
        }
        income.referenceNo = newInvoiceNo;
      } else {
        if (trimmedRef && trimmedRef !== income.referenceNo) {
          const existingRef = await Income.findOne({ referenceNo: trimmedRef, _id: { $ne: id } });
          if (existingRef) {
            return res.status(400).json({
              success: false,
              message: `Invoice No. '${trimmedRef}' already exists (in active or inactive records). Invoice numbers cannot be repeated.`
            });
          }
        }
        income.referenceNo = trimmedRef;
      }
    } else if (wasProforma && !isNowProforma) {
      const newInvoiceNo = await generateInvoiceNumber(date ? new Date(date) : (income.date || new Date()));
      if (!income.orderNumber && income.referenceNo) {
        income.orderNumber = `Proforma Ref: ${income.referenceNo}`;
      }
      income.referenceNo = newInvoiceNo;
    }
    if (description !== undefined) income.description = description.trim();
    if (sourceType !== undefined) income.sourceType = sourceType;
    if (client !== undefined) income.client = client && mongoose.Types.ObjectId.isValid(String(client)) ? client : null;
    if (clientName !== undefined) income.clientName = clientName.trim();
    if (taxOption !== undefined) income.taxOption = taxOption;
    if (gstRate !== undefined) income.gstRate = parseFloat(gstRate || 0);
    if (gstAmount !== undefined) income.gstAmount = parseFloat(gstAmount || 0);
    if (totalAmount !== undefined) income.totalAmount = parseFloat(totalAmount || income.amount);
    
    if (req.body.status !== undefined) {
      income.status = req.body.status;
      if ((req.body.status === 'Paid' || req.body.status === 'Partially Paid') && !income.receiptNo) {
        income.receiptNo = await generateReceiptNumber(income.date || new Date());
        income.receiptDate = new Date();
      }
    }
    if (req.body.dueDate !== undefined) income.dueDate = new Date(req.body.dueDate);
    if (req.body.orderNumber !== undefined) income.orderNumber = req.body.orderNumber.trim();
    if (req.body.paymentTerms !== undefined) income.paymentTerms = req.body.paymentTerms;
    if (req.body.accountsReceivable !== undefined) income.accountsReceivable = req.body.accountsReceivable;
    if (req.body.salesperson !== undefined) income.salesperson = req.body.salesperson.trim();
    if (req.body.subject !== undefined) income.subject = req.body.subject.trim();
    if (req.body.discountRate !== undefined) income.discountRate = parseFloat(req.body.discountRate || 0);
    if (req.body.discountType !== undefined) income.discountType = req.body.discountType;
    if (req.body.discountAmount !== undefined) income.discountAmount = parseFloat(req.body.discountAmount || 0);
    if (req.body.tdsAmount !== undefined) income.tdsAmount = parseFloat(req.body.tdsAmount || 0);
    if (req.body.tcsAmount !== undefined) income.tcsAmount = parseFloat(req.body.tcsAmount || 0);
    if (req.body.adjustment !== undefined) income.adjustment = parseFloat(req.body.adjustment || 0);
    if (req.body.receiptNo !== undefined) income.receiptNo = req.body.receiptNo.trim();
    if (req.body.receiptDate !== undefined) income.receiptDate = new Date(req.body.receiptDate);
    
    if (!Array.isArray(income.payments)) {
      income.payments = [];
    }

    if (req.body.newPayment && typeof req.body.newPayment === 'object') {
      income.payments.push({
        receiptNo: req.body.newPayment.receiptNo || income.receiptNo || '',
        receiptDate: req.body.newPayment.receiptDate ? new Date(req.body.newPayment.receiptDate) : new Date(),
        amount: parseFloat(req.body.newPayment.amount || 0),
        paymentMethod: req.body.newPayment.paymentMethod || income.paymentMethod || 'Bank Transfer',
        notes: req.body.newPayment.notes || ''
      });
    } else if (req.body.receiptAmount !== undefined) {
      const parsedRec = parseFloat(req.body.receiptAmount);
      if (!isNaN(parsedRec) && parsedRec >= 0) {
        if (req.body.addSettlement === true) {
          income.payments.push({
            receiptNo: req.body.receiptNo || income.receiptNo || '',
            receiptDate: req.body.receiptDate ? new Date(req.body.receiptDate) : new Date(),
            amount: parsedRec,
            paymentMethod: req.body.paymentMethod || income.paymentMethod || 'Bank Transfer',
            notes: req.body.notes || ''
          });
        } else if (income.payments.length > 0) {
          const lastIdx = income.payments.length - 1;
          income.payments[lastIdx].amount = parsedRec;
          if (req.body.receiptNo) income.payments[lastIdx].receiptNo = req.body.receiptNo;
          if (req.body.receiptDate) income.payments[lastIdx].receiptDate = new Date(req.body.receiptDate);
          if (req.body.paymentMethod) income.payments[lastIdx].paymentMethod = req.body.paymentMethod;
          if (req.body.notes) income.payments[lastIdx].notes = req.body.notes;
        } else if (parsedRec > 0) {
          income.payments.push({
            receiptNo: req.body.receiptNo || income.receiptNo || '',
            receiptDate: req.body.receiptDate ? new Date(req.body.receiptDate) : new Date(),
            amount: parsedRec,
            paymentMethod: req.body.paymentMethod || income.paymentMethod || 'Bank Transfer',
            notes: req.body.notes || ''
          });
        }
      }
    }

    const finalTotAmt = parseFloat(req.body.totalAmount !== undefined ? req.body.totalAmount : (income.totalAmount || income.amount || 0));
    if (req.body.totalAmount !== undefined) income.totalAmount = finalTotAmt;
    if (req.body.amount !== undefined) income.amount = parseFloat(req.body.amount || finalTotAmt);

    // Dynamic Status calculated strictly from logged installment payments & balance due
    const totalCollectedLogs = Array.isArray(income.payments) && income.payments.length > 0
      ? income.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
      : parseFloat(req.body.receiptAmount !== undefined ? req.body.receiptAmount : (income.receiptAmount || 0));

    income.receiptAmount = totalCollectedLogs;
    const balanceDueLogs = Math.max(0, finalTotAmt - totalCollectedLogs);

    if (income.status === 'Proforma' || req.body.status === 'Proforma') {
      income.status = 'Proforma';
    } else if (req.body.status === 'Paid') {
      income.status = 'Paid';
      income.receiptAmount = finalTotAmt;
      if (!income.receiptNo) {
        income.receiptNo = await generateReceiptNumber(income.date || new Date());
      }
      if (!income.payments || income.payments.length === 0) {
        income.payments = [{
          receiptNo: income.receiptNo,
          receiptDate: income.receiptDate || new Date(),
          amount: finalTotAmt,
          paymentMethod: income.paymentMethod || 'Bank Transfer',
          notes: 'Marked as Paid in full'
        }];
      }
    } else if (req.body.status === 'Pending') {
      income.status = 'Pending';
      income.receiptAmount = 0;
      income.payments = [];
    } else if (totalCollectedLogs <= 0) {
      income.status = 'Pending';
    } else if (balanceDueLogs <= 0.01 || totalCollectedLogs >= (finalTotAmt - 0.01)) {
      income.status = 'Paid';
    } else {
      income.status = 'Pending';
    }
    if (Array.isArray(req.body.lineItems) && req.body.lineItems.length > 0) {
      income.lineItems = req.body.lineItems.map(item => ({
        description: item.description || income.title || '',
        quantity: parseFloat(item.quantity || 1),
        unitPrice: parseFloat(item.unitPrice || 0),
        amount: parseFloat(item.amount || 0)
      }));
    }
    if (req.body.notes !== undefined) income.notes = req.body.notes.trim();
    if (req.body.terms !== undefined) income.terms = req.body.terms.trim();

    await income.save();

    const populatedIncome = await Income.findById(income._id).populate('client');

    return res.status(200).json({
      success: true,
      message: 'Income record updated successfully.',
      data: populatedIncome || income
    });
  } catch (error) {
    console.error('updateIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteIncome = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    income.status = 'Inactive';
    income.isDeleted = true;
    income.deletedAt = new Date();
    await income.save();

    return res.status(200).json({
      success: true,
      message: 'Invoice moved to Inactive tab successfully.'
    });
  } catch (error) {
    console.error('deleteIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const restoreIncome = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    const recPaid = parseFloat(income.receiptAmount || 0);
    const targetStatus = (recPaid > 0 && recPaid >= (income.totalAmount || income.amount || 0))
      ? 'Paid'
      : 'Pending';

    income.status = targetStatus;
    income.isDeleted = false;
    income.deletedAt = null;
    await income.save();

    return res.status(200).json({
      success: true,
      message: 'Invoice restored successfully to active list.'
    });
  } catch (error) {
    console.error('restoreIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const convertProformaToInvoice = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income/proforma ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Proforma record not found.' });
    }

    if (income.status !== 'Proforma') {
      return res.status(400).json({ success: false, message: 'This record is not a Proforma invoice or has already been converted.' });
    }

    // Generate official Tax Invoice Number
    const newInvoiceNo = await generateInvoiceNumber(new Date());

    // Save legacy proforma reference number into orderNumber if orderNumber is empty
    if (!income.orderNumber && income.referenceNo) {
      income.orderNumber = `Proforma Ref: ${income.referenceNo}`;
    }

    income.referenceNo = newInvoiceNo;
    income.status = 'Pending';
    income.date = new Date();

    await income.save();

    const populatedDoc = await Income.findById(income._id).populate('client');

    return res.status(200).json({
      success: true,
      message: `Proforma Invoice converted to Tax Invoice ${newInvoiceNo} successfully!`,
      data: populatedDoc || income
    });
  } catch (error) {
    console.error('convertProformaToInvoice Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const permanentDeleteIncome = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    await Income.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Income record permanently deleted.'
    });
  } catch (error) {
    console.error('permanentDeleteIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const recordPaymentSettlement = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, paymentMethod, receiptNo, receiptDate, notes } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income record ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    const parsedAmount = parseFloat(amount || 0);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Please enter a valid settlement amount.' });
    }

    if (!Array.isArray(income.payments)) {
      income.payments = [];
    }

    let finalRecNo = receiptNo && receiptNo.trim() ? receiptNo.trim() : income.receiptNo;
    if (!finalRecNo) {
      finalRecNo = await generateReceiptNumber(receiptDate ? new Date(receiptDate) : new Date());
    }

    const newPaymentEntry = {
      receiptNo: finalRecNo,
      receiptDate: receiptDate ? new Date(receiptDate) : new Date(),
      amount: parsedAmount,
      paymentMethod: paymentMethod || income.paymentMethod || 'Bank Transfer',
      notes: notes ? notes.trim() : 'Payment settlement logged',
      createdAt: new Date()
    };

    income.payments.push(newPaymentEntry);
    income.receiptNo = finalRecNo;
    income.receiptDate = newPaymentEntry.receiptDate;

    const totalCollected = income.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    income.receiptAmount = totalCollected;

    const totalBilled = income.totalAmount || income.amount || 0;
    const balanceDue = Math.max(0, totalBilled - totalCollected);

    if (income.status === 'Proforma') {
      income.status = 'Proforma';
    } else if (totalCollected <= 0) {
      income.status = 'Pending';
    } else if (balanceDue <= 0.01 || totalCollected >= (totalBilled - 0.01)) {
      income.status = 'Paid';
    } else {
      income.status = 'Pending';
    }

    await income.save();

    const populatedDoc = await Income.findById(income._id).populate('client');

    return res.status(200).json({
      success: true,
      message: 'Payment settlement logged successfully.',
      data: populatedDoc || income
    });
  } catch (error) {
    console.error('recordPaymentSettlement Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/v1/accounts/income/:id/payments/:paymentId
 * Update an individual payment settlement log entry
 */
export const updatePaymentSettlement = async (req, res) => {
  try {
    const { id, paymentId } = req.params;
    const { amount, paymentMethod, receiptNo, receiptDate, notes } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income record ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    if (!Array.isArray(income.payments)) {
      income.payments = [];
    }

    const targetPayment = income.payments.id ? income.payments.id(paymentId) : income.payments.find(p => String(p._id) === String(paymentId));
    if (!targetPayment) {
      return res.status(404).json({ success: false, message: 'Payment settlement log entry not found.' });
    }

    if (amount !== undefined) {
      const parsedAmount = parseFloat(amount || 0);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Please enter a valid settlement amount.' });
      }
      targetPayment.amount = parsedAmount;
    }

    if (paymentMethod !== undefined) targetPayment.paymentMethod = paymentMethod;
    if (receiptNo !== undefined) targetPayment.receiptNo = receiptNo;
    if (receiptDate !== undefined) targetPayment.receiptDate = new Date(receiptDate);
    if (notes !== undefined) targetPayment.notes = notes;

    // Recalculate status and total collected
    const totalCollected = income.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    income.receiptAmount = totalCollected;

    const totalBilled = income.totalAmount || income.amount || 0;
    const balanceDue = Math.max(0, totalBilled - totalCollected);

    if (income.status === 'Proforma') {
      income.status = 'Proforma';
    } else if (totalCollected <= 0) {
      income.status = 'Pending';
    } else if (balanceDue <= 0.01 || totalCollected >= (totalBilled - 0.01)) {
      income.status = 'Paid';
    } else {
      income.status = 'Pending';
    }

    await income.save();
    const populatedDoc = await Income.findById(income._id).populate('client');

    return res.status(200).json({
      success: true,
      message: 'Payment settlement log entry updated successfully.',
      data: populatedDoc || income
    });
  } catch (error) {
    console.error('updatePaymentSettlement Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/v1/accounts/income/:id/payments/:paymentId
 * Delete an individual payment settlement log entry
 */
export const deletePaymentSettlement = async (req, res) => {
  try {
    const { id, paymentId } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income record ID.' });
    }

    const income = await Income.findById(id);
    if (!income) {
      return res.status(404).json({ success: false, message: 'Income record not found.' });
    }

    if (!Array.isArray(income.payments)) {
      income.payments = [];
    }

    const initialLength = income.payments.length;
    income.payments = income.payments.filter(p => String(p._id) !== String(paymentId));

    if (income.payments.length === initialLength) {
      return res.status(404).json({ success: false, message: 'Payment settlement log entry not found.' });
    }

    // Recalculate status and total collected
    const totalCollected = income.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    income.receiptAmount = totalCollected;

    const totalBilled = income.totalAmount || income.amount || 0;
    const balanceDue = Math.max(0, totalBilled - totalCollected);

    if (income.status === 'Proforma') {
      income.status = 'Proforma';
    } else if (totalCollected <= 0) {
      income.status = 'Pending';
    } else if (balanceDue <= 0.01 || totalCollected >= (totalBilled - 0.01)) {
      income.status = 'Paid';
    } else {
      income.status = 'Pending';
    }

    await income.save();
    const populatedDoc = await Income.findById(income._id).populate('client');

    return res.status(200).json({
      success: true,
      message: 'Payment settlement log entry deleted successfully.',
      data: populatedDoc || income
    });
  } catch (error) {
    console.error('deletePaymentSettlement Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ── Capital Accounts Controllers ──

export const getCapitals = async (req, res) => {
  try {
    const capitals = await Capital.find().sort({ createdAt: -1 });
    return res.status(200).json({ success: true, data: capitals });
  } catch (error) {
    console.error('getCapitals Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createCapital = async (req, res) => {
  try {
    const { voucherNo, investorName, innerInvestors, subInvestors, amount, openingBalance, date, paymentMethod, referenceNo, status, remarks } = req.body;
    
    let nextVoucherNo = voucherNo;
    if (!nextVoucherNo) {
      nextVoucherNo = `CAP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const newCapital = await Capital.create({
      voucherNo: nextVoucherNo,
      investorName,
      innerInvestors: innerInvestors || '',
      subInvestors: Array.isArray(subInvestors) ? subInvestors : [],
      amount: Number(amount || 0),
      openingBalance: Number(openingBalance || 0),
      date: date || new Date().toISOString().split('T')[0],
      paymentMethod: paymentMethod || 'Bank Transfer',
      referenceNo: referenceNo || '',
      status: status || 'Verified',
      remarks: remarks || '',
      paymentLogs: []
    });

    return res.status(201).json({ success: true, data: newCapital });
  } catch (error) {
    console.error('createCapital Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateCapital = async (req, res) => {
  try {
    const { id } = req.params;
    const updated = await Capital.findByIdAndUpdate(id, req.body, { new: true });
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Capital record not found' });
    }
    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error('updateCapital Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteCapital = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Capital.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Capital record not found' });
    }
    return res.status(200).json({ success: true, message: 'Capital record deleted' });
  } catch (error) {
    console.error('deleteCapital Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const addCapitalTopUp = async (req, res) => {
  try {
    const { id } = req.params;
    const { additionalAmount, date, paymentMethod, referenceNo, remarks, subInvestors } = req.body;
    
    const record = await Capital.findById(id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Capital record not found' });
    }

    const addAmt = Number(additionalAmount || 0);
    record.amount = (record.amount || 0) + addAmt;
    
    if (Array.isArray(subInvestors) && subInvestors.length > 0) {
      record.subInvestors = subInvestors;
    }

    const newLog = {
      id: `log_${Date.now()}`,
      date: date || new Date().toISOString().split('T')[0],
      type: 'Capital Addition',
      amount: addAmt,
      paymentMethod: paymentMethod || 'Bank Transfer',
      referenceNo: referenceNo || '',
      remarks: remarks || 'Top-Up Capital'
    };

    record.paymentLogs.push(newLog);
    await record.save();

    return res.status(200).json({ success: true, data: record });
  } catch (error) {
    console.error('addCapitalTopUp Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// ── Operation Accounts Controllers ──
// ==========================================

export const getOperations = async (req, res) => {
  try {
    const { search, startDate, endDate } = req.query;
    const query = {};

    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { particulars: searchRegex },
        { givenBy: searchRegex },
        { givenTo: searchRegex },
        { remarks: searchRegex }
      ];
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59.999Z');
    }

    const operations = await OperationAccount.find(query)
      .sort({ date: -1, createdAt: -1 });

    return res.status(200).json({ success: true, data: operations });
  } catch (error) {
    console.error('getOperations Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createOperation = async (req, res) => {
  try {
    const { particulars, givenBy, givenTo, amount, date, remarks } = req.body;

    if (!particulars || !givenBy || !givenTo || amount === undefined || amount === null) {
      return res.status(400).json({
        success: false,
        message: 'Particulars, Who gave (givenBy), To whom (givenTo), and Amount are required.'
      });
    }

    const newOperation = new OperationAccount({
      particulars,
      givenBy,
      givenTo,
      amount: Number(amount),
      date: date ? new Date(date) : new Date(),
      remarks: remarks || '',
      createdBy: req.user?._id || null
    });

    await newOperation.save();

    return res.status(201).json({
      success: true,
      message: 'Operation entry created successfully',
      data: newOperation
    });
  } catch (error) {
    console.error('createOperation Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateOperation = async (req, res) => {
  try {
    const { id } = req.params;
    const { particulars, givenBy, givenTo, amount, date, remarks } = req.body;

    const operation = await OperationAccount.findById(id);
    if (!operation) {
      return res.status(404).json({ success: false, message: 'Operation entry not found' });
    }

    if (particulars !== undefined) operation.particulars = particulars;
    if (givenBy !== undefined) operation.givenBy = givenBy;
    if (givenTo !== undefined) operation.givenTo = givenTo;
    if (amount !== undefined) operation.amount = Number(amount);
    if (date !== undefined) operation.date = new Date(date);
    if (remarks !== undefined) operation.remarks = remarks;

    await operation.save();

    return res.status(200).json({
      success: true,
      message: 'Operation entry updated successfully',
      data: operation
    });
  } catch (error) {
    console.error('updateOperation Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteOperation = async (req, res) => {
  try {
    const { id } = req.params;
    const operation = await OperationAccount.findByIdAndDelete(id);

    if (!operation) {
      return res.status(404).json({ success: false, message: 'Operation entry not found' });
    }

    return res.status(200).json({
      success: true,
      message: 'Operation entry deleted successfully'
    });
  } catch (error) {
    console.error('deleteOperation Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// PUBLIC PDF UPLOAD & SERVING CONTROLLERS (FOR WHATSAPP LINK SHARING)
// ==========================================

const PUBLIC_PDF_DIR = path.resolve(process.cwd(), 'uploads', 'public_pdfs');

export const uploadPublicPdf = async (req, res) => {
  try {
    if (!fs.existsSync(PUBLIC_PDF_DIR)) {
      fs.mkdirSync(PUBLIC_PDF_DIR, { recursive: true });
    }

    let pdfBuffer = null;

    if (req.file) {
      if (req.file.buffer) {
        pdfBuffer = req.file.buffer;
      } else if (req.file.path && fs.existsSync(req.file.path)) {
        pdfBuffer = fs.readFileSync(req.file.path);
      }
    } else if (req.body.pdfBase64) {
      const cleanBase64 = String(req.body.pdfBase64).replace(/^data:application\/pdf;base64,/, '').trim();
      pdfBuffer = Buffer.from(cleanBase64, 'base64');
    }

    if (!pdfBuffer || pdfBuffer.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid PDF data or file provided.' });
    }

    // Cryptographically secure random token (32-character hex)
    const token = `pdf_${crypto.randomBytes(16).toString('hex')}`;
    const filePath = path.join(PUBLIC_PDF_DIR, `${token}.pdf`);
    const metaPath = path.join(PUBLIC_PDF_DIR, `${token}.json`);

    const docTitle = req.body.docTitle || req.body.title || req.body.filename || 'Invoice PDF';
    const referenceNo = req.body.referenceNo || '';
    const amount = req.body.amount || '';
    const filename = req.body.filename || 'Document.pdf';

    fs.writeFileSync(filePath, pdfBuffer);
    fs.writeFileSync(metaPath, JSON.stringify({
      docTitle,
      referenceNo,
      amount,
      filename,
      createdAt: new Date().toISOString()
    }, null, 2));

    const relativeUrl = `/api/v1/public/pdf/${token}`;
    const host = req.get('host') || 'localhost:5000';
    const protocol = req.protocol || 'http';
    const fullUrl = `${protocol}://${host}${relativeUrl}`;

    return res.status(200).json({
      success: true,
      token,
      pdfUrl: relativeUrl,
      fullUrl,
      message: 'PDF uploaded successfully for WhatsApp sharing.'
    });
  } catch (error) {
    console.error('uploadPublicPdf Error:', error);
    return res.status(500).json({ success: false, message: 'Unable to prepare the invoice PDF. Please try again.' });
  }
};

export const servePublicPdf = async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || !/^[a-zA-Z0-9_-]+$/.test(token)) {
      return res.status(400).json({ success: false, message: 'Invalid PDF token.' });
    }

    const filePath = path.join(PUBLIC_PDF_DIR, `${token}.pdf`);
    const metaPath = path.join(PUBLIC_PDF_DIR, `${token}.json`);

    if (!fs.existsSync(filePath)) {
      return res.status(404).send('Invoice / Receipt PDF not found or link expired.');
    }

    // Serve raw PDF if explicitly requested or if route ends in /raw or query ?raw=true
    const isRaw = req.path.endsWith('/raw') || req.query.raw === 'true';

    if (isRaw) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="Document.pdf"');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const stream = fs.createReadStream(filePath);
      return stream.pipe(res);
    }

    // Otherwise serve HTML Page with Open Graph Meta Tags for WhatsApp Rich Link Preview Card
    let meta = { docTitle: 'Invoice / Receipt PDF', filename: 'Document.pdf' };
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      } catch (e) {}
    }

    const host = req.get('host') || 'localhost:5000';
    const protocol = req.protocol || 'http';
    const currentFullUrl = `${protocol}://${host}${req.originalUrl}`;
    const rawPdfUrl = `/api/v1/public/pdf/${token}/raw`;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>📄 ${meta.docTitle} — Kod Brand</title>
  <meta property="og:title" content="📄 ${meta.docTitle} — Kod Brand" />
  <meta property="og:description" content="Official Billing Document. Tap to view or download PDF." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${currentFullUrl}" />
  <meta property="og:site_name" content="Kod Brand CRM" />
  <style>
    * { box-sizing: border-box; }
    body, html { margin: 0; padding: 0; height: 100%; width: 100%; overflow: hidden; background: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .toolbar { height: 52px; background: #1e293b; border-bottom: 1px solid #334155; color: white; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; }
    .toolbar-title { font-size: 14px; font-weight: 700; color: #f8fafc; display: flex; align-items: center; gap: 8px; }
    .download-btn { background: #10b981; color: white; text-decoration: none; padding: 7px 14px; border-radius: 8px; font-size: 12px; font-weight: 700; transition: all 0.2s; display: inline-flex; align-items: center; gap: 6px; }
    .download-btn:hover { background: #059669; }
    .pdf-container { width: 100%; height: calc(100% - 52px); background: #334155; }
    iframe, object, embed { width: 100%; height: 100%; border: none; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-title">
      <span>📄</span>
      <span>${meta.docTitle}</span>
    </div>
    <a href="${rawPdfUrl}" download="${meta.filename || 'Document.pdf'}" class="download-btn">
      <span>⬇️</span> Download PDF
    </a>
  </div>
  <div class="pdf-container">
    <object data="${rawPdfUrl}" type="application/pdf" width="100%" height="100%">
      <embed src="${rawPdfUrl}" type="application/pdf" />
    </object>
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(htmlContent);
  } catch (error) {
    console.error('servePublicPdf Error:', error);
    return res.status(500).send('Error serving PDF document.');
  }
};

// ==========================================
// VENDOR CONTROLLERS
// ==========================================

export const getVendors = async (req, res) => {
  try {
    const vendors = await Vendor.find({ isActive: true }).sort({ name: 1 }).lean();

    // 1. Summary from FabricationJob
    const jobs = await FabricationJob.find(
      { 'purchasesAndExpenses.0': { $exists: true } },
      { purchasesAndExpenses: 1 }
    ).lean();

    // 2. Summary from SupplierPayment
    const payments = await SupplierPayment.find({}).lean();
    const paymentsByVendor = {};
    payments.forEach(p => {
      const vId = String(p.vendor);
      paymentsByVendor[vId] = (paymentsByVendor[vId] || 0) + Number(p.amount || 0);
    });

    // 3. Summary from SupplierCredit (Direct Credits Added)
    const credits = await SupplierCredit.find({}).lean();
    const creditsByVendor = {};
    const creditsCountByVendor = {};
    credits.forEach(c => {
      const vId = String(c.vendor);
      creditsByVendor[vId] = (creditsByVendor[vId] || 0) + Number(c.amount || 0);
      creditsCountByVendor[vId] = (creditsCountByVendor[vId] || 0) + 1;
    });

    const vendorStats = {};
    vendors.forEach(v => {
      vendorStats[String(v._id)] = {
        count: 0,
        totalAmount: 0,
        creditPurchases: 0,
        workspacePendingDue: 0,
        totalSettledInJobs: 0
      };
    });

    jobs.forEach(job => {
      (job.purchasesAndExpenses || []).forEach(item => {
        const vName = (item.vendorName || '').toLowerCase().trim();
        if (!vName) return;
        vendors.forEach(v => {
          const matchName = v.name.toLowerCase().trim();
          if (vName.includes(matchName) || matchName.includes(vName)) {
            const stats = vendorStats[String(v._id)];
            if (stats) {
              const amt = Number(item.amount || 0);
              stats.count += 1;
              stats.totalAmount += amt;
              const isCredit = item.paymentMode === 'Credit/Pay Later' || item.isCreditPurchase || Boolean(item.creditSettlement && (item.creditSettlement.isSettled || item.creditSettlement.settledAmount > 0));
              if (isCredit) {
                stats.creditPurchases += amt;
                const paid = (item.payments && item.payments.length > 0)
                  ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
                  : (item.creditSettlement?.isSettled ? Number(item.creditSettlement.settledAmount || amt) : (item.paymentMode !== 'Credit/Pay Later' ? amt : 0));
                const due = Math.max(0, Math.round((amt - paid) * 100) / 100);
                stats.workspacePendingDue += due;
                stats.totalSettledInJobs += paid;
              }
            }
          }
        });
      });
    });

    const enrichedVendors = vendors.map(v => {
      const vId = String(v._id);
      const ob = Number(v.openingBalance || 0);
      const limit = Number(v.creditLimit || 0);
      const terms = Number(v.paymentTermsDays || 30);
      const stats = vendorStats[vId] || { count: 0, totalAmount: 0, creditPurchases: 0, workspacePendingDue: 0, totalSettledInJobs: 0 };
      const recordedSupplierPayments = paymentsByVendor[vId] || 0;
      const directCredit = creditsByVendor[vId] || 0;
      const directCount = creditsCountByVendor[vId] || 0;

      // Standalone direct credits pending due
      const directCreditsDue = credits.filter(c => String(c.vendor) === vId && !c.isSettled).reduce((s, c) => s + Number(c.amount || 0), 0);

      const totalCreditPurchases = stats.creditPurchases + directCredit;
      const balance = Math.round((ob + directCreditsDue + stats.workspacePendingDue) * 100) / 100;
      const totalPaid = Math.max(recordedSupplierPayments, (totalCreditPurchases - (directCreditsDue + stats.workspacePendingDue)));

      let status = 'SETTLED';
      if (balance > 0) {
        status = limit > 0 && balance > limit ? 'LIMIT_EXCEEDED' : 'DUE';
      } else if (balance < 0) {
        status = 'ADVANCE';
      }

      return {
        ...v,
        openingBalance: ob,
        creditLimit: limit,
        paymentTermsDays: terms,
        purchaseCount: stats.count + directCount,
        totalPurchasesAmount: stats.totalAmount + directCredit,
        creditPurchasesAmount: totalCreditPurchases,
        totalPaidAmount: totalPaid,
        creditBalance: balance,
        creditStatus: status
      };
    });

    return res.status(200).json({
      success: true,
      data: enrichedVendors
    });
  } catch (error) {
    console.error('getVendors Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createVendor = async (req, res) => {
  try {
    const { name, phone, email, gstin, address, notes, openingBalance, creditLimit, paymentTermsDays } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Vendor name is required.' });
    }

    const cleanName = name.trim();
    const escapedName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let existing = await Vendor.findOne({
      name: { $regex: new RegExp(`^${escapedName}$`, 'i') },
      isActive: true
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Vendor with this name already exists.' });
    }

    const newVendor = await Vendor.create({
      name: cleanName,
      phone: phone ? phone.trim() : '',
      email: email ? email.trim() : '',
      gstin: gstin ? gstin.trim() : '',
      address: address ? address.trim() : '',
      notes: notes ? notes.trim() : '',
      openingBalance: Number(openingBalance || 0),
      creditLimit: Number(creditLimit || 0),
      paymentTermsDays: Number(paymentTermsDays || 30),
      createdBy: req.user?._id || null
    });

    return res.status(201).json({
      success: true,
      message: 'Vendor created successfully.',
      data: newVendor
    });
  } catch (error) {
    console.error('createVendor Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateVendor = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, email, gstin, address, notes, openingBalance, creditLimit, paymentTermsDays } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Vendor name is required.' });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found.' });
    }

    vendor.name = name.trim();
    if (phone !== undefined) vendor.phone = phone.trim();
    if (email !== undefined) vendor.email = email.trim();
    if (gstin !== undefined) vendor.gstin = gstin.trim();
    if (address !== undefined) vendor.address = address.trim();
    if (notes !== undefined) vendor.notes = notes.trim();
    if (openingBalance !== undefined) vendor.openingBalance = Number(openingBalance || 0);
    if (creditLimit !== undefined) vendor.creditLimit = Number(creditLimit || 0);
    if (paymentTermsDays !== undefined) vendor.paymentTermsDays = Number(paymentTermsDays || 30);

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: 'Vendor updated successfully.',
      data: vendor
    });
  } catch (error) {
    console.error('updateVendor Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteVendor = async (req, res) => {
  try {
    const { id } = req.params;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found.' });
    }

    await Vendor.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Vendor deleted successfully.'
    });
  } catch (error) {
    console.error('deleteVendor Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getVendorPurchases = async (req, res) => {
  try {
    const { id } = req.params;
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Supplier not found.' });
    }

    const escapedName = vendor.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedName, 'i');

    // 1. Fetch from FabricationJob collection
    const jobs = await FabricationJob.find(
      { 'purchasesAndExpenses.vendorName': regex },
      { jobId: 1, clientName: 1, siteAddress: 1, purchasesAndExpenses: 1 }
    ).lean();

    const purchases = [];
    const seenExpenseIds = new Set();

    jobs.forEach(job => {
      (job.purchasesAndExpenses || []).forEach(item => {
        if (regex.test(item.vendorName || '')) {
          if (item._id) seenExpenseIds.add(String(item._id));
          purchases.push({
            _id: item._id,
            source: 'Fabrication',
            jobId: job.jobId,
            clientName: job.clientName || 'Direct Client',
            date: item.date || item.createdAt || new Date(),
            type: item.type || 'Purchase',
            category: item.category || 'Raw Material',
            itemDescription: item.itemDescription || '',
            billNumber: item.billNumber || '',
            quantity: Number(item.quantity || 0),
            unit: item.unit || '—',
            rate: Number(item.rate || 0),
            amount: Number(item.amount || 0),
            paymentMode: item.paymentMode || 'Cash',
            receiptUrl: item.receiptUrl || '',
            notes: item.notes || '',
            vendorName: item.vendorName || vendor.name
          });
        }
      });
    });

    // 2. Fetch standalone from Expense collection (General Expenses, Accounts purchases, etc.)
    const standaloneExpenses = await Expense.find({
      paidTo: regex,
      $or: [
        { 'syncSource.fabricationItemId': null },
        { 'syncSource.fabricationItemId': { $exists: false } },
        { 'syncSource.module': { $ne: 'Fabrication' } }
      ]
    }).lean();

    standaloneExpenses.forEach(exp => {
      if (exp.syncSource?.fabricationItemId && seenExpenseIds.has(String(exp.syncSource.fabricationItemId))) {
        return;
      }
      purchases.push({
        _id: exp._id,
        source: exp.syncSource?.module || 'Accounts',
        jobId: exp.syncSource?.fabricationJobId || null,
        clientName: '',
        date: exp.date || exp.createdAt || new Date(),
        type: exp.type || (exp.isPurchase ? 'Purchase' : 'Expense'),
        category: exp.categoryName || 'General Purchase',
        itemDescription: exp.description || '',
        billNumber: '',
        quantity: 1,
        unit: 'Nos',
        rate: Number(exp.amount || 0),
        amount: Number(exp.amount || 0),
        paymentMode: exp.paymentMode || 'Cash',
        receiptUrl: exp.attachment || '',
        notes: exp.description || '',
        vendorName: exp.paidTo || vendor.name
      });
    });

        // 3. Fetch direct credit bills recorded for this supplier
    const directCredits = await SupplierCredit.find({ vendor: vendor._id }).lean();
    directCredits.forEach(c => {
      purchases.push({
        _id: c._id,
        source: 'Direct Credit',
        jobId: null,
        clientName: '',
        date: c.date || c.createdAt || new Date(),
        type: 'Purchase',
        category: c.category || 'Raw Material',
        itemDescription: c.itemDescription || 'Credit Bill / Purchase',
        billNumber: c.billNumber || '',
        quantity: 1,
        unit: 'Nos',
        rate: Number(c.amount || 0),
        amount: Number(c.amount || 0),
        paymentMode: 'Credit/Pay Later',
        receiptUrl: '',
        notes: c.notes || '',
        vendorName: vendor.name
      });
    });

    // Sort chronologically (newest first)
    purchases.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    const totalPurchases = purchases.length;
    const totalAmount = purchases.reduce((sum, p) => sum + (p.amount || 0), 0);

    const categoriesBreakdown = {};
    const paymentModesBreakdown = {};
    purchases.forEach(p => {
      const cat = p.category || 'Other';
      categoriesBreakdown[cat] = (categoriesBreakdown[cat] || 0) + (p.amount || 0);

      const mode = p.paymentMode || 'Cash';
      paymentModesBreakdown[mode] = (paymentModesBreakdown[mode] || 0) + (p.amount || 0);
    });

    return res.status(200).json({
      success: true,
      data: {
        vendor,
        summary: {
          totalPurchases,
          totalAmount,
          categoriesBreakdown,
          paymentModesBreakdown
        },
        purchases
      }
    });
  } catch (error) {
    console.error('getVendorPurchases Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};







// ==========================================
// ── Partner Profit Share & Drawings Controllers ──
// ==========================================

export const getPartnerShareSummary = async (req, res) => {
  try {
    // 1. Fetch all fabrication job orders, drawings, expenses, incomes, and salaries
    const [jobs, drawingExpenses, allExpenses, allIncomes, salaryPayments, allSupplierCredits, allVendors, additionalIncomes] = await Promise.all([
      FabricationJob.find({ jobId: { $ne: 'FAB-GLOBAL-CONFIG' } }).sort({ createdAt: -1 }),
      Expense.find({
        $or: [
          { categoryName: { $regex: /owner drawing|partner drawing/i } },
          { description: { $regex: /\[Owner (1|2)\]/i } }
        ]
      }).sort({ date: -1, createdAt: -1 }),
      Expense.find({}).lean(),
      Income.find({}).lean(),
      SalaryPayment.find({}).lean(),
      SupplierCredit.find({}).lean(),
      Vendor.find({ isActive: true }).lean(),
      AdditionalIncome.find({ isDeleted: { $ne: true } }).lean()
    ]);

    let totalQuotationRevenue = 0;
    let totalDirectCosts = 0;
    let totalNetWorkProfit = 0;
    let totalAmountReceived = 0;
    let totalRealizedProfit = 0;

    const jobProfitsList = jobs.map(j => {
      const fin = j.financials || {};
      const rev = Number(fin.totalQuotation || j.quotationValue || 0);
      const mat = Number(fin.totalPurchases || fin.materialCost || 0);
      const wag = Number(fin.totalWages || fin.laborCost || 0);
      const exp = Number(fin.totalExpenses || fin.otherCost || 0);
      const directCost = mat + wag + exp;
      const netProfit = rev - directCost;
      const recv = Number(fin.totalAmountReceived || 0);
      const realizedProfit = recv - directCost;
      const margin = rev > 0 ? Number(((netProfit / rev) * 100).toFixed(1)) : 0;

      totalQuotationRevenue += rev;
      totalDirectCosts += directCost;
      totalNetWorkProfit += netProfit;
      totalAmountReceived += recv;
      totalRealizedProfit += realizedProfit;

      return {
        _id: j._id,
        jobId: j.jobId,
        jobNumber: j.jobNumber || j.jobId,
        clientName: j.clientName || 'Valued Client',
        jobTitle: j.jobTitle || (j.quotationItems && j.quotationItems.length > 0 ? j.quotationItems.map(i => i.description).join(', ') : 'Fabrication Work Order'),
        status: j.status || 'Active',
        quotationRevenue: rev,
        materialCost: mat,
        laborCost: wag,
        otherCost: exp,
        directCost: directCost,
        amountReceived: recv,
        balanceDue: Number(fin.balanceDue !== undefined ? fin.balanceDue : Math.max(0, rev - recv)),
        netProfit: netProfit,
        realizedProfit: realizedProfit,
        margin: margin
      };
    });

    // 2. Aggregate Company Expenses & Operating Net Profit
    const isOwnerDrawing = (e) => {
      const cat = String(e.categoryName || '').toLowerCase();
      const desc = String(e.description || '').toLowerCase();
      return cat.includes('owner drawing') || cat.includes('partner drawing') || desc.includes('[owner 1]') || desc.includes('[owner 2]');
    };
    const isPur = (e) => e.isPurchase || String(e.categoryName || '').toLowerCase().includes('purchase') || String(e.categoryName || '').toLowerCase().includes('inventory');
    const isSal = (e) => e.type === 'Salary' || String(e.categoryName || '').toLowerCase() === 'salary';

    const purchaseCreditExpenses = allExpenses
      .filter(e => !isOwnerDrawing(e) && isPur(e) && isUnsettledPurchaseCredit(e))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const directCreditTotal = (allSupplierCredits || []).reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
    const vendorOpeningCreditTotal = 0;
    const totalVendorCredit = directCreditTotal + purchaseCreditExpenses;
    const expensePurchaseTotal = allExpenses.filter(e => !isOwnerDrawing(e) && isPur(e)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const purchaseTotal = Math.max(0, expensePurchaseTotal - totalVendorCredit);
    const generalExpenseTotal = allExpenses.filter(e => !isOwnerDrawing(e) && !isPur(e) && !isSal(e)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    
    const salaryPaymentsTotal = salaryPayments.reduce((sum, p) => {
      const netPaid = p.paidAmount !== undefined ? p.paidAmount : (p.customNetPay !== undefined ? p.customNetPay : p.basicSalary);
      return sum + (Number(netPaid) || 0);
    }, 0);
    const salaryTotal = salaryPaymentsTotal > 0 ? salaryPaymentsTotal : allExpenses.filter(e => !isOwnerDrawing(e) && isSal(e)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const totalWageCreditAll = (jobs || []).reduce((sum, j) => sum + (j.wageCredits || []).reduce((s, c) => s + (Number(c.amount) || 0), 0), 0);
    const netSalaryTotal = Math.max(0, salaryTotal - totalWageCreditAll);
    const totalOperatingCosts = purchaseTotal + generalExpenseTotal + netSalaryTotal;

    const getPaidIncomeAmt = (inc) => {
      let paid = 0;
      if (Array.isArray(inc.payments) && inc.payments.length > 0) {
        paid = inc.payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      }
      if (paid <= 0 && typeof inc.receiptAmount === 'number' && inc.receiptAmount > 0) {
        paid = inc.receiptAmount;
      }
      if (paid <= 0 && (inc.status || '').toLowerCase() === 'paid') {
        paid = parseFloat(inc.totalAmount || inc.amount || 0);
      }
      return paid;
    };
    const incomeCollTotal = allIncomes.reduce((sum, i) => sum + getPaidIncomeAmt(i), 0);
    const totalAdditionalIncome = (additionalIncomes || []).reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
    const effectiveTotalReceived = Math.max(totalAmountReceived, incomeCollTotal) + totalAdditionalIncome;

    // Business Net Profit = Revenue Inflows - Total Operating Outflows
    const totalNetProfit = effectiveTotalReceived - totalOperatingCosts;
    const halfProfitShare = totalNetProfit / 2;

    const drawings = drawingExpenses.map(d => {
      const isOwner2 = /owner\s*2|partner\s*2/i.test(d.paidTo || '') || /\[Owner 2\]/i.test(d.description || '');
      const partnerKey = isOwner2 ? 'Owner 2' : 'Owner 1';
      return {
        _id: d._id,
        drawingId: d.invoiceNo || `DRW-${d._id.toString().slice(-6).toUpperCase()}`,
        partner: partnerKey,
        partnerName: d.paidTo || partnerKey,
        amount: Number(d.amount) || 0,
        date: d.date ? new Date(d.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        paymentMode: d.paymentMode || 'Bank Transfer',
        reason: (d.description || '').replace(/^\[Owner [12]\]\s*/i, '') || 'Partner Profit Withdrawal',
        status: d.status || 'APPROVED',
        recordedBy: d.addedByName || 'Admin',
        createdAt: d.createdAt
      };
    });

    const owner1Drawings = drawings.filter(d => d.partner === 'Owner 1');
    const owner2Drawings = drawings.filter(d => d.partner === 'Owner 2');

    const totalOwner1Withdrawn = owner1Drawings.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const totalOwner2Withdrawn = owner2Drawings.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const ownerDrawingTotal = totalOwner1Withdrawn + totalOwner2Withdrawn;

    // 3. 50/50 Dual-Owner Split Calculation based on NET PROFIT
    const grossOwner1Share = halfProfitShare;
    const grossOwner2Share = halfProfitShare;

    const netOwner1Balance = grossOwner1Share - totalOwner1Withdrawn;
    const netOwner2Balance = grossOwner2Share - totalOwner2Withdrawn;

    return res.status(200).json({
      success: true,
      summary: {
        totalJobs: jobs.length,
        totalQuotationRevenue,
        totalDirectCosts,
        totalNetWorkProfit,
        totalAdditionalIncome,
        totalAmountReceived: effectiveTotalReceived,
        totalOperatingCosts,
        purchaseTotal,
        cashPurchaseTotal: expensePurchaseTotal,
        directCreditTotal,
        vendorOpeningCreditTotal,
        totalVendorCredit,
        generalExpenseTotal,
        ownerDrawingTotal,
        salaryTotal,
        totalNetProfit,
        splitBase: 'netProfit',
        halfProfitShare,
        halfReceivedShare: effectiveTotalReceived / 2,
        owner1: {
          partner: 'Owner 1',
          name: 'Owner 1',
          splitPercentage: 50,
          grossShare: grossOwner1Share,
          totalWithdrawn: totalOwner1Withdrawn,
          netBalance: netOwner1Balance
        },
        owner2: {
          partner: 'Owner 2',
          name: 'Owner 2',
          splitPercentage: 50,
          grossShare: grossOwner2Share,
          totalWithdrawn: totalOwner2Withdrawn,
          netBalance: netOwner2Balance
        }
      },
      jobs: jobProfitsList,
      drawings: drawings
    });
  } catch (error) {
    console.error('getPartnerShareSummary Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createPartnerDrawing = async (req, res) => {
  try {
    const { partner, partnerName, amount, date, paymentMode, reason, referenceNo, notes } = req.body;
    if (!partner || !amount) {
      return res.status(400).json({ success: false, message: 'Partner and Amount are required.' });
    }

    const drawingId = `DRW-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const isOwner2 = partner === 'Owner 2' || /owner\s*2/i.test(partner) || /owner\s*2/i.test(partnerName || '');
    const partnerKey = isOwner2 ? 'Owner 2' : 'Owner 1';
    const displayPartnerName = partnerName || partnerKey;

    // Allowed payment modes in Expense model: ['Cash', 'Bank', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later']
    const allowedModes = ['Cash', 'Bank', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'];
    let safePaymentMode = 'Bank Transfer';
    if (paymentMode && allowedModes.includes(paymentMode)) {
      safePaymentMode = paymentMode;
    } else if (paymentMode?.toLowerCase().includes('cash')) {
      safePaymentMode = 'Cash';
    } else if (paymentMode?.toLowerCase().includes('upi')) {
      safePaymentMode = 'UPI';
    }

    const parsedAmount = Math.max(0, parseFloat(amount) || 0);

    const newDrawingExpense = await Expense.create({
      date: date ? new Date(date) : new Date(),
      categoryName: 'Owner Drawing',
      paidTo: displayPartnerName,
      amount: parsedAmount,
      totalAmount: parsedAmount,
      paymentMode: safePaymentMode,
      description: `[${partnerKey}] ${reason || 'Partner Profit Withdrawal'}${referenceNo ? ` (Ref: ${referenceNo})` : ''}`,
      invoiceNo: drawingId,
      status: 'APPROVED',
      addedByName: req.user?.name || 'Admin',
      type: 'Expense',
      syncSource: {
        module: 'Manual',
        isAutoSynced: false
      }
    });

    const formattedDrawing = {
      _id: newDrawingExpense._id,
      drawingId: newDrawingExpense.invoiceNo,
      partner: partnerKey,
      partnerName: displayPartnerName,
      amount: newDrawingExpense.amount,
      date: newDrawingExpense.date ? new Date(newDrawingExpense.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      paymentMode: newDrawingExpense.paymentMode,
      reason: reason || 'Partner Profit Withdrawal',
      status: 'APPROVED',
      recordedBy: newDrawingExpense.addedByName
    };

    return res.status(201).json({
      success: true,
      data: formattedDrawing,
      message: 'Owner withdrawal recorded successfully.'
    });
  } catch (error) {
    console.error('createPartnerDrawing Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deletePartnerDrawing = async (req, res) => {
  try {
    const { id } = req.params;
    const drawingExpense = await Expense.findById(id);
    if (!drawingExpense) {
      return res.status(404).json({ success: false, message: 'Drawing record not found.' });
    }

    await Expense.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: 'Drawing record deleted successfully.'
    });
  } catch (error) {
    console.error('deletePartnerDrawing Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


export const recordSupplierPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, date, paymentMode, referenceNo, fabricationJobId, notes } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: "Valid payment amount greater than 0 is required." });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ success: false, message: "Supplier not found." });
    }

    const paymentAmount = Number(amount);
    const payment = await SupplierPayment.create({
      vendor: vendor._id,
      vendorName: vendor.name,
      date: date ? new Date(date) : new Date(),
      amount: paymentAmount,
      paymentMode: paymentMode || "Bank Transfer",
      referenceNo: referenceNo ? referenceNo.trim() : "",
      fabricationJobId: fabricationJobId ? fabricationJobId.trim() : null,
      notes: notes ? notes.trim() : "",
      recordedBy: req.user?._id || null
    });

    // Auto-apply payment to settle pending credit purchases for this supplier in Workspace
    try {
      const cleanVName = vendor.name.trim();

      const jobQuery = {
        purchasesAndExpenses: {
          $elemMatch: {
            vendorName: { $regex: new RegExp(cleanVName, "i") },
            paymentMode: "Credit/Pay Later"
          }
        }
      };
      if (fabricationJobId) {
        jobQuery.$or = [
          { jobId: fabricationJobId },
          { _id: mongoose.Types.ObjectId.isValid(fabricationJobId) ? fabricationJobId : null }
        ];
      }

      const jobsWithCredit = await FabricationJob.find(jobQuery).sort({ startDate: 1, createdAt: 1 });
      let remainingToApply = paymentAmount;

      for (const job of jobsWithCredit) {
        if (remainingToApply <= 0) break;
        let jobUpdated = false;

        for (const item of job.purchasesAndExpenses) {
          if (remainingToApply <= 0) break;
          const isPendingCredit = new RegExp(cleanVName, "i").test(item.vendorName || "") &&
                                  (item.paymentMode === "Credit/Pay Later" || item.isCreditPurchase) &&
                                  !item.creditSettlement?.isSettled;

          if (isPendingCredit) {
            const itemAmt = Number(item.amount || 0);
            const currentItemPaid = (item.payments && item.payments.length > 0)
              ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
              : Number(item.creditSettlement?.settledAmount || 0);
            const currentItemDue = Math.max(0, Math.round((itemAmt - currentItemPaid) * 100) / 100);

            if (currentItemDue <= 0) continue;

            const applyAmount = Math.min(currentItemDue, remainingToApply);

            if (!item.payments) item.payments = [];
            item.payments.push({
              date: date ? new Date(date) : new Date(),
              amount: applyAmount,
              paymentMode: paymentMode || "Bank Transfer",
              referenceNo: referenceNo ? referenceNo.trim() : ("PAY-" + String(payment._id).slice(-6)),
              notes: notes || ("Settled via Supplier Payment to " + vendor.name),
              supplierPaymentId: payment._id,
              recordedBy: req.user?._id || null
            });

            const newTotalPaid = item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
            const remainingDue = Math.max(0, Math.round((itemAmt - newTotalPaid) * 100) / 100);

            item.isCreditPurchase = true;
            item.creditSettlement = {
              isSettled: remainingDue === 0,
              settledDate: date ? new Date(date) : new Date(),
              settledPaymentMode: paymentMode || "Bank Transfer",
              settledAmount: newTotalPaid,
              referenceNo: referenceNo ? referenceNo.trim() : ("PAY-" + String(payment._id).slice(-6)),
              notes: notes || ("Settled via Supplier Payment to " + vendor.name),
              supplierPaymentId: payment._id
            };

            remainingToApply -= applyAmount;
            jobUpdated = true;

            try {
              await syncPurchaseOrExpense(job, item);
            } catch (syncErr) {
              console.error("[recordSupplierPayment] sync error:", syncErr);
            }
          }
        }

        if (jobUpdated) {
          await job.save();
        }
      }

      // Also settle any standalone SupplierCredit bills if amount remains
      if (remainingToApply > 0) {
        const directCredits = await SupplierCredit.find({
          vendor: vendor._id,
          isSettled: { $ne: true }
        }).sort({ date: 1, createdAt: 1 });

        for (const dc of directCredits) {
          if (remainingToApply <= 0) break;
          dc.isSettled = true;
          dc.settledDate = date ? new Date(date) : new Date();
          dc.settledPaymentMode = paymentMode || "Bank Transfer";
          dc.settlementReference = referenceNo ? referenceNo.trim() : ("PAY-" + String(payment._id).slice(-6));
          dc.supplierPaymentId = payment._id;
          await dc.save();
          remainingToApply -= Number(dc.amount || 0);
        }
      }
    } catch (settleErr) {
      console.error("[recordSupplierPayment] Auto-settle credit purchases error:", settleErr);
    }

    return res.status(201).json({
      success: true,
      message: "Payment recorded and credit purchases settled successfully.",
      data: payment
    });
  } catch (error) {
    console.error("recordSupplierPayment Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getSupplierPayments = async (req, res) => {
  try {
    const { id } = req.params;
    const payments = await SupplierPayment.find({ vendor: id }).sort({ date: -1, createdAt: -1 }).lean();
    return res.status(200).json({
      success: true,
      data: payments
    });
  } catch (error) {
    console.error('getSupplierPayments Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteSupplierPayment = async (req, res) => {
  try {
    const { id, paymentId } = req.params;
    const payment = await SupplierPayment.findOneAndDelete({ _id: paymentId, vendor: id });
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment record not found.' });
    }

    // Revert any settled job purchases linked to this payment
    try {
      const jobsWithPayment = await FabricationJob.find({
        'purchasesAndExpenses.creditSettlement.supplierPaymentId': payment._id
      });
      for (const job of jobsWithPayment) {
        let jobUpdated = false;
        for (const item of job.purchasesAndExpenses) {
          if (String(item.creditSettlement?.supplierPaymentId) === String(payment._id)) {
            item.paymentMode = 'Credit/Pay Later';
            item.isCreditPurchase = true;
            item.creditSettlement = undefined;
            jobUpdated = true;
            try {
              await syncPurchaseOrExpense(job, item);
            } catch (syncErr) {
              console.error('[deleteSupplierPayment] sync error:', syncErr);
            }
          }
        }
        if (jobUpdated) {
          await job.save();
        }
      }

      // Revert any standalone supplier credits linked to this payment
      await SupplierCredit.updateMany(
        { supplierPaymentId: payment._id },
        {
          $set: {
            isSettled: false,
            settledDate: null,
            settledPaymentMode: '',
            settlementReference: '',
            supplierPaymentId: null
          }
        }
      );
    } catch (revertErr) {
      console.error('[deleteSupplierPayment] Revert error:', revertErr);
    }

    return res.status(200).json({
      success: true,
      message: 'Payment record deleted successfully.'
    });
  } catch (error) {
    console.error('deleteSupplierPayment Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getSupplierLedger = async (req, res) => {
  try {
    const { id } = req.params;
    const vendor = await Vendor.findById(id).lean();
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Supplier not found.' });
    }

    const escapedName = vendor.name.trim().replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedName, 'i');

    const jobs = await FabricationJob.find(
      { 'purchasesAndExpenses.vendorName': regex },
      { jobId: 1, clientName: 1, purchasesAndExpenses: 1 }
    ).lean();

    const ledgerEntries = [];
    const openingBal = Number(vendor.openingBalance || 0);

    if (openingBal > 0) {
      ledgerEntries.push({
        _id: 'init_' + vendor._id,
        date: vendor.createdAt || new Date('2026-01-01'),
        type: 'OPENING_BALANCE',
        title: 'Opening Credit Balance',
        refNo: 'INIT-BAL',
        category: 'Opening Credit',
        paymentMode: '—',
        isCreditMode: true,
        isManualCredit: true,
        debit: 0,
        credit: openingBal,
        notes: 'Pre-existing supplier balance'
      });
    }

    jobs.forEach(job => {
      (job.purchasesAndExpenses || []).forEach(item => {
        if (regex.test(item.vendorName || '')) {
          const amt = Number(item.amount || 0);
          const isCredit = item.paymentMode === 'Credit/Pay Later' || item.isCreditPurchase || Boolean(item.creditSettlement?.isSettled);
          ledgerEntries.push({
            _id: item._id,
            itemId: item._id,
            source: 'Fabrication',
            jobMongoId: job._id,
            date: item.date || item.createdAt || new Date(),
            type: 'PURCHASE',
            title: `[${job.jobId}] ${item.itemDescription || item.category || 'Purchase'}`,
            refNo: item.billNumber || job.jobId,
            jobId: job.jobId,
            clientName: job.clientName,
            category: item.category || 'Raw Material',
            itemDescription: item.itemDescription || '',
            paymentMode: item.paymentMode || 'Cash',
            isCreditMode: isCredit,
            debit: 0,
            credit: amt,
            notes: item.notes || ''
          });
        }
      });
    });

    const payments = await SupplierPayment.find({ vendor: vendor._id }).sort({ date: 1 }).lean();
    payments.forEach(pay => {
      const amt = Number(pay.amount || 0);
      ledgerEntries.push({
        _id: pay._id,
        date: pay.date || pay.createdAt || new Date(),
        type: 'PAYMENT',
        title: `Payment Made (${pay.paymentMode})`,
        refNo: pay.referenceNo || `PAY-${String(pay._id).slice(-6)}`,
        jobId: pay.fabricationJobId || null,
        category: 'Payment Settlement',
        paymentMode: pay.paymentMode,
        isCreditMode: false,
        debit: amt,
        credit: 0,
        notes: pay.notes || ''
      });
    });

        const directCreditsLedger = await SupplierCredit.find({ vendor: vendor._id }).lean();
    directCreditsLedger.forEach(c => {
      ledgerEntries.push({
        _id: c._id,
        date: c.date || c.createdAt || new Date(),
        type: 'PURCHASE',
        title: c.itemDescription || `Credit Bill (${c.category || 'Raw Material'})`,
        refNo: c.billNumber || 'CREDIT-BILL',
        jobId: null,
        clientName: '',
        category: c.category || 'Raw Material',
        paymentMode: 'Credit/Pay Later',
        isCreditMode: true,
        debit: 0,
        credit: Number(c.amount || 0),
        notes: c.notes || ''
      });
    });

    ledgerEntries.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

    let running = 0;
    const entriesWithBalance = ledgerEntries.map(entry => {
      const creditEffect = (entry.isCreditMode || entry.type === 'OPENING_BALANCE') ? entry.credit : 0;
      running += (creditEffect - entry.debit);
      return {
        ...entry,
        runningBalance: running
      };
    });

    const creditPurchases = [];
    jobs.forEach(job => {
      (job.purchasesAndExpenses || []).forEach(item => {
        if (regex.test(item.vendorName || '')) {
          const amt = Number(item.amount || 0);
          const isCurrentlyCredit = item.paymentMode === 'Credit/Pay Later';
          const isSettledCredit = Boolean(item.creditSettlement?.isSettled || (item.isCreditPurchase && !isCurrentlyCredit));

          if (isCurrentlyCredit || isSettledCredit) {
            const totalPaidForItem = (item.payments && item.payments.length > 0)
              ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
              : (item.creditSettlement?.isSettled ? Number(item.creditSettlement.settledAmount || amt) : (item.paymentMode !== 'Credit/Pay Later' ? amt : 0));
            const dueForItem = Math.max(0, Math.round((amt - totalPaidForItem) * 100) / 100);
            const isFullySettled = dueForItem === 0 && (totalPaidForItem > 0 || Boolean(item.creditSettlement?.isSettled));

            creditPurchases.push({
              _id: item._id,
              itemId: item._id,
              source: 'Fabrication',
              jobMongoId: job._id,
              jobId: job.jobId,
              clientName: job.clientName,
              date: item.date || item.createdAt || new Date(),
              type: 'PURCHASE',
              category: item.category || 'Raw Material',
              itemDescription: item.itemDescription || '',
              billNumber: item.billNumber || '',
              refNo: item.billNumber || job.jobId,
              amount: amt,
              credit: amt,
              paidAmount: totalPaidForItem,
              dueAmount: dueForItem,
              payments: item.payments || [],
              paymentMode: item.paymentMode || 'Credit/Pay Later',
              isCreditMode: !isFullySettled,
              isSettled: isFullySettled,
              settlementInfo: isFullySettled ? {
                settledDate: item.creditSettlement?.settledDate || item.updatedAt,
                settledPaymentMode: item.creditSettlement?.settledPaymentMode || item.paymentMode,
                settledAmount: totalPaidForItem,
                referenceNo: item.creditSettlement?.referenceNo || '',
                notes: item.creditSettlement?.notes || ''
              } : null,
              notes: item.notes || ''
            });
          }
        }
      });
    });

    directCreditsLedger.forEach(c => {
      const isSettled = Boolean(c.isSettled);
      const cAmt = Number(c.amount || 0);
      creditPurchases.push({
        _id: c._id,
        creditId: c._id,
        source: 'Direct Credit',
        jobMongoId: null,
        jobId: null,
        clientName: '',
        date: c.date || c.createdAt || new Date(),
        type: 'PURCHASE',
        category: c.category || 'Raw Material',
        itemDescription: c.itemDescription || 'Direct Credit Bill',
        billNumber: c.billNumber || '',
        refNo: c.billNumber || 'CREDIT-BILL',
        amount: cAmt,
        credit: cAmt,
        paidAmount: isSettled ? cAmt : 0,
        dueAmount: isSettled ? 0 : cAmt,
        paymentMode: 'Credit/Pay Later',
        isCreditMode: !isSettled,
        isSettled: isSettled,
        settlementInfo: isSettled ? {
          settledDate: c.settledDate || c.updatedAt,
          settledPaymentMode: c.settledPaymentMode || 'Bank Transfer',
          settledAmount: cAmt,
          referenceNo: c.settlementReference || '',
          notes: c.settlementNotes || ''
        } : null,
        notes: c.notes || ''
      });
    });

    creditPurchases.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    entriesWithBalance.reverse();

    const totalCreditBilled = ledgerEntries.filter(e => e.type === 'PURCHASE' || e.type === 'OPENING_BALANCE').reduce((sum, e) => sum + e.credit, 0);
    const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const creditPurchasesOnly = ledgerEntries.filter(e => e.isCreditMode && e.type === 'PURCHASE').reduce((sum, e) => sum + e.credit, 0);

    // Calculate live pending due matching workspace logic
    let workspacePendingDue = 0;
    jobs.forEach(job => {
      (job.purchasesAndExpenses || []).forEach(item => {
        if (regex.test(item.vendorName || '')) {
          const amt = Number(item.amount || 0);
          const isCredit = item.paymentMode === 'Credit/Pay Later' || item.isCreditPurchase || Boolean(item.creditSettlement && (item.creditSettlement.isSettled || item.creditSettlement.settledAmount > 0));
          if (isCredit) {
            const paid = (item.payments && item.payments.length > 0)
              ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
              : (item.creditSettlement?.isSettled ? Number(item.creditSettlement.settledAmount || amt) : (item.paymentMode !== 'Credit/Pay Later' ? amt : 0));
            const due = Math.max(0, Math.round((amt - paid) * 100) / 100);
            workspacePendingDue += due;
          }
        }
      });
    });

    const directCreditsDue = directCreditsLedger.filter(c => !c.isSettled).reduce((s, c) => s + Number(c.amount || 0), 0);
    const currentCreditBalance = Math.round((openingBal + directCreditsDue + workspacePendingDue) * 100) / 100;

    return res.status(200).json({
      success: true,
      data: {
        vendor,
        summary: {
          openingBalance: openingBal,
          totalPurchasesBilled: totalCreditBilled,
          creditPurchasesOnly,
          totalPaid,
          currentCreditBalance,
          creditLimit: Number(vendor.creditLimit || 0),
          paymentTermsDays: Number(vendor.paymentTermsDays || 30),
          status: currentCreditBalance > (vendor.creditLimit || 0) && (vendor.creditLimit || 0) > 0
            ? 'LIMIT_EXCEEDED'
            : currentCreditBalance > 0
            ? 'DUE'
            : currentCreditBalance < 0
            ? 'ADVANCE'
            : 'SETTLED'
        },
        creditPurchases,
        ledger: entriesWithBalance,
        payments
      }
    });
  } catch (error) {
    console.error('getSupplierLedger Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


export const recordSupplierCredit = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, date, billNumber, category, itemDescription, notes } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Valid credit amount greater than 0 is required.' });
    }

    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Supplier not found.' });
    }

    const credit = await SupplierCredit.create({
      vendor: vendor._id,
      vendorName: vendor.name,
      date: date ? new Date(date) : new Date(),
      amount: Number(amount),
      billNumber: billNumber ? billNumber.trim() : '',
      category: category ? category.trim() : 'Raw Material',
      itemDescription: itemDescription ? itemDescription.trim() : '',
      notes: notes ? notes.trim() : '',
      recordedBy: req.user?._id || null
    });

    return res.status(201).json({
      success: true,
      message: 'Credit amount added successfully.',
      data: credit
    });
  } catch (error) {
    console.error('recordSupplierCredit Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteSupplierCredit = async (req, res) => {
  try {
    const { id, creditId } = req.params;
    const credit = await SupplierCredit.findOneAndDelete({ _id: creditId, vendor: id });
    if (!credit) {
      return res.status(404).json({ success: false, message: 'Credit record not found.' });
    }
    return res.status(200).json({
      success: true,
      message: 'Credit record deleted successfully.'
    });
  } catch (error) {
    console.error('deleteSupplierCredit Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const settleSupplierCredit = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      source,
      jobId,
      itemId,
      creditId,
      amount,
      paymentMode = 'Bank Transfer',
      referenceNo = '',
      date = new Date(),
      notes = ''
    } = req.body;

    const vendor = await Vendor.findById(id);
    if (!vendor) return res.status(404).json({ success: false, message: 'Supplier not found' });

    if (source === 'Fabrication' || itemId) {
      const job = await FabricationJob.findOne({
        $or: [
          { _id: mongoose.Types.ObjectId.isValid(jobId) ? jobId : null },
          { jobId: jobId },
          { 'purchasesAndExpenses._id': itemId }
        ]
      });

      if (!job) return res.status(404).json({ success: false, message: 'Fabrication job not found' });
      const item = job.purchasesAndExpenses.id(itemId);
      if (!item) return res.status(404).json({ success: false, message: 'Purchase item not found in job' });

      const originalAmount = Number(item.amount || 0);

      // Calculate how much has already been paid across payment logs
      const alreadyPaid = (item.payments && item.payments.length > 0)
        ? item.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        : Number(item.creditSettlement?.settledAmount || 0);

      const currentDue = Math.max(0, Math.round((originalAmount - alreadyPaid) * 100) / 100);
      const settleAmount = Number(amount || currentDue);

      if (settleAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Settlement amount must be greater than 0' });
      }

      if (settleAmount > currentDue) {
        return res.status(400).json({
          success: false,
          message: `Settlement amount (₹${settleAmount}) cannot exceed the due balance of ₹${currentDue}`
        });
      }

      const payment = await SupplierPayment.create({
        vendor: vendor._id,
        vendorName: vendor.name,
        date: date ? new Date(date) : new Date(),
        amount: settleAmount,
        paymentMode: paymentMode || 'Bank Transfer',
        referenceNo: referenceNo || item.billNumber || `SETTLE-${job.jobId}`,
        fabricationJobId: job.jobId,
        notes: notes || `Settled Credit for Job ${job.jobId}: ${item.itemDescription || item.category} (Paid ₹${settleAmount})`,
        recordedBy: req.user?._id || null
      });

      if (!item.payments) {
        item.payments = [];
      }

      item.payments.push({
        date: date ? new Date(date) : new Date(),
        amount: settleAmount,
        paymentMode: paymentMode || 'Bank Transfer',
        referenceNo: payment.referenceNo,
        notes: notes || '',
        supplierPaymentId: payment._id,
        recordedBy: req.user?._id || null
      });

      const newTotalPaid = item.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const remainingBalance = Math.max(0, Math.round((originalAmount - newTotalPaid) * 100) / 100);

      item.isCreditPurchase = true;
      item.creditSettlement = {
        isSettled: remainingBalance === 0,
        settledDate: date ? new Date(date) : new Date(),
        settledPaymentMode: paymentMode || 'Bank Transfer',
        settledAmount: newTotalPaid,
        referenceNo: payment.referenceNo,
        notes: notes || '',
        supplierPaymentId: payment._id
      };

      await job.save();

      try {
        await syncPurchaseOrExpense(job, item);
      } catch (syncErr) {
        console.error('[SettleCredit] Sync error:', syncErr);
      }

      const msg = remainingBalance > 0
        ? `Credit bill partially settled: ₹${settleAmount} paid via ${payment.paymentMode}. Remaining balance of ₹${remainingBalance} kept as pending credit.`
        : `Credit bill of ₹${settleAmount} fully settled via ${payment.paymentMode}. Job ${job.jobId} updated.`;

      return res.status(200).json({
        success: true,
        message: msg,
        data: { payment, job }
      });
    } else if (source === 'Direct Credit' || creditId) {
      const credit = await SupplierCredit.findById(creditId);
      if (!credit) return res.status(404).json({ success: false, message: 'Supplier credit not found' });

      const originalAmount = Number(credit.amount || 0);
      const settleAmount = Number(amount || originalAmount);

      if (settleAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Settlement amount must be greater than 0' });
      }

      if (settleAmount > originalAmount) {
        return res.status(400).json({
          success: false,
          message: `Settlement amount (₹${settleAmount}) cannot exceed the bill amount of ₹${originalAmount}`
        });
      }

      const remainingAmount = Math.max(0, Math.round((originalAmount - settleAmount) * 100) / 100);

      const payment = await SupplierPayment.create({
        vendor: vendor._id,
        vendorName: vendor.name,
        date: date ? new Date(date) : new Date(),
        amount: settleAmount,
        paymentMode: paymentMode || 'Bank Transfer',
        referenceNo: referenceNo || credit.billNumber || 'SETTLE-CREDIT',
        notes: notes || `Settled Direct Credit Bill ${credit?.billNumber || ''}${remainingAmount > 0 ? ` (Partial: ₹${settleAmount} of ₹${originalAmount})` : ''}`,
        recordedBy: req.user?._id || null
      });

      credit.amount = settleAmount;
      credit.isSettled = true;
      credit.settledDate = date ? new Date(date) : new Date();
      credit.settledPaymentMode = paymentMode || 'Bank Transfer';
      credit.settlementReference = payment.referenceNo;
      credit.supplierPaymentId = payment._id;
      if (remainingAmount > 0) {
        credit.notes = (credit.notes ? credit.notes + ' | ' : '') + `Partial settlement of ₹${settleAmount} (Original: ₹${originalAmount})`;
      }
      await credit.save();

      if (remainingAmount > 0) {
        await SupplierCredit.create({
          vendor: vendor._id,
          vendorName: vendor.name,
          billNumber: credit.billNumber ? `${credit.billNumber}-BAL` : '',
          amount: remainingAmount,
          date: credit.date || new Date(),
          notes: `Remaining balance from Bill #${credit.billNumber || ''} (Original: ₹${originalAmount}, Settled: ₹${settleAmount})`,
          isSettled: false
        });
      }

      const msg = remainingAmount > 0
        ? `Direct credit bill partially settled: ₹${settleAmount} paid via ${payment.paymentMode}. Remaining balance of ₹${remainingAmount} kept as pending credit.`
        : `Direct credit bill of ₹${payment.amount} fully settled via ${payment.paymentMode}.`;

      return res.status(200).json({
        success: true,
        message: msg,
        data: { payment }
      });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid credit settlement target.' });
    }
  } catch (error) {
    console.error('settleSupplierCredit Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


// ==========================================
// ADDITIONAL INCOME CONTROLLERS
// ==========================================

export const getAdditionalIncomes = async (req, res) => {
  try {
    const { startDate, endDate, paymentMode, search } = req.query;
    const query = { isDeleted: { $ne: true } };

    if (paymentMode && paymentMode !== 'all') {
      if (paymentMode === 'UPI_BANK' || paymentMode === 'UPI/BANK') {
        query.paymentMode = { $in: ['UPI', 'Bank', 'Bank Transfer', 'upi', 'bank'] };
      } else if (paymentMode === 'Cash' || paymentMode === 'CASH') {
        query.paymentMode = { $regex: '^cash$', $options: 'i' };
      } else {
        query.paymentMode = paymentMode;
      }
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate + 'T23:59:59.999Z');
    }

    if (search && search.trim()) {
      const q = search.trim();
      const searchConditions = [
        { source: { $regex: q, $options: 'i' } },
        { referenceNo: { $regex: q, $options: 'i' } },
        { notes: { $regex: q, $options: 'i' } },
        { createdByName: { $regex: q, $options: 'i' } }
      ];
      query.$or = searchConditions;
    }

    const additionalIncomes = await AdditionalIncome.find(query).sort({ date: -1, createdAt: -1 });
    const totalAmount = additionalIncomes.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    const paymentModeBreakdown = additionalIncomes.reduce((acc, item) => {
      const mode = item.paymentMode || 'Other';
      acc[mode] = (acc[mode] || 0) + (Number(item.amount) || 0);
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      summary: {
        totalAmount,
        totalEntries: additionalIncomes.length,
        paymentModeBreakdown
      },
      data: additionalIncomes
    });
  } catch (error) {
    console.error('getAdditionalIncomes Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createAdditionalIncome = async (req, res) => {
  try {
    const { source, amount, date, paymentMode, referenceNo, notes } = req.body;

    if (!source || !source.trim()) {
      return res.status(400).json({ success: false, message: 'Source of additional income is required.' });
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid positive income amount is required.' });
    }

    const creatorId = req.user?.id || req.user?._id;
    const creatorName = req.user?.name || 'Accountant';

    const newIncome = new AdditionalIncome({
      source: source.trim(),
      amount: parsedAmount,
      date: date ? new Date(date) : new Date(),
      paymentMode: paymentMode || 'Bank Transfer',
      referenceNo: referenceNo ? referenceNo.trim() : '',
      notes: notes ? notes.trim() : '',
      createdBy: creatorId,
      createdByName: creatorName
    });

    await newIncome.save();

    return res.status(201).json({
      success: true,
      message: 'Additional income recorded successfully.',
      data: newIncome
    });
  } catch (error) {
    console.error('createAdditionalIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateAdditionalIncome = async (req, res) => {
  try {
    const { id } = req.params;
    const { source, amount, date, paymentMode, referenceNo, notes } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    const record = await AdditionalIncome.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!record) {
      return res.status(404).json({ success: false, message: 'Additional income record not found.' });
    }

    if (source !== undefined) {
      if (!source.trim()) {
        return res.status(400).json({ success: false, message: 'Source is required.' });
      }
      record.source = source.trim();
    }

    if (amount !== undefined) {
      const parsedAmount = parseFloat(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Valid positive income amount is required.' });
      }
      record.amount = parsedAmount;
    }

    if (date !== undefined) record.date = new Date(date);
    if (paymentMode !== undefined) record.paymentMode = paymentMode;
    if (referenceNo !== undefined) record.referenceNo = referenceNo.trim();
    if (notes !== undefined) record.notes = notes.trim();

    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Additional income record updated successfully.',
      data: record
    });
  } catch (error) {
    console.error('updateAdditionalIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteAdditionalIncome = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid income ID.' });
    }

    const record = await AdditionalIncome.findById(id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Additional income record not found.' });
    }

    record.isDeleted = true;
    await record.save();

    return res.status(200).json({
      success: true,
      message: 'Additional income record deleted successfully.'
    });
  } catch (error) {
    console.error('deleteAdditionalIncome Error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};