import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  ShoppingCart, 
  PlusCircle, 
  Search, 
  Filter, 
  Trash2, 
  Eye, 
  X, 
  CheckCircle2, 
  Clock, 
  FileText, 
  TrendingDown,
  Building2,
  Calendar,
  PackageCheck,
  Printer
} from 'lucide-react';
import { useToast } from '../ToastProvider';
import ConfirmModal from '../ConfirmModal';
import ExcelExportButton from '../ExcelExportButton';
import { exportTablePdf, printTableReport } from '../../utils/reportExport';
import VendorModal from './VendorModal';
import AddItemOptionModal from './AddItemOptionModal';
import { getVendors, deleteExpense, getExpenses } from '../../services/accountsService';

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const getApiEndpoint = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (API_BASE.endsWith('/v1')) {
    return `${API_BASE}${cleanPath}`;
  }
  if (API_BASE.endsWith('/api')) {
    return `${API_BASE}/v1${cleanPath}`;
  }
  return `${API_BASE}/api/v1${cleanPath}`;
};

const getAuthHeaders = () => {
  const rawToken = localStorage.getItem('token') || '';
  const cleanToken = rawToken.replace(/^"(.*)"$/, '$1').trim();
  return {
    'Content-Type': 'application/json',
    'Authorization': cleanToken.startsWith('Bearer ') ? cleanToken : `Bearer ${cleanToken}`
  };
};

