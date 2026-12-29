import mongoose from 'mongoose';
import Income from '../models/income.model.js';
import Expense from '../models/expense.model.js';
import SalaryPayment from '../models/salaryPayment.model.js';
import ExpenseCategory from '../models/expenseCategory.model.js';
import FabricationJob from '../models/fabricationJob.model.js';
import EmployeeAdvance from '../models/employeeAdvance.model.js';
import Vendor from '../models/vendor.model.js';
import SupplierCredit from '../models/supplierCredit.model.js';
import SupplierPayment from '../models/supplierPayment.model.js';
import { deleteAdvanceRecoveryByWageId } from './employeeAdvance.service.js';

/**
 * Shared vendor matching helpers (prevents cross-supplier substring collisions
 * like "Royal" matching "Royal Glass" and avoids unescaped regex crashes).
 */
export const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const normalizeVendorName = (name) =>
  String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

export const buildExactVendorNameRegex = (name) => {
  const clean = String(name || '').trim();
  if (!clean) return /^$/i;
  const pattern = escapeRegex(clean).replace(/\s+/g, '\\s+');
  return new RegExp(`^\\s*${pattern}\\s*$`, 'i');
};

export const doesItemMatchVendor = (item, vendor, exactRegex = null) => {
  if (!item || !vendor) return false;
  if (item.vendor && vendor._id && String(item.vendor) === String(vendor._id)) {
    return true;
  }
  const itemVendorName = String(item.vendorName || '');
  if (!itemVendorName.trim()) return false;
  if (exactRegex) return exactRegex.test(itemVendorName);
  return normalizeVendorName(itemVendorName) === normalizeVendorName(vendor.name);
};

