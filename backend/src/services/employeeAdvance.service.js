import mongoose from 'mongoose';
import EmployeeAdvance from '../models/employeeAdvance.model.js';
import User from '../models/user.model.js';

/**
 * Normalize a worker / employee identifier key so registered CRM Users
 * and typed site-worker names share one deterministic advance balance.
 */
export const normalizeEmployeeNameKey = (name) => {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
};

/**
 * Resolve optional User ObjectId, display name, and canonical keys.
 * If only employeeName is provided and matches a single User case-insensitively,
 * link that User ObjectId automatically so balances stay unified across modules.
 */
export const resolveEmployeeIdentity = async ({ employeeId, employeeName } = {}) => {
  let cleanId = employeeId ? String(employeeId).trim() : '';
  const hexMatch = cleanId.match(/^[a-fA-F0-9]{24}$/);
  let userDoc = null;

  if (hexMatch) {
    userDoc = await User.findById(cleanId).select('_id name designation department salary employeeId phone').lean();
  }

  let resolvedName = String(employeeName || userDoc?.name || '').trim();

  if (!userDoc && resolvedName) {
    const escaped = resolvedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matched = await User.find({ name: { $regex: `^${escaped}$`, $options: 'i' } })
      .select('_id name designation department salary employeeId phone')
      .limit(2)
      .lean();
    if (matched.length === 1) {
      userDoc = matched[0];
      resolvedName = userDoc.name;
    }
  }

  const nameKey = normalizeEmployeeNameKey(resolvedName);
  const employeeKey = userDoc ? `user:${userDoc._id}` : `name:${nameKey}`;

  return {
    employee: userDoc ? userDoc._id : null,
    employeeName: resolvedName,
    nameKey,
    employeeKey,
    userDoc
  };
};

/**
 * Build a MongoDB query matching all EmployeeAdvance records belonging to one person
 * (by linked User ID or fallback legacy/unlinked name key).
 */
export const buildEmployeeAdvanceMatch = ({ employee, nameKey, employeeKey }) => {
  const orConditions = [];
  if (employee && mongoose.Types.ObjectId.isValid(employee)) {
    orConditions.push({ employee: new mongoose.Types.ObjectId(employee) });
    orConditions.push({ employeeKey: `user:${employee}` });
  }
  if (nameKey) {
    orConditions.push({ employee: null, employeeKey: `name:${nameKey}` });
  }
  if (employeeKey && !orConditions.some(c => c.employeeKey === employeeKey)) {
    orConditions.push({ employeeKey });
  }
  return orConditions.length > 0 ? { $or: orConditions } : { _id: null };
};

/**
 * Compute total given, total recovered/repaid, and remaining pending advance for an employee.
 */
export const getEmployeePendingAdvanceSummary = async ({ employeeId, employeeName, excludeDailyWageId = null } = {}) => {
  const identity = await resolveEmployeeIdentity({ employeeId, employeeName });
  if (!identity.employee && !identity.nameKey) {
    return {
      ...identity,
      totalGiven: 0,
      totalRecovered: 0,
      totalRepaidDirect: 0,
      pendingBalance: 0
    };
  }

  const matchQuery = buildEmployeeAdvanceMatch(identity);
  if (excludeDailyWageId && mongoose.Types.ObjectId.isValid(excludeDailyWageId)) {
    matchQuery.dailyWageId = { $ne: new mongoose.Types.ObjectId(excludeDailyWageId) };
  }

  const rows = await EmployeeAdvance.find(matchQuery).lean();
  let totalGiven = 0;
  let totalRecovered = 0;
  let totalRepaidDirect = 0;

  for (const r of rows) {
    const amt = Number(r.amount || 0);
    if (r.type === 'ADVANCE_GIVEN') totalGiven += amt;
    else if (r.type === 'ADVANCE_RECOVERED') totalRecovered += amt;
    else if (r.type === 'DIRECT_REPAYMENT') totalRepaidDirect += amt;
  }

  const pendingBalance = Math.max(0, Math.round((totalGiven - totalRecovered - totalRepaidDirect) * 100) / 100);

  return {
    ...identity,
    totalGiven: Math.round(totalGiven * 100) / 100,
    totalRecovered: Math.round(totalRecovered * 100) / 100,
    totalRepaidDirect: Math.round(totalRepaidDirect * 100) / 100,
    pendingBalance
  };
};

