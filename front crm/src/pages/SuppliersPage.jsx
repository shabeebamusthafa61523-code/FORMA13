import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Truck, 
  Plus, 
  Search, 
  Trash2, 
  Edit3, 
  X, 
  RefreshCw, 
  Loader2, 
  Phone, 
  MapPin, 
  FileText, 
  CheckCircle2, 
  ChevronUp, 
  Sparkles, 
  Building2, 
  PhoneCall, 
  Send,
  ShoppingCart,
  Eye,
  Calendar,
  Layers,
  ArrowUpDown,
  Tag,
  Receipt,
  FileSpreadsheet,
  ExternalLink,
  ChevronRight,
  Filter,
  CreditCard,
  AlertTriangle,
  Check,
  DollarSign,
  BookOpen,
  Clock,
  RotateCcw
} from 'lucide-react';
import { 
  getVendors, 
  createVendor, 
  updateVendor, 
  deleteVendor,
  getVendorPurchases,
  recordSupplierPayment,
  recordSupplierCredit,
  getSupplierLedger,
  deleteSupplierPayment,
  deleteSupplierCredit,
  settleSupplierCredit,
  revertSupplierCredit
} from '../services/accountsService';
import { useToast } from '../components/ToastProvider';
import ConfirmModal from '../components/ConfirmModal';
import ExcelExportButton from '../components/ExcelExportButton';