export const getOpeningBalanceSummary = (vendor) => {
  const ob = Number(vendor?.openingBalance || 0);
  const payments = Array.isArray(vendor?.openingBalancePayments) ? vendor.openingBalancePayments : [];
  const paid = Math.round(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100;
  const due = Math.max(0, Math.round((ob - paid) * 100) / 100);
  return { ob, paid, due, payments, isSettled: ob > 0 ? due === 0 : true };
};

export const getSupplierCreditPaidAndDue = (credit) => {
  const amt = Number(credit?.amount || 0);
  const payments = Array.isArray(credit?.payments) ? credit.payments : [];
  const paid = payments.length > 0
    ? Math.round(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100
    : (credit?.isSettled ? Number(credit.settledAmount || amt) : Number(credit?.settledAmount || 0));
  const due = (credit?.isSettled && payments.length === 0)
    ? 0
    : Math.max(0, Math.round((amt - paid) * 100) / 100);
  const isSettled = due === 0 && (payments.length > 0 || Boolean(credit?.isSettled));
  return { amt, paid, due, payments, isSettled };
};

export const recalculateSupplierCreditSettlement = (credit) => {
  if (!credit) return credit;
  const payments = Array.isArray(credit.payments) ? credit.payments : [];
  const newTotalPaid = Math.round(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100;
  const originalAmount = Number(credit.amount || 0);
  const remainingBalance = Math.max(0, Math.round((originalAmount - newTotalPaid) * 100) / 100);

  if (newTotalPaid > 0) {
    const latest = payments[payments.length - 1] || {};
    credit.isSettled = remainingBalance === 0;
    credit.settledAmount = newTotalPaid;
    credit.settledDate = latest.date || credit.settledDate || new Date();
    credit.settledPaymentMode = latest.paymentMode || credit.settledPaymentMode || 'Bank Transfer';
    credit.settlementReference = latest.referenceNo || '';
    credit.settlementNotes = latest.notes || '';
    credit.supplierPaymentId = latest.supplierPaymentId || null;
  } else {
    credit.isSettled = false;
    credit.settledAmount = 0;
    credit.settledDate = null;
    credit.settledPaymentMode = '';
    credit.settlementReference = '';
    credit.settlementNotes = '';
    credit.supplierPaymentId = null;
  }
  return credit;
};

export const isCashMode = (mode) => /^cash$/i.test(String(mode || '').trim());

export const recalculateIncomeStatus = ({
  currentStatus = '',
  requestedStatus = undefined,
  totalCollected = 0,
  totalBilled = 0
} = {}) => {
  if (currentStatus === 'Proforma' || requestedStatus === 'Proforma') return 'Proforma';
  if (requestedStatus === 'Draft') return 'Draft';
  const collected = Number(totalCollected) || 0;
  const billed = Number(totalBilled) || 0;
  if (collected <= 0) return 'Pending';
  if (billed > 0 && (billed - collected < 0.5 || collected >= billed - 0.5)) return 'Paid';
  if (requestedStatus === 'Paid' && billed <= 0) return 'Paid';
  return 'Partially Paid';
};

export const getISTDayBounds = (startStr, endStr = null) => {
  const parseBound = (val, isEnd) => {
    if (!val) return null;
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return new Date(`${s}T${isEnd ? '23:59:59.999' : '00:00:00.000'}+05:30`);
    }
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    if (isEnd) {
      const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      return new Date(`${istDate}T23:59:59.999+05:30`);
    }
    const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    return new Date(`${istDate}T00:00:00.000+05:30`);
  };
  return {
    start: parseBound(startStr, false),
    end: parseBound(endStr || startStr, true)
  };
};

export const ACTIVE_INCOME_QUERY = {
  isDeleted: { $ne: true },
  status: { $nin: ['Inactive', 'Cancelled', 'Proforma', 'Draft'] }
};

export const NON_REJECTED_EXPENSE_QUERY = {
  status: { $nin: ['REJECTED', 'rejected'] }
};

export const getPaidIncomeAmount = (inc) => {
  if (!inc) return 0;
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

export const getCashCapitalAmount = (cap) => {
  if (!cap) return 0;
  const totalCap = Number(cap.totalCapital || 0) || (Number(cap.amount || 0) + Number(cap.openingBalance || 0));
  const logs = Array.isArray(cap.paymentLogs) ? cap.paymentLogs : [];
  if (logs.length === 0) {
    return isCashMode(cap.paymentMethod) ? totalCap : 0;
  }
  const logsSum = logs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const basePrincipal = Math.max(0, Math.round((totalCap - logsSum) * 100) / 100);
  const cashLogs = logs
    .filter(l => isCashMode(l.paymentMethod))
    .reduce((s, l) => s + (Number(l.amount) || 0), 0);
  return Math.round(((isCashMode(cap.paymentMethod) ? basePrincipal : 0) + cashLogs) * 100) / 100;
};

export const getAllocatedSupplierPaymentMap = ({
  vendors = [],
  jobs = [],
  supplierCredits = [],
  expenses = [],
  includeOpeningBalance = false
} = {}) => {
  const allocatedBySpId = {};
  const addAlloc = (spId, amt) => {
    if (!spId) return;
    const key = String(spId);
    allocatedBySpId[key] = (allocatedBySpId[key] || 0) + (Number(amt) || 0);
  };

  if (includeOpeningBalance) {
    for (const v of (vendors || [])) {
      for (const p of (v.openingBalancePayments || [])) {
        addAlloc(p.supplierPaymentId, p.amount);
      }
    }
  }

  for (const job of (jobs || [])) {
    for (const item of (job.purchasesAndExpenses || [])) {
      const payments = Array.isArray(item.payments) ? item.payments : [];
      if (payments.length > 0) {
        for (const p of payments) addAlloc(p.supplierPaymentId, p.amount);
      } else if (item.creditSettlement?.supplierPaymentId) {
        addAlloc(item.creditSettlement.supplierPaymentId, item.creditSettlement.settledAmount || item.amount);
      }
    }
  }

  for (const c of (supplierCredits || [])) {
    const payments = Array.isArray(c.payments) ? c.payments : [];
    if (payments.length > 0) {
      for (const p of payments) addAlloc(p.supplierPaymentId, p.amount);
    } else if (c.supplierPaymentId) {
      addAlloc(c.supplierPaymentId, c.settledAmount || c.amount);
    }
  }

  for (const exp of (expenses || [])) {
    for (const p of (exp.creditPayments || [])) {
      addAlloc(p.supplierPaymentId, p.amount);
    }
  }

  return allocatedBySpId;
};

/**
 * Computes FIFO unallocated SupplierPayment chunks (Available Advance) per vendor.
 * Subtracts allocations across ALL 4 sources (including Vendor.openingBalancePayments).
 */
export const getVendorAdvancePools = ({
  vendors = [],
  payments = [],
  jobs = [],
  supplierCredits = [],
  expenses = []
} = {}) => {
  const allocatedBySpId = getAllocatedSupplierPaymentMap({
    vendors,
    jobs,
    supplierCredits,
    expenses,
    includeOpeningBalance: true
  });

  const sortedPayments = [...(payments || [])].sort(
    (a, b) => new Date(a.date || a.createdAt || 0) - new Date(b.date || b.createdAt || 0)
  );

  const poolsByVendor = {};
  for (const sp of sortedPayments) {
    const vId = String(sp.vendor);
    const totalAmt = Number(sp.amount || 0);
    const allocAmt = Number(allocatedBySpId[String(sp._id)] || 0);
    const remaining = Math.max(0, Math.round((totalAmt - allocAmt) * 100) / 100);
    if (remaining <= 0) continue;

    if (!poolsByVendor[vId]) {
      poolsByVendor[vId] = { availableAdvance: 0, chunks: [] };
    }
    poolsByVendor[vId].availableAdvance = Math.round((poolsByVendor[vId].availableAdvance + remaining) * 100) / 100;
    poolsByVendor[vId].chunks.push({ sp, remaining });
  }

  return poolsByVendor;
};

/**
 * Loads all unallocated SupplierPayment chunks across vendors using a single shared query path.
 */
export const loadSupplierAdvanceChunks = async () => {
  const [vendors, jobs, payments, supplierCredits, expensesRaw] = await Promise.all([
    Vendor.find({ isActive: true }, { openingBalancePayments: 1, name: 1 }).lean(),
    FabricationJob.find({ 'purchasesAndExpenses.0': { $exists: true } }, { purchasesAndExpenses: 1 }).lean(),
    SupplierPayment.find({}).lean(),
    SupplierCredit.find({}).lean(),
    Expense.find({
      'syncSource.fabricationItemId': null,
      $or: [{ paymentMode: /credit/i }, { status: 'PENDING' }, { 'creditPayments.0': { $exists: true } }]
    }, { amount: 1, paymentMode: 1, status: 1, creditPayments: 1, creditSettledAmount: 1, creditSettlementBreakdown: 1, syncSource: 1, isPurchase: 1, type: 1 }).lean()
  ]);

  const pools = getVendorAdvancePools({
    vendors,
    payments,
    jobs,
    supplierCredits,
    expenses: expensesRaw.filter(isStandaloneCreditExpense)
  });

  const chunks = [];
  Object.values(pools).forEach(pool => {
    (pool.chunks || []).forEach(({ sp, remaining }) => {
      chunks.push({
        sp,
        remaining,
        date: sp.date || sp.createdAt,
        isCash: isCashMode(sp.paymentMode)
      });
    });
  });

  return chunks;
};

export const sumSupplierAdvanceChunksInRange = (chunks = [], startDate = null, endDate = null) => {
  let totalAdvance = 0;
  let cashAdvance = 0;
  for (const ch of chunks) {
    const dt = new Date(ch.date);
    if (Number.isNaN(dt.getTime())) continue;
    if (startDate && dt < startDate) continue;
    if (endDate && dt > endDate) continue;
    totalAdvance += Number(ch.remaining || 0);
    if (ch.isCash) cashAdvance += Number(ch.remaining || 0);
  }
  return {
    totalAdvance: Math.round(totalAdvance * 100) / 100,
    cashAdvance: Math.round(cashAdvance * 100) / 100
  };
};

/**
 * Computes post-reconciliation Cash vs Bank outflows for Vendor Opening Balance payments.
 * Unallocated Supplier Advances are already included in P&L / retainedSurplus / rawLedgerCash
 * directly, so only Vendor Opening Balance settlements (non-operating debt) are adjusted here.
 */
export const getPostAnchorNonOpVendorOutflows = ({
  anchorDate = null,
  vendors = []
}) => {
  if (!anchorDate) return { cashOutflow: 0, bankOutflow: 0 };
  const anchorMs = new Date(anchorDate).getTime();
  if (Number.isNaN(anchorMs)) return { cashOutflow: 0, bankOutflow: 0 };

  let cashOutflow = 0;
  let bankOutflow = 0;
  for (const v of (vendors || [])) {
    for (const p of (v.openingBalancePayments || [])) {
      const pMs = new Date(p.createdAt || p.date).getTime();
      if (Number.isNaN(pMs) || pMs <= anchorMs) continue;
      const amt = Number(p.amount || 0);
      if (amt <= 0) continue;
      if (isCashMode(p.paymentMode)) cashOutflow += amt;
      else bankOutflow += amt;
    }
  }

  return {
    cashOutflow: Math.round(cashOutflow * 100) / 100,
    bankOutflow: Math.round(bankOutflow * 100) / 100
  };
};

/**
 * Normalizes payment mode from Fabrication / Accounts forms to Expense enum values
 */
export const normalizePaymentMode = (mode) => {
  const m = String(mode || 'Cash').trim();
  if (/^upi/i.test(m)) return 'UPI';
  if (/^cash$/i.test(m)) return 'Cash';
  if (/^bank transfer$/i.test(m) || /^bank$/i.test(m)) return 'Bank Transfer';
  if (/^cheque$/i.test(m)) return 'Cheque';
  if (/^credit/i.test(m)) return 'Credit/Pay Later';
  return 'Cash';
};

export const isStandaloneCreditExpense = (e) => {
  if (!e || e.syncSource?.fabricationItemId) return false;
  if (e.syncSource?.module === 'EmployeeAdvance') return false;
  const hasCreditMode = /credit/i.test(e.paymentMode || '');
  const hasCreditPayments = Array.isArray(e.creditPayments) && e.creditPayments.length > 0;
  const isPendingPurchase = Boolean(e.isPurchase || e.type === 'Purchase') && e.status === 'PENDING';
  return hasCreditMode || hasCreditPayments || isPendingPurchase;
};

export const getExpenseCreditPaidAndDue = (exp) => {
  const amt = Number(exp?.amount || 0);
  const creditPayments = Array.isArray(exp?.creditPayments) ? exp.creditPayments : [];
  let paid = 0;
  let cashPaid = 0;

  if (creditPayments.length > 0) {
    paid = Math.round(creditPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
    cashPaid = Math.round(
      creditPayments
        .filter(p => isCashMode(p.paymentMode))
        .reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
    ) / 100;
  } else if (typeof exp?.creditSettledAmount === 'number') {
    paid = Math.min(amt, Math.max(0, Math.round(exp.creditSettledAmount * 100) / 100));
    cashPaid = Math.min(paid, Math.max(0, Number(exp.creditSettlementBreakdown?.cashAmount || 0)));
  } else if (/credit/i.test(exp?.paymentMode || '') || exp?.status === 'PENDING') {
    if (exp?.status === 'APPROVED') {
      paid = amt;
      cashPaid = 0;
    } else {
      paid = 0;
      cashPaid = 0;
    }
  } else {
    paid = amt;
    cashPaid = isCashMode(exp?.paymentMode) ? amt : 0;
  }

  paid = Math.min(amt, Math.max(0, paid));
  const bankPaid = Math.max(0, Math.round((paid - cashPaid) * 100) / 100);
  const due = Math.max(0, Math.round((amt - paid) * 100) / 100);
  const isPendingCredit = (/credit/i.test(exp?.paymentMode || '') && exp?.status !== 'APPROVED') || exp?.status === 'PENDING' || due > 0;
  const isSettled = due === 0 && (creditPayments.length > 0 || exp?.status === 'APPROVED');

  return { amt, paid, due, cashPaid, bankPaid, payments: creditPayments, isPendingCredit, isSettled };
};

export const recalculateStandaloneExpenseCreditSettlement = (exp) => {
  if (!exp) return exp;
  const payments = Array.isArray(exp.creditPayments) ? exp.creditPayments : [];
  const totalPaid = Math.round(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
  const cashAmount = Math.round(
    payments.filter(p => isCashMode(p.paymentMode)).reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
  ) / 100;
  const bankAmount = Math.max(0, Math.round((totalPaid - cashAmount) * 100) / 100);
  const origAmount = Number(exp.amount || 0);
  const due = Math.max(0, Math.round((origAmount - totalPaid) * 100) / 100);

  exp.creditSettledAmount = totalPaid;
  exp.creditSettlementBreakdown = { cashAmount, bankAmount };
  exp.status = due === 0 && payments.length > 0 ? 'APPROVED' : 'PENDING';
  if (payments.length > 0) {
    exp.actionAt = payments[payments.length - 1].date || new Date();
  }
  return exp;
};

export const getUnsettledPurchaseCreditAmount = (exp) => {
  if (!exp) return 0;
  const isUnsettledFlag = (/credit/i.test(exp.paymentMode || '') && exp.status !== 'APPROVED') || exp.status === 'PENDING';
  if (!isUnsettledFlag) return 0;
  return getExpenseCreditPaidAndDue(exp).due;
};

export const getCashPurchaseOutflow = (exp) => {
  if (!exp) return 0;
  return getExpenseCreditPaidAndDue(exp).cashPaid;
};

export const getSupplierCreditSettledOutflow = (credits = [], startDate = null, endDate = null) => {
  let totalPaid = 0;
  let cashPaid = 0;
  let unsettledDue = 0;

  const inRange = (d) => {
    if (!startDate && !endDate) return true;
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return false;
    if (startDate && dt < startDate) return false;
    if (endDate && dt > endDate) return false;
    return true;
  };

  for (const c of (credits || [])) {
    const info = getSupplierCreditPaidAndDue(c);
    if (inRange(c.date || c.createdAt)) {
      unsettledDue += info.due;
    }
    if (info.payments.length > 0) {
      for (const p of info.payments) {
        if (inRange(p.date || p.createdAt || c.settledDate)) {
          const pAmt = Number(p.amount) || 0;
          totalPaid += pAmt;
          if (isCashMode(p.paymentMode)) cashPaid += pAmt;
        }
      }
    } else if (info.paid > 0 && inRange(c.settledDate || c.updatedAt || c.date)) {
      totalPaid += info.paid;
      if (isCashMode(c.settledPaymentMode)) cashPaid += info.paid;
    }
  }

  return {
    totalPaid: Math.round(totalPaid * 100) / 100,
    cashPaid: Math.round(cashPaid * 100) / 100,
    unsettledDue: Math.round(unsettledDue * 100) / 100
  };
};

export const aggregateVendorCreditBalances = ({
  vendors = [],
  jobs = [],
  payments = [],
  credits = [],
  standaloneCreditExpenses = []
}) => {
  const paymentsByVendor = {};
  (payments || []).forEach(p => {
    const vId = String(p.vendor);
    paymentsByVendor[vId] = (paymentsByVendor[vId] || 0) + Number(p.amount || 0);
  });

  const creditsByVendor = {};
  const creditsDueByVendor = {};
  const creditsCountByVendor = {};
  (credits || []).forEach(c => {
    const vId = String(c.vendor);
    const { amt, due } = getSupplierCreditPaidAndDue(c);
    creditsByVendor[vId] = (creditsByVendor[vId] || 0) + amt;
    creditsDueByVendor[vId] = (creditsDueByVendor[vId] || 0) + due;
    creditsCountByVendor[vId] = (creditsCountByVendor[vId] || 0) + 1;
  });

  const vendorStats = {};
  const vendorRegexMap = {};
  (vendors || []).forEach(v => {
    const vId = String(v._id);
    vendorStats[vId] = {
      count: 0,
      totalAmount: 0,
      creditPurchases: 0,
      workspacePendingDue: 0,
      standaloneTotal: 0,
      standaloneCreditTotal: 0,
      standaloneDue: 0,
      standaloneCount: 0
    };
    vendorRegexMap[vId] = buildExactVendorNameRegex(v.name);
  });

  (jobs || []).forEach(job => {
    (job.purchasesAndExpenses || []).forEach(item => {
      if (!item.vendor && !(item.vendorName || '').trim()) return;
      vendors.forEach(v => {
        const vId = String(v._id);
        if (doesItemMatchVendor(item, v, vendorRegexMap[vId])) {
          const stats = vendorStats[vId];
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
          }
        }
      });
    });
  });

  (standaloneCreditExpenses || []).forEach(exp => {
    if (!isStandaloneCreditExpense(exp)) return;
    const paidTo = String(exp.paidTo || '').trim();
    if (!paidTo) return;
    const expInfo = getExpenseCreditPaidAndDue(exp);
    vendors.forEach(v => {
      const vId = String(v._id);
      if (vendorRegexMap[vId].test(paidTo)) {
        const stats = vendorStats[vId];
        stats.standaloneCount += 1;
        stats.standaloneTotal += expInfo.amt;
        stats.standaloneCreditTotal += expInfo.amt;
        stats.standaloneDue += expInfo.due;
      }
    });
  });

  const poolsByVendor = getVendorAdvancePools({
    vendors,
    payments,
    jobs,
    supplierCredits: credits,
    expenses: standaloneCreditExpenses
  });

  let totalSupplierCreditPayable = 0;
  let totalSupplierAdvance = 0;
  const enrichedVendors = (vendors || []).map(v => {
    const vId = String(v._id);
    const obSummary = getOpeningBalanceSummary(v);
    const ob = obSummary.ob;
    const limit = Number(v.creditLimit || 0);
    const terms = Number(v.paymentTermsDays || 30);
    const stats = vendorStats[vId];
    const recordedSupplierPayments = paymentsByVendor[vId] || 0;
    const directCredit = creditsByVendor[vId] || 0;
    const directCount = creditsCountByVendor[vId] || 0;
    const directCreditsDue = Math.round((creditsDueByVendor[vId] || 0) * 100) / 100;
    const standaloneDue = Math.round(stats.standaloneDue * 100) / 100;

    const totalCreditPurchases = stats.creditPurchases + directCredit + stats.standaloneCreditTotal;
    const grossCreditBalance = Math.round((obSummary.due + directCreditsDue + stats.workspacePendingDue + standaloneDue) * 100) / 100;
    const availableAdvance = Math.round((poolsByVendor[vId]?.availableAdvance || 0) * 100) / 100;
    const balance = Math.round((grossCreditBalance - availableAdvance) * 100) / 100;
    const totalPaid = Math.max(
      recordedSupplierPayments,
      obSummary.paid + (totalCreditPurchases - (directCreditsDue + stats.workspacePendingDue + standaloneDue))
    );

    if (balance > 0) {
      totalSupplierCreditPayable = Math.round((totalSupplierCreditPayable + balance) * 100) / 100;
    }
    if (availableAdvance > 0) {
      totalSupplierAdvance = Math.round((totalSupplierAdvance + availableAdvance) * 100) / 100;
    }

    let status = 'SETTLED';
    if (balance > 0) {
      status = limit > 0 && balance > limit ? 'LIMIT_EXCEEDED' : 'DUE';
    } else if (balance < 0) {
      status = 'ADVANCE';
    }

    return {
      ...v,
      openingBalance: ob,
      openingBalancePaid: obSummary.paid,
      openingBalanceDue: obSummary.due,
      creditLimit: limit,
      paymentTermsDays: terms,
      purchaseCount: stats.count + directCount + stats.standaloneCount,
      totalPurchasesAmount: stats.totalAmount + directCredit + stats.standaloneTotal,
      creditPurchasesAmount: totalCreditPurchases,
      totalPaidAmount: totalPaid,
      grossCreditBalance,
      availableAdvance,
      creditBalance: balance,
      creditStatus: status
    };
  });

  return { enrichedVendors, totalSupplierCreditPayable, totalSupplierAdvance };
};

/**
 * 1. Sync Job Quotation & Client Payments to Income collection (Single Source of Truth)
 * Maps job quotation to the Sales Invoice and job.clientPayments to income.payments array.
 * This guarantees 1:1 payment matching in Income tab without double-counting.
 */
export const syncQuotationToSales = async (job) => {
  if (!job || job.jobId === 'FAB-GLOBAL-CONFIG') return null;

  try {
    const totalQuotation = Number(job.financials?.totalQuotation || 0);
    const totalReceived = Number(job.financials?.totalAmountReceived || 0);
    const balanceDue = Number(job.financials?.balanceDue !== undefined ? job.financials.balanceDue : (totalQuotation - totalReceived));

    const status = recalculateIncomeStatus({
      totalCollected: totalReceived,
      totalBilled: totalQuotation
    });

    const lineItems = (job.quotationItems || []).map(item => ({
      description: item.description + (item.material ? ` (${item.material})` : ''),
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.unitPrice) || 0,
      amount: Number(item.amount) || 0
    }));

    // Map each client payment directly into income.payments subdocument array
    const payments = (job.clientPayments || []).map((p) => {
      const payMode = normalizePaymentMode(p.paymentMode);
      const recNo = p.transactionReference || `RCP-${job.jobId}-${String(p._id).slice(-4)}`;
      return {
        _id: p._id,
        receiptNo: recNo,
        receiptDate: p.date || new Date(),
        amount: Number(p.amount || 0),
        paymentMethod: payMode,
        notes: p.notes || (p.receivedBy ? `Received by: ${p.receivedBy}` : ''),
        createdAt: p.createdAt || p.date || new Date()
      };
    });

    // Clean up any legacy standalone direct receipts for this job to prevent double-counting
    await Income.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': job.jobId,
      'syncSource.fabricationItemId': { $ne: null }
    });

    // Find existing quotation sales record for this job
    let incomeRecord = await Income.findOne({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': job.jobId,
      'syncSource.fabricationItemId': null
    });

    const workDescription = (job.quotationItems && job.quotationItems.length > 0)
      ? job.quotationItems.map(item => item.description + (item.material ? ` (${item.material})` : '')).join(', ')
      : (job.jobTitle || `Fabrication: ${job.clientName}`);

    const incomeData = {
      title: workDescription,
      amount: Number(job.financials?.grossQuotation || totalQuotation),
      totalAmount: totalQuotation,
      receiptAmount: totalReceived,
      department: 'Fabrication',
      sourceType: 'Fabrication',
      client: job.client || null,
      clientName: job.clientName || 'Direct Client',
      referenceNo: job.jobId,
      orderNumber: job.jobId,
      date: job.startDate || job.createdAt || new Date(),
      status,
      isDirectReceipt: false,
      isDeleted: false,
      notes: job.notes || 'Auto-synced fabrication quotation',
      lineItems,
      discountAmount: Number(job.financials?.discountAmount || 0),
      payments,
      syncSource: {
        module: 'Fabrication',
        fabricationJobId: job.jobId,
        fabricationItemId: null,
        isAutoSynced: true
      }
    };

    if (incomeRecord) {
      Object.assign(incomeRecord, incomeData);
      incomeRecord.payments = payments;
      incomeRecord.markModified('payments');
      await incomeRecord.save();
    } else {
      incomeRecord = await Income.create(incomeData);
    }

    return incomeRecord;
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error syncing quotation for ${job?.jobId}:`, error);
    return null;
  }
};

/**
 * 2. Sync Client Payment to Income (updates payments array on main invoice atomically)
 */
export const syncClientPaymentToIncome = async (job, payment) => {
  if (!job || job.jobId === 'FAB-GLOBAL-CONFIG') return null;
  return await syncQuotationToSales(job);
};

/**
 * Delete a client payment from Income collection (re-syncs payments array on main invoice)
 */
export const deleteClientPaymentFromIncome = async (paymentId, job) => {
  if (!job || job.jobId === 'FAB-GLOBAL-CONFIG') return null;
  return await syncQuotationToSales(job);
};

/**
 * 3. Sync Purchase or Operational Expense to Expense collection
 */
export const syncPurchaseOrExpense = async (job, item) => {
  if (!job || !item || job.jobId === 'FAB-GLOBAL-CONFIG') return null;

  try {
    const isPurchase = item.type === 'Purchase';
    const amount = Number(item.amount || 0);
    const payMode = normalizePaymentMode(item.paymentMode);

    // Resolve or find corresponding ExpenseCategory
    const targetCategoryName = item.category || (isPurchase ? 'Inventory & Purchase' : 'Maintenance');
    let categoryDoc = await ExpenseCategory.findOne({ name: { $regex: new RegExp(`^${escapeRegex(targetCategoryName)}$`, 'i') } });
    if (!categoryDoc && isPurchase) {
      categoryDoc = await ExpenseCategory.findOne({ name: { $regex: /purchase|inventory/i } });
    }

    let expenseRecord = await Expense.findOne({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': item._id
    });

    const isCreditItem = /credit/i.test(item.paymentMode || '') || Boolean(item.isCreditPurchase);
    const isPendingCredit = /credit/i.test(item.paymentMode || '') && !item.creditSettlement?.isSettled;

    let creditSettledAmount = null;
    let creditSettlementBreakdown = { cashAmount: 0, bankAmount: 0 };

    if (isCreditItem) {
      const itemPayments = Array.isArray(item.payments) ? item.payments : [];
      if (itemPayments.length > 0) {
        const paidTotal = Math.round(itemPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
        const cashAmt = Math.round(
          itemPayments.filter(p => isCashMode(p.paymentMode)).reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
        ) / 100;
        creditSettledAmount = Math.min(amount, Math.max(0, paidTotal));
        creditSettlementBreakdown = {
          cashAmount: Math.min(creditSettledAmount, cashAmt),
          bankAmount: Math.max(0, Math.round((creditSettledAmount - Math.min(creditSettledAmount, cashAmt)) * 100) / 100)
        };
      } else if (item.creditSettlement?.isSettled) {
        const settledAmt = Math.min(amount, Number(item.creditSettlement.settledAmount || amount));
        const settledCash = isCashMode(item.creditSettlement.settledPaymentMode);
        creditSettledAmount = settledAmt;
        creditSettlementBreakdown = {
          cashAmount: settledCash ? settledAmt : 0,
          bankAmount: settledCash ? 0 : settledAmt
        };
      } else {
        creditSettledAmount = 0;
        creditSettlementBreakdown = { cashAmount: 0, bankAmount: 0 };
      }
    }

    const preservedRejected = expenseRecord && String(expenseRecord.status || '').toUpperCase() === 'REJECTED';
    const syncedStatus = preservedRejected ? 'REJECTED' : (isPendingCredit ? 'PENDING' : 'APPROVED');

    const expenseData = {
      date: item.date || new Date(),
      category: categoryDoc ? categoryDoc._id : null,
      categoryName: item.category || (isPurchase ? 'Fabrication Materials' : 'Fabrication Expenses'),
      isPurchase,
      type: isPurchase ? 'Purchase' : 'Expense',
      amount,
      totalAmount: amount,
      paymentMode: payMode,
      paidTo: item.vendorName || (isPurchase ? 'Material Vendor' : 'Service Provider'),
      description: `[${job.jobId}] ${item.itemDescription?.trim() || item.category || (isPurchase ? 'Material Purchase' : 'Operational Expense')}${item.billNumber ? ` (Bill #${item.billNumber})` : ''}`.trim(),
      attachment: item.receiptUrl || '',
      status: syncedStatus,
      creditSettledAmount,
      creditSettlementBreakdown,
      syncSource: {
        module: 'Fabrication',
        fabricationJobId: job.jobId,
        fabricationItemId: item._id,
        isAutoSynced: true
      }
    };

    if (expenseRecord) {
      Object.assign(expenseRecord, expenseData);
      await expenseRecord.save();
    } else {
      expenseRecord = await Expense.create(expenseData);
    }

    return expenseRecord;
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error syncing purchase/expense ${item?._id} for ${job?.jobId}:`, error);
    return null;
  }
};

