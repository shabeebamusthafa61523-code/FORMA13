import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, Hammer, Plus, Trash2, Edit3, Calendar, Users, 
  ShoppingCart, DollarSign, CheckCircle2, AlertCircle, Clock, 
  MapPin, Phone, Mail, FileText, Printer, Loader2, Save, X,
  CreditCard, ChevronRight, ChevronDown, Download, Percent, Receipt,
  Layers, ListPlus, CornerDownRight, Check, MessageCircle, Lock, LockOpen
} from 'lucide-react';
import { 
  getFabricationJobById,
  updateFabricationJob,
  deleteFabricationJob,
  toggleFabricationJobReadOnly,
  addQuotationItem,
  updateQuotationItem,
  deleteQuotationItem,
  addQuotationSubItem,
  updateQuotationSubItem,
  deleteQuotationSubItem,
  updateQuotationDiscount,
  addDailyWage,
  updateDailyWage,
  deleteDailyWage,
  settleJobWageCredit,
  deleteWagePaymentLog,
  getPendingEmployeeAdvance,
  addWageCredit,
  deleteWageCredit,
  addPurchaseExpense,
  updatePurchaseExpense,
  deletePurchaseExpense,
  settleJobPurchaseCredit,
  deletePurchasePaymentLog,
  addClientPayment,
  updateClientPayment,
  deleteClientPayment,
  getFabricationMaterials,
  getFabricationWorkScopes,
  getFabricationItemPresets,
  getFabricationVendors,
  getFabricationExpenseCategories
} from '../services/fabricationService';
import { useToast } from '../components/ToastProvider';
import { AMOUNT_STATUS_CONFIG } from '../utils/clientStatusUtils';
import ConfirmModal from '../components/ConfirmModal';
import QuotationInvoiceModal from '../components/fabrication/QuotationInvoiceModal';
import PurchaseExpenseInvoiceModal from '../components/fabrication/PurchaseExpenseInvoiceModal';
import OverallFabricationLedgerModal from '../components/fabrication/OverallFabricationLedgerModal';
import ExpenseCategoryModal, { DEFAULT_FABRICATION_CATEGORIES } from '../components/fabrication/ExpenseCategoryModal';
import DescriptionVendorModal, { DEFAULT_DESCRIPTIONS, DEFAULT_VENDORS } from '../components/fabrication/DescriptionVendorModal';
import QuotationMaterialModal, { DEFAULT_FABRICATION_MATERIALS } from '../components/fabrication/QuotationMaterialModal';
import WorkScopeModal, { DEFAULT_WORK_SCOPE_DESCRIPTIONS } from '../components/fabrication/WorkScopeModal';
import PaymentReceiptModal from '../components/fabrication/PaymentReceiptModal';
import QuotationUnitModal, { DEFAULT_FABRICATION_UNITS } from '../components/fabrication/QuotationUnitModal';
import { getVendors } from '../services/accountsService';

const UNIT_OPTIONS = [
  'Sq.Ft',
  'Inches',
  'Feet',
  'Kg',
  'Nos',
  'Lengths',
  'Meters',
  'Tons',
  'Box',
  'Litres',
  'Lumpsum',
  'Hours',
  'Days'
];

const EXPENSE_CATEGORIES = [
  'Raw Material (MS/SS Steel)',
  'Pipes & Tubes',
  'Plates & Sheets',
  'Consumables (Welding Rods/Grinding)',
  'Industrial Gas (Oxygen/CO2/Argon)',
  'Hardware & Fasteners',
  'Primer & Painting',
  'Transport & Freight',
  'Crane / Scaffolding Hire',
  'Tools & Equipment Repair',
  'Site Refreshment / Food',
  'Miscellaneous'
];

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'];
const SHIFT_TYPES = ['Full Day', 'Half Day', 'Overtime', 'Piece Rate'];

const formatCurrency = (val) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(val || 0);
};

const formatDate = (dateStr) => {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (e) {
    return dateStr;
  }
};