const PurchaseTab = () => {
  const { showToast } = useToast();
  const [purchases, setPurchases] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [isVendorModalOpen, setIsVendorModalOpen] = useState(false);
  const [itemOptions, setItemOptions] = useState(() => {
    const saved = localStorage.getItem('crm_item_options');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return ['Office Laptops', 'Printing Paper', 'Server Hosting', 'Stationery Items', 'Raw Materials'];
  });
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const fetchVendorsList = async () => {
    try {
      const res = await getVendors();
      if (res && res.success && Array.isArray(res.data)) {
        setVendors(res.data);
      }
    } catch (e) {
      console.warn('Error fetching vendors list:', e);
    }
  };

  useEffect(() => {
    fetchVendorsList();
  }, []);

  // Tab View state ('list' | 'record')
  const [viewMode, setViewMode] = useState('list');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);

  // Background scroll lock when modal is open
  useEffect(() => {
    if (isViewModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isViewModalOpen]);

  // Automatic sync for offline purchase records when network restores
  useEffect(() => {
    const handleOnlineSync = async () => {
      try {
        const savedLocal = JSON.parse(localStorage.getItem('crm_purchase_records') || '[]');
        const offlineEntries = savedLocal.filter(p => String(p._id || p.id || '').startsWith('pur_'));
        if (offlineEntries.length > 0) {
          for (const entry of offlineEntries) {
            try {
              await fetch(getApiEndpoint('/accounts/expenses'), {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify(entry)
              });
            } catch (err) {}
          }
          showToast(`Synced ${offlineEntries.length} offline purchase record(s) to server!`, 'success');
        }
      } catch (e) {
        console.warn('Error syncing offline purchase records:', e);
      } finally {
        fetchPurchasesData();
      }
    };

    window.addEventListener('online', handleOnlineSync);
    return () => window.removeEventListener('online', handleOnlineSync);
  }, []);

  // Form State
  const [showGstRate, setShowGstRate] = useState(false);
  const [formData, setFormData] = useState({
    billNo: '',
    vendorName: '',
    itemName: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    amount: '',
    gstRate: '0',
    paymentStatus: 'Paid',
    paymentMethod: 'Bank Transfer',
    paidNowAmount: '',
    useAdvance: true,
    advanceAmount: '',
    remarks: ''
  });

  const matchedVendor = vendors.find(
    v => String(v.name || '').trim().toLowerCase() === String(formData.vendorName || '').trim().toLowerCase()
  );
  const selectedVendorAdvance = Number(matchedVendor?.availableAdvance || 0);
  const computedBillTotal = (() => {
    const base = parseFloat(formData.amount) || 0;
    const gst = (base * (parseFloat(formData.gstRate) || 0)) / 100;
    return Math.round((base + gst) * 100) / 100;
  })();
  const effectivePurchaseAdvance = (() => {
    if (!formData.useAdvance || selectedVendorAdvance <= 0 || computedBillTotal <= 0) return 0;
    const maxCap = Math.min(computedBillTotal, selectedVendorAdvance);
    if (formData.advanceAmount !== '' && formData.advanceAmount !== null && formData.advanceAmount !== undefined) {
      return Math.min(maxCap, Math.max(0, parseFloat(formData.advanceAmount) || 0));
    }
    return Math.round(maxCap * 100) / 100;
  })();

  const isPendingCredit = (p) => {
    const st = String(p.status || '').toUpperCase();
    return st === 'PENDING' || st === 'PARTIAL' || st === 'PARTIALLY_PAID' || (p.paymentMode === 'Credit/Pay Later' && st !== 'APPROVED' && st !== 'PAID');
  };

  const fetchPurchasesData = async () => {
    setLoading(true);
    try {
      const res = await getExpenses({ entryType: 'PURCHASE' });
      if (res && res.success && Array.isArray(res.data)) {
        const filtered = res.data.filter(item => {
          const cat = String(item.categoryName || item.category || '').toLowerCase();
          return cat.includes('purchase') || cat.includes('inventory') || cat.includes('vendor') || item.isPurchase === true;
        });
        setPurchases(filtered);
        localStorage.setItem('crm_purchase_records', JSON.stringify(filtered));
      } else {
        const saved = localStorage.getItem('crm_purchase_records');
        if (saved) setPurchases(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Error loading purchase data via service, falling back:', e);
      const saved = localStorage.getItem('crm_purchase_records');
      if (saved) setPurchases(JSON.parse(saved));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchasesData();
  }, []);

  const handleCreatePurchase = async (e) => {
    e.preventDefault();
    if (!formData.vendorName || !formData.amount || !formData.itemName) {
      showToast('Please fill in Vendor Name, Item/Service, and Amount.', 'warning');
      return;
    }

    const amt = parseFloat(formData.amount) || 0;
    const gstPct = parseFloat(formData.gstRate) || 0;
    const gstAmt = (amt * gstPct) / 100;
    const totalAmt = amt + gstAmt;

    const shouldUseAdvance = selectedVendorAdvance > 0 && Boolean(formData.useAdvance);
    const newPurchaseEntry = {
      _id: `pur_${Date.now()}`,
      billNo: formData.billNo || `PO-PUR-${Math.floor(1000 + Math.random() * 9000)}`,
      paidTo: formData.vendorName.trim(),
      categoryName: 'Inventory & Purchase',
      isPurchase: true,
      description: formData.itemName.trim(),
      date: formData.purchaseDate,
      amount: totalAmt,
      paymentMode: formData.paymentMethod,
      paidNowAmount: formData.paymentStatus === 'Partially Paid' && formData.paymentMethod !== 'Credit/Pay Later'
        ? Math.max(0, parseFloat(formData.paidNowAmount) || 0)
        : 0,
      useAdvance: shouldUseAdvance,
      advanceAmount: shouldUseAdvance && formData.advanceAmount !== '' ? Number(formData.advanceAmount) : null,
      status: formData.paymentStatus === 'Paid' ? 'APPROVED' : (formData.paymentStatus === 'Partially Paid' ? 'PARTIAL' : 'PENDING'),
      remarks: formData.remarks.trim()
    };

    try {
      const res = await fetch(getApiEndpoint('/accounts/expenses'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(newPurchaseEntry)
      });
      if (res.ok) {
        const data = await res.json();
        const createdItem = data.data ? { ...newPurchaseEntry, ...data.data } : newPurchaseEntry;
        const updated = [createdItem, ...purchases.filter(p => p._id !== createdItem._id)];
        setPurchases(updated);
        localStorage.setItem('crm_purchase_records', JSON.stringify(updated));
        showToast(data.message || 'Purchase record added successfully!', 'success');
      } else {
        const updated = [newPurchaseEntry, ...purchases];
        setPurchases(updated);
        localStorage.setItem('crm_purchase_records', JSON.stringify(updated));
        showToast('Purchase record saved locally!', 'success');
      }
    } catch (e) {
      const updated = [newPurchaseEntry, ...purchases];
      setPurchases(updated);
      localStorage.setItem('crm_purchase_records', JSON.stringify(updated));
      showToast('Purchase record saved!', 'success');
    }

    setViewMode('list');
    setFormData({
      billNo: '',
      vendorName: '',
      itemName: '',
      purchaseDate: new Date().toISOString().split('T')[0],
      amount: '',
      gstRate: '0',
      paymentStatus: 'Paid',
      paymentMethod: 'Bank Transfer',
      paidNowAmount: '',
      useAdvance: true,
      advanceAmount: '',
      remarks: ''
    });
    fetchPurchasesData();
    fetchVendorsList();
  };

  const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, id: null });

  const triggerDeletePurchase = (id) => {
    setDeleteConfirm({ isOpen: true, id });
  };

  const handleExecuteDeletePurchase = async () => {
    const { id } = deleteConfirm;
    setDeleteConfirm({ isOpen: false, id: null });
    if (!id) return;

    try {
      try { await deleteExpense(id); } catch (e) { await fetch(getApiEndpoint(`/accounts/expenses/${id}`), { method: 'DELETE', headers: getAuthHeaders() }); }
    } catch (e) {
      // Fallback
    }
    const updated = purchases.filter(p => String(p._id || p.id) !== String(id));
    setPurchases(updated);
    localStorage.setItem('crm_purchase_records', JSON.stringify(updated));
    showToast('Purchase entry deleted successfully.', 'success');
    fetchPurchasesData();
    fetchVendorsList();
  };

  // Calculate remaining unpaid credit due (only remaining unpaid portion is excluded from outflow)
  const getRemainingCreditDue = (p) => {
    const isPending = isPendingCredit(p);
    if (!isPending) return 0;
    const total = Number(p.amount || p.totalAmount) || 0;
    if (typeof p.creditSettledAmount === 'number') {
      return Math.max(0, Math.round((total - p.creditSettledAmount) * 100) / 100);
    }
    if (Array.isArray(p.creditPayments) && p.creditPayments.length > 0) {
      const paidLogs = p.creditPayments.reduce((s, cp) => s + (Number(cp.amount) || 0), 0);
      return Math.max(0, Math.round((total - paidLogs) * 100) / 100);
    }
    return total;
  };

  // Filtered purchases
  const filteredPurchases = purchases.filter(p => {
    const matchesSearch = 
      (p.paidTo || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.billNo || '').toLowerCase().includes(searchQuery.toLowerCase());
    const isPending = isPendingCredit(p);
    const remDue = getRemainingCreditDue(p);
    const settledAmt = typeof p.creditSettledAmount === 'number'
      ? p.creditSettledAmount
      : (Array.isArray(p.creditPayments) ? p.creditPayments.reduce((s, cp) => s + (Number(cp.amount) || 0), 0) : 0);
    const computedStatus = (!isPending || remDue <= 0)
      ? 'PAID'
      : (settledAmt > 0 ? 'PARTIALLY PAID' : 'PENDING');
    const matchesStatus = statusFilter === 'ALL' || computedStatus === statusFilter.toUpperCase();
    return matchesSearch && matchesStatus;
  });

  // Calculate Metrics (Only remaining unpaid credit portion is excluded from total purchase outflow)
  const totalGrossPurchase = purchases.reduce((sum, p) => sum + (Number(p.amount || p.totalAmount) || 0), 0);
  const totalPendingPurchase = purchases.reduce((sum, p) => sum + getRemainingCreditDue(p), 0);
  const totalPurchaseOutflow = Math.max(0, totalGrossPurchase - totalPendingPurchase);
  const totalPaidPurchase = totalPurchaseOutflow;

  return (
    <div className="space-y-4">
      {/* 1-Row Sleek Toolbar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 px-1 py-0.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-purple-600/10 dark:bg-purple-400/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Purchase & Vendor Procurement
            </h3>
          </div>
        </div>

        {/* Right Search, Filters & Action Button */}
        <div className="flex items-center gap-2.5 w-full md:w-auto flex-wrap justify-end">
          <div className="relative flex-1 md:w-56">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search Vendor, Item, Bill PO..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
          >
            <option value="ALL">All Status</option>
            <option value="PAID">Paid</option>
            <option value="PARTIALLY PAID">Partially Paid</option>
            <option value="PENDING">Pending</option>
          </select>

          {/* Export Excel Button */}
          <ExcelExportButton
            data={filteredPurchases.map(p => ({
              'Date': p.date ? new Date(p.date).toISOString().split('T')[0] : '',
              'Vendor / Supplier': p.paidTo || p.vendorName || '',
              'Item / Service': p.itemName || p.description || '',
              'Payment Mode': p.paymentMode || '',
              'Status': p.paymentStatus || p.status || '',
              'Total Amount (₹)': Number(p.totalAmount || p.amount || 0)
            }))}
            fileName="Purchase_Procurement_List"
            sheetName="Purchases"
            title="Export Excel"
          />

          <button
            type="button"
            onClick={() => {
              if (filteredPurchases.length === 0) {
                showToast('No purchase records to export.', 'warning');
                return;
              }
              const totalFiltered = filteredPurchases.reduce((s, p) => s + (Number(p.totalAmount || p.amount || 0)), 0);
              exportTablePdf({
                title: 'Purchase & Vendor Procurement Register',
                subtitle: `${filteredPurchases.length} entries • Status: ${statusFilter}`,
                filename: `Purchase_Register_${new Date().toISOString().split('T')[0]}.pdf`,
                accentColor: [126, 34, 206],
                summaryItems: [
                  { label: 'Paid Outflow', value: `₹${totalPurchaseOutflow.toLocaleString('en-IN')}` },
                  { label: 'Disbursed', value: `₹${totalPaidPurchase.toLocaleString('en-IN')}` },
                  { label: 'Pending Payable', value: `₹${totalPendingPurchase.toLocaleString('en-IN')}` },
                  { label: 'Filtered Total', value: `₹${totalFiltered.toLocaleString('en-IN')}` }
                ],
                columns: ['#', 'Bill / PO No', 'Date', 'Vendor', 'Item / Service', 'Mode', 'Status', 'Amount (₹)'],
                rightAlignCols: [0, 7],
                rows: filteredPurchases.map((p, idx) => [
                  idx + 1,
                  p.billNo || (p._id ? `PO-PUR-${String(p._id).slice(-4)}` : 'PO-PUR'),
                  p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
                  p.paidTo || p.vendorName || '—',
                  p.itemName || p.description || '—',
                  p.paymentMode || 'Cash',
                  p.paymentStatus || p.status || 'APPROVED',
                  `₹${Number(p.totalAmount || p.amount || 0).toLocaleString('en-IN')}`
                ]),
                totalRow: ['', '', '', '', '', '', 'Total', `₹${totalFiltered.toLocaleString('en-IN')}`]
              });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-rose-600 dark:text-rose-400 text-xs font-bold transition cursor-pointer"
            title="Download Purchase Register PDF"
          >
            <FileText size={13} />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (filteredPurchases.length === 0) {
                showToast('No purchase records to print.', 'warning');
                return;
              }
              const totalFiltered = filteredPurchases.reduce((s, p) => s + (Number(p.totalAmount || p.amount || 0)), 0);
              printTableReport({
                title: 'Purchase & Vendor Procurement Register',
                subtitle: `${filteredPurchases.length} entries • Status: ${statusFilter}`,
                accentHex: '#7e22ce',
                summaryItems: [
                  { label: 'Paid Outflow', value: `₹${totalPurchaseOutflow.toLocaleString('en-IN')}` },
                  { label: 'Disbursed', value: `₹${totalPaidPurchase.toLocaleString('en-IN')}` },
                  { label: 'Pending Payable', value: `₹${totalPendingPurchase.toLocaleString('en-IN')}` },
                  { label: 'Filtered Total', value: `₹${totalFiltered.toLocaleString('en-IN')}` }
                ],
                columns: ['#', 'Bill / PO No', 'Date', 'Vendor', 'Item / Service', 'Mode', 'Status', 'Amount (₹)'],
                rightAlignCols: [0, 7],
                rows: filteredPurchases.map((p, idx) => [
                  idx + 1,
                  p.billNo || (p._id ? `PO-PUR-${String(p._id).slice(-4)}` : 'PO-PUR'),
                  p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
                  p.paidTo || p.vendorName || '—',
                  p.itemName || p.description || '—',
                  p.paymentMode || 'Cash',
                  p.paymentStatus || p.status || 'APPROVED',
                  `₹${Number(p.totalAmount || p.amount || 0).toLocaleString('en-IN')}`
                ]),
                totalRow: ['', '', '', '', '', '', 'Total', `₹${totalFiltered.toLocaleString('en-IN')}`]
              });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 text-xs font-bold transition cursor-pointer"
            title="Print Purchase Register"
          >
            <Printer size={13} />
            <span>Print</span>
          </button>

          {viewMode === 'list' ? (
            <button
              onClick={() => setViewMode('record')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <PlusCircle size={14} />
              <span>+ Record Purchase</span>
            </button>
          ) : (
            <button
              onClick={() => setViewMode('list')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <span>← Back to Purchase List</span>
            </button>
          )}
        </div>
      </div>

      {viewMode === 'record' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-purple-600" /> Record Vendor Purchase Entry
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Enter vendor procurement details, purchase bill / PO reference, amount, and payment status.
              </p>
            </div>
            <button
              onClick={() => setViewMode('list')}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
            >
              Cancel & Back
            </button>
          </div>

          <form onSubmit={handleCreatePurchase} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-extrabold text-slate-500 mb-1">Bill / PO No.</label>
                <input
                  type="text"
                  placeholder="Auto-generated if empty (e.g. PO-PUR-9102)"
                  value={formData.billNo}
                  onChange={(e) => setFormData({ ...formData, billNo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-extrabold text-slate-500 mb-1">Purchase Date *</label>
                <input
                  type="date"
                  required
                  value={formData.purchaseDate}
                  onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-semibold cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-extrabold text-slate-500">Vendor / Supplier Name *</label>
                  <button
                    type="button"
                    onClick={() => setIsVendorModalOpen(true)}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                    title="Manage suppliers"
                  >
                    <PlusCircle size={13} />
                    <span>+ Manage Suppliers</span>
                  </button>
                </div>
                {vendors.length > 0 && (
                  <select
                    value={vendors.some(v => v.name === formData.vendorName) ? formData.vendorName : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setFormData({ ...formData, vendorName: e.target.value });
                      }
                    }}
                    className="w-full mb-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-bold text-slate-800 dark:text-slate-100 text-xs cursor-pointer"
                  >
                    <option value="">-- Select Registered Supplier / Vendor --</option>
                    {vendors.map((v) => (
                      <option key={v._id || v.id} value={v.name}>
                        {v.name} {v.phone ? `(${v.phone})` : ''}
                      </option>
                    ))}
                  </select>
                )}
                {/* <input
                  type="text"
                  required
                  placeholder="e.g. Dell India / Stationery Suppliers / Hostinger"
                  value={formData.vendorName}
                  onChange={(e) => setFormData({ ...formData, vendorName: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-bold"
                /> */}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-extrabold text-slate-500">Item / Asset / Service Purchased *</label>
                  <button
                    type="button"
                    onClick={() => setIsAddItemModalOpen(true)}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                    title="Manage items, assets & services"
                  >
                    <PlusCircle size={13} />
                    <span>+ Manage Items</span>
                  </button>
                </div>
                {itemOptions.length > 0 && (
                  <select
                    value={itemOptions.includes(formData.itemName) ? formData.itemName : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setFormData({ ...formData, itemName: e.target.value });
                      }
                    }}
                    className="w-full mb-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-bold text-slate-800 dark:text-slate-100 text-xs cursor-pointer"
                  >
                    <option value="">-- Select Registered Item / Service Choice --</option>
                    {itemOptions.map((opt, i) => (
                      <option key={i} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}
                {/* <input
                  type="text"
                  required
                  placeholder="e.g. Office Laptops / Printing Paper / Server Hosting"
                  value={formData.itemName}
                  onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-bold"
                /> */}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${showGstRate ? 'sm:grid-cols-2' : ''} gap-4`}>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-extrabold text-slate-500">Base Amount (₹) *</label>
                  <button
                    type="button"
                    onClick={() => {
                      if (showGstRate) {
                        setShowGstRate(false);
                        setFormData(prev => ({ ...prev, gstRate: '0' }));
                      } else {
                        setShowGstRate(true);
                        setFormData(prev => ({ ...prev, gstRate: '18' }));
                      }
                    }}
                    className={`text-xs font-bold transition flex items-center gap-1 cursor-pointer px-2 py-0.5 rounded-lg border ${
                      showGstRate
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400'
                        : 'bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400 hover:bg-purple-100'
                    }`}
                  >
                    <span>{showGstRate ? '- Hide GST' : '+ Add GST Rate'}</span>
                  </button>
                </div>
                <input
                  type="number"
                  required
                  min="0"
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-mono font-bold"
                />
              </div>
              {showGstRate && (
                <div>
                  <label className="block font-extrabold text-slate-500 mb-1">GST Rate (%)</label>
                  <select
                    value={formData.gstRate}
                    onChange={(e) => setFormData({ ...formData, gstRate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-semibold cursor-pointer"
                  >
                    <option value="0">0% (Exempt / No GST)</option>
                    <option value="5">5% GST</option>
                    <option value="12">12% GST</option>
                    <option value="18">18% GST</option>
                    <option value="28">28% GST</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-extrabold text-slate-500 mb-1">Payment Status</label>
                <select
                  value={formData.paymentStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setFormData(prev => ({
                      ...prev,
                      paymentStatus: nextStatus,
                      paidNowAmount: nextStatus === 'Partially Paid' ? prev.paidNowAmount : '',
                      paymentMethod: nextStatus === 'Pending' ? 'Credit/Pay Later' : (prev.paymentMethod === 'Credit/Pay Later' ? 'Bank Transfer' : prev.paymentMethod)
                    }));
                  }}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-semibold cursor-pointer"
                >
                  <option value="Paid">Paid</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
              <div>
                <label className="block font-extrabold text-slate-500 mb-1">Payment Method</label>
                <select
                  value={formData.paymentMethod}
                  onChange={(e) => {
                    const nextMethod = e.target.value;
                    setFormData(prev => ({
                      ...prev,
                      paymentMethod: nextMethod,
                      paidNowAmount: nextMethod === 'Credit/Pay Later' ? '' : prev.paidNowAmount,
                      paymentStatus: nextMethod === 'Credit/Pay Later' ? 'Pending' : prev.paymentStatus
                    }));
                  }}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-semibold cursor-pointer"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI / QR Code</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Credit/Pay Later">Credit/Pay Later</option>
                </select>
              </div>
            </div>

            {formData.paymentStatus === 'Partially Paid' && formData.paymentMethod !== 'Credit/Pay Later' && (() => {
              const remAfterAdv = Math.max(0, Math.round((computedBillTotal - effectivePurchaseAdvance) * 100) / 100);
              const paidNowVal = Math.min(remAfterAdv, Math.max(0, parseFloat(formData.paidNowAmount) || 0));
              const creditDueAfter = Math.max(0, Math.round((remAfterAdv - paidNowVal) * 100) / 100);
              return (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      Paid Now via {formData.paymentMethod} (₹):
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={remAfterAdv}
                      step="0.01"
                      placeholder="0"
                      value={formData.paidNowAmount}
                      onChange={(e) => setFormData(prev => ({ ...prev, paidNowAmount: e.target.value }))}
                      className="w-28 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-bold text-right font-mono"
                    />
                  </div>
                  <span className="font-bold text-rose-600 dark:text-rose-400 font-mono">
                    Remaining Credit Due: ₹{creditDueAfter.toLocaleString('en-IN')}
                  </span>
                </div>
              );
            })()}

            {selectedVendorAdvance > 0 && (
              <div className="p-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-sky-900 dark:text-sky-200">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.useAdvance)}
                    onChange={(e) => setFormData(prev => ({ ...prev, useAdvance: e.target.checked, advanceAmount: '' }))}
                    className="rounded border-sky-400 text-sky-600 focus:ring-sky-500 cursor-pointer"
                  />
                  <span>
                    Deduct from <strong>{formData.vendorName}</strong> Available Advance (<strong>₹{selectedVendorAdvance.toLocaleString('en-IN')}</strong>)
                  </span>
                </label>
                {formData.useAdvance && (
                  <div className="flex items-center flex-wrap gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-sky-800 dark:text-sky-300">Use Advance (₹):</span>
                      <input
                        type="number"
                        min="0"
                        max={Math.min(computedBillTotal || 0, selectedVendorAdvance)}
                        step="0.01"
                        placeholder={String(Math.min(computedBillTotal || 0, selectedVendorAdvance))}
                        value={formData.advanceAmount}
                        onChange={(e) => setFormData(prev => ({ ...prev, advanceAmount: e.target.value }))}
                        className="w-24 px-2 py-1 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-bold text-right font-mono"
                      />
                    </div>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {(formData.paymentMethod === 'Credit/Pay Later' || formData.paymentStatus === 'Pending')
                        ? `Remaining Credit Due: ₹${Math.max(0, computedBillTotal - effectivePurchaseAdvance).toLocaleString('en-IN')}`
                        : formData.paymentStatus === 'Partially Paid'
                          ? `Remaining After Advance: ₹${Math.max(0, computedBillTotal - effectivePurchaseAdvance).toLocaleString('en-IN')}`
                          : `Balance (${formData.paymentMethod}): ₹${Math.max(0, computedBillTotal - effectivePurchaseAdvance).toLocaleString('en-IN')}`
                      }
                    </span>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block font-extrabold text-slate-500 mb-1">Remarks / Notes</label>
              <textarea
                rows={3}
                placeholder="Additional purchase voucher notes, invoice link, or specifications..."
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none font-normal"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold shadow-md transition cursor-pointer"
              >
                Save Purchase Entry
              </button>
            </div>
          </form>
        </div>
      ) : (
        <>
          {/* Purchase Summary Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-purple-500/20 dark:border-purple-500/30 rounded-2xl p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">Total Purchases (Paid Outflow)</p>
                <TrendingDown size={16} className="text-purple-600 dark:text-purple-400" />
              </div>
              <h4 className="text-xl font-black text-purple-600 dark:text-purple-400 mt-1.5 font-mono">
                ₹{totalPurchaseOutflow.toLocaleString('en-IN')}
              </h4>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {totalPendingPurchase > 0 ? (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    Gross ₹{totalGrossPurchase.toLocaleString('en-IN')} (-₹{totalPendingPurchase.toLocaleString('en-IN')} Credit Deducted)
                  </span>
                ) : (
                  `${purchases.length} Purchase Orders / Bills`
                )}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-emerald-500/20 dark:border-emerald-500/30 rounded-2xl p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">Disbursed Payments</p>
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <h4 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono">
                ₹{totalPaidPurchase.toLocaleString('en-IN')}
              </h4>
              <p className="text-[10px] text-slate-400 mt-0.5">Vendor Bills Cleared</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-amber-500/20 dark:border-amber-500/30 rounded-2xl p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">Pending Vendor Payables</p>
                <Clock size={16} className="text-amber-600 dark:text-amber-400" />
              </div>
              <h4 className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1.5 font-mono">
                ₹{totalPendingPurchase.toLocaleString('en-IN')}
              </h4>
              <p className="text-[10px] text-slate-400 mt-0.5">Due / Outstanding Bills</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">Vendor Count</p>
                <PackageCheck size={16} className="text-slate-600 dark:text-slate-400" />
              </div>
              <h4 className="text-xl font-black text-slate-800 dark:text-slate-100 mt-1.5">
                {new Set(purchases.map(p => p.paidTo)).size}
              </h4>
              <p className="text-[10px] text-slate-400 mt-0.5">Active Suppliers</p>
            </div>
          </div>

          {/* Purchase Transactions Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Purchase Procurement Register</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-y border-slate-200/60 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Bill / PO No</th>
                    <th className="py-2.5 px-3">Vendor / Supplier</th>
                    <th className="py-2.5 px-3">Item / Service Purchased</th>
                    <th className="py-2.5 px-3">Purchase Date</th>
                    <th className="py-2.5 px-3">Payment Status</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {loading ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-400">Loading purchase entries...</td></tr>
                  ) : filteredPurchases.length === 0 ? (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-400">No purchase records found.</td></tr>
                  ) : (
                    filteredPurchases.map((p) => (
                      <tr key={p._id || p.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-3 font-mono font-bold text-purple-600 dark:text-purple-400">
                          <div className="flex flex-col gap-0.5">
                            <span>{p.billNo || (p._id ? `PO-PUR-${String(p._id).slice(-4)}` : 'PO-PUR-0000')}</span>
                            {(p.syncSource?.module === 'Fabrication' || p.categoryName?.includes('Fabrication')) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 w-fit">
                                ⚙️ Fabrication
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100">{p.paidTo || 'Vendor'}</td>
                        <td className="py-3 px-3">{p.description || 'Equipment Purchase'}</td>
                        <td className="py-3 px-3 text-slate-500">{new Date(p.date || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                        <td className="py-3 px-3">
                          {(() => {
                            const isPending = p.status === 'PENDING' || p.status === 'Pending' || (p.paymentMode === 'Credit/Pay Later' && p.status !== 'APPROVED');
                            const remDue = getRemainingCreditDue(p);
                            const settledAmt = Number(p.creditSettledAmount || 0);
                            const hasAdvanceAdj = Array.isArray(p.creditPayments) && p.creditPayments.some(cp => String(cp.notes || '').includes('Advance'));
                            if (isPending && settledAmt > 0 && remDue > 0) {
                              return (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/40">
                                  <Clock size={10} />
                                  <span>PARTIAL (DUE ₹{remDue.toLocaleString('en-IN')})</span>
                                </span>
                              );
                            }
                            return isPending ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/40">
                                <Clock size={10} />
                                <span>CREDIT DUE</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300/40">
                                <CheckCircle2 size={10} />
                                <span>
                                  {p.paymentMode === 'Credit/Pay Later'
                                    ? (hasAdvanceAdj ? 'SETTLED (ADVANCE)' : 'SETTLED')
                                    : `PAID (${p.paymentMode || 'DIRECT'})`}
                                </span>
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-black">
                          {isPendingCredit(p) ? (
                            <div className="flex flex-col items-end">
                              <span className="text-amber-600 dark:text-amber-400 font-black">
                                ₹{(Number(p.amount || p.totalAmount) || 0).toLocaleString('en-IN')}
                              </span>
                              <span className="text-[9px] font-bold text-amber-500 uppercase tracking-tight">
                                Credit (Deducted)
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-900 dark:text-white">
                              ₹{(Number(p.amount || p.totalAmount) || 0).toLocaleString('en-IN')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => { setSelectedPurchase(p); setIsViewModalOpen(true); }}
                              className="p-1 text-slate-400 hover:text-purple-600 transition cursor-pointer"
                              title="View Details"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => triggerDeletePurchase(p._id || p.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                              title="Delete Purchase Entry"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* VIEW PURCHASE DETAILS MODAL */}
      {isViewModalOpen && selectedPurchase && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto my-auto animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-purple-600" /> Purchase Voucher Details
              </h3>
              <button onClick={() => setIsViewModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-2xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase">Bill / PO No</span>
                  <span className="font-mono font-bold text-purple-600">{selectedPurchase.billNo || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase">Vendor</span>
                  <span className="font-bold text-slate-900 dark:text-white">{selectedPurchase.paidTo || 'Vendor'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase">Item Purchased</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedPurchase.description || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase">Purchase Date</span>
                  <span>{new Date(selectedPurchase.date || Date.now()).toLocaleDateString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase">Payment Status</span>
                  <span className="font-bold text-emerald-600 font-mono">{(selectedPurchase.status === 'APPROVED' || selectedPurchase.status === 'Paid') ? 'PAID' : 'PENDING'}</span>
                </div>
              </div>

              <div className="bg-purple-50/50 dark:bg-purple-950/30 p-3.5 rounded-2xl flex justify-between items-center">
                <span className="font-bold text-slate-600 dark:text-slate-300">Total Purchase Outflow</span>
                <span className="text-lg font-black text-purple-600 dark:text-purple-400 font-mono">
                  ₹{(Number(selectedPurchase.amount || selectedPurchase.totalAmount) || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const idToDelete = selectedPurchase._id || selectedPurchase.id;
                  setIsViewModalOpen(false);
                  triggerDeletePurchase(idToDelete);
                }}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Delete Voucher</span>
              </button>
              <button
                onClick={() => setIsViewModalOpen(false)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Viewport Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteConfirm.isOpen}
        onClose={() => setDeleteConfirm({ isOpen: false, id: null })}
        onConfirm={handleExecuteDeletePurchase}
        title="Delete Purchase Entry"
        message="Are you sure you want to delete this purchase entry? This action cannot be undone."
        confirmText="Delete Purchase"
        type="danger"
      />

      {/* Supplier & Vendor Directory Management Modal */}
      <VendorModal
        isOpen={isVendorModalOpen}
        onClose={() => setIsVendorModalOpen(false)}
        onSelectVendor={(name) => setFormData(prev => ({ ...prev, vendorName: name }))}
        initialVendors={vendors}
        onRefreshVendors={(updatedList) => setVendors(updatedList)}
      />

      {/* Item / Service Option Directory Management Modal */}
      <AddItemOptionModal
        isOpen={isAddItemModalOpen}
        onClose={() => setIsAddItemModalOpen(false)}
        itemOptions={itemOptions}
        onUpdateOptions={(opts) => {
          setItemOptions(opts);
          localStorage.setItem('crm_item_options', JSON.stringify(opts));
        }}
        onSelectItem={(itemName) => setFormData(prev => ({ ...prev, itemName }))}
      />
    </div>
  );
};

export default PurchaseTab;