/**
 * Sync or remove an ADVANCE_RECOVERED ledger row tied to a Fabrication Daily Wage.
 */
export const syncWageAdvanceRecovery = async ({
  job,
  wage,
  advanceDeducted,
  recordedBy = null,
  recordedByName = ''
}) => {
  if (!wage?._id) return null;

  const deductAmt = Math.max(0, Math.round(Number(advanceDeducted || 0) * 100) / 100);
  if (deductAmt <= 0) {
    await EmployeeAdvance.deleteMany({ dailyWageId: wage._id, type: 'ADVANCE_RECOVERED' });
    return null;
  }

  const identity = await resolveEmployeeIdentity({
    employeeId: wage.employee,
    employeeName: wage.employeeName
  });

  const existing = await EmployeeAdvance.findOne({ dailyWageId: wage._id, type: 'ADVANCE_RECOVERED' });
  const payload = {
    employee: identity.employee,
    employeeName: identity.employeeName || wage.employeeName || 'Worker',
    employeeKey: identity.employeeKey,
    type: 'ADVANCE_RECOVERED',
    amount: deductAmt,
    date: wage.date ? new Date(wage.date) : new Date(),
    paymentMode: 'Wage Deduction',
    fabricationJobId: job?.jobId || null,
    dailyWageId: wage._id,
    notes: `Recovered from Daily Wage [${job?.jobId || 'Workspace'}]${wage.workDescription ? ` - ${wage.workDescription}` : ''}`,
    recordedBy,
    recordedByName
  };

  if (existing) {
    Object.assign(existing, payload);
    await existing.save();
    return existing;
  }

  return await EmployeeAdvance.create(payload);
};

/**
 * Delete any advance recovery linked to a Daily Wage or Monthly Salary Payment.
 */
export const deleteAdvanceRecoveryByWageId = async (wageId) => {
  if (!wageId) return;
  await EmployeeAdvance.deleteMany({ dailyWageId: wageId, type: 'ADVANCE_RECOVERED' });
};

export const deleteAdvanceRecoveryBySalaryId = async (salaryPaymentId) => {
  if (!salaryPaymentId) return;
  await EmployeeAdvance.deleteMany({ linkedSalaryPaymentId: salaryPaymentId, type: 'ADVANCE_RECOVERED' });
};

/**
 * Sync or remove an ADVANCE_RECOVERED row tied to a Monthly Salary Payment's advanceSalary deduction.
 */
export const syncSalaryAdvanceRecovery = async ({
  salaryPayment,
  recordedBy = null,
  recordedByName = ''
}) => {
  if (!salaryPayment?._id || salaryPayment.syncSource?.module === 'Fabrication' || salaryPayment.syncSource?.module === 'EmployeeAdvance') {
    return null;
  }

  const deductAmt = Math.max(0, Math.round(Number(salaryPayment.advanceSalary || 0) * 100) / 100);
  if (deductAmt <= 0) {
    await deleteAdvanceRecoveryBySalaryId(salaryPayment._id);
    return null;
  }

  const identity = await resolveEmployeeIdentity({
    employeeId: salaryPayment.employee,
    employeeName: salaryPayment.employeeName
  });

  const existing = await EmployeeAdvance.findOne({ linkedSalaryPaymentId: salaryPayment._id, type: 'ADVANCE_RECOVERED' });
  const payload = {
    employee: identity.employee,
    employeeName: identity.employeeName || salaryPayment.employeeName,
    employeeKey: identity.employeeKey,
    type: 'ADVANCE_RECOVERED',
    amount: deductAmt,
    date: salaryPayment.paymentDate ? new Date(salaryPayment.paymentDate) : new Date(),
    paymentMode: 'Salary Deduction',
    linkedSalaryPaymentId: salaryPayment._id,
    notes: `Deducted in Salary Payslip (${salaryPayment.month || ''})`,
    recordedBy,
    recordedByName
  };

  if (existing) {
    Object.assign(existing, payload);
    await existing.save();
    return existing;
  }

  return await EmployeeAdvance.create(payload);
};