/**
 * Delete a purchase or operational expense from Expense collection
 */
export const deletePurchaseOrExpense = async (itemId) => {
  try {
    await Expense.findOneAndDelete({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': itemId
    });
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error deleting expense for item ${itemId}:`, error);
  }
};

export const recalculatePurchaseCreditSettlement = (item) => {
  if (!item) return item;
  const payments = Array.isArray(item.payments) ? item.payments : [];
  const newTotalPaid = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const originalAmount = Number(item.amount || 0);
  const remainingBalance = Math.max(0, Math.round((originalAmount - newTotalPaid) * 100) / 100);

  item.paymentMode = 'Credit/Pay Later';
  item.isCreditPurchase = true;

  if (newTotalPaid > 0) {
    const latestPayment = payments[payments.length - 1] || {};
    item.creditSettlement = {
      isSettled: remainingBalance === 0,
      settledDate: latestPayment.date || item.creditSettlement?.settledDate || null,
      settledPaymentMode: latestPayment.paymentMode || item.creditSettlement?.settledPaymentMode || '',
      settledAmount: newTotalPaid,
      referenceNo: latestPayment.referenceNo || '',
      notes: latestPayment.notes || '',
      supplierPaymentId: latestPayment.supplierPaymentId || null
    };
  } else {
    item.creditSettlement = undefined;
  }

  return item;
};

export const collectSpAmountsFromPayments = (paymentsList = [], fallbackSpId = null, fallbackAmt = 0) => {
  const map = new Map();
  if (Array.isArray(paymentsList) && paymentsList.length > 0) {
    for (const p of paymentsList) {
      if (!p?.supplierPaymentId) continue;
      const key = String(p.supplierPaymentId);
      map.set(key, (map.get(key) || 0) + (Number(p.amount) || 0));
    }
  } else if (fallbackSpId) {
    map.set(String(fallbackSpId), Number(fallbackAmt) || 0);
  }
  return map;
};

export const cleanupOrphanedSupplierPayments = async (removedAmountBySpId = new Map(), SupplierPaymentModel = null) => {
  if (!SupplierPaymentModel || !(removedAmountBySpId instanceof Map) || removedAmountBySpId.size === 0) return;

  for (const [spId, removedAmt] of removedAmountBySpId.entries()) {
    if (!spId) continue;
    const sp = await SupplierPaymentModel.findById(spId).lean();
    if (!sp || sp.paymentType === 'ADVANCE') continue;
    if (Number(removedAmt || 0) + 0.01 < Number(sp.amount || 0)) continue;

    const [usedInOb, usedInJob, usedInCredit, usedInExp] = await Promise.all([
      Vendor.exists({ 'openingBalancePayments.supplierPaymentId': sp._id }),
      FabricationJob.exists({
        $or: [
          { 'purchasesAndExpenses.payments.supplierPaymentId': sp._id },
          { 'purchasesAndExpenses.creditSettlement.supplierPaymentId': sp._id }
        ]
      }),
      SupplierCredit.exists({
        $or: [{ supplierPaymentId: sp._id }, { 'payments.supplierPaymentId': sp._id }]
      }),
      Expense.exists({ 'creditPayments.supplierPaymentId': sp._id })
    ]);

    if (!usedInOb && !usedInJob && !usedInCredit && !usedInExp) {
      await SupplierPaymentModel.findByIdAndDelete(sp._id);
    }
  }
};

export const clearPurchaseSettlementPayments = async (item, SupplierPaymentModel, { deferCleanup = false } = {}) => {
  if (!item) return new Map();
  const removedMap = collectSpAmountsFromPayments(
    item.payments,
    item.creditSettlement?.supplierPaymentId,
    item.creditSettlement?.settledAmount || item.amount
  );

  item.payments = [];
  item.creditSettlement = undefined;

  if (!deferCleanup && removedMap.size > 0 && SupplierPaymentModel) {
    await cleanupOrphanedSupplierPayments(removedMap, SupplierPaymentModel);
  }

  return removedMap;
};

export const recalculateWageCreditSettlement = (wage) => {
  if (!wage) return wage;
  const payments = Array.isArray(wage.payments) ? wage.payments : [];
  const newTotalPaid = Math.round(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100;
  const gross = Number(wage.totalWage) || 0;
  const adv = Math.min(gross, Math.max(0, Number(wage.advanceDeducted) || 0));
  const netPayable = Math.max(0, Math.round((gross - adv) * 100) / 100);
  const remainingBalance = Math.max(0, Math.round((netPayable - newTotalPaid) * 100) / 100);

  wage.paymentMode = 'Credit/Pay Later';
  wage.isCreditWage = true;

  if (newTotalPaid > 0) {
    const latest = payments[payments.length - 1] || {};
    wage.creditSettlement = {
      isSettled: remainingBalance === 0,
      settledDate: latest.date || wage.creditSettlement?.settledDate || null,
      settledPaymentMode: latest.paymentMode || wage.creditSettlement?.settledPaymentMode || '',
      settledAmount: newTotalPaid,
      referenceNo: latest.referenceNo || '',
      notes: latest.notes || ''
    };
  } else {
    wage.creditSettlement = undefined;
  }

  return wage;
};

/**
 * 4. Sync Daily Wage to SalaryPayment & Expense collections
 */
export const syncWageToSalaryAndExpense = async (job, wage) => {
  if (!job || !wage || job.jobId === 'FAB-GLOBAL-CONFIG') return null;

  try {
    const totalWage = Number(wage.totalWage || 0);
    const advanceDeducted = Math.min(totalWage, Math.max(0, Number(wage.advanceDeducted || 0)));
    const netPayable = Math.max(0, Math.round((totalWage - advanceDeducted) * 100) / 100);
    const wageDate = wage.date ? new Date(wage.date) : new Date();
    const isCreditWage = /credit/i.test(wage.paymentMode || '') || Boolean(wage.isCreditWage);
    const wagePayments = Array.isArray(wage.payments) ? wage.payments : [];

    let creditSettledAmount = null;
    let creditSettlementBreakdown = { cashAmount: 0, bankAmount: 0 };
    let effectivePaidAmount = netPayable;
    let effectivePayMode = normalizePaymentMode(wage.paymentMode || 'Cash');
    let effectivePayDate = wageDate;
    let salaryStatus = 'COMPLETED';
    let expenseStatus = 'APPROVED';
    let expenseCreditPayments = [];

    if (isCreditWage) {
      if (wagePayments.length > 0) {
        const paidTotal = Math.round(wagePayments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
        const cashAmt = Math.round(
          wagePayments.filter(p => isCashMode(p.paymentMode)).reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
        ) / 100;
        creditSettledAmount = Math.min(netPayable, Math.max(0, paidTotal));
        creditSettlementBreakdown = {
          cashAmount: Math.min(creditSettledAmount, cashAmt),
          bankAmount: Math.max(0, Math.round((creditSettledAmount - Math.min(creditSettledAmount, cashAmt)) * 100) / 100)
        };
        const latest = wagePayments[wagePayments.length - 1] || {};
        effectivePayDate = latest.date ? new Date(latest.date) : wageDate;
        effectivePayMode = normalizePaymentMode(latest.paymentMode || 'Cash');
        expenseCreditPayments = wagePayments.map(p => ({
          date: p.date || wageDate,
          amount: Number(p.amount) || 0,
          paymentMode: normalizePaymentMode(p.paymentMode || 'Cash'),
          referenceNo: p.referenceNo || '',
          notes: p.notes || '',
          recordedBy: p.recordedBy || null
        }));
      } else if (wage.creditSettlement?.isSettled) {
        const settledAmt = Math.min(netPayable, Number(wage.creditSettlement.settledAmount || netPayable));
        const settledCash = isCashMode(wage.creditSettlement.settledPaymentMode);
        creditSettledAmount = settledAmt;
        creditSettlementBreakdown = {
          cashAmount: settledCash ? settledAmt : 0,
          bankAmount: settledCash ? 0 : settledAmt
        };
        effectivePayDate = wage.creditSettlement.settledDate ? new Date(wage.creditSettlement.settledDate) : wageDate;
        effectivePayMode = normalizePaymentMode(wage.creditSettlement.settledPaymentMode || 'Cash');
      } else {
        creditSettledAmount = 0;
        creditSettlementBreakdown = { cashAmount: 0, bankAmount: 0 };
        effectivePayMode = 'Credit/Pay Later';
      }

      effectivePaidAmount = creditSettledAmount;
      const remainingDue = Math.max(0, Math.round((netPayable - creditSettledAmount) * 100) / 100);
      const isSettled = remainingDue === 0 && (creditSettledAmount > 0 || netPayable === 0 || Boolean(wage.creditSettlement?.isSettled));
      salaryStatus = isSettled ? 'COMPLETED' : (creditSettledAmount > 0 ? 'PARTIALLY_PAID' : 'PENDING');
      expenseStatus = isSettled ? 'APPROVED' : 'PENDING';
    }

    const resolvedMonth = effectivePayDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    // 1. Sync to SalaryPayment collection (uses effectivePaidAmount so unpaid/advance wages are not double-counted)
    let salaryRecord = await SalaryPayment.findOne({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': wage._id
    });

    const salaryData = {
      employee: wage.employee || null,
      employeeName: wage.employeeName || 'Fabrication Worker',
      month: resolvedMonth,
      basicSalary: Number(wage.dailyRate || totalWage),
      totalEarnings: totalWage,
      advanceSalary: advanceDeducted,
      totalDeductions: advanceDeducted,
      paidAmount: effectivePaidAmount,
      paymentDate: effectivePayDate,
      paymentMode: effectivePayMode,
      department: 'Fabrication',
      designation: wage.shiftType ? `Fabrication Worker - ${wage.shiftType}` : 'Fabrication Worker',
      remarks: `Job: ${job.jobId} - ${wage.workDescription || ''}${wage.overtimeHours ? ` (OT: ${wage.overtimeHours} hrs)` : ''}${advanceDeducted > 0 ? ` [Adv Deducted: ₹${advanceDeducted}]` : ''}${isCreditWage && netPayable > effectivePaidAmount ? ` [Credit Due: ₹${Math.round((netPayable - effectivePaidAmount) * 100) / 100}]` : ''}`.trim(),
      status: salaryStatus,
      syncSource: {
        module: 'Fabrication',
        fabricationJobId: job.jobId,
        fabricationItemId: wage._id,
        isAutoSynced: true
      }
    };

    if (salaryRecord) {
      Object.assign(salaryRecord, salaryData);
      await salaryRecord.save();
    } else {
      salaryRecord = await SalaryPayment.create(salaryData);
    }

    // 2. Sync to Expense collection under "Salary" Category for Day Book / Monthly P&L
    // Only create/keep Expense when netPayable > 0 so advance-covered wages do not double-deduct P&L
    let expenseRecord = await Expense.findOne({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': wage._id
    });

    if (netPayable > 0) {
      let salaryCategory = await ExpenseCategory.findOne({ name: { $regex: /^Salary$/i } });
      const preservedRejected = expenseRecord && String(expenseRecord.status || '').toUpperCase() === 'REJECTED';

      const expenseData = {
        date: wageDate,
        category: salaryCategory ? salaryCategory._id : null,
        categoryName: 'Salary',
        isPurchase: false,
        type: 'Salary',
        amount: netPayable,
        totalAmount: netPayable,
        paymentMode: isCreditWage ? 'Credit/Pay Later' : effectivePayMode,
        paidTo: wage.employeeName || 'Fabrication Worker',
        description: `Daily Wage: ${wage.employeeName} [${job.jobId}] - ${wage.workDescription || wage.shiftType || 'Work'}${advanceDeducted > 0 ? ` (Net after ₹${advanceDeducted} adv deduction)` : ''}`.trim(),
        salaryPaymentId: salaryRecord._id,
        status: preservedRejected ? 'REJECTED' : expenseStatus,
        creditSettledAmount,
        creditSettlementBreakdown,
        creditPayments: expenseCreditPayments,
        actionAt: isCreditWage && creditSettledAmount > 0 ? effectivePayDate : null,
        syncSource: {
          module: 'Fabrication',
          fabricationJobId: job.jobId,
          fabricationItemId: wage._id,
          isAutoSynced: true
        }
      };

      if (expenseRecord) {
        Object.assign(expenseRecord, expenseData);
        expenseRecord.creditPayments = expenseCreditPayments;
        expenseRecord.markModified('creditPayments');
        await expenseRecord.save();
      } else {
        expenseRecord = await Expense.create(expenseData);
      }
    } else if (expenseRecord) {
      await Expense.findByIdAndDelete(expenseRecord._id);
      expenseRecord = null;
    }

    return { salaryRecord, expenseRecord };
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error syncing wage ${wage?._id} for ${job?.jobId}:`, error);
    return null;
  }
};