const SuppliersPage = () => {
  const { showToast } = useToast();
  const formRef = useRef(null);

  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [creditFilter, setCreditFilter] = useState('ALL'); // 'ALL', 'WITH_DUES', 'LIMIT_EXCEEDED', 'SETTLED'

  // Inline Form State (Add / Edit)
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    address: '',
    notes: '',
    openingBalance: '',
    creditLimit: '',
    paymentTermsDays: '30'
  });

  // Delete Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [supplierToDelete, setSupplierToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // ── Record Payment Modal State ──
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [supplierForPayment, setSupplierForPayment] = useState(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentMode: 'Bank Transfer',
    paymentType: 'SETTLEMENT',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: ''
  });

  // ── Add Direct Credit Bill Modal State ──
  const [isAddCreditModalOpen, setIsAddCreditModalOpen] = useState(false);
  const [addCreditSubmitting, setAddCreditSubmitting] = useState(false);
  const [addCreditForm, setAddCreditForm] = useState({
    amount: '',
    date: new Date().toISOString().split('T')[0],
    billNumber: '',
    category: 'Raw Material',
    itemDescription: '',
    notes: ''
  });

  // ── Supplier Drawer State (Purchases & Ledger) ──
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerActiveTab, setDrawerActiveTab] = useState('purchases'); // 'purchases' | 'ledger'
  const [activeSupplier, setActiveSupplier] = useState(null);
  const [loadingDrawerData, setLoadingDrawerData] = useState(false);

  // Purchases Tab Data
  const [purchasesData, setPurchasesData] = useState([]);
  const [purchasesSummary, setPurchasesSummary] = useState(null);
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [purchaseCategoryFilter, setPurchaseCategoryFilter] = useState('ALL');
  const [purchasePaymentModeFilter, setPurchasePaymentModeFilter] = useState('ALL');

  // Credits Tab & Settle Modal Data
  const [creditPurchasesData, setCreditPurchasesData] = useState([]);
  const [creditSearch, setCreditSearch] = useState('');
  const [creditStatusFilter, setCreditStatusFilter] = useState('ALL'); // 'ALL' | 'DUE' | 'SETTLED'
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [selectedCreditToSettle, setSelectedCreditToSettle] = useState(null);
  const [settleSubmitting, setSettleSubmitting] = useState(false);
  const [settleForm, setSettleForm] = useState({
    amount: '',
    paymentMode: 'Bank Transfer',
    useAdvance: false,
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: ''
  });

  // Ledger Tab Data
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [ledgerSummary, setLedgerSummary] = useState(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('ALL'); // 'ALL', 'PURCHASE', 'PAYMENT', 'OPENING_BALANCE'
  const [rowActionLoadingId, setRowActionLoadingId] = useState(null);
  const [drawerConfirm, setDrawerConfirm] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    type: 'danger',
    onConfirmAction: null
  });

  // 1. Fetch All Suppliers
  const fetchSuppliersList = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);

    try {
      const res = await getVendors();
      const list = res?.data || res || [];
      if (Array.isArray(list)) {
        setSuppliers(list);
        setActiveSupplier(prev => {
          if (!prev) return prev;
          const id = prev._id || prev.id;
          const fresh = list.find(s => String(s._id || s.id) === String(id));
          return fresh ? { ...prev, ...fresh } : prev;
        });
      } else {
        setSuppliers([]);
      }
    } catch (err) {
      console.error('Failed to fetch suppliers:', err);
      showToast('Error loading suppliers.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchSuppliersList();
  }, [fetchSuppliersList]);

  // Load Drawer Content
  const loadDrawerContent = async (supplier, tab = 'purchases') => {
    setActiveSupplier(supplier);
    setDrawerActiveTab(tab);
    setIsDrawerOpen(true);
    setLoadingDrawerData(true);

    const supId = supplier._id || supplier.id;

    try {
      const [purRes, ledgerRes] = await Promise.allSettled([
        getVendorPurchases(supId),
        getSupplierLedger(supId)
      ]);

      if (purRes.status === 'fulfilled' && purRes.value?.success) {
        setPurchasesData(purRes.value.data?.purchases || []);
        setPurchasesSummary(purRes.value.data?.summary || null);
      } else {
        setPurchasesData([]);
        setPurchasesSummary(null);
      }

      if (ledgerRes.status === 'fulfilled' && ledgerRes.value?.success) {
        const ledgerData = ledgerRes.value.data;
        setLedgerEntries(ledgerData?.ledger || []);
        setLedgerSummary(ledgerData?.summary || null);
        setCreditPurchasesData(ledgerData?.creditPurchases || []);
        if (ledgerData?.summary || ledgerData?.vendor) {
          setActiveSupplier(prev => prev ? {
            ...prev,
            ...(ledgerData.vendor || {}),
            creditBalance: ledgerData.summary?.currentCreditBalance ?? prev.creditBalance,
            creditStatus: ledgerData.summary?.status ?? prev.creditStatus
          } : prev);
        }
      } else {
        setLedgerEntries([]);
        setLedgerSummary(null);
        setCreditPurchasesData([]);
      }
    } catch (err) {
      console.error('Error loading drawer data:', err);
      showToast('Failed to load supplier records.', 'error');
    } finally {
      setLoadingDrawerData(false);
    }
  };

  const handleOpenDrawerPurchases = (sup) => {
    loadDrawerContent(sup, 'purchases');
  };

  const handleOpenDrawerLedger = (sup) => {
    loadDrawerContent(sup, 'ledger');
  };

  const handleOpenDrawerCredits = (sup) => {
    loadDrawerContent(sup, 'credits');
  };

  const handleOpenSettleModal = (creditItem) => {
    setSelectedCreditToSettle(creditItem);
    const dueVal = creditItem.dueAmount !== undefined ? creditItem.dueAmount : (creditItem.credit || creditItem.amount || '');
    setSettleForm({
      amount: String(dueVal),
      paymentMode: 'Bank Transfer',
      useAdvance: false,
      date: new Date().toISOString().split('T')[0],
      referenceNo: creditItem.refNo || creditItem.billNumber || '',
      notes: ''
    });
    setIsSettleModalOpen(true);
  };

  const handleSaveSettleCredit = async (e) => {
    e.preventDefault();
    if (settleSubmitting || !activeSupplier || !selectedCreditToSettle) return;
    setSettleSubmitting(true);
    try {
      const supId = activeSupplier._id || activeSupplier.id;
      const payload = {
        source: selectedCreditToSettle.source || 'Fabrication',
        jobId: selectedCreditToSettle.jobId || selectedCreditToSettle.jobMongoId,
        itemId: selectedCreditToSettle.itemId || selectedCreditToSettle._id,
        creditId: selectedCreditToSettle.creditId,
        expenseId: selectedCreditToSettle.expenseId,
        amount: Number(settleForm.amount),
        paymentMode: settleForm.useAdvance ? 'Advance' : settleForm.paymentMode,
        useAdvance: Boolean(settleForm.useAdvance),
        referenceNo: settleForm.referenceNo,
        date: settleForm.date,
        notes: settleForm.notes
      };

      const res = await settleSupplierCredit(supId, payload);
      if (res && res.success !== false) {
        showToast(res.message || 'Credit bill settled successfully', 'success');
        setIsSettleModalOpen(false);
        setSelectedCreditToSettle(null);
        fetchSuppliersList(true);
        loadDrawerContent(activeSupplier, drawerActiveTab);
      } else {
        showToast(res?.message || 'Failed to settle credit', 'error');
      }
    } catch (err) {
      console.error('Error settling credit:', err);
      showToast(err.response?.data?.message || 'Failed to settle credit bill', 'error');
    } finally {
      setSettleSubmitting(false);
    }
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
    setActiveSupplier(null);
    setPurchasesData([]);
    setPurchasesSummary(null);
    setLedgerEntries([]);
    setLedgerSummary(null);
    setCreditPurchasesData([]);
  };

  // Open Record Payment / Advance Modal
  const handleOpenPaymentModal = (supplier, preferredType = null) => {
    setSupplierForPayment(supplier);
    const netDue = Math.max(0, Number(supplier.creditBalance || 0));
    const grossDue = Number(supplier.grossCreditBalance ?? netDue);
    const resolvedType = preferredType || (grossDue > 0 ? 'SETTLEMENT' : 'ADVANCE');
    setPaymentForm({
      amount: resolvedType === 'SETTLEMENT' && netDue > 0 ? String(netDue) : '',
      paymentMode: 'Bank Transfer',
      paymentType: resolvedType,
      date: new Date().toISOString().split('T')[0],
      referenceNo: '',
      notes: ''
    });
    setIsPaymentModalOpen(true);
  };

  const handleClosePaymentModal = () => {
    setIsPaymentModalOpen(false);
    setSupplierForPayment(null);
    setPaymentForm({
      amount: '',
      paymentMode: 'Bank Transfer',
      paymentType: 'SETTLEMENT',
      date: new Date().toISOString().split('T')[0],
      referenceNo: '',
      notes: ''
    });
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (paymentSubmitting || !supplierForPayment) return;
    const amt = parseFloat(paymentForm.amount);
    if (isNaN(amt) || amt <= 0) {
      showToast('Please enter a valid amount greater than ₹0.', 'warning');
      return;
    }

    setPaymentSubmitting(true);
    try {
      const supId = supplierForPayment._id || supplierForPayment.id;
      const res = await recordSupplierPayment(supId, {
        amount: amt,
        paymentMode: paymentForm.paymentMode,
        paymentType: paymentForm.paymentType,
        date: paymentForm.date,
        referenceNo: paymentForm.referenceNo,
        notes: paymentForm.notes
      });

      if (res && res.success !== false) {
        showToast(
          res.message ||
            `${paymentForm.paymentType === 'ADVANCE' ? 'Advance' : 'Payment'} of ₹${amt.toLocaleString('en-IN')} recorded for ${supplierForPayment.name}.`,
          'success'
        );
        handleClosePaymentModal();
        fetchSuppliersList(true);
        if (isDrawerOpen && activeSupplier && (activeSupplier._id || activeSupplier.id) === supId) {
          loadDrawerContent(supplierForPayment, drawerActiveTab);
        }
      } else {
        showToast(res?.message || 'Failed to record payment.', 'error');
      }
    } catch (err) {
      console.error('Payment submit error:', err);
      showToast(err.response?.data?.message || err.message || 'Error recording payment.', 'error');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  // Delete Payment Record from Ledger (confirmed + locked against double-click)
  const handleDeletePayment = (paymentEntry) => {
    const paymentId = typeof paymentEntry === 'object' ? paymentEntry._id : paymentEntry;
    if (!activeSupplier || !paymentId || rowActionLoadingId) return;
    const supId = activeSupplier._id || activeSupplier.id;
    const amtText = typeof paymentEntry === 'object' && paymentEntry.debit ? ` of ₹${Number(paymentEntry.debit).toLocaleString('en-IN')}` : '';

    setDrawerConfirm({
      isOpen: true,
      title: 'Delete Payment Record',
      message: `Remove this payment${amtText} from "${activeSupplier.name}"? Any credit bills settled by this payment will reopen as pending credit.`,
      confirmText: 'Delete Payment',
      type: 'danger',
      onConfirmAction: async () => {
        setRowActionLoadingId(String(paymentId));
        try {
          const res = await deleteSupplierPayment(supId, paymentId);
          if (res && res.success !== false) {
            showToast('Payment record removed and credit balance restored.', 'success');
            await Promise.all([
              fetchSuppliersList(true),
              loadDrawerContent(activeSupplier, drawerActiveTab)
            ]);
          } else {
            showToast(res?.message || 'Failed to remove payment.', 'error');
          }
        } catch (err) {
          console.error('Delete payment error:', err);
          showToast(err.response?.data?.message || 'Error removing payment.', 'error');
        } finally {
          setRowActionLoadingId(null);
        }
      }
    });
  };

  // Revert a Settled Credit Bill back into Pending Credit/Pay Later (confirmed + locked)
  const handleRevertCredit = (item) => {
    if (!activeSupplier || !item || rowActionLoadingId) return;
    const supId = activeSupplier._id || activeSupplier.id;
    const itemKey = String(item.itemId || item.creditId || item.expenseId || item._id);
    const isOpening = item.source === 'Opening Balance';
    const isDirect = item.source === 'Direct Credit' || item.isDirectCredit;
    const isAccountsPurchase = item.source === 'Accounts Purchase';
    const payload = isOpening
      ? { source: 'Opening Balance', creditId: item.creditId || item._id }
      : isDirect
      ? { source: 'Direct Credit', creditId: item.creditId || item._id }
      : isAccountsPurchase
      ? { source: 'Accounts Purchase', expenseId: item.expenseId || item._id }
      : { source: 'Fabrication', jobId: item.jobId, itemId: item.itemId || item._id };

    setDrawerConfirm({
      isOpen: true,
      title: 'Revert Settlement to Credit',
      message: `Reverse all recorded settlement payments for "${item.itemDescription || item.title || item.source}" (₹${Number(item.amount || item.credit || 0).toLocaleString('en-IN')}) and mark it back as Pending Credit?`,
      confirmText: 'Revert to Credit',
      type: 'danger',
      onConfirmAction: async () => {
        setRowActionLoadingId(itemKey);
        try {
          const res = await revertSupplierCredit(supId, payload);
          if (res && res.success !== false) {
            showToast(res.message || 'Bill reverted back to pending Credit/Pay Later.', 'success');
            await Promise.all([
              fetchSuppliersList(true),
              loadDrawerContent(activeSupplier, drawerActiveTab)
            ]);
          } else {
            showToast(res?.message || 'Failed to revert settled credit.', 'error');
          }
        } catch (err) {
          console.error('Revert credit error:', err);
          showToast(err.response?.data?.message || 'Error reverting settled credit.', 'error');
        } finally {
          setRowActionLoadingId(null);
        }
      }
    });
  };

  // Delete Manual Credit Record from Ledger (confirmed + locked)
  const handleDeleteCredit = (creditEntry) => {
    const creditId = typeof creditEntry === 'object' ? creditEntry._id : creditEntry;
    if (!activeSupplier || !creditId || rowActionLoadingId) return;
    const supId = activeSupplier._id || activeSupplier.id;
    const amtText = typeof creditEntry === 'object' && creditEntry.credit ? ` (₹${Number(creditEntry.credit).toLocaleString('en-IN')})` : '';

    setDrawerConfirm({
      isOpen: true,
      title: 'Delete Credit Bill',
      message: `Delete this manual credit record${amtText} from "${activeSupplier.name}"? Any payments linked directly to it will also be removed.`,
      confirmText: 'Delete Credit',
      type: 'danger',
      onConfirmAction: async () => {
        setRowActionLoadingId(String(creditId));
        try {
          const res = await deleteSupplierCredit(supId, creditId);
          if (res && res.success !== false) {
            showToast('Credit record removed.', 'success');
            await Promise.all([
              fetchSuppliersList(true),
              loadDrawerContent(activeSupplier, 'ledger')
            ]);
          } else {
            showToast(res?.message || 'Failed to remove credit record.', 'error');
          }
        } catch (err) {
          console.error('Delete credit error:', err);
          showToast(err.response?.data?.message || 'Error removing credit record.', 'error');
        } finally {
          setRowActionLoadingId(null);
        }
      }
    });
  };

  const handleOpenAddCreditModal = () => {
    setAddCreditForm({
      amount: '',
      date: new Date().toISOString().split('T')[0],
      billNumber: '',
      category: 'Raw Material',
      itemDescription: '',
      notes: ''
    });
    setIsAddCreditModalOpen(true);
  };

  const handleSubmitAddCredit = async (e) => {
    e.preventDefault();
    if (addCreditSubmitting || !activeSupplier) return;
    const amt = Number(addCreditForm.amount);
    if (!amt || amt <= 0) {
      showToast('Please enter a valid credit amount greater than ₹0.', 'warning');
      return;
    }
    setAddCreditSubmitting(true);
    try {
      const supId = activeSupplier._id || activeSupplier.id;
      const res = await recordSupplierCredit(supId, {
        amount: amt,
        date: addCreditForm.date,
        billNumber: addCreditForm.billNumber,
        category: addCreditForm.category,
        itemDescription: addCreditForm.itemDescription,
        notes: addCreditForm.notes
      });
      if (res && res.success !== false) {
        showToast(`Credit bill of ₹${amt.toLocaleString('en-IN')} added for ${activeSupplier.name}.`, 'success');
        setIsAddCreditModalOpen(false);
        fetchSuppliersList(true);
        loadDrawerContent(activeSupplier, 'credits');
      } else {
        showToast(res?.message || 'Failed to add credit bill.', 'error');
      }
    } catch (err) {
      console.error('Add credit error:', err);
      showToast(err.response?.data?.message || 'Error adding credit bill.', 'error');
    } finally {
      setAddCreditSubmitting(false);
    }
  };

  // Toggle Inline Form
  const handleToggleForm = () => {
    if (isFormOpen && !editingSupplierId) {
      setIsFormOpen(false);
      return;
    }
    setEditingSupplierId(null);
    setFormData({
      name: '',
      phone: '',
      address: '',
      notes: '',
      openingBalance: '',
      creditLimit: '',
      paymentTermsDays: '30'
    });
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleCancelForm = () => {
    setIsFormOpen(false);
    setEditingSupplierId(null);
    setFormData({
      name: '',
      phone: '',
      address: '',
      notes: '',
      openingBalance: '',
      creditLimit: '',
      paymentTermsDays: '30'
    });
  };

  const handleOpenEdit = (sup) => {
    setEditingSupplierId(sup._id || sup.id);
    setFormData({
      name: sup.name || '',
      phone: sup.phone || '',
      address: sup.address || '',
      notes: sup.notes || '',
      openingBalance: sup.openingBalance !== undefined && sup.openingBalance !== null ? String(sup.openingBalance) : '',
      creditLimit: sup.creditLimit !== undefined && sup.creditLimit !== null ? String(sup.creditLimit) : '',
      paymentTermsDays: sup.paymentTermsDays ? String(sup.paymentTermsDays) : '30'
    });
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleOpenDelete = (sup) => {
    setSupplierToDelete(sup);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!supplierToDelete) return;
    setDeleting(true);
    try {
      const id = supplierToDelete._id || supplierToDelete.id;
      const res = await deleteVendor(id);
      if (res && res.success !== false) {
        showToast('Supplier deleted successfully.', 'success');
        if (editingSupplierId === id) handleCancelForm();
        fetchSuppliersList(true);
      } else {
        showToast(res?.message || 'Failed to delete supplier.', 'error');
      }
    } catch (err) {
      console.error('Delete supplier error:', err);
      showToast(err.response?.data?.message || 'Error deleting supplier.', 'error');
    } finally {
      setDeleting(false);
      setIsDeleteModalOpen(false);
      setSupplierToDelete(null);
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('Supplier Name is required.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        email: '',
        gstin: '',
        address: formData.address.trim(),
        notes: formData.notes.trim(),
        openingBalance: parseFloat(formData.openingBalance) || 0,
        creditLimit: parseFloat(formData.creditLimit) || 0,
        paymentTermsDays: parseInt(formData.paymentTermsDays) || 30
      };

      if (editingSupplierId) {
        const res = await updateVendor(editingSupplierId, payload);
        if (res && res.success !== false) {
          showToast('Supplier updated successfully.', 'success');
          handleCancelForm();
          fetchSuppliersList(true);
        } else {
          showToast(res?.message || 'Failed to update supplier.', 'error');
        }
      } else {
        const res = await createVendor(payload);
        if (res && res.success !== false) {
          showToast('Supplier created successfully.', 'success');
          handleCancelForm();
          fetchSuppliersList(true);
        } else {
          showToast(res?.message || 'Failed to create supplier.', 'error');
        }
      }
    } catch (err) {
      console.error('Save supplier error:', err);
      showToast(err.response?.data?.message || err.message || 'Error saving supplier.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered Suppliers List (No GSTIN / No Email filters)
  const filteredSuppliers = useMemo(() => {
    return suppliers.filter((sup) => {
      // Search filter
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const name = (sup.name || '').toLowerCase();
        const phone = (sup.phone || '').toLowerCase();
        const notes = (sup.notes || '').toLowerCase();
        const addr = (sup.address || '').toLowerCase();
        if (
          !name.includes(q) &&
          !phone.includes(q) &&
          !notes.includes(q) &&
          !addr.includes(q)
        ) {
          return false;
        }
      }

      // Credit Status Filter
      const grossDue = Number(sup.grossCreditBalance ?? Math.max(0, Number(sup.creditBalance || 0)));
      const availAdv = Number(sup.availableAdvance || 0);
      if (creditFilter === 'WITH_DUES' && !(grossDue > 0 || Number(sup.creditBalance || 0) > 0)) return false;
      if (creditFilter === 'LIMIT_EXCEEDED' && sup.creditStatus !== 'LIMIT_EXCEEDED') return false;
      if (creditFilter === 'ADVANCE' && !(availAdv > 0 || sup.creditStatus === 'ADVANCE')) return false;
      if (creditFilter === 'SETTLED' && (grossDue > 0 || availAdv > 0 || Number(sup.creditBalance || 0) !== 0)) return false;

      return true;
    });
  }, [suppliers, searchTerm, creditFilter]);

  // Top Metrics Calculation
  const stats = useMemo(() => {
    let totalPurchasesCount = 0;
    let totalProcurementSpent = 0;
    let totalOutstandingPayable = 0;
    let totalAdvanceBalance = 0;
    let suppliersWithDuesCount = 0;

    suppliers.forEach((s) => {
      const bal = Number(s.creditBalance || 0);
      const adv = Number(s.availableAdvance || 0);
      if (bal > 0) {
        totalOutstandingPayable += bal;
        suppliersWithDuesCount++;
      }
      if (adv > 0) {
        totalAdvanceBalance += adv;
      }
      totalPurchasesCount += Number(s.purchaseCount || 0);
      totalProcurementSpent += Number(s.totalPurchasesAmount || 0);
    });

    return {
      total: suppliers.length,
      totalOutstandingPayable,
      totalAdvanceBalance,
      suppliersWithDuesCount,
      totalPurchasesCount,
      totalProcurementSpent
    };
  }, [suppliers]);

    // Filtered Credit Purchases for Drawer
  const filteredCreditPurchases = useMemo(() => {
    let list = Array.isArray(creditPurchasesData) ? [...creditPurchasesData] : [];
    if (creditStatusFilter === 'DUE') {
      list = list.filter(c => !c.isSettled);
    } else if (creditStatusFilter === 'SETTLED') {
      list = list.filter(c => c.isSettled);
    }
    if (creditSearch.trim()) {
      const q = creditSearch.toLowerCase().trim();
      list = list.filter(c =>
        (c.title && c.title.toLowerCase().includes(q)) ||
        (c.jobId && c.jobId.toLowerCase().includes(q)) ||
        (c.clientName && c.clientName.toLowerCase().includes(q)) ||
        (c.category && c.category.toLowerCase().includes(q)) ||
        (c.itemDescription && c.itemDescription.toLowerCase().includes(q)) ||
        (c.refNo && String(c.refNo).toLowerCase().includes(q))
      );
    }
    return list;
  }, [creditPurchasesData, creditSearch, creditStatusFilter]);

// Drawer Purchases Filter
  const filteredDrawerPurchases = useMemo(() => {
    return purchasesData.filter((p) => {
      if (purchaseSearch.trim()) {
        const q = purchaseSearch.toLowerCase().trim();
        const cat = (p.category || '').toLowerCase();
        const desc = (p.itemDescription || '').toLowerCase();
        const job = (p.jobId || '').toLowerCase();
        const client = (p.clientName || '').toLowerCase();
        const bill = (p.billNumber || '').toLowerCase();
        const notes = (p.notes || '').toLowerCase();
        if (!cat.includes(q) && !desc.includes(q) && !job.includes(q) && !client.includes(q) && !bill.includes(q) && !notes.includes(q)) {
          return false;
        }
      }

      if (purchaseCategoryFilter !== 'ALL' && p.category !== purchaseCategoryFilter) return false;
      if (purchasePaymentModeFilter !== 'ALL' && p.paymentMode !== purchasePaymentModeFilter) return false;

      return true;
    });
  }, [purchasesData, purchaseSearch, purchaseCategoryFilter, purchasePaymentModeFilter]);

  // Drawer Ledger Filter
  const filteredDrawerLedger = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (ledgerTypeFilter !== 'ALL') {
        if (ledgerTypeFilter === 'MANUAL_CREDIT') {
          if (!e.isManualCredit) return false;
        } else if (e.type !== ledgerTypeFilter) {
          return false;
        }
      }
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase().trim();
        const title = (e.title || '').toLowerCase();
        const ref = (e.refNo || '').toLowerCase();
        const notes = (e.notes || '').toLowerCase();
        const mode = (e.paymentMode || '').toLowerCase();
        if (!title.includes(q) && !ref.includes(q) && !notes.includes(q) && !mode.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [ledgerEntries, ledgerTypeFilter, ledgerSearch]);

  const drawerCategories = useMemo(() => {
    const set = new Set();
    purchasesData.forEach(p => { if (p.category) set.add(p.category); });
    return Array.from(set).sort();
  }, [purchasesData]);

  const drawerPaymentModes = useMemo(() => {
    const set = new Set();
    purchasesData.forEach(p => { if (p.paymentMode) set.add(p.paymentMode); });
    return Array.from(set).sort();
  }, [purchasesData]);

  // Excel Columns for main suppliers export (No Email, No GSTIN)
  const excelColumns = [
    { header: 'Supplier Name', key: 'name', width: 25 },
    { header: 'Credit Balance (₹)', key: 'creditBalance', width: 18 },
    { header: 'Credit Status', key: 'creditStatus', width: 16 },
    { header: 'Credit Limit (₹)', key: 'creditLimit', width: 16 },
    { header: 'Opening Balance (₹)', key: 'openingBalance', width: 18 },
    { header: 'Total Orders', key: 'purchaseCount', width: 14 },
    { header: 'Total Spent (₹)', key: 'totalPurchasesAmount', width: 18 },
    { header: 'Total Paid (₹)', key: 'totalPaidAmount', width: 18 },
    { header: 'Phone', key: 'phone', width: 15 },
    { header: 'Address', key: 'address', width: 30 },
    { header: 'Notes', key: 'notes', width: 25 }
  ];

  // Excel Columns for Purchases
  const purchaseExcelColumns = [
    { header: 'Date', key: 'formattedDate', width: 15 },
    { header: 'Job ID', key: 'jobId', width: 15 },
    { header: 'Client Name', key: 'clientName', width: 20 },
    { header: 'Category / Material', key: 'category', width: 22 },
    { header: 'Description / Item', key: 'itemDescription', width: 30 },
    { header: 'Bill #', key: 'billNumber', width: 15 },
    { header: 'Qty', key: 'quantity', width: 10 },
    { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Rate (₹)', key: 'rate', width: 12 },
    { header: 'Amount (₹)', key: 'amount', width: 14 },
    { header: 'Payment Mode', key: 'paymentMode', width: 16 },
    { header: 'Notes', key: 'notes', width: 25 }
  ];

  // Excel Columns for Ledger Statement
  const ledgerExcelColumns = [
    { header: 'Date', key: 'formattedDate', width: 15 },
    { header: 'Type', key: 'type', width: 16 },
    { header: 'Description / Title', key: 'title', width: 30 },
    { header: 'Ref / Bill #', key: 'refNo', width: 18 },
    { header: 'Payment Mode', key: 'paymentMode', width: 15 },
    { header: 'Debit / Paid (₹)', key: 'debit', width: 16 },
    { header: 'Credit / Billed (₹)', key: 'credit', width: 16 },
    { header: 'Running Balance (₹)', key: 'runningBalance', width: 18 },
    { header: 'Notes', key: 'notes', width: 25 }
  ];

  const mainSupplierExcelData = useMemo(() => {
    return filteredSuppliers.map(s => ({
      'Supplier Name': s.name || '',
      'Pending Credit Bills (₹)': Number(s.grossCreditBalance ?? Math.max(0, Number(s.creditBalance || 0))),
      'Available Advance (₹)': Number(s.availableAdvance || 0),
      'Net Credit Balance (₹)': Number(s.creditBalance || 0),
      'Credit Status': s.creditStatus || 'SETTLED',
      'Credit Limit (₹)': Number(s.creditLimit || 0),
      'Opening Balance (₹)': Number(s.openingBalance || 0),
      'Total Orders': Number(s.purchaseCount || 0),
      'Total Spent (₹)': Number(s.totalPurchasesAmount || 0),
      'Total Paid (₹)': Number(s.totalPaidAmount || 0),
      'Phone': s.phone || '',
      'Address': s.address || '',
      'Notes': s.notes || ''
    }));
  }, [filteredSuppliers]);

  const drawerPurchaseExcelData = useMemo(() => {
    return filteredDrawerPurchases.map(p => ({
      'Date': p.date ? new Date(p.date).toLocaleDateString('en-IN') : '—',
      'Job ID': p.jobId || '—',
      'Client Name': p.clientName || '—',
      'Category / Material': p.category || '',
      'Description / Item': p.itemDescription || '',
      'Bill #': p.billNumber || '',
      'Qty': Number(p.quantity || 0),
      'Unit': p.unit || '',
      'Rate (₹)': Number(p.rate || 0),
      'Amount (₹)': Number(p.amount || 0),
      'Payment Mode': p.paymentMode || '',
      'Notes': p.notes || ''
    }));
  }, [filteredDrawerPurchases]);

  const drawerLedgerExcelData = useMemo(() => {
    return filteredDrawerLedger.map(e => ({
      'Date': e.date ? new Date(e.date).toLocaleDateString('en-IN') : '—',
      'Type': e.paymentType === 'ADVANCE' ? 'ADVANCE' : (e.type || ''),
      'Description / Title': e.title || '',
      'Ref / Bill #': e.refNo || '',
      'Payment Mode': e.paymentMode || '',
      'Debit / Paid (₹)': Number(e.debit || 0),
      'Credit / Billed (₹)': Number(e.credit || 0),
      'Running Balance (₹)': Number(e.runningBalance || 0),
      'Notes': e.notes || ''
    }));
  }, [filteredDrawerLedger]);

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-3 max-w-[1700px] mx-auto text-slate-800 dark:text-slate-100">
      
      {/* ── 1. Header Bar ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-600 text-white shrink-0 shadow-xs">
            <Truck size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Suppliers & Credit Payables
              </h1>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
                {suppliers.length} active
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              Track vendor credits, payment settlements, procurement purchases & live ledgers
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end flex-wrap">
          <button
            onClick={() => fetchSuppliersList(true)}
            disabled={refreshing}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 transition cursor-pointer"
            title="Refresh Suppliers"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin text-indigo-600' : ''} />
          </button>

          <ExcelExportButton
            data={mainSupplierExcelData}
            fileName={`Suppliers_Ledger_${new Date().toISOString().split('T')[0]}`}
            sheetName="Suppliers"
            title="Export Excel"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
          />

          <button
            onClick={handleToggleForm}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer ${
              isFormOpen
                ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            {isFormOpen ? <ChevronUp size={14} /> : <Plus size={14} />}
            <span>{isFormOpen ? 'Collapse Form' : 'Add Supplier'}</span>
          </button>
        </div>
      </div>

      {/* ── 2. Overview Metrics Cards Strip ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        {/* Total Outstanding Payables */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 dark:text-rose-400 block leading-tight">
              Total Outstanding Due
            </span>
            <div className="text-base sm:text-lg font-bold text-rose-600 dark:text-rose-400 leading-tight">
              ₹{stats.totalOutstandingPayable.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <CreditCard size={14} />
          </div>
        </div>

        {/* Total Advance with Suppliers */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-500 dark:text-sky-400 block leading-tight">
              Available Advances
            </span>
            <div className="text-base sm:text-lg font-bold text-sky-600 dark:text-sky-400 leading-tight">
              ₹{stats.totalAdvanceBalance.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <DollarSign size={14} />
          </div>
        </div>

        {/* Suppliers With Dues */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400 block leading-tight">
              Suppliers with Dues
            </span>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
              {stats.suppliersWithDuesCount} of {stats.total}
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={14} />
          </div>
        </div>

        {/* Total Procurement Spent */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block leading-tight">
              Total Procurement Spent
            </span>
            <div className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
              ₹{stats.totalProcurementSpent.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Receipt size={14} />
          </div>
        </div>

        {/* Total Purchases Recorded */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block leading-tight">
              Total Purchases Orders
            </span>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
              {stats.totalPurchasesCount} orders
            </div>
          </div>
          <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <ShoppingCart size={14} />
          </div>
        </div>
      </div>

      {/* ── 3. Inline Expandable Form (No Email, No GSTIN) ── */}
      <div ref={formRef}>
        <AnimatePresence>
          {isFormOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -6 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -6 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className={`rounded-xl p-3.5 border shadow-xs mb-1.5 ${
                editingSupplierId
                  ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                  : 'bg-slate-50 dark:bg-slate-850 border-indigo-200 dark:border-indigo-900/50'
              }`}>
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-white">
                  <div className="flex items-center gap-2">
                    <Sparkles size={14} className={editingSupplierId ? "text-amber-600" : "text-indigo-600"} />
                    <span>{editingSupplierId ? 'Edit Supplier Details & Credit Limits' : 'Add New Supplier / Vendor'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelForm}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>

                <form onSubmit={handleFormSubmit} className="space-y-2.5">
                  {/* Name and Phone Only */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Supplier / Firm Name *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Golden Aluminium"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        placeholder="e.g. +91 98765 43210"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Credit & Terms Configuration Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-lg border border-indigo-100 dark:border-indigo-900/40">
                    <div>
                      <label className="block text-[11px] font-bold text-indigo-900 dark:text-indigo-300 mb-1">
                        Opening Credit Balance (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="0 (Pre-existing debt owed)"
                        value={formData.openingBalance}
                        onChange={(e) => setFormData({ ...formData, openingBalance: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold"
                      />
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Pre-existing credit balance</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-indigo-900 dark:text-indigo-300 mb-1">
                        Credit Limit (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="0 for No Limit"
                        value={formData.creditLimit}
                        onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold"
                      />
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Max allowable credit</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-indigo-900 dark:text-indigo-300 mb-1">
                        Payment Terms (Days)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="30"
                        value={formData.paymentTermsDays}
                        onChange={(e) => setFormData({ ...formData, paymentTermsDays: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold"
                      />
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Billing cycle days</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Address / Location
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Industrial Estate, Calicut Road"
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Supplies / Notes / Remarks
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Deals in Aluminium Profiles & Hardware"
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={handleCancelForm}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className={`px-4 py-1.5 text-xs font-bold rounded-lg text-white shadow-xs cursor-pointer flex items-center gap-1.5 ${
                        editingSupplierId
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-indigo-600 hover:bg-indigo-700'
                      }`}
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Send size={12} />
                          <span>{editingSupplierId ? 'Update Supplier' : 'Save Supplier'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── 4. Clean Filter Strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
          <div className="relative w-52 sm:w-72">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search supplier, phone, address, notes..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-7 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Credit Status Filter */}
          <select
            value={creditFilter}
            onChange={(e) => setCreditFilter(e.target.value)}
            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 cursor-pointer font-medium"
          >
            <option value="ALL">All Credit Status</option>
            <option value="WITH_DUES">Has Outstanding Due</option>
            <option value="ADVANCE">Has Advance Balance</option>
            <option value="LIMIT_EXCEEDED">⚠️ Limit Exceeded</option>
            <option value="SETTLED">Settled / Clear</option>
          </select>
        </div>

        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2 shrink-0">
          <span>Showing</span>
          <span className="font-bold text-slate-900 dark:text-white">
            {filteredSuppliers.length} of {suppliers.length}
          </span>
        </div>
      </div>

      {/* ── 5. Suppliers Table (No Email, No GSTIN) ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2">
            <Loader2 size={24} className="animate-spin text-indigo-600" />
            <p className="text-xs font-semibold text-slate-500">Loading Suppliers & Balances...</p>
          </div>
        ) : filteredSuppliers.length === 0 ? (
          <div className="py-12 text-center">
            <Truck size={22} className="mx-auto text-slate-400 mb-2" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              No Suppliers Found
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-3">
              {searchTerm || creditFilter !== 'ALL'
                ? 'Try adjusting your search query or credit filter.'
                : 'Click "+ Add Supplier" above to record your first vendor / supplier.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[calc(100vh-270px)] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 text-[11px] font-semibold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 backdrop-blur-xs">
                <tr>
                  <th className="py-2.5 px-3">Supplier Name</th>
                  <th className="py-2.5 px-3">Credit Balance</th>
                  <th className="py-2.5 px-3">Limit & Terms</th>
                  <th className="py-2.5 px-3">Purchases / Spent</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3">Location / Address</th>
                  <th className="py-2.5 px-3">Supplies / Remarks</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                {filteredSuppliers.map((sup) => {
                  const id = sup._id || sup.id;
                  const isRowBeingEdited = editingSupplierId === id;
                  const balance = Number(sup.creditBalance || 0);
                  const limit = Number(sup.creditLimit || 0);
                  const purchasesCount = Number(sup.purchaseCount || 0);
                  const totalSpent = Number(sup.totalPurchasesAmount || 0);

                  return (
                    <tr 
                      key={id} 
                      className={`transition-colors ${
                        isRowBeingEdited 
                          ? 'bg-amber-50/80 dark:bg-amber-950/40' 
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Name - Click opens drawer */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-bold text-slate-900 dark:text-white">
                        <button
                          type="button"
                          onClick={() => handleOpenDrawerPurchases(sup)}
                          className="flex items-center gap-2 group text-left cursor-pointer focus:outline-hidden"
                          title="Click to view purchases & ledger"
                        >
                          <div className="w-6 h-6 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[10px] font-bold group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                            {(sup.name || 'S').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <span className="group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                              {sup.name}
                            </span>
                            <span className="block text-[10px] text-slate-400 font-normal">
                              View purchases &rarr;
                            </span>
                          </div>
                        </button>
                      </td>

                      {/* Credit Balance Badge */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {(() => {
                          const grossDue = Number(sup.grossCreditBalance ?? Math.max(0, balance));
                          const availAdv = Number(sup.availableAdvance || 0);
                          return (
                            <div className="flex flex-col items-start gap-0.5">
                              {sup.creditStatus === 'LIMIT_EXCEEDED' ? (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300">
                                  <AlertTriangle size={11} className="text-rose-600" />
                                  <span>₹{balance.toLocaleString('en-IN')} Due</span>
                                </div>
                              ) : balance > 0 ? (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300">
                                  <span>₹{balance.toLocaleString('en-IN')} Due</span>
                                </div>
                              ) : balance < 0 ? (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200">
                                  <span>₹{Math.abs(balance).toLocaleString('en-IN')} Advance</span>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200">
                                  <Check size={11} />
                                  <span>Settled</span>
                                </div>
                              )}
                              {availAdv > 0 && grossDue > 0 && (
                                <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                                  Bills Due: ₹{grossDue.toLocaleString('en-IN')} • Adv: ₹{availAdv.toLocaleString('en-IN')}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Credit Limit & Terms */}
                      <td className="py-2 px-3 whitespace-nowrap text-[11px]">
                        <div className="flex flex-col text-slate-600 dark:text-slate-400">
                          <span>
                            {limit > 0 ? (
                              <strong className="text-slate-800 dark:text-slate-200">
                                ₹{limit.toLocaleString('en-IN')}
                              </strong>
                            ) : (
                              <span className="italic text-slate-400">No limit</span>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Term: {sup.paymentTermsDays || 30} days
                          </span>
                        </div>
                      </td>

                      {/* Purchases badge */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenDrawerPurchases(sup)}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                            purchasesCount > 0
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/60 hover:bg-indigo-100 hover:border-indigo-300 shadow-2xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-200/60'
                          }`}
                          title="Click to view purchase orders"
                        >
                          <ShoppingCart size={11} className={purchasesCount > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400"} />
                          <span>{purchasesCount} orders</span>
                          {totalSpent > 0 && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600 font-normal">•</span>
                              <span className="text-emerald-700 dark:text-emerald-400">
                                ₹{totalSpent.toLocaleString('en-IN')}
                              </span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* Phone */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        {sup.phone ? (
                          <a
                            href={`tel:${sup.phone}`}
                            className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-indigo-600 font-medium"
                          >
                            <PhoneCall size={11} className="text-emerald-500" />
                            <span>{sup.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 italic">No phone</span>
                        )}
                      </td>

                      {/* Address */}
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400 max-w-xs truncate" title={sup.address}>
                        {sup.address || <span className="text-slate-300 dark:text-slate-600 italic">-</span>}
                      </td>

                      {/* Notes / Remarks */}
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400 max-w-xs truncate" title={sup.notes}>
                        {sup.notes || <span className="text-slate-300 dark:text-slate-600 italic">-</span>}
                      </td>

                      {/* Actions */}
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {/* Pay Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenPaymentModal(sup, 'SETTLEMENT')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-200/80 dark:border-emerald-800/60 transition cursor-pointer shadow-2xs"
                            title="Record Payment to Supplier"
                          >
                            <CreditCard size={11} />
                            <span>Pay</span>
                          </button>

                          {/* Advance Payment Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenPaymentModal(sup, 'ADVANCE')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 hover:bg-sky-100 border border-sky-200/80 dark:border-sky-800/60 transition cursor-pointer shadow-2xs"
                            title="Record Advance Payment to Supplier"
                          >
                            <DollarSign size={11} />
                            <span>Advance</span>
                          </button>

                          {/* View Credits Button */}
                          <button
                            onClick={() => handleOpenDrawerCredits(sup)}
                            className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition cursor-pointer"
                            title="View Credit Purchases & Bills"
                          >
                            <CreditCard size={13} />
                          </button>

                          {/* Ledger & Statement Button */}
                          <button
                            onClick={() => handleOpenDrawerLedger(sup)}
                            className="p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/30 transition cursor-pointer"
                            title="View Statement & Ledger"
                          >
                            <BookOpen size={13} />
                          </button>

                          {/* Purchases View */}
                          <button
                            onClick={() => handleOpenDrawerPurchases(sup)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition cursor-pointer"
                            title="View Purchases"
                          >
                            <ShoppingCart size={13} />
                          </button>

                          {/* Edit */}
                          <button
                            onClick={() => handleOpenEdit(sup)}
                            className={`p-1 rounded transition cursor-pointer ${
                              isRowBeingEdited
                                ? 'text-amber-700 bg-amber-100 font-bold'
                                : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title="Edit Supplier & Limits"
                          >
                            <Edit3 size={13} />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => handleOpenDelete(sup)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                            title="Delete Supplier"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 6. Record Payment Modal ── */}
      {isPaymentModalOpen && supplierForPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={handleClosePaymentModal} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4 text-xs text-slate-800 dark:text-slate-100"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-xl text-white flex items-center justify-center font-bold shadow-xs ${paymentForm.paymentType === 'ADVANCE' ? 'bg-sky-600' : 'bg-emerald-600'}`}>
                  {paymentForm.paymentType === 'ADVANCE' ? <DollarSign size={16} /> : <CreditCard size={16} />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {paymentForm.paymentType === 'ADVANCE' ? 'Record Supplier Advance' : 'Record Supplier Payment'}
                  </h3>
                  <p className="text-[11px] text-slate-500">{supplierForPayment.name}</p>
                </div>
              </div>
              <button 
                onClick={handleClosePaymentModal} 
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Payment Type Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  const netDue = Math.max(0, Number(supplierForPayment.creditBalance || 0));
                  setPaymentForm(prev => ({
                    ...prev,
                    paymentType: 'SETTLEMENT',
                    amount: !prev.amount && netDue > 0 ? String(netDue) : prev.amount
                  }));
                }}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  paymentForm.paymentType === 'SETTLEMENT'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Settle Dues (FIFO)
              </button>
              <button
                type="button"
                onClick={() => setPaymentForm(prev => ({ ...prev, paymentType: 'ADVANCE', amount: '' }))}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  paymentForm.paymentType === 'ADVANCE'
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Advance Payment
              </button>
            </div>

            {/* Current Balance & Advance Banner */}
            {(() => {
              const netDue = Math.max(0, Number(supplierForPayment.creditBalance || 0));
              const grossDue = Number(supplierForPayment.grossCreditBalance ?? netDue);
              const availAdv = Number(supplierForPayment.availableAdvance || 0);
              return (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-4">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Pending Credit Bills
                      </span>
                      <span className="text-base font-bold text-rose-600 dark:text-rose-400">
                        ₹{grossDue.toLocaleString('en-IN')}
                      </span>
                    </div>
                    {availAdv > 0 && (
                      <div className="pl-3 border-l border-slate-200 dark:border-slate-700">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-500 block">
                          Available Advance
                        </span>
                        <span className="text-base font-bold text-sky-600 dark:text-sky-400">
                          ₹{availAdv.toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                  </div>
                  {paymentForm.paymentType === 'SETTLEMENT' && grossDue > 0 && (
                    <div className="flex items-center gap-1.5">
                      {netDue > 0 && netDue < grossDue && (
                        <button
                          type="button"
                          onClick={() => setPaymentForm({ ...paymentForm, amount: String(netDue) })}
                          className="px-2 py-1 text-[10.5px] font-bold rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 hover:bg-sky-200 cursor-pointer transition border border-sky-300"
                        >
                          Pay Net Due (₹{netDue.toLocaleString('en-IN')})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPaymentForm({ ...paymentForm, amount: String(grossDue) })}
                        className="px-2.5 py-1 text-[10.5px] font-bold rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200 cursor-pointer transition border border-emerald-300"
                      >
                        {netDue < grossDue ? 'Pay Gross Bills' : 'Pay Full Due'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {(() => {
              const due = Number(supplierForPayment.grossCreditBalance ?? Math.max(0, Number(supplierForPayment.creditBalance || 0)));
              const availAdv = Number(supplierForPayment.availableAdvance || 0);
              const entering = Number(paymentForm.amount || 0);
              if (paymentForm.paymentType === 'ADVANCE') {
                return (
                  <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/80 text-[11px] text-sky-800 dark:text-sky-300 flex items-start gap-2">
                    <DollarSign size={14} className="text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      Records an <strong>Advance Payment</strong> to {supplierForPayment.name}. Cash/Bank updates immediately, existing pending credit bills remain untouched, and you can adjust this advance against any bill later.
                    </span>
                  </div>
                );
              }
              if (due <= 0) {
                return (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>No pending credit due</strong> for {supplierForPayment.name}. Recording a payment will add to their available advance balance.
                    </span>
                  </div>
                );
              }
              if (availAdv > 0 && entering <= due) {
                return (
                  <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/80 text-[11px] text-sky-800 dark:text-sky-300 flex items-start gap-2">
                    <DollarSign size={14} className="text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      {supplierForPayment.name} has <strong>₹{availAdv.toLocaleString('en-IN')} Available Advance</strong>. If you want to settle those bills using that advance instead of paying new Cash/Bank, use <strong>Settle → Adjust from Available Advance</strong> inside the Credits tab.
                    </span>
                  </div>
                );
              }
              if (entering > due) {
                const excess = Math.round((entering - due) * 100) / 100;
                return (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Amount exceeds pending due by <strong>₹{excess.toLocaleString('en-IN')}</strong>. ₹{due.toLocaleString('en-IN')} will settle pending credits and ₹{excess.toLocaleString('en-IN')} will stay as available advance.
                    </span>
                  </div>
                );
              }
              return null;
            })()}

            {/* Payment Form */}
            <form onSubmit={handleSubmitPayment} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Amount Paid (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="e.g. 15000"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentForm.paymentMode}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer font-medium"
                  >
                    <option value="Bank Transfer">Bank Transfer / NEFT / IMPS</option>
                    <option value="UPI">UPI / QR Code</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    UTR / Cheque / Ref #
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. UTR12345678"
                    value={paymentForm.referenceNo}
                    onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Notes / Remarks
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cleared Aluminium invoice balance"
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleClosePaymentModal}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paymentSubmitting}
                  className={`px-4 py-1.5 rounded-lg text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5 ${paymentForm.paymentType === 'ADVANCE' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                >
                  {paymentSubmitting ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>Recording...</span>
                    </>
                  ) : (
                    <>
                      <Check size={12} />
                      <span>{paymentForm.paymentType === 'ADVANCE' ? 'Record Advance' : 'Confirm & Record'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* ── 7. Supplier Drawer (Purchases & Ledger Tabs - No GSTIN badge) ── */}
      {isDrawerOpen && activeSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={handleCloseDrawer} />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="relative z-10 w-full max-w-5xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-800/50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                  {(activeSupplier.name || 'S').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight truncate">
                      {activeSupplier.name}
                    </h2>
                    {(() => {
                      const netBal = Number(ledgerSummary?.currentCreditBalance ?? activeSupplier.creditBalance ?? 0);
                      const availAdv = Number(ledgerSummary?.availableAdvance ?? activeSupplier.availableAdvance ?? 0);
                      return (
                        <>
                          {netBal > 0 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300">
                              ₹{netBal.toLocaleString('en-IN')} Due
                            </span>
                          ) : netBal < 0 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-300">
                              ₹{Math.abs(netBal).toLocaleString('en-IN')} Advance
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                              Settled
                            </span>
                          )}
                          {availAdv > 0 && netBal >= 0 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                              Available Advance: ₹{availAdv.toLocaleString('en-IN')}
                            </span>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {activeSupplier.phone && <span>Tel: {activeSupplier.phone}</span>}
                    {activeSupplier.address && <span>• {activeSupplier.address}</span>}
                  </div>
                </div>
              </div>

              {/* Drawer Top Right Actions */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenAddCreditModal}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Plus size={12} />
                  <span>Add Credit Bill</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenPaymentModal(activeSupplier)}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <CreditCard size={12} />
                  <span>Record Payment</span>
                </button>

                {drawerActiveTab === 'purchases' && filteredDrawerPurchases.length > 0 && (
                  <ExcelExportButton
                    data={drawerPurchaseExcelData}
                    fileName={`${activeSupplier.name}_Purchases_${new Date().toISOString().split('T')[0]}`}
                    sheetName="Purchases"
                    title="Export Excel"
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
                  />
                )}

                {drawerActiveTab === 'ledger' && filteredDrawerLedger.length > 0 && (
                  <ExcelExportButton
                    data={drawerLedgerExcelData}
                    fileName={`${activeSupplier.name}_Statement_Ledger_${new Date().toISOString().split('T')[0]}`}
                    sheetName="Statement Ledger"
                    title="Export Statement"
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-purple-600 hover:bg-purple-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
                  />
                )}

                <button
                  onClick={handleCloseDrawer}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
                  title="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Tab Selector Strip */}
            <div className="flex items-center gap-1 px-4 pt-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850">
              <button
                type="button"
                onClick={() => setDrawerActiveTab('purchases')}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-bold border-b-2 transition cursor-pointer ${
                  drawerActiveTab === 'purchases'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900 rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <ShoppingCart size={13} />
                <span>What We Purchased ({purchasesData.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawerActiveTab('credits')}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-bold border-b-2 transition cursor-pointer ${
                  drawerActiveTab === 'credits'
                    ? 'border-amber-600 text-amber-600 dark:text-amber-400 bg-white dark:bg-slate-900 rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <CreditCard size={13} />
                <span>Credit Bills ({creditPurchasesData.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawerActiveTab('ledger')}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-bold border-b-2 transition cursor-pointer ${
                  drawerActiveTab === 'ledger'
                    ? 'border-purple-600 text-purple-600 dark:text-purple-400 bg-white dark:bg-slate-900 rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <BookOpen size={13} />
                <span>Credit Ledger & Statement ({ledgerEntries.length})</span>
              </button>
            </div>

            {/* Drawer Body Content */}
            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {loadingDrawerData ? (
                <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 size={26} className="animate-spin text-indigo-600" />
                  <p className="text-xs font-semibold">Loading supplier purchases and ledger statement...</p>
                </div>
              ) : drawerActiveTab === 'purchases' ? (
                /* ── TAB 1: PURCHASES TAB ── */
                <>
                  {purchasesData.length === 0 ? (
                    <div className="py-16 text-center">
                      <ShoppingCart size={32} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        No Purchases Recorded Yet
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        No raw materials or workspace job purchases have been recorded under "{activeSupplier.name}" so far.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Metric Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Total Orders
                          </span>
                          <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                            {purchasesSummary?.totalPurchases || purchasesData.length}
                          </div>
                        </div>

                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Total Procurement Spent
                          </span>
                          <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            ₹{(purchasesSummary?.totalAmount || 0).toLocaleString('en-IN')}
                          </div>
                        </div>

                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Filtered Total
                          </span>
                          <div className="text-base font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                            ₹{filteredDrawerPurchases.reduce((s, p) => s + Number(p.amount || 0), 0).toLocaleString('en-IN')}
                          </div>
                        </div>

                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Categories
                          </span>
                          <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                            {drawerCategories.length} types
                          </div>
                        </div>
                      </div>

                      {/* Filter Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                        <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                          <div className="relative w-44 sm:w-60">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Search item, Job ID, bill #..."
                              value={purchaseSearch}
                              onChange={(e) => setPurchaseSearch(e.target.value)}
                              className="w-full pl-7 pr-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden"
                            />
                          </div>

                          {drawerCategories.length > 1 && (
                            <select
                              value={purchaseCategoryFilter}
                              onChange={(e) => setPurchaseCategoryFilter(e.target.value)}
                              className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              <option value="ALL">All Categories ({drawerCategories.length})</option>
                              {drawerCategories.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          )}

                          {drawerPaymentModes.length > 1 && (
                            <select
                              value={purchasePaymentModeFilter}
                              onChange={(e) => setPurchasePaymentModeFilter(e.target.value)}
                              className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              <option value="ALL">All Payment Modes</option>
                              {drawerPaymentModes.map((m) => (
                                <option key={m} value={m}>{m}</option>
                              ))}
                            </select>
                          )}
                        </div>

                        <span className="text-xs font-semibold text-slate-500">
                          {filteredDrawerPurchases.length} of {purchasesData.length} records
                        </span>
                      </div>

                      {/* Purchases Table */}
                      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        <div className="overflow-x-auto max-h-[46vh] overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                              <tr>
                                <th className="py-2.5 px-3">Date</th>
                                <th className="py-2.5 px-3">Job ID & Client</th>
                                <th className="py-2.5 px-3">Category / Material</th>
                                <th className="py-2.5 px-3">Description / Item</th>
                                <th className="py-2.5 px-3">Bill #</th>
                                <th className="py-2.5 px-3">Qty & Rate</th>
                                <th className="py-2.5 px-3">Amount</th>
                                <th className="py-2.5 px-3">Payment Mode</th>
                                <th className="py-2.5 px-3">Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                              {filteredDrawerPurchases.map((p, idx) => (
                                <tr key={p._id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium">
                                    {p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-semibold">
                                    {p.jobId ? (
                                      <div className="flex flex-col">
                                        <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-bold">
                                          {p.jobId}
                                        </span>
                                        {p.clientName && (
                                          <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                                            {p.clientName}
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400 italic">General Purchase</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800/60">
                                      {p.category || 'Raw Material'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 max-w-xs truncate" title={p.itemDescription}>
                                    {p.itemDescription ? (
                                      <span className="font-medium text-slate-900 dark:text-white">
                                        {p.itemDescription}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 italic">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                                    {p.billNumber ? (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300">
                                        {p.billNumber}
                                      </span>
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400 text-[11px]">
                                    {p.quantity > 0 ? (
                                      <span>
                                        {p.quantity} {p.unit || ''} {p.rate > 0 ? `@ ₹${p.rate}` : ''}
                                      </span>
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap font-bold text-slate-900 dark:text-white">
                                    ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      p.paymentMode === 'Credit/Pay Later'
                                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300'
                                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200'
                                    }`}>
                                      {p.paymentMode || 'Cash'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-slate-500 max-w-xs truncate" title={p.notes}>
                                    {p.notes || <span className="text-slate-300 dark:text-slate-600 italic">—</span>}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </>
              ) : drawerActiveTab === 'credits' ? (
                /* ── TAB 2: CREDIT PURCHASES & BILLS TAB ── */
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Credit Bills
                      </span>
                      <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        {creditPurchasesData.length}
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 block">
                        Total Credit Incurred
                      </span>
                      <div className="text-base font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                        ₹{creditPurchasesData.reduce((s, c) => s + Number(c.credit || c.amount || 0), 0).toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">
                        Total Paid
                      </span>
                      <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                        ₹{(ledgerSummary?.totalPaid || 0).toLocaleString('en-IN')}
                      </div>
                      {(ledgerSummary?.availableAdvance ?? ledgerSummary?.unallocatedPaymentsTotal ?? 0) > 0 && (
                        <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold block mt-0.5">
                          Available Advance: ₹{Number(ledgerSummary?.availableAdvance ?? ledgerSummary?.unallocatedPaymentsTotal ?? 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {(() => {
                      const netBal = Number(ledgerSummary?.currentCreditBalance ?? activeSupplier.creditBalance ?? 0);
                      return (
                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className={`text-[10px] font-bold uppercase tracking-wider block ${netBal < 0 ? 'text-sky-500' : 'text-rose-500'}`}>
                            {netBal < 0 ? 'Net Advance Balance' : 'Balance Due'}
                          </span>
                          <div className={`text-base font-bold mt-0.5 ${netBal < 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            ₹{Math.abs(netBal).toLocaleString('en-IN')}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative w-44 sm:w-56">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Search credit bill, job #, item..."
                          value={creditSearch}
                          onChange={(e) => setCreditSearch(e.target.value)}
                          className="w-full pl-7 pr-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden"
                        />
                      </div>

                      <div className="inline-flex p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-lg text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setCreditStatusFilter('ALL')}
                          className={`px-2.5 py-0.5 rounded-md transition cursor-pointer ${creditStatusFilter === 'ALL' ? 'bg-white text-indigo-700 dark:bg-slate-700 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                        >
                          All ({creditPurchasesData.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreditStatusFilter('DUE')}
                          className={`px-2.5 py-0.5 rounded-md transition cursor-pointer ${creditStatusFilter === 'DUE' ? 'bg-amber-500 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                        >
                          Pending Due ({creditPurchasesData.filter(c => !c.isSettled).length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreditStatusFilter('SETTLED')}
                          className={`px-2.5 py-0.5 rounded-md transition cursor-pointer ${creditStatusFilter === 'SETTLED' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                        >
                          Settled History ({creditPurchasesData.filter(c => c.isSettled).length})
                        </button>
                      </div>
                    </div>

                    <span className="text-xs font-semibold text-slate-500">
                      Showing {filteredCreditPurchases.length} of {creditPurchasesData.length} records
                    </span>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-[46vh] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Job ID & Client</th>
                            <th className="py-2.5 px-3">Category</th>
                            <th className="py-2.5 px-3">Description</th>
                            <th className="py-2.5 px-3">Bill / Ref #</th>
                            <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                            <th className="py-2.5 px-3 text-center">Status</th>
                            <th className="py-2.5 px-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                          {filteredCreditPurchases.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-12 text-center text-slate-400">
                                <CreditCard size={28} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                                <p className="font-semibold text-xs">No credit purchases recorded under {activeSupplier.name}.</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">Items marked "Credit/Pay Later" in Workspace automatically appear here.</p>
                              </td>
                            </tr>
                          ) : (
                            filteredCreditPurchases.map((item, idx) => (
                              <tr key={item._id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium">
                                  {item.date ? new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap font-semibold">
                                  {item.jobId ? (
                                    <div className="flex flex-col">
                                      <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-bold">
                                        {item.jobId}
                                      </span>
                                      {item.clientName && (
                                        <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                                          {item.clientName}
                                        </span>
                                      )}
                                    </div>
                                  ) : item.source === 'Opening Balance' ? (
                                    <span className="text-indigo-600 dark:text-indigo-400 font-bold">Opening Balance</span>
                                  ) : item.source === 'Accounts Purchase' ? (
                                    <span className="text-purple-600 dark:text-purple-400 font-bold">Accounts Purchase</span>
                                  ) : (
                                    <span className="text-slate-400 italic">Direct Credit</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60">
                                    {item.category || 'Raw Material'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 max-w-xs truncate" title={item.itemDescription || item.title}>
                                  <span className="font-medium text-slate-900 dark:text-white">
                                    {item.itemDescription || item.title || 'Credit Purchase'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                                  {item.refNo || item.billNumber ? (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300">
                                      {item.refNo || item.billNumber}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right whitespace-nowrap font-mono">
                                  {item.paidAmount > 0 && item.dueAmount > 0 ? (
                                    <div className="flex flex-col items-end">
                                      <span className="font-bold text-rose-600 dark:text-rose-400">
                                        Due: ₹{Number(item.dueAmount).toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-[10px] text-slate-400">
                                        Bill: ₹{Number(item.amount || item.credit || 0).toLocaleString('en-IN')} | Paid: ₹{Number(item.paidAmount).toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className={`font-bold ${item.isSettled ? 'text-slate-700 dark:text-slate-300' : 'text-rose-600 dark:text-rose-400'}`}>
                                      ₹{Number(item.credit || item.amount || 0).toLocaleString('en-IN')}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-center whitespace-nowrap">
                                  {item.isSettled ? (
                                    <div className="flex flex-col items-center">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300">
                                        <CheckCircle2 size={10} />
                                        <span>Settled</span>
                                      </span>
                                      {item.settlementInfo?.settledDate && (
                                        <span className="text-[9.5px] text-slate-400 mt-0.5">
                                          {new Date(item.settlementInfo.settledDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                                        </span>
                                      )}
                                    </div>
                                  ) : item.paidAmount > 0 ? (
                                    <div className="flex flex-col items-center">
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300">
                                        ₹{Number(item.dueAmount).toLocaleString('en-IN')} Due (Partial)
                                      </span>
                                      <span className="text-[9.5px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">
                                        ₹{Number(item.paidAmount).toLocaleString('en-IN')} Paid
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300">
                                      Credit Due
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-center whitespace-nowrap">
                                  {item.isSettled ? (
                                    <div className="flex flex-col items-end gap-1 text-[10.5px]">
                                      <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                        Paid via {item.settlementInfo?.settledPaymentMode || 'Bank'}
                                      </span>
                                      {item.settlementInfo?.referenceNo && (
                                        <span className="text-slate-400 font-mono block text-[9.5px] truncate max-w-[120px]" title={item.settlementInfo.referenceNo}>
                                          Ref: {item.settlementInfo.referenceNo}
                                        </span>
                                      )}
                                      {(() => {
                                        const itemKey = String(item.itemId || item.creditId || item.expenseId || item._id);
                                        const isBusy = rowActionLoadingId === itemKey;
                                        return (
                                          <button
                                            type="button"
                                            disabled={Boolean(rowActionLoadingId)}
                                            onClick={() => handleRevertCredit(item)}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition cursor-pointer mt-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
                                            title="Reverse settlement and convert back to Credit/Pay Later"
                                          >
                                            {isBusy ? <Loader2 size={10} className="animate-spin" /> : <RotateCcw size={10} />}
                                            <span>{isBusy ? 'Reverting...' : 'Revert to Credit'}</span>
                                          </button>
                                        );
                                      })()}
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSettleModal(item)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition shadow-2xs cursor-pointer"
                                      title="Settle this specific credit bill"
                                    >
                                      <CheckCircle2 size={12} />
                                      <span>Settle {item.dueAmount > 0 ? `(₹${Number(item.dueAmount).toLocaleString('en-IN')})` : 'Bill'}</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                /* ── TAB 3: CREDIT LEDGER & STATEMENT TAB ── */
                <>
                  {/* Ledger Financial Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Opening Credit
                      </span>
                      <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        ₹{(ledgerSummary?.openingBalance || 0).toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Credit Bills Billed
                      </span>
                      <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        ₹{(ledgerSummary?.creditPurchasesOnly ?? ledgerSummary?.totalPurchasesBilled ?? 0).toLocaleString('en-IN')}
                      </div>
                      {(ledgerSummary?.totalPurchasesBilled || 0) > (ledgerSummary?.creditBilledTotal || 0) && (
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          All Purchases: ₹{(ledgerSummary?.totalPurchasesBilled || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">
                        Total Paid (Settlements & Adv)
                      </span>
                      <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                        ₹{(ledgerSummary?.totalPaid || 0).toLocaleString('en-IN')}
                      </div>
                      {(ledgerSummary?.availableAdvance ?? ledgerSummary?.unallocatedPaymentsTotal ?? 0) > 0 && (
                        <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold block mt-0.5">
                          Available Advance: ₹{Number(ledgerSummary?.availableAdvance ?? ledgerSummary?.unallocatedPaymentsTotal ?? 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {(() => {
                      const netBal = Number(ledgerSummary?.currentCreditBalance ?? activeSupplier.creditBalance ?? 0);
                      return (
                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5">
                          <span className={`text-[10px] font-bold uppercase tracking-wider block ${netBal < 0 ? 'text-sky-500' : 'text-rose-500'}`}>
                            {netBal < 0 ? 'Net Advance Balance' : 'Current Balance Due'}
                          </span>
                          <div className={`text-base font-bold mt-0.5 ${netBal < 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            ₹{Math.abs(netBal).toLocaleString('en-IN')}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Ledger Filters */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                    <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                      <div className="relative w-44 sm:w-60">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          placeholder="Search statement, ref #, mode..."
                          value={ledgerSearch}
                          onChange={(e) => setLedgerSearch(e.target.value)}
                          className="w-full pl-7 pr-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden"
                        />
                      </div>

                      <select
                        value={ledgerTypeFilter}
                        onChange={(e) => setLedgerTypeFilter(e.target.value)}
                        className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <option value="ALL">All Entries</option>
                        <option value="PURCHASE">Purchase Bills Only</option>
                        <option value="PAYMENT">Payments Made Only</option>
                            <option value="MANUAL_CREDIT">Direct Credits Only</option>
                        <option value="OPENING_BALANCE">Opening Balance</option>
                      </select>
                    </div>

                    <span className="text-xs font-semibold text-slate-500">
                      {filteredDrawerLedger.length} of {ledgerEntries.length} entries
                    </span>
                  </div>

                  {/* Ledger Table */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-[46vh] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Type</th>
                            <th className="py-2.5 px-3">Description / Title</th>
                            <th className="py-2.5 px-3">Ref / Bill #</th>
                            <th className="py-2.5 px-3">Mode</th>
                            <th className="py-2.5 px-3 text-right">Debit / Paid (₹)</th>
                            <th className="py-2.5 px-3 text-right">Credit / Billed (₹)</th>
                            <th className="py-2.5 px-3 text-right">Running Bal (₹)</th>
                            <th className="py-2.5 px-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                          {filteredDrawerLedger.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-8 text-center text-slate-400">
                                No statement records match your criteria.
                              </td>
                            </tr>
                          ) : (
                            filteredDrawerLedger.map((e, idx) => {
                              const isPayment = e.type === 'PAYMENT';
                              const isOpening = e.type === 'OPENING_BALANCE';

                              return (
                                <tr key={e._id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                  <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium">
                                    {e.date ? new Date(e.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                  </td>

                                  <td className="py-2 px-3 whitespace-nowrap">
                                    {isPayment ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300">
                                        Payment Paid
                                      </span>
                                    ) : isOpening ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-300">
                                        Opening Bal
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                        Purchase Bill
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-2 px-3 max-w-xs truncate font-medium text-slate-900 dark:text-white" title={e.title}>
                                    {e.title}
                                  </td>

                                  <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                    {e.refNo || '—'}
                                  </td>

                                  <td className="py-2 px-3 whitespace-nowrap text-[11px]">
                                    <span className="text-slate-600 dark:text-slate-300">{e.paymentMode || '—'}</span>
                                  </td>

                                  {/* Debit / Paid */}
                                  <td className="py-2 px-3 text-right whitespace-nowrap font-bold text-emerald-600 dark:text-emerald-400">
                                    {e.debit > 0 ? `₹${e.debit.toLocaleString('en-IN')}` : '—'}
                                  </td>

                                  {/* Credit / Billed */}
                                  <td className="py-2 px-3 text-right whitespace-nowrap font-bold text-slate-900 dark:text-white">
                                    {e.credit > 0 ? `₹${e.credit.toLocaleString('en-IN')}` : '—'}
                                  </td>

                                  {/* Running Balance */}
                                  <td className="py-2 px-3 text-right whitespace-nowrap font-bold font-mono text-indigo-700 dark:text-indigo-400">
                                    ₹{Number(e.runningBalance || 0).toLocaleString('en-IN')}
                                  </td>

                                  {/* Actions (Delete for manual payment records) */}
                                  <td className="py-2 px-3 text-center whitespace-nowrap">
                                    {isPayment && e._id ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(rowActionLoadingId)}
                                        onClick={() => handleDeletePayment(e)}
                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                        title="Delete payment"
                                      >
                                        {rowActionLoadingId === String(e._id) ? <Loader2 size={12} className="animate-spin text-rose-500" /> : <Trash2 size={12} />}
                                      </button>
                                    ) : e.isManualCredit && e._id ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(rowActionLoadingId)}
                                        onClick={() => handleDeleteCredit(e)}
                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                        title="Delete credit record"
                                      >
                                        {rowActionLoadingId === String(e._id) ? <Loader2 size={12} className="animate-spin text-rose-500" /> : <Trash2 size={12} />}
                                      </button>
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Supplier: <strong className="text-slate-900 dark:text-white">{activeSupplier.name}</strong> • Terms: {activeSupplier.paymentTermsDays || 30} days
              </span>
              <button
                onClick={handleCloseDrawer}
                className="px-3 py-1.5 font-semibold text-xs rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Close View
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── 9. Settle Specific Credit Bill Modal ── */}
      {isSettleModalOpen && selectedCreditToSettle && activeSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setIsSettleModalOpen(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4 text-xs text-slate-800 dark:text-slate-100"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                  <CheckCircle2 size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Settle Credit Bill
                  </h3>
                  <p className="text-[11px] text-slate-500">{activeSupplier.name}</p>
                </div>
              </div>
              <button
                onClick={() => setIsSettleModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Bill Info Banner */}
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                  {selectedCreditToSettle.source === 'Fabrication'
                    ? `Job: ${selectedCreditToSettle.jobId || 'Workspace'}`
                    : selectedCreditToSettle.source === 'Opening Balance'
                    ? 'Opening Balance'
                    : selectedCreditToSettle.source === 'Accounts Purchase'
                    ? 'Accounts Purchase'
                    : 'Direct Credit'}
                </span>
                <span className="text-base font-black text-rose-600 dark:text-rose-400">
                  ₹{Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                {selectedCreditToSettle.title || selectedCreditToSettle.itemDescription}
              </div>
              {selectedCreditToSettle.clientName && (
                <div className="text-[11px] text-slate-500">
                  Client: {selectedCreditToSettle.clientName} {selectedCreditToSettle.refNo ? `• Bill: ${selectedCreditToSettle.refNo}` : ''}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveSettleCredit} className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Settlement Amount (₹) <span className="text-rose-500">*</span>
                  </label>
                  {Number(settleForm.amount) !== Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0) && (
                    <button
                      type="button"
                      onClick={() => setSettleForm({ ...settleForm, amount: String(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? '') })}
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Pay Full (₹{Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0).toLocaleString('en-IN')})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={settleForm.amount}
                  onChange={(e) => setSettleForm({ ...settleForm, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Dynamic Balance Display */}
              {(() => {
                const billAmt = Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0);
                const settleAmt = Number(settleForm.amount || 0);
                const balAmt = Math.max(0, Math.round((billAmt - settleAmt) * 100) / 100);
                if (settleAmt > 0 && settleAmt < billAmt) {
                  return (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          Remaining Credit Balance:
                        </span>
                        <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-400">
                          ₹{balAmt.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-amber-700 dark:text-amber-400 leading-snug">
                        Partial settlement: <strong>₹{settleAmt.toLocaleString('en-IN')}</strong> will be settled now. The remaining balance of <strong>₹{balAmt.toLocaleString('en-IN')}</strong> will remain as active pending credit for <strong>{activeSupplier.name}</strong>.
                      </p>
                    </div>
                  );
                } else if (settleAmt > billAmt) {
                  return (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={14} className="text-rose-500 shrink-0" />
                      <span>Settlement amount cannot exceed the bill amount of ₹{billAmt.toLocaleString('en-IN')}.</span>
                    </div>
                  );
                } else if (settleAmt === billAmt && billAmt > 0) {
                  return (
                    <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 size={13} className="text-emerald-500" />
                        <span>Full Settlement (Entire bill cleared)</span>
                      </span>
                      <span className="font-mono text-xs font-bold">₹{billAmt.toLocaleString('en-IN')}</span>
                    </div>
                  );
                }
                return null;
              })()}

              {/* Optional: Adjust from Available Supplier Advance */}
              {(() => {
                const availAdv = Number(ledgerSummary?.availableAdvance ?? activeSupplier?.availableAdvance ?? 0);
                const billDue = Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0);
                if (availAdv <= 0) return null;
                const enterAmt = Number(settleForm.amount || 0);
                const remAdv = Math.max(0, Math.round((availAdv - enterAmt) * 100) / 100);
                return (
                  <div className={`p-2.5 rounded-xl border transition ${settleForm.useAdvance ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'}`}>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(settleForm.useAdvance)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSettleForm(prev => ({
                              ...prev,
                              useAdvance: checked,
                              amount: checked && Number(prev.amount || 0) > availAdv
                                ? String(Math.min(billDue, availAdv))
                                : prev.amount
                            }));
                          }}
                          className="rounded border-sky-400 text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                        <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                          Adjust from Available Advance
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400">
                        ₹{availAdv.toLocaleString('en-IN')} available
                      </span>
                    </label>
                    {settleForm.useAdvance && (
                      <div className="mt-1.5 text-[10.5px] text-sky-700 dark:text-sky-300">
                        {enterAmt > availAdv ? (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Amount exceeds available advance (₹{availAdv.toLocaleString('en-IN')}). Reduce settlement amount or uncheck Advance.
                          </span>
                        ) : (
                          <span>
                            No new Cash/Bank outflow is recorded. Remaining Advance after adjustment: <strong>₹{remAdv.toLocaleString('en-IN')}</strong>.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Settlement Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={settleForm.date}
                    onChange={(e) => setSettleForm({ ...settleForm, date: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Payment Mode
                  </label>
                  {settleForm.useAdvance ? (
                    <div className="w-full px-2.5 py-1.5 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300">
                      Supplier Advance
                    </div>
                  ) : (
                    <select
                      value={settleForm.paymentMode}
                      onChange={(e) => setSettleForm({ ...settleForm, paymentMode: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white cursor-pointer"
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="Cash">Cash</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Reference / UTR / Cheque # (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR-98347102 or Cheque-48201"
                  value={settleForm.referenceNo}
                  onChange={(e) => setSettleForm({ ...settleForm, referenceNo: e.target.value })}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Settlement Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paid from Bank Account"
                  value={settleForm.notes}
                  onChange={(e) => setSettleForm({ ...settleForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsSettleModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    settleSubmitting ||
                    Number(settleForm.amount || 0) <= 0 ||
                    Number(settleForm.amount || 0) > Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0) ||
                    (settleForm.useAdvance && Number(settleForm.amount || 0) > Number(ledgerSummary?.availableAdvance ?? activeSupplier?.availableAdvance ?? 0))
                  }
                  className={`px-4 py-1.5 rounded-xl active:scale-95 text-white font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${settleForm.useAdvance ? 'bg-sky-600 hover:bg-sky-700' : 'bg-amber-500 hover:bg-amber-600'}`}
                >
                  {settleSubmitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Settling...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      <span>
                        {Number(settleForm.amount || 0) > 0 && Number(settleForm.amount || 0) < Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0)
                          ? `Settle ₹${Number(settleForm.amount).toLocaleString('en-IN')} (Keep ₹${Math.max(0, Math.round((Number(selectedCreditToSettle.dueAmount ?? selectedCreditToSettle.credit ?? selectedCreditToSettle.amount ?? 0) - Number(settleForm.amount)) * 100) / 100).toLocaleString('en-IN')} Due)`
                          : 'Confirm Settlement'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* ── 10. Add Direct Credit Bill Modal ── */}
      {isAddCreditModalOpen && activeSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs">
          <div className="fixed inset-0" onClick={() => setIsAddCreditModalOpen(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4 text-xs text-slate-800 dark:text-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-xs">
                  <Plus size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Add Direct Credit Bill
                  </h3>
                  <p className="text-[11px] text-slate-500">{activeSupplier.name}</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddCreditModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitAddCredit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Credit Amount (₹) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    placeholder="e.g. 12500"
                    value={addCreditForm.amount}
                    onChange={(e) => setAddCreditForm({ ...addCreditForm, amount: e.target.value })}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Bill Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={addCreditForm.date}
                    onChange={(e) => setAddCreditForm({ ...addCreditForm, date: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Bill / Invoice # (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. INV-2041"
                    value={addCreditForm.billNumber}
                    onChange={(e) => setAddCreditForm({ ...addCreditForm, billNumber: e.target.value })}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    placeholder="Raw Material"
                    value={addCreditForm.category}
                    onChange={(e) => setAddCreditForm({ ...addCreditForm, category: e.target.value })}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Item Description
                </label>
                <input
                  type="text"
                  placeholder="e.g. Aluminium channels & hardware"
                  value={addCreditForm.itemDescription}
                  onChange={(e) => setAddCreditForm({ ...addCreditForm, itemDescription: e.target.value })}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Optional remarks"
                  value={addCreditForm.notes}
                  onChange={(e) => setAddCreditForm({ ...addCreditForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddCreditModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addCreditSubmitting || Number(addCreditForm.amount || 0) <= 0}
                  className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {addCreditSubmitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={13} />
                      <span>Save Credit Bill</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* ── 8. Confirm Delete Modal ── */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Supplier"
        message={`Are you sure you want to remove supplier "${supplierToDelete?.name}"?`}
        confirmText={deleting ? "Deleting..." : "Delete"}
      />

      {/* ── 11. Confirm Drawer Payment / Credit Action Modal ── */}
      <ConfirmModal
        isOpen={drawerConfirm.isOpen}
        onClose={() => setDrawerConfirm(prev => ({ ...prev, isOpen: false }))}
        onConfirm={async () => {
          const action = drawerConfirm.onConfirmAction;
          setDrawerConfirm(prev => ({ ...prev, isOpen: false }));
          if (typeof action === 'function') {
            await action();
          }
        }}
        title={drawerConfirm.title}
        message={drawerConfirm.message}
        confirmText={drawerConfirm.confirmText}
        type={drawerConfirm.type}
      />
    </div>
  );
};

export default SuppliersPage;