const groupWagesByDate = (dailyWages = []) => {
  if (!dailyWages || !dailyWages.length) return [];
  const sorted = [...dailyWages].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const groups = [];
  const map = new Map();

  for (const wage of sorted) {
    let key = 'undated';
    let displayDate = 'Undated';
    if (wage.date) {
      const d = new Date(wage.date);
      if (!isNaN(d.getTime())) {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        displayDate = formatDate(wage.date);
      }
    }

    if (!map.has(key)) {
      const newGroup = {
        key,
        displayDate,
        rawDate: wage.date,
        entries: [],
        totalWage: 0,
      };
      map.set(key, newGroup);
      groups.push(newGroup);
    }

    const grp = map.get(key);
    grp.entries.push(wage);
    grp.totalWage += Number(wage.totalWage || 0);
  }

  return groups;
};

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const FabricationJobDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [togglingReadOnly, setTogglingReadOnly] = useState(false);

  const isReadOnlyJob = Boolean(job?.isReadOnly);

  const canManageArchiveLock = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      const role = String(u?.role || '').toLowerCase().trim();
      const roleId = String(u?.role_id || u?.roleId || '').trim();
      return Boolean(
        u?.isSuperAdmin ||
        u?.is_super_admin ||
        ['0', '1', '2'].includes(roleId) ||
        ['superadmin', 'super admin', 'admin', 'md', 'coo'].includes(role) ||
        role.includes('super')
      );
    } catch {
      return false;
    }
  }, []);

  const handleToggleReadOnlyLock = async (nextReadOnly) => {
    if (!job?._id) return;
    setTogglingReadOnly(true);
    try {
      const res = await toggleFabricationJobReadOnly(job._id, nextReadOnly);
      if (res && res.success && res.data) {
        setJob(res.data);
        showToast(
          nextReadOnly
            ? 'Project moved to Read-Only Archive'
            : 'Project unlocked for editing',
          'success'
        );
      } else {
        showToast(res?.message || 'Failed to update archive lock', 'error');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to update archive lock', 'error');
    } finally {
      setTogglingReadOnly(false);
    }
  };

  // Staff members for employee selection dropdown
  const [employees, setEmployees] = useState([]);

  // Purchases filter pill: 'All' | 'Purchase' | 'Expense'
  const [expenseFilter, setExpenseFilter] = useState('All');
  const [hideTableQtyUnit, setHideTableQtyUnit] = useState(false);

  // Modals state for EDIT operations
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState(false);
  const [editingQuotationItem, setEditingQuotationItem] = useState(null);
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [isPurchaseInvoiceOpen, setIsPurchaseInvoiceOpen] = useState(false);
  const [isOverallLedgerOpen, setIsOverallLedgerOpen] = useState(false);

  // Sub-items expansion & inline entry state in Quotation & Work Measurements
  const [expandedItemIds, setExpandedItemIds] = useState(new Set());
  const [inlineSubForms, setInlineSubForms] = useState({});
  const [addingSubItemLoading, setAddingSubItemLoading] = useState({});
  const [modalNewSub, setModalNewSub] = useState({ title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' });

  // Overall Quotation Discount state
  const [overallDiscount, setOverallDiscount] = useState({ type: 'fixed', value: '' });
  const [savingDiscount, setSavingDiscount] = useState(false);

// Wage Credit state & modal
  const [isWageCreditModalOpen, setIsWageCreditModalOpen] = useState(false);
  const [savingWageCredit, setSavingWageCredit] = useState(false);
  const [wageCreditForm, setWageCreditForm] = useState({
    date: new Date().toISOString().split('T')[0],
    employee: '',
    employeeName: 'General / Advance',
    amount: '',
    notes: ''
  });

  const [isWageModalOpen, setIsWageModalOpen] = useState(false);
  const [editingWage, setEditingWage] = useState(null);

  // Daily Wage Credit Settlement & Payment Logs Modal
  const [wageToSettle, setWageToSettle] = useState(null);
  const [isSettleWageModalOpen, setIsSettleWageModalOpen] = useState(false);
  const [wageSettleSubmitting, setWageSettleSubmitting] = useState(false);
  const [wageSettleForm, setWageSettleForm] = useState({
    amount: '',
    paymentMode: 'Cash',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: ''
  });

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  // Single Purchase Logs Modal State & Handlers
  const [selectedPurchaseForLogs, setSelectedPurchaseForLogs] = useState(null);
  const [isPurchaseLogsModalOpen, setIsPurchaseLogsModalOpen] = useState(false);
  const [logsInlineSettleForm, setLogsInlineSettleForm] = useState({
    amount: '',
    paymentMode: 'Bank Transfer',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: ''
  });
  const [logsInlineSubmitting, setLogsInlineSubmitting] = useState(false);

  const handleOpenPurchaseLogs = (entry) => {
    setSelectedPurchaseForLogs(entry);
    const orig = Number(entry.amount || 0);
    const paid = (entry.payments && entry.payments.length > 0)
      ? entry.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
      : (entry.creditSettlement?.isSettled ? Number(entry.creditSettlement?.settledAmount || orig) : (entry.paymentMode !== 'Credit/Pay Later' ? orig : 0));
    const due = Math.max(0, Math.round((orig - paid) * 100) / 100);

    setLogsInlineSettleForm({
      amount: String(due > 0 ? due : orig),
      paymentMode: 'Bank Transfer',
      date: new Date().toISOString().split('T')[0],
      referenceNo: entry.billNumber ? `SETTLE-${entry.billNumber}` : '',
      notes: ''
    });
    setIsPurchaseLogsModalOpen(true);
  };

  const handleConfirmLogsInlineSettle = async (e) => {
    e.preventDefault();
    if (!selectedPurchaseForLogs || !job) return;
    setLogsInlineSubmitting(true);
    try {
      const res = await settleJobPurchaseCredit(job._id, selectedPurchaseForLogs._id, {
        amount: Number(logsInlineSettleForm.amount),
        paymentMode: logsInlineSettleForm.paymentMode,
        date: logsInlineSettleForm.date,
        referenceNo: logsInlineSettleForm.referenceNo,
        notes: logsInlineSettleForm.notes
      });
      if (res && res.success) {
        showToast(res.message || 'Payment recorded successfully', 'success');
        setJob(res.data);
        const updatedItem = res.data.purchasesAndExpenses.find(p => p._id === selectedPurchaseForLogs._id);
        if (updatedItem) {
          setSelectedPurchaseForLogs(updatedItem);
          const orig = Number(updatedItem.amount || 0);
          const paid = (updatedItem.payments && updatedItem.payments.length > 0)
            ? updatedItem.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
            : (updatedItem.creditSettlement?.isSettled ? Number(updatedItem.creditSettlement?.settledAmount || orig) : (updatedItem.paymentMode !== 'Credit/Pay Later' ? orig : 0));
          const due = Math.max(0, Math.round((orig - paid) * 100) / 100);
          setLogsInlineSettleForm({
            amount: String(due > 0 ? due : orig),
            paymentMode: 'Bank Transfer',
            date: new Date().toISOString().split('T')[0],
            referenceNo: updatedItem.billNumber ? `SETTLE-${updatedItem.billNumber}` : '',
            notes: ''
          });
        }
      } else {
        showToast(res?.message || 'Failed to record payment', 'error');
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to record payment', 'error');
    } finally {
      setLogsInlineSubmitting(false);
    }
  };

  const handleDeletePaymentLog = async (paymentId) => {
    if (!selectedPurchaseForLogs || !job) return;
    if (!window.confirm('Are you sure you want to delete this payment log? This will update the purchase balance and remove the payment from supplier ledger.')) return;
    try {
      const res = await deletePurchasePaymentLog(job._id, selectedPurchaseForLogs._id, paymentId);
      if (res && res.success) {
        showToast(res.message || 'Payment log deleted successfully', 'success');
        setJob(res.data);
        const updatedItem = res.data.purchasesAndExpenses.find(p => p._id === selectedPurchaseForLogs._id);
        if (updatedItem) {
          setSelectedPurchaseForLogs(updatedItem);
          const orig = Number(updatedItem.amount || 0);
          const paid = (updatedItem.payments && updatedItem.payments.length > 0)
            ? updatedItem.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
            : (updatedItem.creditSettlement?.isSettled ? Number(updatedItem.creditSettlement?.settledAmount || orig) : (updatedItem.paymentMode !== 'Credit/Pay Later' ? orig : 0));
          const due = Math.max(0, Math.round((orig - paid) * 100) / 100);
          setLogsInlineSettleForm({
            amount: String(due > 0 ? due : orig),
            paymentMode: 'Bank Transfer',
            date: new Date().toISOString().split('T')[0],
            referenceNo: updatedItem.billNumber ? `SETTLE-${updatedItem.billNumber}` : '',
            notes: ''
          });
        }
      } else {
        showToast(res?.message || 'Failed to delete payment log', 'error');
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to delete payment log', 'error');
    }
  };

  // Settle Credit Purchase Modal State & Handlers
  const [isSettleCreditModalOpen, setIsSettleCreditModalOpen] = useState(false);
  const [creditItemToSettle, setCreditItemToSettle] = useState(null);
  const [creditSettleForm, setCreditSettleForm] = useState({
    amount: '',
    paymentMode: 'Bank Transfer',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: ''
  });
  const [creditSettleSubmitting, setCreditSettleSubmitting] = useState(false);

  const handleOpenSettleCredit = (entry) => {
    setCreditItemToSettle(entry);
    const orig = Number(entry.amount || 0);
    const paid = (entry.payments && entry.payments.length > 0)
      ? entry.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
      : (entry.creditSettlement?.isSettled ? Number(entry.creditSettlement?.settledAmount || orig) : (entry.paymentMode !== 'Credit/Pay Later' ? orig : 0));
    const due = Math.max(0, Math.round((orig - paid) * 100) / 100);

    setCreditSettleForm({
      amount: String(due > 0 ? due : orig),
      paymentMode: 'Bank Transfer',
      date: new Date().toISOString().split('T')[0],
      referenceNo: entry.billNumber || '',
      notes: ''
    });
    setIsSettleCreditModalOpen(true);
  };

  const handleConfirmSettleCredit = async (e) => {
    e.preventDefault();
    if (!creditItemToSettle || !job) return;
    setCreditSettleSubmitting(true);
    try {
      const res = await settleJobPurchaseCredit(job._id, creditItemToSettle._id, {
        amount: Number(creditSettleForm.amount),
        paymentMode: creditSettleForm.paymentMode,
        date: creditSettleForm.date,
        referenceNo: creditSettleForm.referenceNo,
        notes: creditSettleForm.notes
      });
      if (res && res.success) {
        showToast(res.message || 'Credit purchase settled successfully', 'success');
        setJob(res.data);
        setIsSettleCreditModalOpen(false);
        setCreditItemToSettle(null);
        if (selectedPurchaseForLogs) {
          const updatedItem = res.data.purchasesAndExpenses.find(p => p._id === selectedPurchaseForLogs._id);
          if (updatedItem) setSelectedPurchaseForLogs(updatedItem);
        }
      } else {
        showToast(res?.message || 'Failed to settle credit', 'error');
      }
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to settle credit purchase', 'error');
    } finally {
      setCreditSettleSubmitting(false);
    }
  };


  // Modals for Category & Description/Vendor management
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isDescVendorModalOpen, setIsDescVendorModalOpen] = useState(false);
  const [descVendorModalTab, setDescVendorModalTab] = useState('descriptions'); // 'descriptions' | 'vendors'
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);

  // Payment Receipt Modal State
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState(null);
  const [selectedReceiptIndex, setSelectedReceiptIndex] = useState(0);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  const handleOpenReceipt = (pay, idx) => {
    setSelectedReceiptPayment(pay);
    setSelectedReceiptIndex(idx);
    setIsReceiptModalOpen(true);
  };

  const [materialsList, setMaterialsList] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_quotation_materials');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_FABRICATION_MATERIALS;
  });

  const handleSelectMaterial = (mat) => {
    setQuoteForm(prev => ({ ...prev, material: mat }));
  };

  const handleMaterialsChanged = (newList) => {
    setMaterialsList(newList);
  };

  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [unitModalTarget, setUnitModalTarget] = useState({ type: 'quote' });
  const [unitsList, setUnitsList] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_quotation_units');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_FABRICATION_UNITS;
  });

  const handleSelectUnit = (unit) => {
    if (unitModalTarget?.type === 'inlineSub' && unitModalTarget.itemId) {
      handleInlineSubFormChange(unitModalTarget.itemId, 'unit', unit);
    } else if (unitModalTarget?.type === 'modalSub') {
      setModalNewSub(prev => ({ ...prev, unit }));
    } else if (unitModalTarget?.type === 'expense') {
      setExpenseForm(prev => ({ ...prev, unit }));
    } else {
      setQuoteForm(prev => ({ ...prev, unit }));
    }
  };

  const handleUnitsChanged = (newList) => {
    setUnitsList(newList);
  };

  const [isWorkScopeModalOpen, setIsWorkScopeModalOpen] = useState(false);
  const [workScopeDescriptions, setWorkScopeDescriptions] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_work_scope_descriptions');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_WORK_SCOPE_DESCRIPTIONS;
  });

  const handleSelectWorkScope = (desc) => {
    setQuoteForm(prev => ({ ...prev, description: desc }));
  };

  const handleWorkScopesChanged = (newList) => {
    setWorkScopeDescriptions(newList);
  };

  const [categoriesList, setCategoriesList] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_expense_categories');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(c => typeof c === 'string' ? c : c.name);
        }
      }
    } catch (e) {}
    return DEFAULT_FABRICATION_CATEGORIES;
  });

  const [savedDescriptions, setSavedDescriptions] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_item_descriptions');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_DESCRIPTIONS;
  });

  const [savedVendors, setSavedVendors] = useState(() => {
    try {
      const cached = localStorage.getItem('crm_fab_vendors_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_VENDORS;
  });

  // Live sync configuration lists from MongoDB only when job is writable (skipped in Read-Only Archive for speed)
  const configLoadedRef = React.useRef(false);
  useEffect(() => {
    if (!job || job.isReadOnly || configLoadedRef.current) return;
    let isMounted = true;
    const fetchLiveConfig = async () => {
      try {
        const [matRes, scopeRes, descRes, venRes, catRes] = await Promise.allSettled([
          getFabricationMaterials(),
          getFabricationWorkScopes(),
          getFabricationItemPresets(),
          getFabricationVendors(),
          getFabricationExpenseCategories()
        ]);
        if (!isMounted) return;
        configLoadedRef.current = true;
        if (matRes.status === 'fulfilled' && matRes.value?.success && Array.isArray(matRes.value.data)) {
          setMaterialsList(matRes.value.data.map(m => m.name));
        }
        if (scopeRes.status === 'fulfilled' && scopeRes.value?.success && Array.isArray(scopeRes.value.data)) {
          setWorkScopeDescriptions(scopeRes.value.data.map(s => s.title));
        }
        if (descRes.status === 'fulfilled' && descRes.value?.success && Array.isArray(descRes.value.data)) {
          setSavedDescriptions(descRes.value.data.map(d => d.description));
        }
        if (venRes.status === 'fulfilled' && venRes.value?.success && Array.isArray(venRes.value.data)) {
          setSavedVendors(venRes.value.data);
        }
        if (catRes.status === 'fulfilled' && catRes.value?.success && Array.isArray(catRes.value.data)) {
          setCategoriesList(catRes.value.data.map(c => c.name));
        }
      } catch (e) {
        console.warn('Error fetching live fabrication configs from DB:', e);
      }
    };
    fetchLiveConfig();
    return () => { isMounted = false; };
  }, [job?._id, job?.isReadOnly]);

  const openItemDescriptionModal = () => {
    setDescVendorModalTab('descriptions');
    setIsDescVendorModalOpen(true);
  };

  const openVendorSupplierModal = () => {
    setDescVendorModalTab('vendors');
    setIsDescVendorModalOpen(true);
  };

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);

  // Generic Confirm Delete Modal state
  const [deleteConfirm, setDeleteConfirm] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null
  });

  // Edit Job details modal
  const [isEditJobOpen, setIsEditJobOpen] = useState(false);
  const [editJobForm, setEditJobForm] = useState({
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    siteAddress: '',
    status: 'Confirmed / In Progress',
    startDate: '',
    deliveryDate: '',
    notes: ''
  });

  // ================= INLINE FORM STATES =================
  // 1. Quotation Item Form
  const [quoteForm, setQuoteForm] = useState({
    description: '',
    material: '',
    quantity: 1,
    unit: 'Sq.Ft',
    unitPrice: '',
    amount: 0,
    notes: '',
    subItems: []
  });

  // 2. Daily Wage Form
  const [wageForm, setWageForm] = useState({
    date: new Date().toISOString().split('T')[0],
    employee: '',
    employeeName: '',
    workDescription: '',
    shiftType: 'Full Day',
    dailyRate: 800,
    overtimeHours: 0,
    overtimeRate: 100,
    totalWage: 800,
    advanceDeducted: 0,
    paymentMode: 'Cash',
    paidNowAmount: '',
    paidNowMode: 'Cash',
    notes: ''
  });
  const [pendingAdvanceBalance, setPendingAdvanceBalance] = useState(0);

  // 3. Purchases & Expenses Form
  const [vendorsWithBalances, setVendorsWithBalances] = useState([]);
  const [expenseForm, setExpenseForm] = useState({
    date: new Date().toISOString().split('T')[0],
    type: 'Purchase',
    pricingType: 'itemised',
    category: 'Raw Material (MS/SS Steel)',
    itemDescription: '',
    vendorName: '',
    billNumber: '',
    quantity: 1,
    unit: 'Sq.Ft',
    rate: '',
    amount: '',
    paymentMode: 'Cash',
    useAdvance: true,
    advanceAmount: '',
    notes: ''
  });

  const selectedVendorAdvance = useMemo(() => {
    const target = String(expenseForm.vendorName || '').trim().toLowerCase();
    if (!target) return 0;
    const match = vendorsWithBalances.find(
      v => String(v.name || '').trim().toLowerCase() === target
    );
    return Number(match?.availableAdvance || 0);
  }, [expenseForm.vendorName, vendorsWithBalances]);

  const effectiveWorkspaceAdvance = useMemo(() => {
    if (editingExpense || expenseForm.type !== 'Purchase' || !expenseForm.useAdvance || selectedVendorAdvance <= 0) return 0;
    const bill = Math.max(0, parseFloat(expenseForm.amount) || 0);
    if (bill <= 0) return 0;
    const maxCap = Math.min(bill, selectedVendorAdvance);
    if (expenseForm.advanceAmount !== '' && expenseForm.advanceAmount !== null && expenseForm.advanceAmount !== undefined) {
      return Math.min(maxCap, Math.max(0, parseFloat(expenseForm.advanceAmount) || 0));
    }
    return Math.round(maxCap * 100) / 100;
  }, [editingExpense, expenseForm.type, expenseForm.useAdvance, expenseForm.amount, expenseForm.advanceAmount, selectedVendorAdvance]);

  // 4. Client Payment Form ("Amount Given")
  const [paymentForm, setPaymentForm] = useState({
    date: new Date().toISOString().split('T')[0],
    amount: '',
    paymentMode: 'Cash',
    transactionReference: '',
    receivedBy: '',
    notes: ''
  });

  const fetchJob = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getFabricationJobById(id);
      if (res && res.success) {
        setJob(res.data);
        setEditJobForm({
          clientName: res.data.clientName || '',
          clientPhone: res.data.clientPhone || '',
          clientEmail: res.data.clientEmail || '',
          siteAddress: res.data.siteAddress || '',
          status: res.data.status || 'Confirmed / In Progress',
          startDate: res.data.startDate ? new Date(res.data.startDate).toISOString().split('T')[0] : (res.data.createdAt ? new Date(res.data.createdAt).toISOString().split('T')[0] : ''),
          deliveryDate: res.data.deliveryDate ? new Date(res.data.deliveryDate).toISOString().split('T')[0] : '',
          notes: res.data.notes || ''
        });
      } else {
        showToast(res?.message || 'Failed to load fabrication job', 'error');
      }
    } catch (err) {
      console.error('Error fetching fabrication job:', err);
      showToast('Error loading fabrication job', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  const fetchEmployees = useCallback(async () => {
    try {
      const rawToken = localStorage.getItem('token') || '';
      const cleanToken = rawToken.replace(/^"(.*)"$/, '$1').trim();
      const headers = { Authorization: cleanToken.startsWith('Bearer ') ? cleanToken : `Bearer ${cleanToken}` };
      const endpoint = API_BASE.endsWith('/v1') ? `${API_BASE}/users` : `${API_BASE}/v1/users`;
      const res = await fetch(endpoint, { headers });
      const data = await res.json();
      if (res.ok && data.data) {
        setEmployees(Array.isArray(data.data) ? data.data : []);
      }
    } catch (err) {
      console.error('Failed to load employees:', err);
    }
  }, []);

  const fetchVendorsWithBalances = useCallback(async () => {
    try {
      const res = await getVendors();
      if (res && res.success && Array.isArray(res.data)) {
        setVendorsWithBalances(res.data);
      }
    } catch (err) {
      console.warn('Failed to load vendor advance balances:', err);
    }
  }, []);

  useEffect(() => {
    fetchJob();
  }, [fetchJob]);

  const supportListsLoadedRef = React.useRef(false);
  useEffect(() => {
    if (!job || job.isReadOnly || supportListsLoadedRef.current) return;
    supportListsLoadedRef.current = true;
    fetchEmployees();
    fetchVendorsWithBalances();
  }, [job?._id, job?.isReadOnly, fetchEmployees, fetchVendorsWithBalances]);

  useEffect(() => {
    if (job?.quotationDiscount) {
      setOverallDiscount({
        type: job.quotationDiscount.type || 'fixed',
        value: job.quotationDiscount.value !== undefined ? job.quotationDiscount.value : ''
      });
    }
  }, [job]);

  // ================= AUTO CALCULATION EFFECTS =================
  const handleQuoteQtyPriceChange = (
    quantity = quoteForm.quantity, 
    unitPrice = quoteForm.unitPrice
  ) => {
    const q = parseFloat(quantity) || 0;
    const p = parseFloat(unitPrice) || 0;
    const baseGross = q * p;
    
    // Parent item amount = Base Item Price + Sum of Sub-items
    const subItems = quoteForm.subItems || [];
    const subSum = subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
    const amount = Math.round((baseGross + subSum) * 100) / 100;

    setQuoteForm(prev => ({
      ...prev,
      quantity,
      unitPrice,
      amount
    }));
  };

  const handleApplyOverallDiscount = async (e) => {
    if (e) e.preventDefault();
    if (!job?._id) return;
    setSavingDiscount(true);
    try {
      const res = await updateQuotationDiscount(job._id, {
        type: overallDiscount.type,
        value: parseFloat(overallDiscount.value) || 0
      });
      if (res && res.success) {
        showToast('Overall quotation discount updated', 'success');
        setJob(res.data);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update discount', 'error');
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleWageCalcChange = (dailyRate, overtimeHours, overtimeRate) => {
    const r = parseFloat(dailyRate) || 0;
    const oth = parseFloat(overtimeHours) || 0;
    const otr = parseFloat(overtimeRate) || 0;
    const newTotal = Math.round((r + (oth * otr)) * 100) / 100;
    setWageForm(prev => ({
      ...prev,
      dailyRate,
      overtimeHours,
      overtimeRate,
      totalWage: newTotal,
      advanceDeducted: editingWage
        ? Math.min(newTotal, pendingAdvanceBalance, Number(prev.advanceDeducted || 0))
        : Math.min(newTotal, pendingAdvanceBalance)
    }));
  };

  const handleExpenseQtyRateChange = (quantity, rate) => {
    const q = parseFloat(quantity) || 0;
    const r = parseFloat(rate) || 0;
    setExpenseForm(prev => ({
      ...prev,
      quantity,
      rate,
      amount: Math.round(q * r * 100) / 100
    }));
  };

  const handleSelectCategory = (catName) => {
    setExpenseForm(prev => ({
      ...prev,
      category: catName
    }));
  };

  const handleSelectDescVendor = ({ itemDescription, vendorName }) => {
    setExpenseForm(prev => {
      const next = { ...prev };
      if (itemDescription !== undefined) {
        next.itemDescription = itemDescription;
      }
      if (vendorName !== undefined) {
        next.vendorName = vendorName;
      }
      return next;
    });
  };

  // ================= 1. QUOTATION HANDLERS =================
  const handleSaveQuotationItem = async (e) => {
    e.preventDefault();
    if (!job?._id) return;
    if (!quoteForm.description.trim()) {
      showToast('Please provide an item description', 'warning');
      return;
    }

    try {
      const itemData = {
        ...quoteForm,
        discountType: 'fixed',
        discountValue: 0,
        discountAmount: 0
      };
      let res;
      if (editingQuotationItem) {
        res = await updateQuotationItem(job._id, editingQuotationItem._id, itemData);
      } else {
        res = await addQuotationItem(job._id, itemData);
      }

      if (res && res.success) {
        showToast(editingQuotationItem ? 'Quotation item updated' : 'Quotation item added', 'success');
        setJob(res.data);
        setIsQuotationModalOpen(false);
        setEditingQuotationItem(null);
        setQuoteForm({
          description: '',
          material: '',
          quantity: 1,
          unit: 'Sq.Ft',
          unitPrice: '',
          amount: 0,
          notes: '',
          subItems: []
        });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save quotation item', 'error');
    }
  };

  const openEditQuotationModal = (item) => {
    setEditingQuotationItem(item);
    const subItems = item.subItems ? JSON.parse(JSON.stringify(item.subItems)) : [];
    const q = parseFloat(item.quantity) || 0;
    const p = parseFloat(item.unitPrice) || 0;
    const baseAmount = q * p;
    const subSum = subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
    const totalAmount = Math.round((baseAmount + subSum) * 100) / 100;

    setQuoteForm({
      description: item.description || '',
      material: item.material || '',
      quantity: item.quantity ?? 1,
      unit: item.unit || 'Sq.Ft',
      unitPrice: item.unitPrice ?? '',
      amount: totalAmount,
      notes: item.notes || '',
      subItems
    });
    setModalNewSub({ title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' });
    setIsQuotationModalOpen(true);
  };

  const handleModalAddSubItem = () => {
    if (!modalNewSub.title.trim()) {
      showToast('Enter sub-item title', 'warning');
      return;
    }
    const qty = Number(modalNewSub.quantity) || 1;
    const rate = Number(modalNewSub.unitPrice) || 0;
    const price = modalNewSub.price !== '' && modalNewSub.price !== undefined ? Number(modalNewSub.price) : (qty * rate);
    
    setQuoteForm(prev => {
      const updatedSubs = [...(prev.subItems || []), {
        title: modalNewSub.title.trim(),
        quantity: qty,
        unit: modalNewSub.unit || 'Nos',
        unitPrice: rate,
        price,
        notes: ''
      }];
      const subSum = updatedSubs.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
      const q = parseFloat(prev.quantity) || 0;
      const p = parseFloat(prev.unitPrice) || 0;
      const baseGross = q * p;
      return {
        ...prev,
        subItems: updatedSubs,
        amount: Math.round((baseGross + subSum) * 100) / 100
      };
    });
    setModalNewSub({ title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' });
  };

  const handleModalRemoveSubItem = (sIdx) => {
    setQuoteForm(prev => {
      const updatedSubs = (prev.subItems || []).filter((_, i) => i !== sIdx);
      const subSum = updatedSubs.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
      const q = parseFloat(prev.quantity) || 0;
      const p = parseFloat(prev.unitPrice) || 0;
      const baseGross = q * p;
      return {
        ...prev,
        subItems: updatedSubs,
        amount: Math.round((baseGross + subSum) * 100) / 100
      };
    });
  };

  const promptDeleteQuotationItem = (item) => {
    setDeleteConfirm({
      isOpen: true,
      title: 'Delete Quotation Item',
      message: `Delete item "${item.description}"? This will update the quotation total.`,
      onConfirm: async () => {
        try {
          const res = await deleteQuotationItem(job._id, item._id);
          if (res && res.success) {
            showToast('Quotation item deleted', 'success');
            setJob(res.data);
          }
        } catch (err) {
          showToast('Failed to delete quotation item', 'error');
        } finally {
          setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // Sub-Item Helpers in Quotation & Work Measurements Table
  const toggleItemExpansion = (itemId) => {
    setExpandedItemIds(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleInlineSubFormChange = (itemId, field, val) => {
    setInlineSubForms(prev => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || { title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' }),
        [field]: val
      }
    }));
  };

  const handleAddSubItemInline = async (itemId) => {
    const form = inlineSubForms[itemId] || {};
    const title = (form.title || '').trim();
    if (!title) {
      showToast('Please enter a sub-item title', 'warning');
      return;
    }
    const qty = Number(form.quantity) || 1;
    const unitPrice = Number(form.unitPrice) || 0;
    const price = form.price !== '' && form.price !== undefined && form.price !== null
      ? Number(form.price)
      : (qty * unitPrice);

    setAddingSubItemLoading(prev => ({ ...prev, [itemId]: true }));
    try {
      const res = await addQuotationSubItem(job._id, itemId, {
        title,
        quantity: qty,
        unit: form.unit || 'Nos',
        unitPrice,
        price,
        notes: form.notes || ''
      });
      if (res && res.success) {
        showToast('Sub-item added', 'success');
        setJob(res.data);
        setInlineSubForms(prev => ({
          ...prev,
          [itemId]: { title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' }
        }));
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to add sub-item', 'error');
    } finally {
      setAddingSubItemLoading(prev => ({ ...prev, [itemId]: false }));
    }
  };

  const handleDeleteSubItem = async (itemId, subId) => {
    try {
      const res = await deleteQuotationSubItem(job._id, itemId, subId);
      if (res && res.success) {
        showToast('Sub-item removed', 'success');
        setJob(res.data);
      }
    } catch (err) {
      showToast('Failed to remove sub-item', 'error');
    }
  };

  // ================= 2. DAILY WAGES HANDLERS =================
  const loadPendingAdvanceForWage = async ({ employeeId, employeeName, totalWage, excludeDailyWageId = null, preserveExisting = null }) => {
    if (!employeeId && !String(employeeName || '').trim()) {
      setPendingAdvanceBalance(0);
      setWageForm(prev => ({ ...prev, advanceDeducted: 0 }));
      return;
    }
    try {
      const res = await getPendingEmployeeAdvance({ employeeId, employeeName, excludeDailyWageId });
      const bal = Number(res?.data?.pendingBalance || 0);
      setPendingAdvanceBalance(bal);
      setWageForm(prev => ({
        ...prev,
        advanceDeducted: preserveExisting !== null
          ? Math.min(bal, Number(totalWage || 0), Math.max(0, Number(preserveExisting || 0)))
          : Math.min(bal, Number(totalWage ?? prev.totalWage ?? 0))
      }));
    } catch {
      setPendingAdvanceBalance(0);
    }
  };

  const handleEmployeeDropdownSelect = (e) => {
    const empId = e.target.value;
    if (!empId) {
      setWageForm(prev => ({ ...prev, employee: '', employeeName: '', advanceDeducted: 0 }));
      setPendingAdvanceBalance(0);
      return;
    }
    const emp = employees.find(u => (u._id || u.id) === empId);
    if (emp) {
      const empName = emp.name || emp.username || 'Employee';
      setWageForm(prev => ({
        ...prev,
        employee: empId,
        employeeName: empName
      }));
      loadPendingAdvanceForWage({
        employeeId: empId,
        employeeName: empName,
        totalWage: wageForm.totalWage
      });
    }
  };

  const handleSaveWage = async (e) => {
    e.preventDefault();
    if (!job?._id) return;
    if (!wageForm.employeeName.trim()) {
      showToast('Please select or specify an employee name', 'warning');
      return;
    }

    try {
      let res;
      if (editingWage) {
        res = await updateDailyWage(job._id, editingWage._id, wageForm);
      } else {
        res = await addDailyWage(job._id, wageForm);
      }

      if (res && res.success) {
        showToast(editingWage ? 'Daily wage record updated' : 'Daily wage recorded successfully', 'success');
        setJob(res.data);
        setIsWageModalOpen(false);
        setEditingWage(null);
        setPendingAdvanceBalance(0);
        setWageForm({
          date: new Date().toISOString().split('T')[0],
          employee: '',
          employeeName: '',
          workDescription: '',
          shiftType: 'Full Day',
          dailyRate: 800,
          overtimeHours: 0,
          overtimeRate: 100,
          totalWage: 800,
          advanceDeducted: 0,
          paymentMode: 'Cash',
          paidNowAmount: '',
          paidNowMode: 'Cash',
          notes: ''
        });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save daily wage', 'error');
    }
  };

  const getWagePaidAndDue = (wage) => {
    const gross = Number(wage?.totalWage || 0);
    const adv = Math.min(gross, Math.max(0, Number(wage?.advanceDeducted || 0)));
    const netPayable = Math.max(0, Math.round((gross - adv) * 100) / 100);
    const isCredit = /credit/i.test(wage?.paymentMode || '') || Boolean(wage?.isCreditWage);
    const logs = Array.isArray(wage?.payments) ? wage.payments : [];
    const paid = isCredit
      ? (logs.length > 0
          ? Math.round(logs.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100
          : (wage?.creditSettlement?.isSettled ? Number(wage.creditSettlement.settledAmount || netPayable) : Number(wage?.creditSettlement?.settledAmount || 0)))
      : netPayable;
    const due = isCredit
      ? (wage?.creditSettlement?.isSettled && logs.length === 0 ? 0 : Math.max(0, Math.round((netPayable - paid) * 100) / 100))
      : 0;
    return { gross, adv, netPayable, isCredit, logs, paid, due };
  };

  const handleOpenSettleWage = (wage) => {
    const { due } = getWagePaidAndDue(wage);
    setWageToSettle(wage);
    setWageSettleForm({
      amount: String(due > 0 ? due : ''),
      paymentMode: 'Cash',
      date: new Date().toISOString().split('T')[0],
      referenceNo: '',
      notes: ''
    });
    setIsSettleWageModalOpen(true);
  };

  const handleConfirmSettleWage = async (e) => {
    e.preventDefault();
    if (!job?._id || !wageToSettle || wageSettleSubmitting) return;
    setWageSettleSubmitting(true);
    try {
      const res = await settleJobWageCredit(job._id, wageToSettle._id, {
        amount: Number(wageSettleForm.amount),
        paymentMode: wageSettleForm.paymentMode,
        date: wageSettleForm.date,
        referenceNo: wageSettleForm.referenceNo,
        notes: wageSettleForm.notes
      });
      if (res && res.success) {
        showToast(res.message || 'Wage payment recorded', 'success');
        setJob(res.data);
        const updatedWage = res.data?.dailyWages?.find(w => String(w._id) === String(wageToSettle._id));
        if (updatedWage) {
          const { due } = getWagePaidAndDue(updatedWage);
          if (due > 0) {
            setWageToSettle(updatedWage);
            setWageSettleForm(prev => ({ ...prev, amount: String(due), referenceNo: '', notes: '' }));
          } else {
            setIsSettleWageModalOpen(false);
            setWageToSettle(null);
          }
        } else {
          setIsSettleWageModalOpen(false);
          setWageToSettle(null);
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to settle wage payment', 'error');
    } finally {
      setWageSettleSubmitting(false);
    }
  };

  const handleDeleteWagePaymentLog = async (wageId, paymentId) => {
    if (!job?._id) return;
    try {
      const res = await deleteWagePaymentLog(job._id, wageId, paymentId);
      if (res && res.success) {
        showToast('Wage payment log removed', 'success');
        setJob(res.data);
        const updatedWage = res.data?.dailyWages?.find(w => String(w._id) === String(wageId));
        if (updatedWage) {
          setWageToSettle(updatedWage);
          const { due } = getWagePaidAndDue(updatedWage);
          setWageSettleForm(prev => ({ ...prev, amount: String(due > 0 ? due : '') }));
        }
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to remove payment log', 'error');
    }
  };

  const openEditWageModal = (wage) => {
    setEditingWage(wage);
    const empId = wage.employee?._id || wage.employee || '';
    const empName = wage.employeeName || '';
    const existingDed = Number(wage.advanceDeducted || 0);
    setWageForm({
      date: wage.date ? new Date(wage.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      employee: empId,
      employeeName: empName,
      workDescription: wage.workDescription || '',
      shiftType: wage.shiftType || 'Full Day',
      dailyRate: wage.dailyRate ?? 0,
      overtimeHours: wage.overtimeHours ?? 0,
      overtimeRate: wage.overtimeRate ?? 0,
      totalWage: wage.totalWage ?? 0,
      advanceDeducted: existingDed,
      paymentMode: wage.paymentMode || 'Cash',
      paidNowAmount: '',
      paidNowMode: 'Cash',
      notes: wage.notes || ''
    });
    setIsWageModalOpen(true);
    loadPendingAdvanceForWage({
      employeeId: empId,
      employeeName: empName,
      totalWage: wage.totalWage ?? 0,
      excludeDailyWageId: wage._id,
      preserveExisting: existingDed
    });
  };

  const promptDeleteWage = (wage) => {
    setDeleteConfirm({
      isOpen: true,
      title: 'Delete Wage Record',
      message: `Delete daily wage entry for ${wage.employeeName} on ${formatDate(wage.date)} (${formatCurrency(wage.totalWage)})?`,
      onConfirm: async () => {
        try {
          const res = await deleteDailyWage(job._id, wage._id);
          if (res && res.success) {
            showToast('Daily wage record deleted', 'success');
            setJob(res.data);
          }
        } catch (err) {
          showToast('Failed to delete wage record', 'error');
        } finally {
          setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

// Wage Credit Handlers
  const handleSaveWageCredit = async (e) => {
    e.preventDefault();
    if (!job?._id) return;
    const amt = parseFloat(wageCreditForm.amount);
    if (!amt || amt <= 0) {
      showToast('Please enter a valid credit amount', 'warning');
      return;
    }
    setSavingWageCredit(true);
    try {
      const res = await addWageCredit(job._id, {
        date: wageCreditForm.date,
        employee: wageCreditForm.employee || undefined,
        employeeName: wageCreditForm.employeeName || 'General / Advance',
        amount: amt,
        notes: (wageCreditForm.notes || '').trim()
      });
      if (res && res.success) {
        showToast('Wage credit added and deducted from total wage', 'success');
        setJob(res.data);
        setIsWageCreditModalOpen(false);
        setWageCreditForm({
          date: new Date().toISOString().split('T')[0],
          employee: '',
          employeeName: 'General / Advance',
          amount: '',
          notes: ''
        });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to add wage credit', 'error');
    } finally {
      setSavingWageCredit(false);
    }
  };

  const promptDeleteWageCredit = (credit) => {
    setDeleteConfirm({
      isOpen: true,
      title: 'Remove Wage Credit',
      message: `Remove credited amount of ${formatCurrency(credit.amount)} (${credit.employeeName || 'General'})? This will restore the total wage.`,
      onConfirm: async () => {
        try {
          const res = await deleteWageCredit(job._id, credit._id);
          if (res && res.success) {
            showToast('Wage credit removed', 'success');
            setJob(res.data);
          }
        } catch (err) {
          showToast('Failed to remove wage credit', 'error');
        } finally {
          setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // ================= 3. PURCHASES & EXPENSES HANDLERS =================
  const handleSaveExpense = async (e) => {
    e.preventDefault();
    if (!job?._id) return;

    if (!expenseForm.amount || parseFloat(expenseForm.amount) <= 0) {
      showToast('Please enter a valid amount or quantity and rate', 'warning');
      return;
    }

    const isLumpSum = expenseForm.type === 'Purchase' && expenseForm.pricingType === 'lump_sum';
    const shouldUseAdvance = !editingExpense && expenseForm.type === 'Purchase' && selectedVendorAdvance > 0 && Boolean(expenseForm.useAdvance);
    const payload = {
      ...expenseForm,
      itemDescription: (expenseForm.itemDescription || '').trim(),
      unit: isLumpSum ? '—' : (expenseForm.unit || 'Nos'),
      quantity: isLumpSum ? 0 : (expenseForm.type === 'Expense' ? 1 : (parseFloat(expenseForm.quantity) || 1)),
      rate: isLumpSum ? 0 : (expenseForm.type === 'Expense' ? (parseFloat(expenseForm.amount) || 0) : (parseFloat(expenseForm.rate) || 0)),
      amount: parseFloat(expenseForm.amount) || 0,
      useAdvance: shouldUseAdvance,
      advanceAmount: shouldUseAdvance && expenseForm.advanceAmount !== '' ? Number(expenseForm.advanceAmount) : null
    };

    try {
      let res;
      if (editingExpense) {
        res = await updatePurchaseExpense(job._id, editingExpense._id, payload);
      } else {
        res = await addPurchaseExpense(job._id, payload);
      }

      if (res && res.success) {
        showToast(
          editingExpense
            ? 'Entry updated successfully'
            : (res.message || `${expenseForm.type} recorded successfully`),
          'success'
        );
        setJob(res.data);
        fetchVendorsWithBalances();
        setIsExpenseModalOpen(false);
        setEditingExpense(null);
        setExpenseForm({
          date: new Date().toISOString().split('T')[0],
          type: expenseForm.type,
          pricingType: expenseForm.pricingType || 'itemised',
          category: expenseForm.category,
          itemDescription: '',
          vendorName: '',
          billNumber: '',
          quantity: 1,
          unit: 'Sq.Ft',
          rate: '',
          amount: '',
          paymentMode: 'Cash',
          useAdvance: true,
          advanceAmount: '',
          notes: ''
        });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save expense', 'error');
    }
  };

  const openEditExpenseModal = (entry) => {
    setEditingExpense(entry);
    const isLumpSum = entry.type === 'Purchase' && (!entry.rate || Number(entry.rate) <= 0 || !entry.quantity || Number(entry.quantity) <= 0 || entry.unit === '—');
    setExpenseForm({
      date: entry.date ? new Date(entry.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      type: entry.type || 'Purchase',
      pricingType: isLumpSum ? 'lump_sum' : 'itemised',
      category: entry.category || 'Raw Material (MS/SS Steel)',
      itemDescription: entry.itemDescription || '',
      vendorName: entry.vendorName || '',
      billNumber: entry.billNumber || '',
      quantity: isLumpSum ? '' : (entry.quantity ?? 1),
      unit: entry.unit || 'Sq.Ft',
      rate: isLumpSum ? '' : (entry.rate ?? ''),
      amount: entry.amount ?? '',
      paymentMode: entry.paymentMode || 'Cash',
      notes: entry.notes || ''
    });
    setIsExpenseModalOpen(true);
  };

  const promptDeleteExpense = (entry) => {
    setDeleteConfirm({
      isOpen: true,
      title: `Delete ${entry.type}`,
      message: entry.itemDescription?.trim()
        ? `Delete ${entry.type.toLowerCase()} record "${entry.itemDescription.trim()}" (${formatCurrency(entry.amount)})?`
        : `Delete ${entry.type.toLowerCase()} record (${formatCurrency(entry.amount)})?`,
      onConfirm: async () => {
        try {
          const res = await deletePurchaseExpense(job._id, entry._id);
          if (res && res.success) {
            showToast(`${entry.type} record deleted`, 'success');
            setJob(res.data);
            fetchVendorsWithBalances();
          }
        } catch (err) {
          showToast('Failed to delete expense entry', 'error');
        } finally {
          setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // ================= 4. CLIENT PAYMENTS HANDLERS ("Amount Given") =================
  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!job?._id) return;
    if (!paymentForm.amount || parseFloat(paymentForm.amount) <= 0) {
      showToast('Please enter a valid payment amount', 'warning');
      return;
    }

    try {
      let res;
      if (editingPayment) {
        res = await updateClientPayment(job._id, editingPayment._id, paymentForm);
      } else {
        res = await addClientPayment(job._id, paymentForm);
      }

      if (res && res.success) {
        showToast(editingPayment ? 'Payment updated successfully' : 'Client payment recorded successfully', 'success');
        setJob(res.data);
        setIsPaymentModalOpen(false);
        setEditingPayment(null);
        setPaymentForm({
          date: new Date().toISOString().split('T')[0],
          amount: '',
          paymentMode: 'Cash',
          transactionReference: '',
          receivedBy: '',
          notes: ''
        });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record payment', 'error');
    }
  };

  const openEditPaymentModal = (pay) => {
    setEditingPayment(pay);
    setPaymentForm({
      date: pay.date ? new Date(pay.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      amount: pay.amount ?? '',
      paymentMode: pay.paymentMode || 'Cash',
      transactionReference: pay.transactionReference || '',
      receivedBy: pay.receivedBy || '',
      notes: pay.notes || ''
    });
    setIsPaymentModalOpen(true);
  };

  const promptDeletePayment = (pay) => {
    setDeleteConfirm({
      isOpen: true,
      title: 'Delete Client Payment',
      message: `Delete payment receipt of ${formatCurrency(pay.amount)} dated ${formatDate(pay.date)}? This will restore the client's balance due.`,
      onConfirm: async () => {
        try {
          const res = await deleteClientPayment(job._id, pay._id);
          if (res && res.success) {
            showToast('Payment record deleted', 'success');
            setJob(res.data);
          }
        } catch (err) {
          showToast('Failed to delete payment', 'error');
        } finally {
          setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // ================= EDIT JOB META =================
  const handleUpdateJobDetails = async (e) => {
    e.preventDefault();
    try {
      const res = await updateFabricationJob(job._id, {
        clientName: editJobForm.clientName,
        clientPhone: editJobForm.clientPhone,
        clientEmail: editJobForm.clientEmail,
        siteAddress: editJobForm.siteAddress,
        status: editJobForm.status,
        startDate: editJobForm.startDate ? new Date(`${editJobForm.startDate}T12:00:00.000Z`) : undefined,
        deliveryDate: editJobForm.deliveryDate ? new Date(`${editJobForm.deliveryDate}T12:00:00.000Z`) : undefined,
        notes: editJobForm.notes
      });
      if (res && res.success) {
        showToast('Job details updated successfully', 'success');
        setJob(res.data);
        setIsEditJobOpen(false);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update job details', 'error');
    }
  };

  const scrollToSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3">
        <Loader2 size={36} className="animate-spin text-indigo-600" />
        <p className="text-sm font-semibold text-slate-500">Loading fabrication job ledger...</p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 max-w-xl mx-auto my-12">
        <AlertCircle size={40} className="mx-auto text-amber-500 mb-3" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Job Not Found</h2>
        <p className="text-sm text-slate-500 mb-4">The fabrication job could not be located or may have been deleted.</p>
        <button
          onClick={() => navigate('/fabrication')}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold"
        >
          Return to Fabrication Directory
        </button>
      </div>
    );
  }

  const fin = job.financials || {
    totalQuotation: 0,
    grossPurchases: 0,
    totalPurchaseCredit: 0,
    totalPurchases: 0,
    totalWages: 0,
    totalExpenses: 0,
    totalDirectCost: 0,
    totalAmountReceived: 0,
    balanceDue: 0,
    netProfit: 0
  };

  const quotationCount = (job.quotationItems || []).length;
  const wagesCount = (job.dailyWages || []).length;
  const groupedWages = groupWagesByDate(job.dailyWages);
  const purchasesCount = (job.purchasesAndExpenses || []).length;
  const paymentsCount = (job.clientPayments || []).length;

  const paidPercent = fin.totalQuotation > 0 
    ? Math.min(100, Math.round((fin.totalAmountReceived / fin.totalQuotation) * 100))
    : 0;

  const creditItems = (job.purchasesAndExpenses || []).filter(item => {
    return (
      item.paymentMode === 'Credit/Pay Later' ||
      item.isCreditPurchase ||
      Boolean(item.creditSettlement && (item.creditSettlement.isSettled || item.creditSettlement.settledAmount > 0))
    );
  });

  const creditSummary = (() => {
    let totalCreditProcured = 0;
    let totalSettled = 0;
    let pendingDue = 0;

    creditItems.forEach(item => {
      const amt = Number(item.amount || 0);
      const paid = (item.payments && item.payments.length > 0)
        ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : (item.creditSettlement?.isSettled ? Number(item.creditSettlement.settledAmount || amt) : (item.paymentMode !== 'Credit/Pay Later' ? amt : 0));
      const due = Math.max(0, Math.round((amt - paid) * 100) / 100);

      totalCreditProcured += amt;
      totalSettled += paid;
      pendingDue += due;
    });

    return {
      totalCreditProcured,
      totalSettled,
      pendingDue,
      count: creditItems.length,
      pendingCount: creditItems.filter(p => {
        const amt = Number(p.amount || 0);
        const paid = (p.payments && p.payments.length > 0)
          ? p.payments.reduce((s, x) => s + (Number(x.amount) || 0), 0)
          : (p.creditSettlement?.isSettled ? Number(p.creditSettlement.settledAmount || amt) : (p.paymentMode !== 'Credit/Pay Later' ? amt : 0));
        return Math.max(0, Math.round((amt - paid) * 100) / 100) > 0;
      }).length
    };
  })();

  const filteredPurchasesAndExpenses = (job.purchasesAndExpenses || []).filter(item => {
    if (expenseFilter === 'All') return true;
    if (expenseFilter === 'CreditLogs') {
      return (
        item.paymentMode === 'Credit/Pay Later' ||
        item.isCreditPurchase ||
        Boolean(item.creditSettlement && (item.creditSettlement.isSettled || item.creditSettlement.settledAmount > 0))
      );
    }
    return item.type === expenseFilter;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-20">
      {/* 1. Header Navigation Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate('/fabrication')}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Back to Workspace</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsOverallLedgerOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
            title="Download Overall Project Report PDF (Tables with Data Only)"
          >
            <Download size={14} />
            <span>Overall PDF Report</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer shadow-xs"
          >
            <Printer size={14} />
            <span>Print Ledger</span>
          </button>
          {!isReadOnlyJob ? (
            <>
              {canManageArchiveLock && (job.status === 'Completed' || job.client?.amountStatus === 'Completed') && (fin.balanceDue || 0) < 0.5 && (fin.totalPurchaseCredit || 0) <= 0 && (fin.totalWagePendingCredit || 0) <= 0 && (
                <button
                  type="button"
                  onClick={() => handleToggleReadOnlyLock(true)}
                  disabled={togglingReadOnly}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 transition-all cursor-pointer shadow-xs disabled:opacity-50"
                  title="Move this settled completed project to Read-Only Archive"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{togglingReadOnly ? 'Locking...' : 'Archive (Read-Only)'}</span>
                </button>
              )}
              <button
                onClick={() => setIsEditJobOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition-all cursor-pointer shadow-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Job Info</span>
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>Read-Only Archive</span>
            </span>
          )}
        </div>
      </div>

      {isReadOnlyJob && (
        <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 shrink-0">
              <Lock size={16} />
            </div>
            <div>
              <p className="font-bold">
                Read-Only Archive Mode {job.readOnlyAt ? `(Archived on ${formatDate(job.readOnlyAt)})` : ''}
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                Completed &amp; settled projects older than 30 days are locked to prevent accidental edits. Viewing, Quotation PDF, Print, and Payment Receipts remain available.
              </p>
            </div>
          </div>
          {canManageArchiveLock && (
            <button
              type="button"
              onClick={() => handleToggleReadOnlyLock(false)}
              disabled={togglingReadOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <LockOpen size={14} />
              <span>{togglingReadOnly ? 'Unlocking...' : 'Admin Unlock'}</span>
            </button>
          )}
        </div>
      )}

      {/* 2. Client Identity Header */}
      {(() => {
        const clientAmountStatus = job.client?.amountStatus || '';
        const clientStatusCfg = clientAmountStatus
          ? (AMOUNT_STATUS_CONFIG[clientAmountStatus] || AMOUNT_STATUS_CONFIG['Beginning Stage'])
          : null;
        return (
          <div className={`p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6 ${
            clientStatusCfg ? `border-l-4 ${clientStatusCfg.rowBg}` : ''
          }`}>
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-indigo-600 text-white font-black text-2xl flex items-center justify-center shadow-md shadow-indigo-600/20 shrink-0">
            {job.clientName?.[0]?.toUpperCase() || 'C'}
          </div>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-black text-slate-900 dark:text-white">
                {job.clientName}
              </h1>
              <span className="font-mono text-xs px-2.5 py-0.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-lg font-bold border border-indigo-200 dark:border-indigo-800">
                {job.jobId}
              </span>
              <span className="text-xs px-2.5 py-0.5 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg font-bold border border-emerald-200 dark:border-emerald-800">
                {job.status}
              </span>
              {clientStatusCfg && (
                <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-bold border ${clientStatusCfg.badge}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${clientStatusCfg.dot}`} />
                  {clientAmountStatus}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-semibold mt-2">
              <span className="flex items-center gap-1">
                  <Calendar size={13} className="text-slate-400" />
                  <span>Date: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatDate(job.startDate || job.createdAt)}</strong></span>
                </span>
                {job.clientPhone && (
                <span className="flex items-center gap-1">
                  <Phone size={13} className="text-slate-400" />
                  <a href={`tel:${job.clientPhone}`} className="hover:underline">{job.clientPhone}</a>
                </span>
              )}
              {job.clientEmail && (
                <span className="flex items-center gap-1">
                  <Mail size={13} className="text-slate-400" />
                  <a href={`mailto:${job.clientEmail}`} className="hover:underline">{job.clientEmail}</a>
                </span>
              )}
              {job.siteAddress && (
                <span className="flex items-center gap-1">
                  <MapPin size={13} className="text-slate-400" />
                  <span>{job.siteAddress}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Highlights Badge */}
        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 w-full md:w-auto justify-between md:justify-start">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Balance Pending</span>
            <span className="text-base font-extrabold text-amber-600 dark:text-amber-400">
              {formatCurrency(fin.balanceDue)}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Quoted</span>
            <span className="text-base font-extrabold text-slate-900 dark:text-white">
              {formatCurrency(fin.totalQuotation)}
            </span>
          </div>
        </div>
      </div>
        );
      })()}

      {/* 3. Sticky Quick Jump Anchor Navigation Bar */}
      <div className="sticky top-2 z-30 p-2.5 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-800/80 shadow-md flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-extrabold uppercase text-slate-400 px-2 hidden sm:inline">
            Jump to:
          </span>

          <button
            onClick={() => scrollToSection('section-quotation')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText size={14} className="text-indigo-600" />
            <span>1. Quotation ({quotationCount})</span>
          </button>

          <button
            onClick={() => scrollToSection('section-purchases')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShoppingCart size={14} className="text-indigo-600" />
            <span>2. Purchases & Expenses ({purchasesCount})</span>
          </button>

          <button
            onClick={() => scrollToSection('section-wages')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users size={14} className="text-indigo-600" />
            <span>3. Daily Wages ({wagesCount})</span>
          </button>

          <button
            onClick={() => scrollToSection('section-payments')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <CreditCard size={14} className="text-emerald-600" />
            <span>4. Amount Given ({paymentsCount})</span>
          </button>

          <button
            onClick={() => scrollToSection('section-financials')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition-colors cursor-pointer whitespace-nowrap border border-indigo-200 dark:border-indigo-800/60"
          >
            <DollarSign size={14} />
            <span>5. Overall Financials</span>
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span>Paid: {paidPercent}%</span>
          <div className="w-20 bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
            <div className="bg-emerald-500 h-2" style={{ width: `${paidPercent}%` }} />
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SECTION 1: 📋 ITEMISED WORK QUOTATION & MEASUREMENTS                      */}
      {/* ========================================================================= */}
      <section id="section-quotation" className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 border border-indigo-100 dark:border-indigo-900/50">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                1. Quotation & Work Measurements
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                  {quotationCount} items
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Itemize fabrication scopes, dimensions (Sq.Ft / Inches / Kg / Nos), rates and auto-calculate total.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <span className="text-[11px] font-bold uppercase text-slate-400 block">Quotation Subtotal</span>
              <span className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                {formatCurrency(fin.totalQuotation)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsInvoiceOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
              title="Share Quotation Bill on WhatsApp"
            >
              <MessageCircle size={14} />
              <span>WhatsApp Bill</span>
            </button>

            <button
              type="button"
              onClick={() => setIsInvoiceOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
              title="Download or Print Quotation Work Invoice PDF"
            >
              <Download size={15} />
              <span>Download Invoice</span>
            </button>
          </div>
        </div>

        {/* INLINE QUICK-ADD FORM FOR QUOTATION */}
        {!isReadOnlyJob && (
          <form onSubmit={handleSaveQuotationItem} className="p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
              <Plus size={15} />
              <span>Add Quotation Item (Direct Inline Entry)</span>
            </span>
            <span className="text-[11px] text-slate-400 font-normal">
              Auto-calculates Amount = Measurements × Unit Rate
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  Item / Work Scope Description <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsWorkScopeModalOpen(true)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                  title="Add, Edit or Delete Descriptions"
                >
                  <Plus size={11} className="stroke-[3]" />
                  <span>Manage</span>
                </button>
              </div>
              <input
                type="text"
                required
                list="fab-work-scope-descriptions-list"
                placeholder="e.g. Main Gate Tubular MS Frame (12x7 ft)"
                value={quoteForm.description}
                onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="fab-work-scope-descriptions-list">
                {workScopeDescriptions.map((desc, i) => (
                  <option key={i} value={desc} />
                ))}
              </datalist>
            </div>

            {/* Material Dropdown with + Manage */}
            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  Material
                </label>
                <button
                  type="button"
                  onClick={() => setIsMaterialModalOpen(true)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                  title="Add, Edit or Delete Materials"
                >
                  <Plus size={11} className="stroke-[3]" />
                  <span>Manage</span>
                </button>
              </div>
              <select
                value={quoteForm.material}
                onChange={(e) => setQuoteForm({ ...quoteForm, material: e.target.value })}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">Select Material</option>
                {materialsList.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-1">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  Unit
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setUnitModalTarget({ type: 'quote' });
                    setIsUnitModalOpen(true);
                  }}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                  title="Add, Edit or Delete Measurement Units"
                >
                  <Plus size={11} className="stroke-[3]" />
                  <span>Manage</span>
                </button>
              </div>
              <select
                value={quoteForm.unit}
                onChange={(e) => setQuoteForm({ ...quoteForm, unit: e.target.value })}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                {unitsList.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-1">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 truncate" title="Measurements">
                Measurements
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={quoteForm.quantity}
                onChange={(e) => handleQuoteQtyPriceChange(e.target.value, quoteForm.unitPrice)}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Rate (₹)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="Rate"
                value={quoteForm.unitPrice}
                onChange={(e) => handleQuoteQtyPriceChange(quoteForm.quantity, e.target.value)}
                className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-between gap-1.5">
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Total</span>
                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                  {formatCurrency(quoteForm.amount)}
                </span>
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs"
              >
                + Add Item
              </button>
            </div>
          </div>
        </form>
        )}

        {/* QUOTATION TABLE */}
        {quotationCount === 0 ? (
          <div className="p-8 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <FileText size={28} className="mx-auto text-slate-400 mb-1.5" />
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No quotation items added yet</p>
            <p className="text-[11px] text-slate-400">Use the form above to enter your first line item with measurements & rates.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Work / Item Description</th>
                    <th className="py-3 px-4 text-center">Material</th>
                    <th className="py-3 px-4 text-center">Unit</th>
                    <th className="py-3 px-4 text-right">Measurements</th>
                    <th className="py-3 px-4 text-right">Unit Rate</th>
                    <th className="py-3 px-4 text-right">Total Amount</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {job.quotationItems.map((item, idx) => {
                    const isExpanded = expandedItemIds.has(item._id);
                    const subItems = item.subItems || [];
                    const subCount = subItems.length;
                    const subTotal = subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
                    const inlineForm = inlineSubForms[item._id] || { title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' };
                    const isAdding = addingSubItemLoading[item._id];

                    return (
                      <React.Fragment key={item._id}>
                        <tr className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors ${isExpanded ? 'bg-indigo-50/30 dark:bg-indigo-950/20' : ''}`}>
                          <td className="py-3 px-4 font-mono text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleItemExpansion(item._id)}
                                className="p-1 -ml-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer"
                                title={isExpanded ? "Collapse sub-items" : "Expand sub-items & pricing"}
                              >
                                {isExpanded ? <ChevronDown size={14} className="text-indigo-600 dark:text-indigo-400" /> : <ChevronRight size={14} />}
                              </button>
                              <span>{idx + 1}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 dark:text-white">{item.description}</span>
                              {subCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => toggleItemExpansion(item._id)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 hover:bg-violet-200 transition-colors cursor-pointer"
                                  title="Click to view/manage sub-items"
                                >
                                  <Layers size={10} />
                                  <span>{subCount} sub-item{subCount > 1 ? 's' : ''} (₹{subTotal.toLocaleString('en-IN')})</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isExpanded) toggleItemExpansion(item._id);
                                  }}
                                  className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer opacity-75 hover:opacity-100 transition-opacity"
                                  title="Add sub-items & breakdown"
                                >
                                  <Plus size={10} />
                                  <span>+ Sub-items</span>
                                </button>
                              )}
                            </div>
                            {item.notes && <div className="text-[11px] text-slate-400 mt-0.5">{item.notes}</div>}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {item.material ? (
                              <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 rounded font-semibold text-[11px] border border-indigo-100 dark:border-indigo-900/50">
                                {item.material}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-slate-700 dark:text-slate-300 font-semibold">
                              {item.unit}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-slate-700 dark:text-slate-300">
                            {item.quantity}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-700 dark:text-slate-300">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                            {formatCurrency(item.amount)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {!isReadOnlyJob ? (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => openEditQuotationModal(item)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Edit Item"
                                >
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  onClick={() => promptDeleteQuotationItem(item)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Delete Item"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-400 inline-flex items-center gap-1">
                                <Lock size={11} /> Locked
                              </span>
                            )}
                          </td>
                        </tr>

                        {/* EXPANDED SUB-ITEMS CONTAINER */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80 dark:bg-slate-900/70 border-y border-indigo-100 dark:border-indigo-950/60">
                            <td colSpan={8} className="py-3 px-4 pl-8 sm:pl-12">
                              <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-4 border border-indigo-100/80 dark:border-slate-700/80 shadow-xs space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                                  <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                                      <Layers size={14} />
                                    </div>
                                    <div>
                                      <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                        <span>Sub-Items & Internal Cost Breakdown</span>
                                        <span className="text-[10px] font-semibold text-slate-400">(Not visible on client invoice)</span>
                                      </h4>
                                    </div>
                                  </div>

                                  {subCount > 0 && (
                                    <div className="flex items-center gap-2 text-xs flex-wrap">
                                      <span className="text-slate-500 font-medium">
                                        Base Price: <span className="font-semibold text-slate-700 dark:text-slate-300">{formatCurrency((Number(item.quantity) || 1) * (Number(item.unitPrice) || 0))}</span>
                                      </span>
                                      <span className="text-slate-300 dark:text-slate-600">+</span>
                                      <span className="text-slate-500 font-medium">
                                        Sub-Items: <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono">+{formatCurrency(subTotal)}</span>
                                      </span>
                                      <span className="text-slate-300 dark:text-slate-600">=</span>
                                      <span className="text-slate-500 font-medium">
                                        Total Amount: <span className="font-black text-slate-900 dark:text-white font-mono">{formatCurrency(item.amount)}</span>
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {/* Sub-Items List */}
                                {subCount > 0 ? (
                                  <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-700">
                                    <table className="w-full text-left text-xs border-collapse">
                                      <thead>
                                        <tr className="bg-slate-50/60 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-400 tracking-wider border-b border-slate-100 dark:border-slate-700">
                                          <th className="py-2 px-3 w-8">#</th>
                                          <th className="py-2 px-3">Sub-Item Title / Component</th>
                                          <th className="py-2 px-3 text-center w-24">Qty & Unit</th>
                                          <th className="py-2 px-3 text-right w-24">Unit Rate</th>
                                          <th className="py-2 px-3 text-right w-28">Sub-Item Price (₹)</th>
                                          <th className="py-2 px-3 text-center w-12">Action</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                                        {subItems.map((sub, sIdx) => (
                                          <tr key={sub._id || sIdx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                                            <td className="py-2 px-3 font-mono text-slate-400 text-[11px]">{sIdx + 1}</td>
                                            <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">
                                              <div>{sub.title}</div>
                                              {sub.notes && <div className="text-[10px] text-slate-400 font-normal">{sub.notes}</div>}
                                            </td>
                                            <td className="py-2 px-3 text-center font-medium text-slate-600 dark:text-slate-400 text-[11px]">
                                              {sub.quantity || 1} {sub.unit || 'Nos'}
                                            </td>
                                            <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400 text-[11px]">
                                              {sub.unitPrice ? formatCurrency(sub.unitPrice) : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-right font-bold font-mono text-slate-900 dark:text-white text-[11px]">
                                              {formatCurrency(sub.price)}
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                              {!isReadOnlyJob && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteSubItem(item._id, sub._id)}
                                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
                                                  title="Delete sub-item"
                                                >
                                                  <Trash2 size={13} />
                                                </button>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="p-3 text-center bg-slate-50/50 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-xs">
                                    No sub-items added for this item yet. Use the quick entry below.
                                  </div>
                                )}

                                {/* Inline Add Sub-Item Form */}
                                {!isReadOnlyJob && (
                                <div className="pt-2">
                                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                                    <Plus size={12} className="text-indigo-600" />
                                    <span>Add Sub-Item to "{item.description}"</span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                    <div className="sm:col-span-4">
                                      <input
                                        type="text"
                                        placeholder="e.g. MS Pipes 50x50mm, Hardware hinges, Primer..."
                                        value={inlineForm.title || ''}
                                        onChange={(e) => handleInlineSubFormChange(item._id, 'title', e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleAddSubItemInline(item._id);
                                          }
                                        }}
                                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        placeholder="Qty"
                                        value={inlineForm.quantity ?? 1}
                                        onChange={(e) => {
                                          const qty = e.target.value;
                                          handleInlineSubFormChange(item._id, 'quantity', qty);
                                          if (inlineForm.unitPrice) {
                                            handleInlineSubFormChange(item._id, 'price', (Number(qty) || 1) * Number(inlineForm.unitPrice));
                                          }
                                        }}
                                        className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                      />
                                    </div>
                                    <div className="sm:col-span-3 flex items-center gap-1">
                                      <select
                                        value={inlineForm.unit || 'Nos'}
                                        onChange={(e) => handleInlineSubFormChange(item._id, 'unit', e.target.value)}
                                        className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                      >
                                        {unitsList.map((u) => (
                                          <option key={u} value={u}>{u}</option>
                                        ))}
                                        {inlineForm.unit && !unitsList.includes(inlineForm.unit) && (
                                          <option value={inlineForm.unit}>{inlineForm.unit}</option>
                                        )}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setUnitModalTarget({ type: 'inlineSub', itemId: item._id });
                                          setIsUnitModalOpen(true);
                                        }}
                                        className="p-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center justify-center border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shadow-xs shrink-0"
                                        title="Manage Measurement Units"
                                      >
                                        <Plus size={12} className="stroke-[3]" />
                                      </button>
                                    </div>
                                    <div className="sm:col-span-2">
                                      <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        placeholder="Price (₹)"
                                        value={inlineForm.price || ''}
                                        onChange={(e) => handleInlineSubFormChange(item._id, 'price', e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleAddSubItemInline(item._id);
                                          }
                                        }}
                                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                      />
                                    </div>
                                    <div className="sm:col-span-1">
                                      <button
                                        type="button"
                                        disabled={isAdding}
                                        onClick={() => handleAddSubItemInline(item._id)}
                                        className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs disabled:opacity-50 flex items-center justify-center"
                                        title="Add Sub-item"
                                      >
                                        {isAdding ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {/* Subtotal & Discount row */}
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                    <td colSpan={3} className="py-2.5 px-4 text-left">
                      <button
                        type="button"
                        onClick={() => setIsInvoiceOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-700 shadow-xs cursor-pointer"
                      >
                        <Download size={13} />
                        <span>Download Invoice PDF</span>
                      </button>
                    </td>
                    <td colSpan={3} className="py-2.5 px-4 text-right text-[11px] uppercase text-slate-500 tracking-wider">
                      {fin.discountAmount > 0 ? (
                        <span>Gross Total: {formatCurrency(fin.grossQuotation)} • Discount: −{formatCurrency(fin.discountAmount)} • Net Quoted:</span>
                      ) : (
                        <span>Total Quotation Value:</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-sm text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(fin.totalQuotation)}
                    </td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Overall Quotation Discount Card */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80">
          <div className="flex items-center gap-2.5">
            <span className="p-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 rounded-xl border border-rose-200/60 dark:border-rose-900/40">
              <Percent size={16} />
            </span>
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                Overall Quotation Discount
              </span>
              <span className="text-[11px] text-slate-500">
                Deduct special flat amount (₹) or percentage (%) from total quoted work order
              </span>
            </div>
          </div>

          {!isReadOnlyJob && (
            <form onSubmit={handleApplyOverallDiscount} className="flex items-center gap-2">
              <select
                value={overallDiscount.type}
                onChange={(e) => setOverallDiscount(prev => ({ ...prev, type: e.target.value }))}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                <option value="fixed">Flat (₹)</option>
                <option value="percentage">Percent (%)</option>
              </select>
              <input
                type="number"
                step="any"
                min="0"
                placeholder={overallDiscount.type === 'percentage' ? 'e.g. 10' : 'e.g. 5000'}
                value={overallDiscount.value}
                onChange={(e) => setOverallDiscount(prev => ({ ...prev, value: e.target.value }))}
                className="w-28 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <button
                type="submit"
                disabled={savingDiscount}
                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {savingDiscount ? 'Applying...' : 'Apply Discount'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* ========================================================================= */}
      {/* SECTION 2: 🛒 MATERIAL PURCHASES & OPERATIONAL EXPENSES                   */}
      {/* ========================================================================= */}
      <section id="section-purchases" className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 border border-indigo-100 dark:border-indigo-900/50">
              <ShoppingCart size={20} />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                2. Material Purchases & Operational Expenses
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                  {purchasesCount} items
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Log metal purchases (Sq.Ft, Inches, Kg, Tubes), welding consumables, transport & site expenses.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPurchaseInvoiceOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
              title="Download Material Purchases & Expenses Statement / Invoice PDF"
            >
              <Download size={14} />
              <span>Download Invoice</span>
            </button>
            <div className="text-right">
              <span className="text-[11px] font-bold uppercase text-slate-400 block">Total Purchases & Expenses</span>
              <div className="flex items-baseline justify-end gap-1.5">
                {Number(fin.totalPurchaseCredit || 0) > 0 && (
                  <>
                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mr-0.5">
                      Gross: {formatCurrency((fin.grossPurchases || fin.totalPurchases) + fin.totalExpenses)}
                    </span>
                    <span
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 font-mono bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800"
                      title={`Gross: ${formatCurrency((fin.grossPurchases || fin.totalPurchases) + fin.totalExpenses)} | Pending Supplier Credit: -${formatCurrency(fin.totalPurchaseCredit)}`}
                    >
                      -{formatCurrency(fin.totalPurchaseCredit)} Credit Due
                    </span>
                  </>
                )}
                {Number(fin.totalSettledCredit || 0) > 0 && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 font-mono bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800"
                    title={`Supplier Credit Settled via Accounts: ${formatCurrency(fin.totalSettledCredit)}`}
                  >
                    <CheckCircle2 size={11} />
                    <span>{formatCurrency(fin.totalSettledCredit)} Settled</span>
                  </span>
                )}
                <span className="text-lg font-black text-rose-600 dark:text-rose-400">
                  {formatCurrency(fin.totalPurchases + fin.totalExpenses)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* INLINE QUICK-ADD FORM FOR PURCHASES & EXPENSES */}
        {!isReadOnlyJob && (
        <form onSubmit={handleSaveExpense} className="p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                <Plus size={15} />
                <span>Add Material Purchase or Site Expense</span>
              </span>
              <div className="inline-flex p-0.5 bg-slate-200 dark:bg-slate-700 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setExpenseForm(prev => ({ ...prev, type: 'Purchase' }));
                    setExpenseFilter('Purchase');
                  }}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                    expenseForm.type === 'Purchase' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Material Purchase
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpenseForm(prev => ({ ...prev, type: 'Expense' }));
                    setExpenseFilter('Expense');
                  }}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                    expenseForm.type === 'Expense' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Operational Expense
                </button>
              </div>

              {expenseForm.type === 'Purchase' && (
                <div className="inline-flex p-0.5 bg-indigo-100/70 dark:bg-slate-700 rounded-lg ml-1">
                  <button
                    type="button"
                    onClick={() => setExpenseForm(prev => ({ ...prev, pricingType: 'itemised' }))}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                      expenseForm.pricingType === 'itemised' 
                        ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-800 dark:text-indigo-400' 
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    📏 Itemised (Qty × Rate)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseForm(prev => ({ ...prev, pricingType: 'lump_sum' }))}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                      expenseForm.pricingType === 'lump_sum' 
                        ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-800 dark:text-indigo-400' 
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    💵 Lump-Sum / Flat
                  </button>
                </div>
              )}
            </div>

            <span className="text-[11px] text-slate-400 font-normal">
              {expenseForm.type === 'Expense' 
                ? 'Direct site expense / petty cash entry' 
                : (expenseForm.pricingType === 'lump_sum' ? 'Flat purchase (no Qty/Unit/Rate)' : 'Amount = Quantity × Unit Rate')}
            </span>
          </div>

          {expenseForm.type === 'Expense' ? (
            /* ========================================================================= */
            /* OPERATIONAL EXPENSE FORM: Date, Type & Category, Amount, Mode, Remarks, Actions */
            /* ========================================================================= */
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              {/* 1. Date */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                />
              </div>

              {/* 2. Type & Category */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Category
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCategoryModalOpen(true)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                    title="Add, Edit or Delete Categories"
                  >
                    <Plus size={11} className="stroke-[3]" />
                    <span>Manage</span>
                  </button>
                </div>
                <select
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                  className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {categoriesList.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {/* 3. Amount */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder="e.g. 1500"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* 4. Mode */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Payment Mode
                </label>
                <select
                  value={expenseForm.paymentMode}
                  onChange={(e) => setExpenseForm({ ...expenseForm, paymentMode: e.target.value })}
                  className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {PAYMENT_MODES.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* 5. Remarks (If any) */}
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Remarks (If any)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Tea & snacks for site team, diesel"
                  value={expenseForm.notes}
                  onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* 6. Actions */}
              <div className="md:col-span-1">
                <button
                  type="submit"
                  className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs text-center"
                >
                  + Add
                </button>
              </div>
            </div>
          ) : (
            /* ========================================================================= */
            /* MATERIAL PURCHASE FORM: Full 2 Rows                                      */
            /* ========================================================================= */
            <>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                {/* Date */}
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  />
                </div>

                {/* Category */}
                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Category
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCategoryModalOpen(true)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                      title="Add, Edit or Delete Categories"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <select
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="w-full px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {categoriesList.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                {/* 1. SEPARATE FIELD: Item Description */}
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Item Description
                    </label>
                    <button
                      type="button"
                      onClick={openItemDescriptionModal}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                      title="Add, Edit or Delete Item Descriptions"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    list="fab-job-item-descriptions-list"
                    placeholder="e.g. MS Square Pipe 2x2 inch (Optional)"
                    value={expenseForm.itemDescription}
                    onChange={(e) => setExpenseForm({ ...expenseForm, itemDescription: e.target.value })}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <datalist id="fab-job-item-descriptions-list">
                    {savedDescriptions.map((desc, i) => (
                      <option key={i} value={desc} />
                    ))}
                  </datalist>
                </div>

                {/* 2. SEPARATE FIELD: Vendor / Supplier */}
                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Vendor / Supplier
                    </label>
                    <button
                      type="button"
                      onClick={openVendorSupplierModal}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                      title="Add, Edit or Delete Suppliers / Vendors"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    list="fab-job-vendors-list"
                    placeholder="e.g. Krishna Steels & Hardware"
                    value={expenseForm.vendorName}
                    onChange={(e) => setExpenseForm({ ...expenseForm, vendorName: e.target.value })}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <datalist id="fab-job-vendors-list">
                    {savedVendors.map((v, i) => (
                      <option key={i} value={typeof v === 'string' ? v : v.name} />
                    ))}
                  </datalist>
                </div>

                {expenseForm.pricingType === 'lump_sum' ? (
                  /* In Lump-Sum Mode: Unit, Qty & Rate columns are hidden; direct Amount input shown */
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Amount (₹) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      placeholder="e.g. 5000"
                      value={expenseForm.amount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ) : (
                  <>
                    {/* Unit Dropdown */}
                    <div className="md:col-span-1">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          Unit
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setUnitModalTarget({ type: 'expense' });
                            setIsUnitModalOpen(true);
                          }}
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                          title="Add, Edit or Delete Measurement Units"
                        >
                          <Plus size={11} className="stroke-[3]" />
                          <span>Manage</span>
                        </button>
                      </div>
                      <select
                        value={expenseForm.unit}
                        onChange={(e) => setExpenseForm({ ...expenseForm, unit: e.target.value })}
                        className="w-full px-1 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        {unitsList.map(u => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                    </div>

                    {/* Quantity */}
                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Qty
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={expenseForm.quantity}
                        onChange={(e) => handleExpenseQtyRateChange(e.target.value, expenseForm.rate)}
                        className="w-full px-1.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {/* Rate */}
                    <div className="md:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Rate (₹)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="Rate"
                        value={expenseForm.rate}
                        onChange={(e) => handleExpenseQtyRateChange(expenseForm.quantity, e.target.value)}
                        className="w-full px-1.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Row 2: Optional Bill #, Payment Mode, Total & Add Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                <div className="flex items-center flex-wrap gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Bill/Inv #:</span>
                    <input
                      type="text"
                      placeholder="Optional (e.g. INV-8492)"
                      value={expenseForm.billNumber}
                      onChange={(e) => setExpenseForm({ ...expenseForm, billNumber: e.target.value })}
                      className="w-36 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Mode:</span>
                    <select
                      value={expenseForm.paymentMode}
                      onChange={(e) => setExpenseForm({ ...expenseForm, paymentMode: e.target.value })}
                      className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {PAYMENT_MODES.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-auto">
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Cost</span>
                    <span className="text-sm font-black text-rose-600 dark:text-rose-400 whitespace-nowrap">
                      {formatCurrency(expenseForm.amount)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs"
                  >
                    + Add Entry
                  </button>
                </div>
              </div>

              {expenseForm.type === 'Purchase' && selectedVendorAdvance > 0 && (
                <div className="p-2.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-sky-900 dark:text-sky-200">
                    <input
                      type="checkbox"
                      checked={Boolean(expenseForm.useAdvance)}
                      onChange={(e) => setExpenseForm(prev => ({ ...prev, useAdvance: e.target.checked, advanceAmount: '' }))}
                      className="rounded border-sky-400 text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                    <span>
                      Deduct from <strong>{expenseForm.vendorName}</strong> Available Advance (<strong>{formatCurrency(selectedVendorAdvance)}</strong>)
                    </span>
                  </label>
                  {expenseForm.useAdvance && (
                    <div className="flex items-center flex-wrap gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Use Advance:</span>
                        <input
                          type="number"
                          min="0"
                          max={Math.min(parseFloat(expenseForm.amount) || 0, selectedVendorAdvance)}
                          step="0.01"
                          placeholder={String(Math.min(parseFloat(expenseForm.amount) || 0, selectedVendorAdvance))}
                          value={expenseForm.advanceAmount}
                          onChange={(e) => setExpenseForm(prev => ({ ...prev, advanceAmount: e.target.value }))}
                          className="w-24 px-2 py-1 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-bold text-right font-mono"
                        />
                      </div>
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {expenseForm.paymentMode === 'Credit/Pay Later'
                          ? `Remaining Credit Due: ${formatCurrency(Math.max(0, (parseFloat(expenseForm.amount) || 0) - effectiveWorkspaceAdvance))}`
                          : `Balance (${expenseForm.paymentMode}): ${formatCurrency(Math.max(0, (parseFloat(expenseForm.amount) || 0) - effectiveWorkspaceAdvance))}`
                        }
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </form>
        )}

        {/* Filter Pills, Hide/Show Qty & Unit Toggle, & Download PDF Button */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {['All', 'Purchase', 'Expense'].map(type => (
                <button
                  key={type}
                  onClick={() => setExpenseFilter(type)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    expenseFilter === type
                      ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {type === 'All' ? `All Entries (${purchasesCount})` : type === 'Purchase' ? `Purchases (${job?.purchasesAndExpenses?.filter(p => p.type === 'Purchase').length || 0})` : `Site Expenses (${job?.purchasesAndExpenses?.filter(p => p.type === 'Expense').length || 0})`}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setExpenseFilter('CreditLogs')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  expenseFilter === 'CreditLogs'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                }`}
                title="View Credit Purchases & Settlement Audit Logs"
              >
                <span>💳 Credit & Settle Logs</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                  expenseFilter === 'CreditLogs' ? 'bg-amber-600 text-white' : 'bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-amber-100'
                }`}>
                  {creditSummary.count}
                </span>
                {creditSummary.pendingCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" title={`${creditSummary.pendingCount} credit bill(s) pending settlement`} />
                )}
              </button>
            </div>

            {expenseFilter !== 'Expense' && expenseFilter !== 'CreditLogs' && (
              <button
                type="button"
                onClick={() => setHideTableQtyUnit(prev => !prev)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 border ${
                  hideTableQtyUnit
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                }`}
                title="Toggle Qty & Unit columns visibility in table"
              >
                <span>{hideTableQtyUnit ? '👁️ Show Qty & Unit' : '👁️‍🗨️ Hide Qty & Unit'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsPurchaseInvoiceOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-700 shadow-xs cursor-pointer"
            title="Download Purchases & Expenses Invoice PDF"
          >
            <Download size={13} />
            <span>Download Invoice PDF</span>
          </button>
        </div>

        {/* Credit Logs Summary Cards */}
        {expenseFilter === 'CreditLogs' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                Total Credit Procured
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-black font-mono text-slate-900 dark:text-white">
                  {formatCurrency(creditSummary.totalCreditProcured)}
                </span>
                <span className="text-[10px] text-slate-400">({creditSummary.count} bills/entries)</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block mb-0.5">
                Total Credit Settled / Paid
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(creditSummary.totalSettled)}
                </span>
                <span className="text-[10px] text-emerald-600/80 font-medium">Cleared to suppliers</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 block mb-0.5">
                  Outstanding Credit Due
                </span>
                {creditSummary.pendingDue > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-amber-100">
                    {creditSummary.pendingCount} Pending
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className={`text-lg font-black font-mono ${creditSummary.pendingDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {formatCurrency(creditSummary.pendingDue)}
                </span>
                <span className="text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                  {creditSummary.pendingDue > 0 ? 'Payable to vendors' : 'All Dues Cleared'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* PURCHASES & EXPENSES TABLE */}
        {filteredPurchasesAndExpenses.length === 0 ? (
          <div className="p-8 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            {expenseFilter === 'CreditLogs' ? (
              <>
                <CreditCard size={28} className="mx-auto text-amber-500 mb-1.5" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">No Credit Purchases or Settlement Logs</p>
                <p className="text-[11px] text-slate-400 mt-0.5">All purchases for this job were paid in cash or online transfer.</p>
              </>
            ) : (
              <>
                <ShoppingCart size={28} className="mx-auto text-slate-400 mb-1.5" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No purchases or expenses logged</p>
                <p className="text-[11px] text-slate-400">Record steel sheets, tubular pipes, fasteners, and workshop expenses above.</p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  {expenseFilter === 'CreditLogs' ? (
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-amber-500/10 text-[11px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                      <th className="py-3 px-4">Date & Bill #</th>
                      <th className="py-3 px-4">Supplier / Vendor</th>
                      <th className="py-3 px-4">Item & Category</th>
                      <th className="py-3 px-4 text-right">Bill Amount</th>
                      <th className="py-3 px-4">Settlement Audit Log</th>
                      <th className="py-3 px-4 text-right">Balance Due</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  ) : expenseFilter === 'Expense' ? (
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Type & Category</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-center">Mode</th>
                      <th className="py-3 px-4">Remarks (If any)</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  ) : (
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Type & Category</th>
                      <th className="py-3 px-4">Item Description</th>
                      <th className="py-3 px-4">Vendor / Supplier</th>
                      {!hideTableQtyUnit && (
                        <>
                          <th className="py-3 px-4 text-center">Unit</th>
                          <th className="py-3 px-4 text-right">Quantity</th>
                          <th className="py-3 px-4 text-right">Rate</th>
                        </>
                      )}
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-center">Mode</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPurchasesAndExpenses.map((entry) => (
                    expenseFilter === 'CreditLogs' ? (
                      <tr key={entry._id} className="hover:bg-amber-50/30 dark:hover:bg-amber-950/20 transition-colors">
                        {/* 1. Date & Bill # */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                            {formatDate(entry.date)}
                          </div>
                          {entry.billNumber && (
                            <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                              #{entry.billNumber}
                            </span>
                          )}
                        </td>

                        {/* 2. Supplier / Vendor */}
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-bold text-slate-800 dark:text-slate-100 text-xs">
                            🏪 {entry.vendorName || 'Supplier'}
                          </span>
                        </td>

                        {/* 3. Item Description & Category */}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 text-xs truncate max-w-[200px]" title={entry.itemDescription || entry.category}>
                            {entry.itemDescription || entry.category}
                          </div>
                          <span className="text-[10px] text-slate-400 font-medium">
                            {entry.category}
                          </span>
                        </td>

                        {(() => {
                          const orig = Number(entry.amount || 0);
                          const paid = (entry.payments && entry.payments.length > 0)
                            ? entry.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
                            : (entry.creditSettlement?.isSettled ? Number(entry.creditSettlement.settledAmount || orig) : (entry.paymentMode !== 'Credit/Pay Later' ? orig : 0));
                          const due = Math.max(0, Math.round((orig - paid) * 100) / 100);

                          return (
                            <>
                              {/* 4. Bill Amount */}
                              <td className="py-3 px-4 text-right whitespace-nowrap text-xs">
                                <div className="font-black font-mono text-slate-800 dark:text-slate-200">
                                  {formatCurrency(orig)}
                                </div>
                                {paid > 0 && due > 0 && (
                                  <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    Paid: {formatCurrency(paid)}
                                  </div>
                                )}
                              </td>

                              {/* 5. Settlement Audit Log */}
                              <td className="py-3 px-4">
                                {entry.payments && entry.payments.length > 0 ? (
                                  <div className="text-xs space-y-0.5">
                                    <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                      <CheckCircle2 size={12} className="text-emerald-600" />
                                      <span>Paid {formatCurrency(paid)} ({entry.payments.length} log{entry.payments.length > 1 ? 's' : ''})</span>
                                    </div>
                                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                      Latest: <strong>{entry.payments[entry.payments.length - 1].paymentMode}</strong>
                                      {entry.payments[entry.payments.length - 1].date && ` on ${formatDate(entry.payments[entry.payments.length - 1].date)}`}
                                    </div>
                                    {entry.payments[entry.payments.length - 1].referenceNo && (
                                      <div className="text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400">
                                        Ref: {entry.payments[entry.payments.length - 1].referenceNo}
                                      </div>
                                    )}
                                  </div>
                                ) : entry.creditSettlement?.isSettled ? (
                                  <div className="text-xs space-y-0.5">
                                    <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                      <CheckCircle2 size={12} className="text-emerald-600" />
                                      <span>Paid {formatCurrency(entry.creditSettlement.settledAmount || orig)}</span>
                                    </div>
                                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                      via <strong>{entry.creditSettlement.settledPaymentMode || entry.paymentMode}</strong>
                                      {entry.creditSettlement.settledDate && ` on ${formatDate(entry.creditSettlement.settledDate)}`}
                                    </div>
                                    {entry.creditSettlement.referenceNo && (
                                      <div className="text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400">
                                        Ref: {entry.creditSettlement.referenceNo}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="text-xs text-slate-400 space-y-0.5">
                                    <span className="italic">Unsettled credit</span>
                                  </div>
                                )}
                              </td>

                              {/* 6. Balance Due */}
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {due <= 0 ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                    <Check size={12} />
                                    <span>₹0 (Cleared)</span>
                                  </span>
                                ) : (
                                  <span className="font-black font-mono text-rose-600 dark:text-rose-400 text-sm">
                                    {formatCurrency(due)}
                                  </span>
                                )}
                              </td>

                              {/* 7. Status */}
                              <td className="py-3 px-4 text-center whitespace-nowrap">
                                {due <= 0 ? (
                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300">
                                    Fully Cleared
                                  </span>
                                ) : paid > 0 ? (
                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                                    Partially Settled
                                  </span>
                                ) : (
                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300">
                                    Pending Due
                                  </span>
                                )}
                              </td>

                              {/* 8. Action (SETTLE BUTTON, LOGS, EDIT, DELETE) */}
                              <td className="py-3 px-4 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1.5">
                                  {!isReadOnlyJob && (due > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSettleCredit(entry)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition shadow-xs cursor-pointer"
                                      title="Add Payment / Settle this credit bill"
                                    >
                                      <CreditCard size={13} />
                                      <span>Settle</span>
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                                      <Check size={12} className="text-emerald-500" />
                                      <span>Settled</span>
                                    </span>
                                  ))}
                                  <button
                                    onClick={() => handleOpenPurchaseLogs(entry)}
                                    className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition ml-1"
                                    title="Show Payment & Audit Logs for this entry"
                                  >
                                    <Receipt size={14} />
                                  </button>
                                  {!isReadOnlyJob && (
                                    <>
                                      <button
                                        onClick={() => openEditExpenseModal(entry)}
                                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                        title="Edit Entry"
                                      >
                                        <Edit3 size={13} />
                                      </button>
                                      <button
                                        onClick={() => promptDeleteExpense(entry)}
                                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                        title="Delete Entry"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </>
                          );
                        })()}
                      </tr>
                    ) : expenseFilter === 'Expense' ? (
                      <tr key={entry._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                          {formatDate(entry.date)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold mr-2 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            {entry.type}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 font-semibold">{entry.category}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          <div>{formatCurrency(entry.amount)}</div>
                          {(entry.billNumber?.endsWith('-BAL') || entry.notes?.toLowerCase().includes('remaining balance') || entry.itemDescription?.toLowerCase().includes('(balance')) && (
                            <span className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800">
                              Balance Due
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {entry.creditSettlement?.isSettled ? (
                            <div className="flex flex-col items-center">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300"
                                title={`Settled on ${new Date(entry.creditSettlement.settledDate || entry.updatedAt).toLocaleDateString('en-IN')}${entry.creditSettlement.referenceNo ? ` | Ref: ${entry.creditSettlement.referenceNo}` : ''}`}
                              >
                                <CheckCircle2 size={11} className="text-emerald-600 dark:text-emerald-400" />
                                <span>Settled ({entry.creditSettlement.settledPaymentMode || entry.paymentMode || 'Paid'})</span>
                              </span>
                              {entry.notes?.toLowerCase().includes('partial settlement') && (
                                <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                                  Partially Settled
                                </span>
                              )}
                              <span
                                className="text-[9.5px] text-slate-400 dark:text-slate-500 mt-0.5 max-w-[130px] truncate"
                                title={entry.creditSettlement.referenceNo ? `Ref: ${entry.creditSettlement.referenceNo}` : ''}
                              >
                                {entry.creditSettlement.settledDate ? new Date(entry.creditSettlement.settledDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Settled'}
                                {entry.creditSettlement.referenceNo ? ` • ${entry.creditSettlement.referenceNo}` : ''}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center">
                              <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                                entry.paymentMode === 'Credit/Pay Later'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                  : entry.paymentMode === 'UPI'
                                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                  : entry.paymentMode === 'Bank Transfer'
                                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              }`}>
                                {entry.paymentMode || 'Cash'}
                              </span>
                              {(entry.paymentMode === 'Credit/Pay Later' && !entry.creditSettlement?.isSettled && (entry.billNumber?.endsWith('-BAL') || entry.notes?.toLowerCase().includes('remaining balance') || entry.itemDescription?.toLowerCase().includes('(balance'))) && (
                                <span className="block text-[9px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                                  Pending Balance
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {entry.notes?.trim() || (entry.itemDescription?.trim() && entry.itemDescription.trim() !== 'Material Purchase' && entry.itemDescription.trim() !== 'Site Operational Expense' ? entry.itemDescription.trim() : null) || <span className="text-slate-400 italic">No remarks</span>}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            {!isReadOnlyJob && entry.paymentMode === 'Credit/Pay Later' && !entry.creditSettlement?.isSettled && (
                              <button
                                type="button"
                                onClick={() => handleOpenSettleCredit(entry)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition shadow-2xs cursor-pointer mr-1"
                                title="Add Payment / Settle this purchase"
                              >
                                <CreditCard size={11} />
                                <span>Settle</span>
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenPurchaseLogs(entry)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition"
                              title="Show Payment & Audit Logs for this entry"
                            >
                              <Receipt size={14} />
                            </button>
                            {!isReadOnlyJob && (
                              <>
                                <button
                                  onClick={() => openEditExpenseModal(entry)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Edit Entry"
                                >
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  onClick={() => promptDeleteExpense(entry)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Delete Entry"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={entry._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                          {formatDate(entry.date)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold mr-2 ${
                            entry.type === 'Purchase' 
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' 
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}>
                            {entry.type}
                          </span>
                          <span className="text-slate-500">{entry.category}</span>
                        </td>
                        <td className="py-3 px-4">
                          {entry.itemDescription?.trim() && entry.itemDescription.trim() !== 'Material Purchase' && entry.itemDescription.trim() !== 'Site Operational Expense' ? (
                            <div className="font-bold text-slate-900 dark:text-white">{entry.itemDescription.trim()}</div>
                          ) : null}
                          {entry.billNumber && (
                            <div className="text-[10px] text-slate-400 mt-0.5">Bill #{entry.billNumber}</div>
                          )}
                          {entry.notes && entry.type === 'Expense' && (
                            <div className="text-[10px] text-slate-500 mt-0.5 italic">{entry.notes}</div>
                          )}
                          {!entry.itemDescription?.trim() && !entry.billNumber && (!entry.notes || entry.type !== 'Expense') && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {entry.vendorName ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-semibold text-slate-800 dark:text-slate-200 text-xs">
                              🏪 {entry.vendorName}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {!hideTableQtyUnit && (
                          <>
                            <td className="py-3 px-4 text-center">
                              {entry.type === 'Expense' || (!entry.rate || Number(entry.rate) <= 0 || !entry.quantity || Number(entry.quantity) <= 0 || entry.unit === '—') ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-semibold text-slate-700 dark:text-slate-300">
                                  {entry.unit || 'Nos'}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-medium text-slate-700 dark:text-slate-300">
                              {entry.type === 'Expense' || (!entry.rate || Number(entry.rate) <= 0 || !entry.quantity || Number(entry.quantity) <= 0 || entry.unit === '—') ? (
                                <span className="text-slate-400 font-normal">—</span>
                              ) : (
                                entry.quantity
                              )}
                            </td>
                            <td className="py-3 px-4 text-right text-slate-700 dark:text-slate-300">
                              {entry.type === 'Expense' || (!entry.rate || Number(entry.rate) <= 0 || !entry.quantity || Number(entry.quantity) <= 0 || entry.unit === '—') ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                formatCurrency(entry.rate)
                              )}
                            </td>
                          </>
                        )}
                        {(() => {
                          const orig = Number(entry.amount || 0);
                          const paid = (entry.payments && entry.payments.length > 0)
                            ? entry.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
                            : (entry.creditSettlement?.isSettled ? Number(entry.creditSettlement.settledAmount || orig) : (entry.paymentMode !== 'Credit/Pay Later' ? orig : 0));
                          const due = Math.max(0, Math.round((orig - paid) * 100) / 100);

                          return (
                            <>
                              <td className="py-3 px-4 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                                <div className="font-black font-mono">{formatCurrency(orig)}</div>
                                {paid > 0 && due > 0 && (
                                  <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    Paid: {formatCurrency(paid)}
                                  </div>
                                )}
                                {paid > 0 && due > 0 && (
                                  <div className="text-[10px] font-black text-rose-600 dark:text-rose-400">
                                    Due: {formatCurrency(due)}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-center whitespace-nowrap">
                                {(entry.paymentMode === 'Credit/Pay Later' || entry.isCreditPurchase) ? (
                                  due <= 0 ? (
                                    <div className="flex flex-col items-center">
                                      <span
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300"
                                      >
                                        <CheckCircle2 size={11} className="text-emerald-600 dark:text-emerald-400" />
                                        <span>Settled ({entry.creditSettlement?.settledPaymentMode || 'Credit'})</span>
                                      </span>
                                      <span className="text-[9.5px] text-slate-400 dark:text-slate-500 mt-0.5">
                                        {paid > 0 ? `Paid: ${formatCurrency(paid)}` : 'Cleared'}
                                      </span>
                                    </div>
                                  ) : paid > 0 ? (
                                    <div className="flex flex-col items-center">
                                      <span className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                                        Credit (Partial)
                                      </span>
                                      <span className="text-[10px] font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                                        {formatCurrency(due)} Due
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center">
                                      <span className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                        Credit/Pay Later
                                      </span>
                                      <span className="text-[10px] font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                                        {formatCurrency(due)} Due
                                      </span>
                                    </div>
                                  )
                                ) : (
                                  <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                                    entry.paymentMode === 'UPI'
                                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                      : entry.paymentMode === 'Bank Transfer'
                                      ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  }`}>
                                    {entry.paymentMode || 'Cash'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-center whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1.5">
                                  {!isReadOnlyJob && (entry.paymentMode === 'Credit/Pay Later' || entry.isCreditPurchase) && due > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSettleCredit(entry)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition shadow-2xs cursor-pointer mr-1"
                                      title="Add Payment / Settle this purchase"
                                    >
                                      <CreditCard size={11} />
                                      <span>Settle</span>
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleOpenPurchaseLogs(entry)}
                                    className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition"
                                    title="Show Payment & Audit Logs for this purchase"
                                  >
                                    <Receipt size={14} />
                                  </button>
                                  {!isReadOnlyJob && (
                                    <>
                                      <button
                                        onClick={() => openEditExpenseModal(entry)}
                                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                        title="Edit Entry"
                                      >
                                        <Edit3 size={14} />
                                      </button>
                                      <button
                                        onClick={() => promptDeleteExpense(entry)}
                                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                        title="Delete Entry"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </>
                          );
                        })()}
                      </tr>
                    )
                  ))}
                  {/* Subtotal row */}
                  {expenseFilter === 'CreditLogs' ? (
                    <tr className="bg-amber-500/10 font-bold border-t-2 border-amber-300 dark:border-amber-700">
                      <td colSpan={3} className="py-2.5 px-4 text-right text-[11px] uppercase text-amber-800 dark:text-amber-300 tracking-wider">
                        Credit Logs Summary:
                      </td>
                      <td className="py-2.5 px-4 text-right font-black font-mono text-slate-800 dark:text-white text-xs">
                        {formatCurrency(creditSummary.totalCreditProcured)}
                      </td>
                      <td className="py-2.5 px-4 text-left font-bold text-emerald-700 dark:text-emerald-400 text-xs">
                        Paid: {formatCurrency(creditSummary.totalSettled)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-black font-mono text-rose-600 dark:text-rose-400 text-sm">
                        Due: {formatCurrency(creditSummary.pendingDue)}
                      </td>
                      <td colSpan={2} className="py-2.5 px-4 text-center text-xs text-slate-500 font-semibold">
                        {creditSummary.pendingCount > 0 ? `${creditSummary.pendingCount} Bill(s) Pending` : 'All Cleared'}
                      </td>
                    </tr>
                  ) : expenseFilter === 'Expense' ? (
                    <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                      <td colSpan={2} className="py-2.5 px-4 text-right text-[11px] uppercase text-slate-500 tracking-wider">
                        Site Operational Expenses Total:
                      </td>
                      <td className="py-2.5 px-4 text-right text-sm text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {formatCurrency(fin.totalExpenses)}
                      </td>
                      <td colSpan={3}></td>
                    </tr>
                  ) : (Number(fin.totalPurchaseCredit || 0) > 0 || Number(fin.totalSettledCredit || 0) > 0) ? (
                    <>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                        <td colSpan={hideTableQtyUnit ? 4 : 7} className="py-2 px-4 text-right text-[11px] uppercase text-slate-500 tracking-wider">
                          {expenseFilter === 'Purchase' ? 'Gross Material Purchases:' : 'Gross Purchases & Site Expenses:'}
                        </td>
                        <td className="py-2 px-4 text-right text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatCurrency(expenseFilter === 'Purchase' ? (fin.grossPurchases || fin.totalPurchases) : ((fin.grossPurchases || fin.totalPurchases) + fin.totalExpenses))}
                        </td>
                        <td colSpan={2}></td>
                      </tr>
                      {Number(fin.totalPurchaseCredit || 0) > 0 && (
                        <tr className="bg-amber-50/50 dark:bg-amber-950/20 font-bold">
                          <td colSpan={hideTableQtyUnit ? 4 : 7} className="py-1.5 px-4 text-right text-[11px] uppercase text-amber-700 dark:text-amber-400 tracking-wider">
                            Less: Pending Supplier Credit (Pay Later):
                          </td>
                          <td className="py-1.5 px-4 text-right text-xs font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                            -{formatCurrency(fin.totalPurchaseCredit)}
                          </td>
                          <td colSpan={2}></td>
                        </tr>
                      )}
                      {Number(fin.totalSettledCredit || 0) > 0 && (
                        <tr className="bg-emerald-50/40 dark:bg-emerald-950/20 font-bold">
                          <td colSpan={hideTableQtyUnit ? 4 : 7} className="py-1.5 px-4 text-right text-[11px] uppercase text-emerald-700 dark:text-emerald-400 tracking-wider">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 size={11} />
                              <span>Supplier Credit Settled via Accounts:</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-4 text-right text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(fin.totalSettledCredit)}
                          </td>
                          <td colSpan={2}></td>
                        </tr>
                      )}
                      <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t border-slate-200 dark:border-slate-700">
                        <td colSpan={hideTableQtyUnit ? 4 : 7} className="py-2.5 px-4 text-right text-[11px] uppercase text-indigo-700 dark:text-indigo-400 tracking-wider">
                          {expenseFilter === 'Purchase' ? 'Net Material Purchases (Paid):' : 'Net Purchases & Site Expenses (Paid):'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-sm font-black text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {formatCurrency(expenseFilter === 'Purchase' ? fin.totalPurchases : (fin.totalPurchases + fin.totalExpenses))}
                        </td>
                        <td colSpan={2}></td>
                      </tr>
                    </>
                  ) : (
                    <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                      <td colSpan={hideTableQtyUnit ? 4 : 7} className="py-2.5 px-4 text-right text-[11px] uppercase text-slate-500 tracking-wider">
                        {expenseFilter === 'Purchase' ? 'Material Purchases Total:' : 'Purchases & Site Expenses Total:'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-sm text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {formatCurrency(expenseFilter === 'Purchase' ? fin.totalPurchases : (fin.totalPurchases + fin.totalExpenses))}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* SECTION 3: 👷 EMPLOYEE DAILY WAGES TRACKER                                */}
      {/* ========================================================================= */}
      <section id="section-wages" className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 border border-indigo-100 dark:border-indigo-900/50">
              <Users size={20} />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                3. Employee Daily Wage Tracker
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                  {wagesCount} entries
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Log daily worker wages with a calendar date picker, employee picker, shifts and overtime payout.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {Number(fin.totalWagePendingCredit || 0) > 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-700 dark:text-amber-300 font-mono">
                Unpaid Wage Credit: {formatCurrency(fin.totalWagePendingCredit)}
              </span>
            )}
            {!isReadOnlyJob && (
              <button
                type="button"
                onClick={() => setIsWageCreditModalOpen(true)}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                title="Non-cash wage cut/adjustment (for unpaid shifts, choose Credit/Pay Later in Payment Mode)"
              >
                <CreditCard size={14} />
                <span>+ Wage Deduction</span>
              </button>
            )}

            <div className="text-right">
              <span className="text-[11px] font-bold uppercase text-slate-400 block">Total Wages Incurred</span>
              <div className="flex items-baseline justify-end gap-1.5">
                {Number(fin.totalWageCredit || 0) > 0 && (
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 font-mono bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800" title={`Gross: ${formatCurrency(fin.grossWages || fin.totalWages)} | Credit: -${formatCurrency(fin.totalWageCredit)}`}>
                    -{formatCurrency(fin.totalWageCredit)}
                  </span>
                )}
                <span className="text-lg font-black text-rose-600 dark:text-rose-400">
                  {formatCurrency(fin.totalWages)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* INLINE QUICK-ADD FORM FOR DAILY WAGES */}
        {!isReadOnlyJob && (
        <form onSubmit={handleSaveWage} className="p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
              <Plus size={15} />
              <span>Log Daily Wage (Direct Inline Entry)</span>
            </span>
            <span className="text-[11px] text-slate-400 font-normal">
              Total Wage = Daily Rate + (OT Hours × OT Rate)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Calendar Date Picker */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Work Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={wageForm.date}
                onChange={(e) => setWageForm({ ...wageForm, date: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              />
            </div>

            {/* Employee Selection Dropdown */}
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Select Employee / Welder <span className="text-rose-500">*</span>
              </label>
              <select
                value={wageForm.employee}
                onChange={handleEmployeeDropdownSelect}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">-- Choose Employee / Staff --</option>
                {employees.map(emp => (
                  <option key={emp._id || emp.id} value={emp._id || emp.id}>
                    {emp.name || emp.username} ({emp.designation || emp.role?.name || emp.role || 'Staff'})
                  </option>
                ))}
              </select>
            </div>

            {/* Shift Type */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Shift Type
              </label>
              <select
                value={wageForm.shiftType}
                onChange={(e) => setWageForm({ ...wageForm, shiftType: e.target.value })}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                {SHIFT_TYPES.map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            {/* Daily Rate */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Daily Rate (₹)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={wageForm.dailyRate}
                onChange={(e) => handleWageCalcChange(e.target.value, wageForm.overtimeHours, wageForm.overtimeRate)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Overtime (Hours & Rate) */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                OT (Hrs @ ₹/hr)
              </label>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Hrs"
                  value={wageForm.overtimeHours}
                  onChange={(e) => handleWageCalcChange(wageForm.dailyRate, e.target.value, wageForm.overtimeRate)}
                  className="w-1/2 px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="₹/hr"
                  value={wageForm.overtimeRate}
                  onChange={(e) => handleWageCalcChange(wageForm.dailyRate, wageForm.overtimeHours, e.target.value)}
                  className="w-1/2 px-2 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Submit & Wage Subtotal */}
            <div className="md:col-span-1">
              <button
                type="submit"
                className="w-full px-2 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs"
                title={`Log Wage: ${formatCurrency(wageForm.totalWage)}`}
              >
                + Log
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
              Payment Mode:
            </label>
            <select
              value={wageForm.paymentMode || 'Cash'}
              onChange={(e) => setWageForm({ ...wageForm, paymentMode: e.target.value, paidNowAmount: '' })}
              className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'].map(pm => (
                <option key={pm} value={pm}>{pm}</option>
              ))}
            </select>

            {wageForm.paymentMode === 'Credit/Pay Later' && (() => {
              const netWage = Math.max(0, Number(wageForm.totalWage || 0) - Number(wageForm.advanceDeducted || 0));
              const paidNow = Math.min(netWage, Math.max(0, Number(wageForm.paidNowAmount || 0)));
              const remDue = Math.max(0, Math.round((netWage - paidNow) * 100) / 100);
              return (
                <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <label className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                    <span>Paid Now (₹):</span>
                    <input
                      type="number"
                      min="0"
                      max={netWage}
                      step="0.01"
                      placeholder="0"
                      value={wageForm.paidNowAmount}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setWageForm(prev => ({ ...prev, paidNowAmount: '' }));
                          return;
                        }
                        const num = Math.max(0, Number(raw) || 0);
                        setWageForm(prev => ({ ...prev, paidNowAmount: num > netWage ? String(netWage) : raw }));
                      }}
                      className="w-24 px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-right"
                    />
                  </label>
                  {paidNow > 0 && (
                    <select
                      value={wageForm.paidNowMode || 'Cash'}
                      onChange={(e) => setWageForm(prev => ({ ...prev, paidNowMode: e.target.value }))}
                      className="px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      {['Cash', 'UPI', 'Bank Transfer', 'Cheque'].map(pm => (
                        <option key={pm} value={pm}>{pm}</option>
                      ))}
                    </select>
                  )}
                  <span className="font-bold text-rose-600 dark:text-rose-400 font-mono">
                    Credit Due Later: {formatCurrency(remDue)}
                  </span>
                </div>
              );
            })()}
          </div>

          {(pendingAdvanceBalance > 0 || Number(wageForm.advanceDeducted || 0) > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <span className="font-bold">Pending Advance: {formatCurrency(pendingAdvanceBalance)}</span>
                <span className="text-amber-600">•</span>
                <span>Gross: {formatCurrency(wageForm.totalWage)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <span>Deduct from Advance (₹):</span>
                  <input
                    type="number"
                    min="0"
                    max={Math.min(Number(wageForm.totalWage || 0), pendingAdvanceBalance)}
                    step="0.01"
                    value={wageForm.advanceDeducted}
                    onChange={(e) => {
                      const raw = Math.max(0, Number(e.target.value) || 0);
                      const capped = Math.min(Number(wageForm.totalWage || 0), pendingAdvanceBalance, raw);
                      setWageForm(prev => ({ ...prev, advanceDeducted: capped }));
                    }}
                    className="w-24 px-2 py-1 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </label>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  Net Cash Paid (P&amp;L): {formatCurrency(Math.max(0, Number(wageForm.totalWage || 0) - Number(wageForm.advanceDeducted || 0)))}
                </span>
              </div>
            </div>
          )}
        </form>
        )}

        {/* WAGES TABLE */}
        {wagesCount === 0 ? (
          <div className="p-8 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <Users size={28} className="mx-auto text-slate-400 mb-1.5" />
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No daily wage records logged yet</p>
            <p className="text-[11px] text-slate-400">Select an employee and work date above to track labor costs.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Employee / Fabricator</th>
                    <th className="py-3 px-4">Shift &amp; Work Notes</th>
                    <th className="py-3 px-4 text-right">Daily Rate</th>
                    <th className="py-3 px-4 text-right">Overtime</th>
                    <th className="py-3 px-4 text-right">Total Wage</th>
                    <th className="py-3 px-4 text-center">Mode / Status</th>
                    <th className="py-3 px-4 text-center w-28">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {groupedWages.map((group) => (
                    <React.Fragment key={group.key}>
                      {/* Minimal Date Head Row */}
                      <tr className="bg-slate-100/80 dark:bg-slate-800/70 border-t border-b border-slate-200 dark:border-slate-700">
                        <td colSpan={7} className="py-2 px-4">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <Calendar size={13} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <span className="font-bold text-slate-900 dark:text-white">
                                {group.displayDate}
                              </span>
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                • {group.entries.length} {group.entries.length === 1 ? 'shift' : 'shifts'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11.5px]">
                              <span className="text-slate-500 dark:text-slate-400">Day Total:</span>
                              <span className="font-bold font-mono text-slate-900 dark:text-slate-100">
                                {formatCurrency(group.totalWage)}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Shift / Employee Rows under this Date */}
                      {group.entries.map((wage) => {
                        const { netPayable, isCredit, paid, due, logs } = getWagePaidAndDue(wage);
                        return (
                        <tr key={wage._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            👷 {wage.employeeName}
                          </td>
                          <td className="py-3 px-4">
                            <span className="inline-block px-2 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 rounded text-[11px] font-bold mr-2">
                              {wage.shiftType}
                            </span>
                            <span className="text-slate-600 dark:text-slate-400">
                              {wage.workDescription || wage.notes || '-'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right text-slate-700 dark:text-slate-300">
                            {formatCurrency(wage.dailyRate)}
                          </td>
                          <td className="py-3 px-4 text-right text-slate-500">
                            {wage.overtimeHours > 0 ? (
                              <span>{wage.overtimeHours}h @ {formatCurrency(wage.overtimeRate)}</span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                            <div>{formatCurrency(wage.totalWage)}</div>
                            {Number(wage.advanceDeducted || 0) > 0 && (
                              <div className="text-[10.5px] font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                                Adv Ded: −{formatCurrency(wage.advanceDeducted)} • Net: {formatCurrency(netPayable)}
                              </div>
                            )}
                            {isCredit && paid > 0 && due > 0 && (
                              <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                Paid: {formatCurrency(paid)} • <span className="text-rose-600 dark:text-rose-400">Due: {formatCurrency(due)}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {isCredit ? (
                              due <= 0 ? (
                                <div className="flex flex-col items-center">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300">
                                    <CheckCircle2 size={11} />
                                    <span>Settled ({wage.creditSettlement?.settledPaymentMode || 'Paid'})</span>
                                  </span>
                                  {logs.length > 0 && (
                                    <span className="text-[9.5px] text-slate-400 mt-0.5">
                                      Paid: {formatCurrency(paid)}
                                    </span>
                                  )}
                                </div>
                              ) : paid > 0 ? (
                                <div className="flex flex-col items-center">
                                  <span className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                                    Credit (Partial)
                                  </span>
                                  <span className="text-[10px] font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                                    {formatCurrency(due)} Due
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center">
                                  <span className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                    Credit/Pay Later
                                  </span>
                                  <span className="text-[10px] font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                                    {formatCurrency(due)} Due
                                  </span>
                                </div>
                              )
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {wage.paymentMode || 'Cash'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {!isReadOnlyJob && isCredit && due > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSettleWage(wage)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs cursor-pointer"
                                  title="Pay / Settle remaining credit wage"
                                >
                                  <CreditCard size={11} />
                                  <span>Settle</span>
                                </button>
                              )}
                              {isCredit && (paid > 0 || logs.length > 0) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSettleWage(wage)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                                  title="View Wage Settlement History"
                                >
                                  Logs
                                </button>
                              )}
                              {!isReadOnlyJob && (
                                <>
                                  <button
                                    onClick={() => openEditWageModal(wage)}
                                    className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                    title="Edit Record"
                                  >
                                    <Edit3 size={14} />
                                  </button>
                                  <button
                                    onClick={() => promptDeleteWage(wage)}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                    title="Delete Record"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  {/* Gross Total row */}
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                    <td colSpan={4} className="py-2.5 px-4 text-right text-[11px] uppercase text-slate-500 tracking-wider">
                      Gross Daily Wages:
                    </td>
                    <td className="py-2.5 px-4 text-right text-sm text-slate-800 dark:text-slate-200 font-mono">
                      {formatCurrency(fin.grossWages || fin.totalWages)}
                    </td>
                    <td colSpan={2}></td>
                  </tr>

                  {/* Pending Unpaid Wage Credit row */}
                  {Number(fin.totalWagePendingCredit || 0) > 0 && (
                    <tr className="bg-amber-50/40 dark:bg-amber-950/20 text-xs border-t border-amber-200/50 dark:border-amber-900/30">
                      <td colSpan={4} className="py-2 px-4 text-right text-[11px] uppercase text-amber-700 dark:text-amber-400 font-bold tracking-wider">
                        Less: Unpaid Wage Credit Due Later:
                      </td>
                      <td className="py-2 px-4 text-right font-black font-mono text-amber-600 dark:text-amber-400">
                        - {formatCurrency(fin.totalWagePendingCredit)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  )}

                  {/* Wage Credit rows (deductions from wage) */}
                  {(job?.wageCredits || []).map((credit) => (
                    <tr key={credit._id} className="bg-amber-50/50 dark:bg-amber-950/20 text-xs border-t border-amber-200/50 dark:border-amber-900/30">
                      <td colSpan={2} className="py-2 px-4 text-amber-800 dark:text-amber-300 font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-200 mr-2">
                          Wage Deduction
                        </span>
                        <span>{credit.employeeName || 'General / Deduction'}</span>
                        {credit.notes && <span className="text-slate-400 font-normal ml-2">({credit.notes})</span>}
                      </td>
                      <td colSpan={2} className="py-2 px-4 text-right text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                        Deducted Amount:
                      </td>
                      <td className="py-2 px-4 text-right font-black font-mono text-amber-600 dark:text-amber-400">
                        - {formatCurrency(credit.amount)}
                      </td>
                      <td colSpan={2} className="py-2 px-4 text-center">
                        {!isReadOnlyJob && (
                          <button
                            type="button"
                            onClick={() => promptDeleteWageCredit(credit)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded transition cursor-pointer"
                            title="Remove this Wage Deduction"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}

                  {/* Net Total row (when deductions or pending wage credit exist) */}
                  {((job?.wageCredits || []).length > 0 || Number(fin.totalWagePendingCredit || 0) > 0) && (
                    <tr className="bg-rose-50/40 dark:bg-rose-950/20 font-black border-t border-rose-200 dark:border-rose-900/50">
                      <td colSpan={4} className="py-2.5 px-4 text-right text-[11px] uppercase text-rose-700 dark:text-rose-300 tracking-wider">
                        Net Paid Wages Incurred:
                      </td>
                      <td className="py-2.5 px-4 text-right text-base text-rose-600 dark:text-rose-400 font-mono">
                        {formatCurrency(fin.totalWages)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* SECTION 4: 💳 CLIENT PAYMENTS ("AMOUNT GIVEN")                             */}
      {/* ========================================================================= */}
      <section id="section-payments" className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 border border-emerald-100 dark:border-emerald-900/50">
              <CreditCard size={20} />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                4. Client Payments ("Amount Given")
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                  {paymentsCount} payments
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Track client advances, milestone installment payments, and final settlements.
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[11px] font-bold uppercase text-slate-400 block">Total Amount Given</span>
            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
              {formatCurrency(fin.totalAmountReceived)}
            </span>
          </div>
        </div>

        {/* INLINE QUICK-ADD FORM FOR CLIENT PAYMENTS */}
        {!isReadOnlyJob && (
        <form onSubmit={handleSavePayment} className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <span className="flex items-center gap-1.5">
              <Plus size={15} className="text-emerald-600" />
              <span>Record Client Payment Receipt (Direct Inline Entry)</span>
            </span>
            <span className="text-[11px] text-emerald-600/80 font-normal">
              Reduces Client Balance Due in real-time
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Payment Date */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                Payment Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={paymentForm.date}
                onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              />
            </div>

            {/* Amount Given */}
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                Amount Given (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                step="any"
                min="1"
                placeholder="e.g. 50000"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Payment Mode */}
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentForm.paymentMode}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                {PAYMENT_MODES.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            {/* Transaction Ref */}
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                Reference / Cheque #
              </label>
              <input
                type="text"
                placeholder="e.g. GPay / UPI Ref / Cheque # / NEFT"
                value={paymentForm.transactionReference}
                onChange={(e) => setPaymentForm({ ...paymentForm, transactionReference: e.target.value })}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Record Payment Button */}
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-xs"
              >
                + Record Payment
              </button>
            </div>
          </div>
        </form>
        )}

        {/* PAYMENTS TABLE */}
        {paymentsCount === 0 ? (
          <div className="p-8 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <CreditCard size={28} className="mx-auto text-slate-400 mb-1.5" />
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No payment receipts recorded yet</p>
            <p className="text-[11px] text-slate-400">Record client advance amounts or milestone installments above.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Payment Mode</th>
                    <th className="py-3 px-4">Reference / Transaction ID</th>
                    <th className="py-3 px-4 text-right">Amount Given</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {job.clientPayments.map((pay, idx) => (
                    <tr key={pay._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                        {formatDate(pay.date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold border border-emerald-200 dark:border-emerald-800">
                          {pay.paymentMode}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {pay.transactionReference || '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400 text-sm whitespace-nowrap">
                        {formatCurrency(pay.amount)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenReceipt(pay, idx)}
                            className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer transition-all"
                            title="Receipt / Print Voucher"
                          >
                            <Receipt size={14} />
                          </button>
                          {!isReadOnlyJob && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditPaymentModal(pay)}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                title="Edit Payment"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => promptDeletePayment(pay)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                title="Delete Payment"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {/* Payments Subtotals */}
                  <tr className="bg-emerald-50/40 dark:bg-emerald-950/20 font-bold border-t-2 border-emerald-200 dark:border-emerald-800">
                    <td colSpan={3} className="py-2.5 px-4 text-right text-[11px] uppercase text-emerald-700 dark:text-emerald-400 tracking-wider">
                      Total Amount Received from Client:
                    </td>
                    <td className="py-2.5 px-4 text-right text-sm text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      {formatCurrency(fin.totalAmountReceived)}
                    </td>
                    <td></td>
                  </tr>
                  <tr className="bg-amber-50/40 dark:bg-amber-950/20 font-bold">
                    <td colSpan={3} className="py-2 px-4 text-right text-[11px] uppercase text-amber-700 dark:text-amber-400 tracking-wider">
                      Outstanding Client Balance:
                    </td>
                    <td className="py-2 px-4 text-right text-sm text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      {formatCurrency(fin.balanceDue)}
                    </td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* SECTION 5: 📊 OVERALL FINANCIAL SUMMARY & LEDGER DETAILS                  */}
      {/* ========================================================================= */}
      <section id="section-financials" className="p-6 rounded-3xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-900/50 shadow-md space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-600/20">
              <DollarSign size={22} />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-wider text-slate-900 dark:text-white">
                5. Overall Financial Statement & Details
              </h2>
              <p className="text-xs text-slate-500">
                Complete financial reconciliation: Total Quoted, Direct Costs, Amount Given, Pending Balance & Profit.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsOverallLedgerOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
              title="Download Complete Overall Project Ledger PDF"
            >
              <Download size={14} />
              <span>Download Overall Report PDF</span>
            </button>
            <span className="font-mono text-xs px-3 py-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-xl font-bold border border-indigo-200 dark:border-indigo-800 hidden sm:inline-block">
              Real-Time Auto-Calculated
            </span>
          </div>
        </div>

        {/* 6 Key Financial Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Total Quoted */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
              Total Quoted
            </span>
            <div className="text-xl font-black text-slate-900 dark:text-white">
              {formatCurrency(fin.totalQuotation)}
            </div>
            <span className="text-[11px] text-slate-400">{quotationCount} line items</span>
          </div>

          {/* Amount Given by Client */}
          <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/70 dark:border-emerald-800/60">
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block mb-1">
              Amount Given
            </span>
            <div className="text-xl font-black text-emerald-700 dark:text-emerald-300">
              {formatCurrency(fin.totalAmountReceived)}
            </div>
            <span className="text-[11px] text-emerald-600/80 dark:text-emerald-400">
              {paidPercent}% collected
            </span>
          </div>

          {/* Balance Due */}
          <div className="p-4 bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl border border-amber-200/70 dark:border-amber-800/60">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block mb-1">
              Balance Due
            </span>
            <div className="text-xl font-black text-amber-700 dark:text-amber-300">
              {formatCurrency(fin.balanceDue)}
            </div>
            <span className="text-[11px] text-amber-600/80 dark:text-amber-400">
              Pending client payment
            </span>
          </div>

          {/* Material Purchases */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
              Purchases
            </span>
            <div className="text-xl font-black text-slate-900 dark:text-white">
              {formatCurrency(fin.totalPurchases)}
            </div>
            <span className="text-[11px] text-slate-400">Steel & consumables</span>
          </div>

          {/* Labor Wages */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
              Labor Wages
            </span>
            <div className="text-xl font-black text-slate-900 dark:text-white">
              {formatCurrency(fin.totalWages)}
            </div>
            <span className="text-[11px] text-slate-400">{wagesCount} daily wage shifts</span>
          </div>

          {/* Net Margin */}
          <div className={`p-4 rounded-2xl border ${
            fin.netProfit >= 0 
              ? 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60' 
              : 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60'
          }`}>
            <span className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${
              fin.netProfit >= 0 ? 'text-indigo-700 dark:text-indigo-400' : 'text-rose-700 dark:text-rose-400'
            }`}>
              Net Margin
            </span>
            <div className={`text-xl font-black ${
              fin.netProfit >= 0 ? 'text-indigo-700 dark:text-indigo-300' : 'text-rose-700 dark:text-rose-300'
            }`}>
              {formatCurrency(fin.netProfit)}
            </div>
            <span className={`text-[11px] ${
              fin.netProfit >= 0 ? 'text-indigo-600/80 dark:text-indigo-400' : 'text-rose-600/80 dark:text-rose-400'
            }`}>
              Amount Given vs Direct Costs
            </span>
          </div>
        </div>

        {/* Detailed Breakdown Ledger Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase text-[11px]">
                <th className="py-3 px-4">Financial Parameter</th>
                <th className="py-3 px-4">Calculation Formula</th>
                <th className="py-3 px-4 text-right">Amount (₹)</th>
                <th className="py-3 px-4 text-right">Status / Impact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr>
                <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">Total Quoted Work Order</td>
                <td className="py-3 px-4 text-slate-500">Sum of all approved quotation line items</td>
                <td className="py-3 px-4 text-right font-black text-slate-900 dark:text-white">{formatCurrency(fin.totalQuotation)}</td>
                <td className="py-3 px-4 text-right font-semibold text-indigo-600">Total Agreed Contract</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-bold text-emerald-700 dark:text-emerald-400">Total Amount Received from Client</td>
                <td className="py-3 px-4 text-slate-500">Sum of client advances & payment receipts</td>
                <td className="py-3 px-4 text-right font-black text-emerald-700 dark:text-emerald-400">{formatCurrency(fin.totalAmountReceived)}</td>
                <td className="py-3 px-4 text-right font-semibold text-emerald-600">{paidPercent}% Received</td>
              </tr>
              <tr className="bg-amber-50/30 dark:bg-amber-950/10">
                <td className="py-3 px-4 font-bold text-amber-700 dark:text-amber-400">Outstanding Receivable Balance</td>
                <td className="py-3 px-4 text-slate-500">Total Quoted − Total Amount Given</td>
                <td className="py-3 px-4 text-right font-black text-amber-700 dark:text-amber-400">{formatCurrency(fin.balanceDue)}</td>
                <td className="py-3 px-4 text-right font-semibold text-amber-600">{100 - paidPercent}% Pending</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-bold text-slate-700 dark:text-slate-300">Total Material Purchases</td>
                <td className="py-3 px-4 text-slate-500">Steel pipes, sheets, consumables & hardware</td>
                <td className="py-3 px-4 text-right font-black text-slate-700 dark:text-slate-300">{formatCurrency(fin.totalPurchases)}</td>
                <td className="py-3 px-4 text-right text-slate-500">Direct Cost</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-bold text-slate-700 dark:text-slate-300">Total Employee Daily Wages</td>
                <td className="py-3 px-4 text-slate-500">Worker shifts, welder daily rates & overtime</td>
                <td className="py-3 px-4 text-right font-black text-slate-700 dark:text-slate-300">{formatCurrency(fin.totalWages)}</td>
                <td className="py-3 px-4 text-right text-slate-500">Labor Cost</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-bold text-slate-700 dark:text-slate-300">Operational & Site Expenses</td>
                <td className="py-3 px-4 text-slate-500">Freight, gas, crane hire & refreshments</td>
                <td className="py-3 px-4 text-right font-black text-slate-700 dark:text-slate-300">{formatCurrency(fin.totalExpenses)}</td>
                <td className="py-3 px-4 text-right text-slate-500">Site Cost</td>
              </tr>
              <tr className="bg-rose-50/30 dark:bg-rose-950/10">
                <td className="py-3 px-4 font-bold text-rose-700 dark:text-rose-400">Total Direct Workshop Costs Incurred</td>
                <td className="py-3 px-4 text-slate-500">Purchases + Daily Wages + Operational Expenses</td>
                <td className="py-3 px-4 text-right font-black text-rose-700 dark:text-rose-400">{formatCurrency(fin.totalDirectCost)}</td>
                <td className="py-3 px-4 text-right font-bold text-rose-600">Total Outflow</td>
              </tr>
              <tr className={`font-bold ${fin.netProfit >= 0 ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : 'bg-rose-50/40 dark:bg-rose-950/20'}`}>
                <td className="py-3.5 px-4 text-sm font-black text-slate-900 dark:text-white">Current Net Profit (Realized Margin)</td>
                <td className="py-3.5 px-4 text-slate-500">Amount Given − Total Direct Costs Incurred</td>
                <td className={`py-3.5 px-4 text-right text-base font-black ${fin.netProfit >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {formatCurrency(fin.netProfit)}
                </td>
                <td className={`py-3.5 px-4 text-right font-black ${fin.netProfit >= 0 ? 'text-indigo-600' : 'text-rose-600'}`}>
                  {fin.netProfit >= 0 ? 'Profitable' : 'Deficit / Pending Payment'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Progress bar */}
        <div className="pt-2">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Client Payment Collection Progress</span>
            <span className="font-bold text-slate-800 dark:text-slate-200">{paidPercent}% of Quoted Total Received</span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-2.5 rounded-full transition-all duration-500"
              style={{ width: `${paidPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* MODALS FOR EDITING EXISTING LINE ITEMS                                    */}
      {/* ========================================================================= */}

      {/* 1. Edit Quotation Modal */}
      {isQuotationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Quotation Item
              </h3>
              <button onClick={() => { setIsQuotationModalOpen(false); setEditingQuotationItem(null); }} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveQuotationItem} className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Item / Work Scope Description <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsWorkScopeModalOpen(true)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                    title="Add, Edit or Delete Descriptions"
                  >
                    <Plus size={11} className="stroke-[3]" />
                    <span>Manage</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  list="fab-work-scope-descriptions-list"
                  placeholder="e.g. Main Gate Tubular MS Frame (12x7 ft)"
                  value={quoteForm.description}
                  onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Material
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsMaterialModalOpen(true)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                    title="Add, Edit or Delete Materials"
                  >
                    <Plus size={11} className="stroke-[3]" />
                    <span>Manage</span>
                  </button>
                </div>
                <select
                  value={quoteForm.material || ''}
                  onChange={(e) => setQuoteForm({ ...quoteForm, material: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="">Select Material (Optional)</option>
                  {materialsList.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Measurements
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={quoteForm.quantity}
                    onChange={(e) => handleQuoteQtyPriceChange(e.target.value, quoteForm.unitPrice)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Unit
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setUnitModalTarget({ type: 'quote' });
                        setIsUnitModalOpen(true);
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                      title="Add, Edit or Delete Measurement Units"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <select
                    value={quoteForm.unit}
                    onChange={(e) => setQuoteForm({ ...quoteForm, unit: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {unitsList.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Rate per Unit (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={quoteForm.unitPrice}
                    onChange={(e) => handleQuoteQtyPriceChange(quoteForm.quantity, e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-300 block">
                    Total Item Amount:
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {quoteForm.subItems && quoteForm.subItems.length > 0 
                      ? `Base (${formatCurrency((parseFloat(quoteForm.quantity) || 0) * (parseFloat(quoteForm.unitPrice) || 0))}) + Sub-Items (${formatCurrency(quoteForm.subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0))})` 
                      : 'Calculated as Measurements × Rate per Unit'}
                  </span>
                </div>
                <span className="text-base font-bold text-indigo-700 dark:text-indigo-400 font-mono">
                  {formatCurrency(quoteForm.amount)}
                </span>
              </div>

              {/* SUB-ITEMS & COSTING BREAKDOWN (INTERNAL) */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/90 dark:border-slate-700/80 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5">
                    <Layers size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Sub-Items & Internal Cost Breakdown
                    </span>
                    <span className="text-[10px] text-slate-400">(Not shown on client invoice)</span>
                  </div>
                  {quoteForm.subItems && quoteForm.subItems.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500 font-medium">Sub-Items Total:</span>
                      <span className="text-xs font-bold font-mono text-indigo-600 dark:text-indigo-400">
                        {formatCurrency(quoteForm.subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0))}
                      </span>
                    </div>
                  )}
                </div>

                {/* Sub-items list in modal */}
                {quoteForm.subItems && quoteForm.subItems.length > 0 ? (
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100/70 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-400 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-1.5 px-2.5">Sub-Item</th>
                          <th className="py-1.5 px-2.5 text-center w-20">Qty/Unit</th>
                          <th className="py-1.5 px-2.5 text-right w-24">Price (₹)</th>
                          <th className="py-1.5 px-2 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                        {quoteForm.subItems.map((sub, sIdx) => (
                          <tr key={sIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-1.5 px-2.5 font-medium text-slate-800 dark:text-slate-200">
                              {sub.title}
                            </td>
                            <td className="py-1.5 px-2.5 text-center text-slate-500 text-[11px]">
                              {sub.quantity || 1} {sub.unit || 'Nos'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-bold font-mono text-slate-800 dark:text-slate-200">
                              {formatCurrency(sub.price)}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleModalRemoveSubItem(sIdx)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                title="Remove sub-item"
                              >
                                <Trash2 size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-1.5 text-center text-slate-400 text-[11px] italic">
                    No sub-items added yet.
                  </div>
                )}

                {/* Quick Add Sub-Item Row */}
                <div className="grid grid-cols-12 gap-1.5 pt-1 items-center">
                  <div className="col-span-4">
                    <input
                      type="text"
                      placeholder="Sub-item name / material"
                      value={modalNewSub.title}
                      onChange={(e) => setModalNewSub({ ...modalNewSub, title: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleModalAddSubItem();
                        }
                      }}
                      className="w-full px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Qty"
                      value={modalNewSub.quantity}
                      onChange={(e) => {
                        const qty = e.target.value;
                        setModalNewSub(prev => ({
                          ...prev,
                          quantity: qty,
                          price: prev.unitPrice ? (Number(qty) || 1) * Number(prev.unitPrice) : prev.price
                        }));
                      }}
                      className="w-full px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-3 flex items-center gap-1">
                    <select
                      value={modalNewSub.unit || 'Nos'}
                      onChange={(e) => setModalNewSub({ ...modalNewSub, unit: e.target.value })}
                      className="w-full px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      {unitsList.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                      {modalNewSub.unit && !unitsList.includes(modalNewSub.unit) && (
                        <option value={modalNewSub.unit}>{modalNewSub.unit}</option>
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setUnitModalTarget({ type: 'modalSub' });
                        setIsUnitModalOpen(true);
                      }}
                      className="p-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center justify-center border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shadow-xs shrink-0"
                      title="Manage Measurement Units"
                    >
                      <Plus size={12} className="stroke-[3]" />
                    </button>
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Price (₹)"
                      value={modalNewSub.price}
                      onChange={(e) => setModalNewSub({ ...modalNewSub, price: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleModalAddSubItem();
                        }
                      }}
                      className="w-full px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-1">
                    <button
                      type="button"
                      onClick={handleModalAddSubItem}
                      className="w-full py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center shadow-xs"
                      title="Add sub-item"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Specifications / Notes
                </label>
                <textarea
                  rows={2}
                  value={quoteForm.notes}
                  onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                  placeholder="Material specs, thickness, powder coating, etc."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsQuotationModalOpen(false); setEditingQuotationItem(null); }}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2B. Add Wage Credit Modal */}
      {isWageCreditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-2 bg-amber-100 dark:bg-amber-950/50 text-amber-600 rounded-xl">
                  <CreditCard size={18} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Add Wage Deduction (Non-Cash Cut)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Deducts directly from Total Wages. For unpaid wages, select Credit/Pay Later in Payment Mode. For advance cash paid, use Employee Advances.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWageCreditModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveWageCredit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Credit Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  autoFocus
                  placeholder="e.g. 500"
                  value={wageCreditForm.amount}
                  onChange={(e) => setWageCreditForm({ ...wageCreditForm, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={wageCreditForm.date}
                    onChange={(e) => setWageCreditForm({ ...wageCreditForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee / Worker
                  </label>
                  <select
                    value={wageCreditForm.employee}
                    onChange={(e) => {
                      const empId = e.target.value;
                      const emp = employees.find(em => (em._id || em.id) === empId);
                      setWageCreditForm({
                        ...wageCreditForm,
                        employee: empId,
                        employeeName: emp ? (emp.name || emp.username) : 'General / Advance'
                      });
                    }}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                  >
                    <option value="">General / All Workers</option>
                    {employees.map(emp => (
                      <option key={emp._id || emp.id} value={emp._id || emp.id}>
                        {emp.name || emp.username}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reason / Remarks
                </label>
                <input
                  type="text"
                  placeholder="e.g. Worker advance, food/travel allowance, deduction"
                  value={wageCreditForm.notes}
                  onChange={(e) => setWageCreditForm({ ...wageCreditForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsWageCreditModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWageCredit}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {savingWageCredit ? 'Saving...' : 'Deduct from Total Wage'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Edit Wage Modal */}
      {isWageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Daily Wage Record
              </h3>
              <button onClick={() => { setIsWageModalOpen(false); setEditingWage(null); }} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveWage} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date Picker <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={wageForm.date}
                    onChange={(e) => setWageForm({ ...wageForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Shift Type
                  </label>
                  <select
                    value={wageForm.shiftType}
                    onChange={(e) => setWageForm({ ...wageForm, shiftType: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {SHIFT_TYPES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Employee Selection <span className="text-rose-500">*</span>
                </label>
                <select
                  value={wageForm.employee}
                  onChange={handleEmployeeDropdownSelect}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer mb-1.5"
                >
                  <option value="">-- Select from Staff List --</option>
                  {employees.map(emp => (
                    <option key={emp._id || emp.id} value={emp._id || emp.id}>
                      {emp.name || emp.username} ({emp.designation || 'Staff'})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Or enter employee / welder name directly"
                  value={wageForm.employeeName}
                  onChange={(e) => setWageForm({ ...wageForm, employeeName: e.target.value })}
                  onBlur={() => {
                    if (!wageForm.employee && wageForm.employeeName.trim()) {
                      loadPendingAdvanceForWage({
                        employeeName: wageForm.employeeName.trim(),
                        totalWage: wageForm.totalWage,
                        excludeDailyWageId: editingWage?._id || null
                      });
                    }
                  }}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Daily Rate (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={wageForm.dailyRate}
                    onChange={(e) => handleWageCalcChange(e.target.value, wageForm.overtimeHours, wageForm.overtimeRate)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    OT Hours
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={wageForm.overtimeHours}
                    onChange={(e) => handleWageCalcChange(wageForm.dailyRate, e.target.value, wageForm.overtimeRate)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    OT Rate (₹/hr)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={wageForm.overtimeRate}
                    onChange={(e) => handleWageCalcChange(wageForm.dailyRate, wageForm.overtimeHours, e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Mode
                </label>
                <select
                  value={wageForm.paymentMode || 'Cash'}
                  onChange={(e) => setWageForm({ ...wageForm, paymentMode: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'].map(pm => (
                    <option key={pm} value={pm}>{pm}</option>
                  ))}
                </select>
                {editingWage && (/credit/i.test(editingWage.paymentMode || '') || editingWage.isCreditWage) && wageForm.paymentMode !== 'Credit/Pay Later' && getWagePaidAndDue(editingWage).paid > 0 && (
                  <p className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    Switching to {wageForm.paymentMode} will clear existing {formatCurrency(getWagePaidAndDue(editingWage).paid)} settlement log(s) and mark this wage as directly paid.
                  </p>
                )}
              </div>

              <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-300">
                    Total Gross Wage:
                  </span>
                  <span className="text-base font-bold text-indigo-700 dark:text-indigo-400 font-mono">
                    {formatCurrency(wageForm.totalWage)}
                  </span>
                </div>
                {(pendingAdvanceBalance > 0 || Number(wageForm.advanceDeducted || 0) > 0) && (
                  <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-amber-700 dark:text-amber-300">
                      <span>Available Advance Balance:</span>
                      <span className="font-bold">{formatCurrency(pendingAdvanceBalance)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">Deduct from Advance (₹):</label>
                      <input
                        type="number"
                        min="0"
                        max={Math.min(Number(wageForm.totalWage || 0), pendingAdvanceBalance)}
                        step="0.01"
                        value={wageForm.advanceDeducted}
                        onChange={(e) => {
                          const raw = Math.max(0, Number(e.target.value) || 0);
                          const capped = Math.min(Number(wageForm.totalWage || 0), pendingAdvanceBalance, raw);
                          setWageForm(prev => ({ ...prev, advanceDeducted: capped }));
                        }}
                        className="w-28 px-2.5 py-1 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 rounded-lg text-xs font-bold text-right"
                      />
                    </div>
                    <div className="flex items-center justify-between font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Net Cash Paid (P&amp;L Outflow):</span>
                      <span>{formatCurrency(Math.max(0, Number(wageForm.totalWage || 0) - Number(wageForm.advanceDeducted || 0)))}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsWageModalOpen(false); setEditingWage(null); }}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2C. Settle Daily Wage Credit & Payment History Modal */}
      {isSettleWageModalOpen && wageToSettle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            {(() => {
              const { gross, adv, netPayable, logs, paid, due } = getWagePaidAndDue(wageToSettle);
              const enterAmt = Number(wageSettleForm.amount || 0);
              const remAfter = Math.max(0, Math.round((due - enterAmt) * 100) / 100);
              return (
                <>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="p-2 bg-amber-100 dark:bg-amber-950/50 text-amber-600 rounded-xl">
                        <CreditCard size={18} />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Wage Credit Settlement — {wageToSettle.employeeName}
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Work Date: {formatDate(wageToSettle.date)} • {wageToSettle.shiftType}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setIsSettleWageModalOpen(false); setWageToSettle(null); }}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Summary Card */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Gross Wage{adv > 0 ? ` (after ₹${adv} adv)` : ''}:</span>
                      <span className="font-bold font-mono">{formatCurrency(adv > 0 ? netPayable : gross)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>Already Paid:</span>
                      <span className="font-bold font-mono">{formatCurrency(paid)}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-slate-700 font-black">
                      <span>Remaining Due Balance:</span>
                      <span className="font-mono text-rose-600 dark:text-rose-400">{formatCurrency(due)}</span>
                    </div>
                  </div>

                  {/* Existing Payment Logs */}
                  {logs.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Payment Logs ({logs.length})
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1.5">
                        {logs.map(p => (
                          <div key={p._id} className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-bold text-emerald-800 dark:text-emerald-300">
                                {formatCurrency(p.amount)} via {p.paymentMode}
                              </div>
                              <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400">
                                {formatDate(p.date)}{p.referenceNo ? ` • Ref: ${p.referenceNo}` : ''}{p.notes ? ` • ${p.notes}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteWagePaymentLog(wageToSettle._id, p._id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete payment log"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Add Settlement Payment Form */}
                  {due > 0 && (
                    <form onSubmit={handleConfirmSettleWage} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              Pay Amount (₹) *
                            </label>
                            {enterAmt !== due && (
                              <button
                                type="button"
                                onClick={() => setWageSettleForm(prev => ({ ...prev, amount: String(due) }))}
                                className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                              >
                                Full ({formatCurrency(due)})
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={due}
                            required
                            value={wageSettleForm.amount}
                            onChange={(e) => setWageSettleForm(prev => ({ ...prev, amount: e.target.value }))}
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-bold font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Payment Mode *
                          </label>
                          <select
                            value={wageSettleForm.paymentMode}
                            onChange={(e) => setWageSettleForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold cursor-pointer"
                          >
                            <option value="Cash">Cash</option>
                            <option value="UPI">UPI</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                            <option value="Cheque">Cheque</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Payment Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={wageSettleForm.date}
                            onChange={(e) => setWageSettleForm(prev => ({ ...prev, date: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Notes / Ref
                          </label>
                          <input
                            type="text"
                            placeholder="Optional remarks"
                            value={wageSettleForm.notes}
                            onChange={(e) => setWageSettleForm(prev => ({ ...prev, notes: e.target.value }))}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      </div>

                      {enterAmt > 0 && enterAmt < due && (
                        <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                          Partial payment: Remaining {formatCurrency(remAfter)} stays pending as Credit Due.
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => { setIsSettleWageModalOpen(false); setWageToSettle(null); }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={wageSettleSubmitting || enterAmt <= 0 || enterAmt > due}
                          className="px-4 py-1.5 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {wageSettleSubmitting && <Loader2 size={12} className="animate-spin" />}
                          <span>Confirm Wage Payment</span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 3. Edit Expense Modal */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit {expenseForm.type} Entry
              </h3>
              <button onClick={() => { setIsExpenseModalOpen(false); setEditingExpense(null); }} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            {editingExpense?.creditSettlement?.isSettled ? (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    Settled via Supplier Accounts
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Paid via {editingExpense.creditSettlement.settledPaymentMode || editingExpense.paymentMode} on {new Date(editingExpense.creditSettlement.settledDate || editingExpense.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    {editingExpense.creditSettlement.referenceNo ? ` • Ref: ${editingExpense.creditSettlement.referenceNo}` : ''}
                  </div>
                </div>
              </div>
            ) : expenseForm.paymentMode === 'Credit/Pay Later' ? (
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                <div className="flex items-center gap-2">
                  <AlertCircle size={14} className="text-amber-600 shrink-0" />
                  <span className="text-amber-800 dark:text-amber-300 font-medium">This bill is on Credit / Pay Later.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target = editingExpense;
                    setIsExpenseModalOpen(false);
                    setEditingExpense(null);
                    handleOpenSettleCredit(target);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-2xs cursor-pointer"
                >
                  <CheckCircle2 size={12} />
                  <span>Settle Bill Now</span>
                </button>
              </div>
            ) : null}

            <form onSubmit={handleSaveExpense} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Entry Type
                  </label>
                  <select
                    value={expenseForm.type}
                    onChange={(e) => setExpenseForm({ ...expenseForm, type: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="Purchase">Material Purchase</option>
                    <option value="Expense">Site Operational Expense</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Category
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCategoryModalOpen(true)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <select
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {categoriesList.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Date Picker <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {expenseForm.type === 'Expense' ? (
                <>
                  {/* Amount */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Amount (₹) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      placeholder="e.g. 1500"
                      value={expenseForm.amount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* Mode */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={expenseForm.paymentMode}
                      onChange={(e) => setExpenseForm({ ...expenseForm, paymentMode: e.target.value })}
                      className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      {PAYMENT_MODES.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>

                  {/* Remarks */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Remarks (If any)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Site team refreshments, diesel, travel"
                      value={expenseForm.notes}
                      onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </>
              ) : (
                <>
                  {/* 1. SEPARATE FIELD: Item Description */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Item Description
                      </label>
                      <button
                        type="button"
                        onClick={openItemDescriptionModal}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                        title="Add, Edit or Delete Item Descriptions"
                      >
                        <Plus size={11} className="stroke-[3]" />
                        <span>Manage</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      list="fab-job-item-descriptions-list"
                      placeholder="e.g. MS Square Pipe 2x2 inch (Optional)"
                      value={expenseForm.itemDescription}
                      onChange={(e) => setExpenseForm({ ...expenseForm, itemDescription: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* 2. SEPARATE FIELD: Vendor / Supplier */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Vendor / Supplier
                      </label>
                      <button
                        type="button"
                        onClick={openVendorSupplierModal}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                        title="Add, Edit or Delete Suppliers / Vendors"
                      >
                        <Plus size={11} className="stroke-[3]" />
                        <span>Manage</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      list="fab-job-vendors-list"
                      placeholder="e.g. Krishna Steels & Hardware"
                      value={expenseForm.vendorName}
                      onChange={(e) => setExpenseForm({ ...expenseForm, vendorName: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* Purchase Mode Toggle in Edit Modal */}
                  <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setExpenseForm(prev => ({ ...prev, pricingType: 'itemised' }))}
                      className={`flex-1 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        expenseForm.pricingType === 'itemised'
                          ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      📏 Itemised (Qty × Rate)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpenseForm(prev => ({ ...prev, pricingType: 'lump_sum' }))}
                      className={`flex-1 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        expenseForm.pricingType === 'lump_sum'
                          ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      💵 Lump-Sum / Flat Amount
                    </button>
                  </div>

                  {expenseForm.pricingType === 'lump_sum' ? (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Total Purchase Amount (₹) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="1"
                        required
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Quantity
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={expenseForm.quantity}
                            onChange={(e) => handleExpenseQtyRateChange(e.target.value, expenseForm.rate)}
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Unit
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setUnitModalTarget({ type: 'expense' });
                                setIsUnitModalOpen(true);
                              }}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                              title="Add, Edit or Delete Measurement Units"
                            >
                              <Plus size={11} className="stroke-[3]" />
                              <span>Manage</span>
                            </button>
                          </div>
                          <select
                            value={expenseForm.unit}
                            onChange={(e) => setExpenseForm({ ...expenseForm, unit: e.target.value })}
                            className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                          >
                            {unitsList.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Rate per Unit (₹)
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={expenseForm.rate}
                            onChange={(e) => handleExpenseQtyRateChange(expenseForm.quantity, e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl flex items-center justify-between">
                        <span className="text-xs font-semibold text-rose-900 dark:text-rose-300">
                          Total Cost:
                        </span>
                        <span className="text-base font-bold text-rose-700 dark:text-rose-400 font-mono">
                          {formatCurrency(expenseForm.amount)}
                        </span>
                      </div>
                    </>
                  )}

                  {/* Payment Mode & Bill Number for Purchase */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Payment Mode
                      </label>
                      <select
                        value={expenseForm.paymentMode || 'Cash'}
                        onChange={(e) => setExpenseForm({ ...expenseForm, paymentMode: e.target.value })}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        {PAYMENT_MODES.map(m => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Bill / Invoice Number
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. INV-8492 (Optional)"
                        value={expenseForm.billNumber || ''}
                        onChange={(e) => setExpenseForm({ ...expenseForm, billNumber: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Remarks (If any)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Supplier notes, delivery remarks"
                      value={expenseForm.notes || ''}
                      onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsExpenseModalOpen(false); setEditingExpense(null); }}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3.0 Single Purchase Payment & Audit Logs Modal */}
      {isPurchaseLogsModalOpen && selectedPurchaseForLogs && (() => {
        const billAmt = Number(selectedPurchaseForLogs.amount || 0);
        const payments = selectedPurchaseForLogs.payments || [];
        const totalPaid = payments.length > 0
          ? payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          : (selectedPurchaseForLogs.creditSettlement?.isSettled ? Number(selectedPurchaseForLogs.creditSettlement.settledAmount || billAmt) : (selectedPurchaseForLogs.paymentMode !== 'Credit/Pay Later' ? billAmt : 0));
        const remainingDue = Math.max(0, Math.round((billAmt - totalPaid) * 100) / 100);
        const pctPaid = billAmt > 0 ? Math.min(100, Math.round((totalPaid / billAmt) * 100)) : 100;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[92vh] flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 border border-indigo-100 dark:border-indigo-900/50">
                    <Receipt size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>Purchase Payment & Audit Logs</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        {selectedPurchaseForLogs.type}
                      </span>
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Job {job.jobId} • Complete lifecycle & transaction audit trail
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => { setIsPurchaseLogsModalOpen(false); setSelectedPurchaseForLogs(null); }}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="space-y-4 overflow-y-auto pr-1 flex-1">
                {/* Purchase Details Card */}
                <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Supplier / Vendor:</span>
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                      🏪 {selectedPurchaseForLogs.vendorName || 'Not specified'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Description / Category:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[240px]">
                      {selectedPurchaseForLogs.itemDescription || selectedPurchaseForLogs.category}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Date & Bill Number:</span>
                    <span className="text-slate-700 dark:text-slate-300 font-mono">
                      {formatDate(selectedPurchaseForLogs.date)} {selectedPurchaseForLogs.billNumber ? `• Bill #${selectedPurchaseForLogs.billNumber}` : ''}
                    </span>
                  </div>
                  {selectedPurchaseForLogs.quantity && Number(selectedPurchaseForLogs.rate) > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-medium">Quantity & Rate:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-mono">
                        {selectedPurchaseForLogs.quantity} {selectedPurchaseForLogs.unit || 'Nos'} @ {formatCurrency(selectedPurchaseForLogs.rate)}
                      </span>
                    </div>
                  )}

                  {/* Financial Split Grid */}
                  <div className="pt-2.5 mt-2 border-t border-slate-200/80 dark:border-slate-700/80 grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Total Bill</div>
                      <div className="text-xs font-black font-mono text-slate-900 dark:text-white mt-0.5">
                        {formatCurrency(billAmt)}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                      <div className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Paid ({pctPaid}%)</div>
                      <div className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {formatCurrency(totalPaid)}
                      </div>
                    </div>
                    <div className={`p-2 rounded-lg border ${remainingDue > 0 ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800' : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'}`}>
                      <div className={`text-[10px] uppercase font-bold ${remainingDue > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>Balance Due</div>
                      <div className={`text-xs font-black font-mono mt-0.5 ${remainingDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {remainingDue > 0 ? formatCurrency(remainingDue) : '₹0 (Cleared)'}
                      </div>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mt-1">
                    <div
                      className={`h-full transition-all duration-300 ${remainingDue === 0 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                      style={{ width: `${pctPaid}%` }}
                    />
                  </div>
                </div>

                {/* Payment & Audit Timeline Logs */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Clock size={13} />
                      <span>Payment History & Logs ({payments.length} log{payments.length === 1 ? '' : 's'})</span>
                    </h4>
                    {remainingDue > 0 && (
                      <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 font-mono">
                        {formatCurrency(remainingDue)} Pending
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {/* 1. Initial Purchase Creation Log */}
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-500" />
                          <span>Initial Purchase Logged</span>
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {formatDate(selectedPurchaseForLogs.date)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 pl-3.5">
                        Mode: <strong className="font-semibold">{selectedPurchaseForLogs.paymentMode}</strong> • Bill Amount: <strong>{formatCurrency(billAmt)}</strong>
                      </div>
                      {selectedPurchaseForLogs.notes && (
                        <div className="text-[10px] text-slate-400 italic pl-3.5">
                          Note: {selectedPurchaseForLogs.notes}
                        </div>
                      )}
                    </div>

                    {/* 2. Dynamic Payments from payments array */}
                    {payments.length > 0 ? (
                      payments.map((p, idx) => (
                        <div key={p._id || idx} className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                              <CheckCircle2 size={13} className="text-emerald-600" />
                              <span>Payment #{idx + 1}: {formatCurrency(p.amount)}</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400 font-mono">
                                {formatDate(p.date)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeletePaymentLog(p._id)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md transition cursor-pointer"
                                title="Delete this payment log"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                          <div className="text-[11px] text-emerald-900 dark:text-emerald-200 pl-4 space-y-0.5">
                            <div>
                              Paid via <strong>{p.paymentMode || 'Bank Transfer'}</strong>
                            </div>
                            {p.referenceNo && (
                              <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                                Ref / UTR: {p.referenceNo}
                              </div>
                            )}
                            {p.notes && (
                              <div className="text-[10px] italic text-emerald-700 dark:text-emerald-400">
                                Remarks: {p.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    ) : selectedPurchaseForLogs.creditSettlement?.isSettled ? (
                      /* Legacy settlement card */
                      <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="text-emerald-600" />
                            <span>Credit Settlement Cleared</span>
                          </span>
                          <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400 font-mono">
                            {formatDate(selectedPurchaseForLogs.creditSettlement.settledDate || selectedPurchaseForLogs.updatedAt)}
                          </span>
                        </div>
                        <div className="text-[11px] text-emerald-900 dark:text-emerald-200 pl-4 space-y-0.5">
                          <div>
                            Paid: <strong>{formatCurrency(selectedPurchaseForLogs.creditSettlement.settledAmount || billAmt)}</strong> via <strong>{selectedPurchaseForLogs.creditSettlement.settledPaymentMode || selectedPurchaseForLogs.paymentMode}</strong>
                          </div>
                          {selectedPurchaseForLogs.creditSettlement.referenceNo && (
                            <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                              Reference / UTR: {selectedPurchaseForLogs.creditSettlement.referenceNo}
                            </div>
                          )}
                          {selectedPurchaseForLogs.creditSettlement.notes && (
                            <div className="text-[10px] italic text-emerald-700 dark:text-emerald-400">
                              Remarks: {selectedPurchaseForLogs.creditSettlement.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : selectedPurchaseForLogs.paymentMode === 'Credit/Pay Later' ? (
                      <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                            <Clock size={13} className="text-amber-600" />
                            <span>Credit Outstanding / Pending</span>
                          </span>
                          <span className="text-xs font-black font-mono text-amber-700 dark:text-amber-300">
                            {formatCurrency(billAmt)} Due
                          </span>
                        </div>
                        <p className="text-[10.5px] text-amber-700 dark:text-amber-400">
                          No payments recorded yet. Record payments towards this purchase below.
                        </p>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-600" />
                          <span>Full payment cleared at time of purchase ({selectedPurchaseForLogs.paymentMode})</span>
                        </span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(billAmt)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline "Add Payment / Settle" Form inside Modal */}
                {remainingDue > 0 && (
                  <div className="p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                        <CreditCard size={14} className="text-indigo-600" />
                        <span>Record Payment towards this Purchase</span>
                      </span>
                      <span className="text-[11px] font-black font-mono text-rose-600 dark:text-rose-400">
                        Due: {formatCurrency(remainingDue)}
                      </span>
                    </div>
                    <form onSubmit={handleConfirmLogsInlineSettle} className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-0.5">Amount (₹) *</label>
                          <input
                            type="number"
                            step="any"
                            min="1"
                            max={remainingDue}
                            required
                            value={logsInlineSettleForm.amount}
                            onChange={(e) => setLogsInlineSettleForm({ ...logsInlineSettleForm, amount: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-0.5">Payment Mode *</label>
                          <select
                            value={logsInlineSettleForm.paymentMode}
                            onChange={(e) => setLogsInlineSettleForm({ ...logsInlineSettleForm, paymentMode: e.target.value })}
                            className="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                          >
                            <option value="Bank Transfer">Bank Transfer</option>
                            <option value="UPI">UPI</option>
                            <option value="Cash">Cash</option>
                            <option value="Cheque">Cheque</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-0.5">Payment Date *</label>
                          <input
                            type="date"
                            required
                            value={logsInlineSettleForm.date}
                            onChange={(e) => setLogsInlineSettleForm({ ...logsInlineSettleForm, date: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-0.5">Ref / UTR #</label>
                          <input
                            type="text"
                            placeholder="e.g. UTR123456"
                            value={logsInlineSettleForm.referenceNo}
                            onChange={(e) => setLogsInlineSettleForm({ ...logsInlineSettleForm, referenceNo: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-0.5">Notes / Remarks</label>
                        <input
                          type="text"
                          placeholder="Optional remarks..."
                          value={logsInlineSettleForm.notes}
                          onChange={(e) => setLogsInlineSettleForm({ ...logsInlineSettleForm, notes: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={logsInlineSubmitting || Number(logsInlineSettleForm.amount) <= 0 || Number(logsInlineSettleForm.amount) > remainingDue}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CreditCard size={13} />
                        <span>{logsInlineSubmitting ? 'Recording Payment...' : `Record Payment of ${formatCurrency(logsInlineSettleForm.amount || 0)}`}</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Footer with Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const itemToEdit = selectedPurchaseForLogs;
                      setIsPurchaseLogsModalOpen(false);
                      setSelectedPurchaseForLogs(null);
                      openEditExpenseModal(itemToEdit);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>Edit Purchase</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const itemToDelete = selectedPurchaseForLogs;
                      setIsPurchaseLogsModalOpen(false);
                      setSelectedPurchaseForLogs(null);
                      promptDeleteExpense(itemToDelete);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Delete Purchase</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setIsPurchaseLogsModalOpen(false); setSelectedPurchaseForLogs(null); }}
                    className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 3.1 Workspace Settle Credit Modal */}
      {isSettleCreditModalOpen && creditItemToSettle && (() => {
        const billAmt = Number(creditItemToSettle.amount || 0);
        const payments = creditItemToSettle.payments || [];
        const alreadyPaid = payments.length > 0
          ? payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          : (creditItemToSettle.creditSettlement?.isSettled ? Number(creditItemToSettle.creditSettlement.settledAmount || billAmt) : 0);
        const dueAmt = Math.max(0, Math.round((billAmt - alreadyPaid) * 100) / 100);
        const settleAmt = Number(creditSettleForm.amount || 0);
        const balAmt = Math.max(0, Math.round((dueAmt - settleAmt) * 100) / 100);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-amber-500 text-white">
                    <CheckCircle2 size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Settle Supplier Credit
                    </h3>
                    <span className="text-[10px] text-slate-500">
                      Clear credit purchase & sync directly to supplier ledger
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => { setIsSettleCreditModalOpen(false); setCreditItemToSettle(null); }}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Supplier:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    🏪 {creditItemToSettle.vendorName || 'Supplier'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Item / Category:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                    {creditItemToSettle.itemDescription || creditItemToSettle.category}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Original Bill Amount:</span>
                  <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                    {formatCurrency(billAmt)}
                  </span>
                </div>
                {alreadyPaid > 0 && (
                  <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400">
                    <span className="font-medium">Already Paid:</span>
                    <span className="font-bold font-mono">
                      {formatCurrency(alreadyPaid)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                  <span className="font-bold text-slate-600 dark:text-slate-300">Remaining Due Balance:</span>
                  <span className="font-black font-mono text-rose-600 dark:text-rose-400 text-sm">
                    {formatCurrency(dueAmt)}
                  </span>
                </div>
              </div>

              <form onSubmit={handleConfirmSettleCredit} className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Settlement Amount (₹) *
                    </label>
                    {settleAmt !== dueAmt && (
                      <button
                        type="button"
                        onClick={() => setCreditSettleForm({ ...creditSettleForm, amount: String(dueAmt || '') })}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Pay Full Due ({formatCurrency(dueAmt)})
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    max={dueAmt}
                    required
                    value={creditSettleForm.amount}
                    onChange={(e) => setCreditSettleForm({ ...creditSettleForm, amount: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                {/* Dynamic Balance Display */}
                {settleAmt > 0 && settleAmt < dueAmt && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        Remaining Credit Balance:
                      </span>
                      <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-400">
                        {formatCurrency(balAmt)}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-amber-700 dark:text-amber-400 leading-snug">
                      Partial settlement: <strong>{formatCurrency(settleAmt)}</strong> will be settled now. The remaining balance of <strong>{formatCurrency(balAmt)}</strong> will stay in Workspace as a pending credit bill for <strong>{creditItemToSettle.vendorName || 'Supplier'}</strong>.
                    </p>
                  </div>
                )}
                {settleAmt > dueAmt && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
                    <AlertCircle size={14} className="text-rose-500 shrink-0" />
                    <span>Settlement amount cannot exceed the remaining due balance of {formatCurrency(dueAmt)}.</span>
                  </div>
                )}
                {settleAmt === dueAmt && dueAmt > 0 && (
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 size={13} className="text-emerald-500" />
                      <span>Full Settlement (Entire credit bill cleared)</span>
                    </span>
                    <span className="font-mono text-xs font-bold">{formatCurrency(dueAmt)}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Settlement Mode *
                    </label>
                  <select
                    value={creditSettleForm.paymentMode}
                    onChange={(e) => setCreditSettleForm({ ...creditSettleForm, paymentMode: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Settlement Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={creditSettleForm.date}
                    onChange={(e) => setCreditSettleForm({ ...creditSettleForm, date: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Reference / UTR / Cheque #
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR8273641 / Cheque #"
                  value={creditSettleForm.referenceNo}
                  onChange={(e) => setCreditSettleForm({ ...creditSettleForm, referenceNo: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Notes / Remarks
                </label>
                <input
                  type="text"
                  placeholder="Optional remarks"
                  value={creditSettleForm.notes}
                  onChange={(e) => setCreditSettleForm({ ...creditSettleForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsSettleCreditModalOpen(false); setCreditItemToSettle(null); }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creditSettleSubmitting || settleAmt <= 0 || settleAmt > dueAmt}
                  className="px-4 py-1.5 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {creditSettleSubmitting && <Loader2 size={12} className="animate-spin" />}
                  <span>
                    {settleAmt > 0 && settleAmt < dueAmt
                      ? `Settle ${formatCurrency(settleAmt)} (Keep ${formatCurrency(balAmt)} Due)`
                      : 'Confirm Settlement'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      );
    })()}

      {/* 4. Edit Client Payment Modal */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Client Payment Receipt
              </h3>
              <button onClick={() => { setIsPaymentModalOpen(false); setEditingPayment(null); }} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date Received <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Amount Received (₹) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="1"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-emerald-700 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentForm.paymentMode}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {PAYMENT_MODES.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reference / Cheque Number
                </label>
                <input
                  type="text"
                  value={paymentForm.transactionReference}
                  onChange={(e) => setPaymentForm({ ...paymentForm, transactionReference: e.target.value })}
                  placeholder="UPI transaction reference, Cheque number, etc."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsPaymentModalOpen(false); setEditingPayment(null); }}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Edit Job Info Modal */}
      {isEditJobOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Fabrication Job Info
              </h3>
              <button onClick={() => setIsEditJobOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateJobDetails} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Client Name
                  </label>
                  <input
                    type="text"
                    value={editJobForm.clientName}
                    onChange={(e) => setEditJobForm({ ...editJobForm, clientName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Client Phone
                  </label>
                  <input
                    type="text"
                    value={editJobForm.clientPhone}
                    onChange={(e) => setEditJobForm({ ...editJobForm, clientPhone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Site / Delivery Address
                </label>
                <input
                  type="text"
                  value={editJobForm.siteAddress}
                  onChange={(e) => setEditJobForm({ ...editJobForm, siteAddress: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={editJobForm.startDate}
                    onChange={(e) => setEditJobForm({ ...editJobForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={editJobForm.deliveryDate}
                    onChange={(e) => setEditJobForm({ ...editJobForm, deliveryDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={editJobForm.status}
                  onChange={(e) => setEditJobForm({ ...editJobForm, status: e.target.value })}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="Quotation Stage">Quotation Stage</option>
                  <option value="Confirmed / In Progress">Confirmed / In Progress</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditJobOpen(false)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  Update Job
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Universal Confirm Delete Modal */}
      <ConfirmModal
        isOpen={deleteConfirm.isOpen}
        title={deleteConfirm.title}
        message={deleteConfirm.message}
        onConfirm={deleteConfirm.onConfirm}
        onCancel={() => setDeleteConfirm(prev => ({ ...prev, isOpen: false }))}
      />

      {/* Overall Project Ledger Report Modal (Data Tables Only) */}
      <OverallFabricationLedgerModal
        isOpen={isOverallLedgerOpen}
        onClose={() => setIsOverallLedgerOpen(false)}
        job={job}
        client={{
          companyName: job.clientName,
          clientName: job.clientName,
          phone: job.clientPhone,
          email: job.clientEmail,
          address: job.siteAddress
        }}
        financials={fin}
        hideQtyUnit={hideTableQtyUnit}
      />

      {/* Material Purchases & Operational Expenses Invoice Modal */}
      <PurchaseExpenseInvoiceModal
        isOpen={isPurchaseInvoiceOpen}
        onClose={() => setIsPurchaseInvoiceOpen(false)}
        client={{
          companyName: job.clientName,
          clientName: job.clientName,
          phone: job.clientPhone,
          email: job.clientEmail,
          address: job.siteAddress
        }}
        job={job}
        purchasesAndExpenses={job.purchasesAndExpenses || []}
        financials={fin}
        hideQtyUnit={hideTableQtyUnit}
        onToggleHideQtyUnit={setHideTableQtyUnit}
      />

      {/* 7. Quotation & Work Measurements Invoice Modal */}
      <QuotationInvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        client={{
          companyName: job.clientName,
          clientName: job.clientName,
          phone: job.clientPhone,
          email: job.clientEmail,
          address: job.siteAddress
        }}
        job={job}
        quotationItems={job.quotationItems || []}
        financials={fin}
      />

      {/* 8. Manage Expense Categories Modal */}
      <ExpenseCategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        selectedCategory={expenseForm.category}
        onSelectCategory={handleSelectCategory}
        onCategoriesChanged={(newCats) => setCategoriesList(newCats)}
      />

      {/* 9. Manage Descriptions & Vendors Modal */}
      <DescriptionVendorModal
        isOpen={isDescVendorModalOpen}
        onClose={() => setIsDescVendorModalOpen(false)}
        initialTab={descVendorModalTab}
        initialDescription={expenseForm.itemDescription}
        initialVendor={expenseForm.vendorName}
        onSelect={handleSelectDescVendor}
      />

      {/* 10. Manage Quotation Materials Modal */}
      <QuotationMaterialModal
        isOpen={isMaterialModalOpen}
        onClose={() => setIsMaterialModalOpen(false)}
        selectedMaterial={quoteForm.material}
        onSelectMaterial={handleSelectMaterial}
        onMaterialsChanged={handleMaterialsChanged}
      />

      {/* Manage Quotation Units Modal */}
      <QuotationUnitModal
        isOpen={isUnitModalOpen}
        onClose={() => setIsUnitModalOpen(false)}
        selectedUnit={
          unitModalTarget?.type === 'inlineSub' && unitModalTarget.itemId
            ? (inlineSubForms[unitModalTarget.itemId]?.unit || 'Nos')
            : unitModalTarget?.type === 'modalSub'
            ? (modalNewSub.unit || 'Nos')
            : unitModalTarget?.type === 'expense'
            ? (expenseForm.unit || 'Nos')
            : (quoteForm.unit || 'Sq.Ft')
        }
        onSelectUnit={handleSelectUnit}
        onUnitsChanged={handleUnitsChanged}
      />

      {/* 11. Manage Work Scope Descriptions Modal */}
      <WorkScopeModal
        isOpen={isWorkScopeModalOpen}
        onClose={() => setIsWorkScopeModalOpen(false)}
        selectedDescription={quoteForm.description}
        onSelectDescription={handleSelectWorkScope}
        onDescriptionsChanged={handleWorkScopesChanged}
      />

      {/* 12. Payment Receipt Modal */}
      <PaymentReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => {
          setIsReceiptModalOpen(false);
          setSelectedReceiptPayment(null);
        }}
        payment={selectedReceiptPayment}
        paymentIndex={selectedReceiptIndex}
        job={job}
        financials={fin}
      />
    </div>
  );
};

export default FabricationJobDetailsPage;