/**
 * Delete a daily wage from SalaryPayment & Expense collections
 */
export const deleteWageFromSalaryAndExpense = async (wageId) => {
  try {
    await SalaryPayment.findOneAndDelete({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': wageId
    });
    await Expense.findOneAndDelete({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationItemId': wageId
    });
    await deleteAdvanceRecoveryByWageId(wageId);
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error deleting salary/expense for wage ${wageId}:`, error);
  }
};

/**
 * Syncs an Accounts-side SalaryPayment update/approval back to FabricationJob.dailyWages
 * so Workspace, SalaryPayment, Expense (creditPayments), CashBook, and P&L stay 1:1 aligned.
 */
export const syncAccountsSalaryUpdateToFabrication = async (salaryPayment, { actorId = null, rawBody = {} } = {}) => {
  if (
    !salaryPayment ||
    salaryPayment.syncSource?.module !== 'Fabrication' ||
    !salaryPayment.syncSource?.fabricationJobId ||
    !salaryPayment.syncSource?.fabricationItemId
  ) {
    return null;
  }

  const job = await FabricationJob.findOne({ jobId: salaryPayment.syncSource.fabricationJobId });
  if (!job) return null;

  const wage = job.dailyWages.id(salaryPayment.syncSource.fabricationItemId);
  if (!wage) return null;

  if (rawBody.employeeName !== undefined) {
    wage.employeeName = String(salaryPayment.employeeName || wage.employeeName || '').trim();
  }
  if (rawBody.totalEarnings !== undefined || rawBody.basicSalary !== undefined) {
    const nextTotal = Number(rawBody.totalEarnings ?? rawBody.basicSalary ?? wage.totalWage);
    if (!Number.isNaN(nextTotal) && nextTotal >= 0) {
      wage.totalWage = nextTotal;
    }
  }

  const gross = Number(wage.totalWage) || 0;
  const adv = Math.min(gross, Math.max(0, Number(wage.advanceDeducted) || 0));
  const netPayable = Math.max(0, Math.round((gross - adv) * 100) / 100);
  wage.netPayable = netPayable;

  const statusUpper = String(salaryPayment.status || '').toUpperCase();
  const cleanNonCreditMode = /credit/i.test(salaryPayment.paymentMode || '')
    ? 'Cash'
    : normalizePaymentMode(salaryPayment.paymentMode || 'Cash');
  const payDate = salaryPayment.paymentDate ? new Date(salaryPayment.paymentDate) : new Date();

  if (statusUpper === 'PENDING') {
    wage.paymentMode = 'Credit/Pay Later';
    wage.isCreditWage = true;
    wage.payments = [];
    wage.creditSettlement = undefined;
  } else if (statusUpper === 'PARTIALLY_PAID') {
    const targetPaid = Math.min(netPayable, Math.max(0, Math.round((Number(salaryPayment.paidAmount) || 0) * 100) / 100));
    wage.paymentMode = 'Credit/Pay Later';
    wage.isCreditWage = true;
    const existingLogs = Array.isArray(wage.payments) ? wage.payments : [];
    const existingPaid = Math.round(existingLogs.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;

    if (Math.abs(existingPaid - targetPaid) > 0.01) {
      if (targetPaid <= 0) {
        wage.payments = [];
      } else if (targetPaid > existingPaid) {
        wage.payments = [
          ...existingLogs,
          {
            date: payDate,
            amount: Math.round((targetPaid - existingPaid) * 100) / 100,
            paymentMode: cleanNonCreditMode,
            notes: salaryPayment.remarks || 'Partial payment recorded from Accounts',
            recordedBy: actorId
          }
        ];
      } else {
        wage.payments = [
          {
            date: payDate,
            amount: targetPaid,
            paymentMode: cleanNonCreditMode,
            notes: salaryPayment.remarks || 'Adjusted from Accounts',
            recordedBy: actorId
          }
        ];
      }
    }
    recalculateWageCreditSettlement(wage);
  } else if (statusUpper === 'COMPLETED' || statusUpper === 'APPROVED') {
    const wasCredit = Boolean(wage.isCreditWage) || /credit/i.test(wage.paymentMode || '');
    if (wasCredit) {
      const existingLogs = Array.isArray(wage.payments) ? wage.payments : [];
      const existingPaid = Math.round(existingLogs.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
      const rem = Math.max(0, Math.round((netPayable - existingPaid) * 100) / 100);
      if (rem > 0) {
        wage.payments = [
          ...existingLogs,
          {
            date: payDate,
            amount: rem,
            paymentMode: cleanNonCreditMode,
            notes: salaryPayment.remarks || 'Settled via Accounts',
            recordedBy: actorId
          }
        ];
      }
      recalculateWageCreditSettlement(wage);
    } else {
      wage.paymentMode = cleanNonCreditMode;
      wage.payments = [];
      wage.creditSettlement = undefined;
    }
  }

  await job.save();
  const savedWage = job.dailyWages.id(wage._id);
  await syncWageToSalaryAndExpense(job, savedWage);
  if (statusUpper === 'REJECTED') {
    await Promise.all([
      SalaryPayment.findByIdAndUpdate(salaryPayment._id, { status: 'REJECTED' }),
      Expense.updateMany({ salaryPaymentId: salaryPayment._id }, { $set: { status: 'REJECTED' } })
    ]);
  }
  return job;
};

/**
 * 5. Clean up all synchronized records when a fabrication job is deleted
 */
export const deleteEntireJobFinancials = async (jobId) => {
  try {
    await Income.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': jobId
    });
    await Expense.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': jobId
    });
    await SalaryPayment.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': jobId
    });
    await EmployeeAdvance.deleteMany({
      fabricationJobId: jobId,
      type: 'ADVANCE_RECOVERED'
    });
    console.log(`[FabricationAccountsSync] Cleaned up all accounts records for job ${jobId}`);
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error cleaning up financials for job ${jobId}:`, error);
  }
};

/**
 * 6. Sync an entire job (Quotation, Client Payments, Purchases, Wages)
 */
export const syncEntireJob = async (job) => {
  if (!job || job.jobId === 'FAB-GLOBAL-CONFIG') return null;

  try {
    // 1. Sync Quotation & all Client Payments into single Income document
    await syncQuotationToSales(job);

    // 2. Sync all Purchases & Expenses
    if (Array.isArray(job.purchasesAndExpenses)) {
      for (const item of job.purchasesAndExpenses) {
        await syncPurchaseOrExpense(job, item);
      }
    }

    // 3. Sync all Daily Wages
    if (Array.isArray(job.dailyWages)) {
      for (const wage of job.dailyWages) {
        await syncWageToSalaryAndExpense(job, wage);
      }
    }

    // 4. Prune orphaned synced Expense & SalaryPayment records no longer on this job
    const validPurchaseItemIds = (job.purchasesAndExpenses || []).map(i => i._id).filter(Boolean);
    const validWageIds = (job.dailyWages || []).map(w => w._id).filter(Boolean);
    const allValidItemIds = [...validPurchaseItemIds, ...validWageIds];

    await Expense.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': job.jobId,
      'syncSource.fabricationItemId': { $nin: allValidItemIds, $ne: null }
    });
    await SalaryPayment.deleteMany({
      'syncSource.module': 'Fabrication',
      'syncSource.fabricationJobId': job.jobId,
      'syncSource.fabricationItemId': { $nin: validWageIds, $ne: null }
    });

    return true;
  } catch (error) {
    console.error(`[FabricationAccountsSync] Error syncing entire job ${job?.jobId}:`, error);
    return false;
  }
};

/**
 * 7. Bulk Retroactive Sync for all existing customer fabrication jobs
 */
export const syncAllJobsToAccounts = async () => {
  try {
    const jobs = await FabricationJob.find({ jobId: { $ne: 'FAB-GLOBAL-CONFIG' } });
    console.log(`[FabricationAccountsSync] Starting sync for ${jobs.length} fabrication jobs...`);

    let syncedCount = 0;
    for (const job of jobs) {
      await syncEntireJob(job);
      syncedCount++;
    }

    console.log(`[FabricationAccountsSync] Successfully synced ${syncedCount} fabrication jobs to Accounts.`);
    return { success: true, totalJobs: jobs.length, syncedCount };
  } catch (error) {
    console.error('[FabricationAccountsSync] Error in syncAllJobsToAccounts:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Allocates from a vendor's FIFO Available Advance chunks (SupplierPayment pool).
 * When capToAvailable is true (purchase creation), caps allocation to available advance without erroring.
 */
export const buildAdvanceSettlementEntries = async ({
  vendor,
  amount,
  settleDate = new Date(),
  referenceNo = '',
  notes = '',
  recordedBy = null,
  defaultLabel = 'Adjusted from Supplier Advance',
  capToAvailable = false
}) => {
  const requested = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  if (!vendor || requested <= 0) {
    return { entries: [], appliedAmount: 0, availableAdvance: 0, remainingAdvance: 0 };
  }

  const regex = buildExactVendorNameRegex(vendor.name);
  const [payments, jobs, supplierCredits, expensesRaw] = await Promise.all([
    SupplierPayment.find({ vendor: vendor._id }).sort({ date: 1, createdAt: 1 }).lean(),
    FabricationJob.find(
      { $or: [{ 'purchasesAndExpenses.vendor': vendor._id }, { 'purchasesAndExpenses.vendorName': regex }] },
      { purchasesAndExpenses: 1 }
    ).lean(),
    SupplierCredit.find({ vendor: vendor._id }).lean(),
    Expense.find({
      paidTo: regex,
      'syncSource.fabricationItemId': null,
      $or: [{ paymentMode: /credit/i }, { status: 'PENDING' }, { 'creditPayments.0': { $exists: true } }]
    }).lean()
  ]);

  const pools = getVendorAdvancePools({
    vendors: [vendor],
    payments,
    jobs,
    supplierCredits,
    expenses: expensesRaw.filter(isStandaloneCreditExpense)
  });

  const pool = pools[String(vendor._id)] || { availableAdvance: 0, chunks: [] };
  const availableAdvance = Math.round((pool.availableAdvance || 0) * 100) / 100;

  if (!capToAvailable && availableAdvance + 0.001 < requested) {
    return {
      error: `Insufficient supplier advance balance. Available advance is ₹${availableAdvance.toLocaleString('en-IN')}.`
    };
  }

  const targetApply = capToAvailable ? Math.min(requested, availableAdvance) : requested;
  let toApply = Math.round(targetApply * 100) / 100;
  let appliedAmount = 0;
  const entries = [];

  for (const { sp, remaining } of pool.chunks) {
    if (toApply <= 0) break;
    const chunkAmt = Math.min(remaining, toApply);
    if (chunkAmt <= 0) continue;

    const roundedChunk = Math.round(chunkAmt * 100) / 100;
    entries.push({
      date: settleDate,
      amount: roundedChunk,
      paymentMode: sp.paymentMode || 'Bank Transfer',
      referenceNo: referenceNo || sp.referenceNo || 'ADV-ADJ',
      notes: notes ? `[Advance Adjusted] ${notes}` : defaultLabel,
      supplierPaymentId: sp._id,
      recordedBy
    });
    appliedAmount = Math.round((appliedAmount + roundedChunk) * 100) / 100;
    toApply = Math.round((toApply - roundedChunk) * 100) / 100;
  }

  return {
    entries,
    appliedAmount,
    availableAdvance,
    remainingAdvance: Math.max(0, Math.round((availableAdvance - appliedAmount) * 100) / 100)
  };
};

/**
 * Shared purchase-time advance settlement helper for both Workspace and Accounts purchases.
 * Deducts up to min(totalAmount, requestedAdvance || totalAmount) from vendor's FIFO advance pool
 * and creates a balance SupplierPayment only when a non-credit remainder is paid immediately.
 */
export const allocatePurchaseAdvanceAndBalance = async ({
  vendor,
  totalAmount,
  useAdvance = false,
  requestedAdvance = null,
  paymentMode = 'Cash',
  settleDate = new Date(),
  referenceNo = '',
  fabricationJobId = null,
  notes = '',
  recordedBy = null
}) => {
  const billAmount = Math.round((Number(totalAmount) || 0) * 100) / 100;
  if (!useAdvance || !vendor || billAmount <= 0) {
    return { appliedAdvance: 0, balanceDue: billAmount, remainingAdvance: 0, paymentEntries: [] };
  }

  const maxTarget = (requestedAdvance !== undefined && requestedAdvance !== null && requestedAdvance !== '')
    ? Math.min(billAmount, Math.max(0, Number(requestedAdvance) || 0))
    : billAmount;

  if (maxTarget <= 0) {
    return { appliedAdvance: 0, balanceDue: billAmount, remainingAdvance: 0, paymentEntries: [] };
  }

  const advResult = await buildAdvanceSettlementEntries({
    vendor,
    amount: maxTarget,
    settleDate,
    referenceNo,
    notes,
    recordedBy,
    defaultLabel: `Adjusted from Supplier Advance at purchase (₹${maxTarget})`,
    capToAvailable: true
  });

  if (advResult.error || advResult.appliedAmount <= 0) {
    return { appliedAdvance: 0, balanceDue: billAmount, remainingAdvance: advResult.availableAdvance || 0, paymentEntries: [] };
  }

  const appliedAdvance = advResult.appliedAmount;
  const balanceDue = Math.max(0, Math.round((billAmount - appliedAdvance) * 100) / 100);
  const paymentEntries = [...advResult.entries];
  const cleanMode = normalizePaymentMode(paymentMode);

  if (balanceDue > 0 && !/credit/i.test(paymentMode || '')) {
    const balanceSp = await SupplierPayment.create({
      vendor: vendor._id,
      vendorName: vendor.name,
      date: settleDate,
      amount: balanceDue,
      paymentMode: cleanMode,
      paymentType: 'SETTLEMENT',
      referenceNo: referenceNo ? String(referenceNo).trim() : '',
      fabricationJobId: fabricationJobId || null,
      notes: notes ? `${String(notes).trim()} (Balance after Advance)` : `Balance paid on purchase (${cleanMode})`,
      recordedBy
    });

    paymentEntries.push({
      date: settleDate,
      amount: balanceDue,
      paymentMode: cleanMode,
      referenceNo: balanceSp.referenceNo || '',
      notes: balanceSp.notes,
      supplierPaymentId: balanceSp._id,
      recordedBy
    });
  }

  return {
    appliedAdvance,
    balanceDue,
    remainingAdvance: advResult.remainingAdvance,
    paymentEntries
  };
};

let activeAutoLockPromise = null;
let lastAutoLockRunAt = 0;

/**
 * Transitions completed & settled FabricationJobs (30+ days old) to Read-Only Archive
 * without altering any financial figures.
 */
export const autoLockCompletedFabricationJobs = async ({ throttleMs = 0 } = {}) => {
  const nowMs = Date.now();
  if (throttleMs > 0 && lastAutoLockRunAt > 0 && (nowMs - lastAutoLockRunAt) < throttleMs) {
    return { lockedCount: 0, skipped: true };
  }
  if (activeAutoLockPromise) {
    return activeAutoLockPromise;
  }

  activeAutoLockPromise = (async () => {
    try {
      const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
      const cutoffMs = Date.now() - THIRTY_DAYS_MS;

      const candidates = await FabricationJob.find({
        jobId: { $nin: ['FAB-GLOBAL-CONFIG', 'FAB-CONFIG-MASTER'] },
        isReadOnly: { $ne: true },
        autoLockExempt: { $ne: true },
        'financials.balanceDue': { $lt: 0.5 }
      })
        .select('_id status completedAt deliveryDate startDate createdAt financials client')
        .populate('client', 'amountStatus completedAt updatedAt clientDate createdAt')
        .lean();

      const now = new Date();
      const bulkOps = [];

      for (const job of candidates) {
        const isCompleted = job.status === 'Completed' || job.client?.amountStatus === 'Completed';
        if (!isCompleted) continue;

        const pendingPurchaseCredit = Number(job.financials?.totalPurchaseCredit || 0);
        const pendingWageCredit = Number(job.financials?.totalWagePendingCredit || 0);
        if (pendingPurchaseCredit > 0 || pendingWageCredit > 0) continue;

        const effectiveCompletedDate = new Date(
          job.completedAt ||
          job.client?.completedAt ||
          job.deliveryDate ||
          job.client?.updatedAt ||
          job.startDate ||
          job.createdAt ||
          now
        );

        if (Number.isNaN(effectiveCompletedDate.getTime()) || effectiveCompletedDate.getTime() > cutoffMs) {
          continue;
        }

        bulkOps.push({
          updateOne: {
            filter: { _id: job._id, isReadOnly: { $ne: true } },
            update: {
              $set: {
                isReadOnly: true,
                readOnlyAt: now,
                completedAt: effectiveCompletedDate
              }
            }
          }
        });
      }

      if (bulkOps.length > 0) {
        await FabricationJob.bulkWrite(bulkOps, { ordered: false });
      }

      lastAutoLockRunAt = Date.now();
      return { lockedCount: bulkOps.length, skipped: false };
    } catch (err) {
      console.error('autoLockCompletedFabricationJobs Error:', err.message);
      return { lockedCount: 0, error: err.message };
    } finally {
      activeAutoLockPromise = null;
    }
  })();

  return activeAutoLockPromise;
};
