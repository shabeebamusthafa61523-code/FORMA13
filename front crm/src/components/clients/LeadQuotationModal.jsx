import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FileText,
  Plus,
  Trash2,
  Edit3,
  ChevronDown,
  ChevronRight,
  Layers,
  MessageCircle,
  Download,
  Percent,
  Save,
  Loader2,
  CheckCircle2,
  Sparkles,
  Phone,
  Building2,
  MapPin,
  Calendar
} from 'lucide-react';
import { useToast } from '../ToastProvider';
import QuotationInvoiceModal from '../fabrication/QuotationInvoiceModal';
import QuotationMaterialModal, { 
  DEFAULT_FABRICATION_MATERIALS, 
  LOCAL_STORAGE_MATERIALS_KEY 
} from '../fabrication/QuotationMaterialModal';
import QuotationUnitModal, { 
  DEFAULT_FABRICATION_UNITS, 
  LOCAL_STORAGE_UNITS_KEY 
} from '../fabrication/QuotationUnitModal';
import WorkScopeModal, { 
  DEFAULT_WORK_SCOPE_DESCRIPTIONS, 
  LOCAL_STORAGE_WORK_SCOPES_KEY 
} from '../fabrication/WorkScopeModal';
import {
  getFabricationMaterials,
  getFabricationUnits,
  getFabricationWorkScopes,
  getQuotationTerms
} from '../../services/fabricationService';

const formatCurrency = (val) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(val || 0);
};

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const getApiEndpoint = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (API_BASE.endsWith('/v1')) return `${API_BASE}${cleanPath}`;
  if (API_BASE.endsWith('/api')) return `${API_BASE}/v1${cleanPath}`;
  return `${API_BASE}/api/v1${cleanPath}`;
};

const getAuthHeaders = () => {
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

const LeadQuotationModal = ({
  isOpen,
  onClose,
  lead,
  onQuotationSent
}) => {
  const { showToast } = useToast();

  // Quotation Line Items
  const [quotationItems, setQuotationItems] = useState([]);
  
  // Quotation Discount
  const [quotationDiscount, setQuotationDiscount] = useState({
    type: 'fixed',
    value: 0,
    amount: 0
  });

  // Quotation Meta
  const [quotationNo, setQuotationNo] = useState('');
  const [quotationDate, setQuotationDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [scope, setScope] = useState('');
  const [terms, setTerms] = useState([]);

  // Auto-save Status & Refs
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved'
  const isInitialLoad = useRef(true);
  const autoSaveTimeoutRef = useRef(null);

  // Sub-items expansion & inline entry state in Quotation & Work Measurements
  const [expandedItemIds, setExpandedItemIds] = useState(new Set());
  const [inlineSubForms, setInlineSubForms] = useState({});
  const [addingSubItemLoading, setAddingSubItemLoading] = useState({});

  // Inline Quick-Add Form for line items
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

  // Edit Quotation Item Modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({
    description: '',
    material: '',
    quantity: 1,
    unit: 'Sq.Ft',
    unitPrice: '',
    amount: 0,
    notes: '',
    subItems: []
  });
  const [modalNewSub, setModalNewSub] = useState({
    title: '',
    quantity: 1,
    unit: 'Nos',
    unitPrice: '',
    price: ''
  });

  // Modals
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [unitModalTarget, setUnitModalTarget] = useState({ type: 'quote' }); // 'quote' | 'edit' | 'inlineSub'
  const [isWorkScopeModalOpen, setIsWorkScopeModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Catalogs
  const [materialsList, setMaterialsList] = useState(DEFAULT_FABRICATION_MATERIALS);
  const [unitsList, setUnitsList] = useState(DEFAULT_FABRICATION_UNITS);
  const [workScopeDescriptions, setWorkScopeDescriptions] = useState(DEFAULT_WORK_SCOPE_DESCRIPTIONS);

  // Initialize or reset when modal opens or lead changes
  useEffect(() => {
    if (!isOpen || !lead) return;

    isInitialLoad.current = true;
    setAutoSaveStatus('idle');

    // Load master catalogs
    getFabricationMaterials().then(res => {
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        setMaterialsList(res.data.map(m => m.name || m));
      }
    }).catch(() => {});

    getFabricationUnits().then(res => {
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        setUnitsList(res.data.map(u => u.name || u));
      }
    }).catch(() => {});

    getFabricationWorkScopes().then(res => {
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        setWorkScopeDescriptions(res.data.map(w => w.title || w));
      }
    }).catch(() => {});

    // Existing quotation on lead?
    const q = lead.quotation;
    if (q && Array.isArray(q.items) && q.items.length > 0) {
      setQuotationItems(q.items.map((it, idx) => ({
        _id: it._id || `item-${Date.now()}-${idx}`,
        description: it.description || '',
        material: it.material || '',
        quantity: it.quantity ?? 1,
        unit: it.unit || 'Sq.Ft',
        unitPrice: it.unitPrice || it.rate || '',
        amount: Number(it.amount) || ((Number(it.quantity) || 1) * (Number(it.unitPrice || it.rate) || 0)),
        notes: it.notes || '',
        subItems: Array.isArray(it.subItems) ? it.subItems.map((s, sIdx) => ({
          _id: s._id || `sub-${Date.now()}-${sIdx}`,
          title: s.title || '',
          quantity: s.quantity ?? 1,
          unit: s.unit || 'Nos',
          unitPrice: s.unitPrice || '',
          price: Number(s.price) || ((Number(s.quantity) || 1) * (Number(s.unitPrice) || 0)),
          notes: s.notes || ''
        })) : []
      })));

      setQuotationDiscount({
        type: q.discount?.type || 'fixed',
        value: q.discount?.value || 0,
        amount: q.discountAmount || 0
      });

      setQuotationNo(q.quotationNo || `FAB-QT-${new Date().getFullYear()}-${String(lead.leadNumber || (lead._id ? lead._id.slice(-4) : '001')).padStart(4, '0')}`);
      setQuotationDate(q.date ? new Date(q.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
      setScope(q.scope || lead.interestedService || 'Fabrication Work');
      setTerms(Array.isArray(q.terms) && q.terms.length > 0 ? q.terms : []);
    } else {
      // Clean slate or default prefill based on lead interest
      const currentYear = new Date().getFullYear();
      const refSuffix = String(lead.leadNumber || (lead._id ? lead._id.slice(-4) : '001')).padStart(4, '0');
      setQuotationNo(`FAB-QT-${currentYear}-${refSuffix}`);
      setQuotationDate(new Date().toISOString().split('T')[0]);
      setScope(lead.interestedService || 'Fabrication Work');
      setQuotationDiscount({ type: 'fixed', value: 0, amount: 0 });
      setTerms([]);

      if (lead.interestedService) {
        setQuoteForm(prev => ({
          ...prev,
          description: lead.interestedService,
          quantity: 1,
          unit: 'Sq.Ft',
          unitPrice: '',
          amount: 0
        }));
        setQuotationItems([]);
      } else {
        setQuotationItems([]);
      }
    }

    setExpandedItemIds(new Set());
    setInlineSubForms({});

    const timer = setTimeout(() => {
      isInitialLoad.current = false;
    }, 400);

    return () => clearTimeout(timer);
  }, [isOpen, lead]);

  // Financial calculations
  const grossTotal = useMemo(() => {
    return quotationItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
  }, [quotationItems]);

  const discountAmount = useMemo(() => {
    const val = Number(quotationDiscount.value) || 0;
    if (val <= 0) return 0;
    if (quotationDiscount.type === 'percentage') {
      return Math.round(((grossTotal * val) / 100) * 100) / 100;
    }
    return Math.min(grossTotal, val);
  }, [grossTotal, quotationDiscount]);

  const totalQuotation = useMemo(() => {
    return Math.max(0, Math.round((grossTotal - discountAmount) * 100) / 100);
  }, [grossTotal, discountAmount]);

  const quotationCount = quotationItems.length;

  // Save Quotation to DB on the Lead (and auto-sync to Workspace)
  const handleSaveQuotation = async (isMarkSent = false, sentVia = '', isAutoSave = false, overrideItems = null) => {
    if (!lead || (!lead._id && !lead.id)) return false;
    const leadId = lead._id || lead.id;

    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }

    if (!isAutoSave) {
      setIsSaving(true);
    } else {
      setAutoSaveStatus('saving');
    }

    try {
      const itemsToSave = overrideItems || quotationItems;
      const currentGross = itemsToSave.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
      const discVal = Number(quotationDiscount.value) || 0;
      let discAmt = 0;
      if (discVal > 0) {
        discAmt = quotationDiscount.type === 'percentage'
          ? Math.round(((currentGross * discVal) / 100) * 100) / 100
          : Math.min(currentGross, discVal);
      }
      const currentNet = Math.max(0, Math.round((currentGross - discAmt) * 100) / 100);

      const quotationPayload = {
        quotationNo: quotationNo || `FAB-QT-${new Date().getFullYear()}-0001`,
        date: quotationDate ? new Date(quotationDate) : new Date(),
        scope: scope || lead.interestedService || 'Fabrication Work',
        items: itemsToSave.map(it => ({
          description: it.description,
          material: it.material || '',
          quantity: Number(it.quantity) || 1,
          unit: it.unit || 'Sq.Ft',
          unitPrice: Number(it.unitPrice) || 0,
          rate: Number(it.unitPrice) || 0,
          amount: Number(it.amount) || ((Number(it.quantity) || 1) * (Number(it.unitPrice) || 0)),
          notes: it.notes || '',
          subItems: Array.isArray(it.subItems) ? it.subItems.map(s => ({
            title: s.title,
            quantity: Number(s.quantity) || 1,
            unit: s.unit || 'Nos',
            unitPrice: Number(s.unitPrice) || 0,
            price: Number(s.price) || 0,
            notes: s.notes || ''
          })) : []
        })),
        grossTotal: currentGross,
        discount: {
          type: quotationDiscount.type,
          value: Number(quotationDiscount.value) || 0
        },
        discountAmount: discAmt,
        netTotal: currentNet,
        advanceRequired: Math.round(currentNet * 0.5),
        balanceDue: Math.round(currentNet * 0.5),
        terms: terms || [],
        sentAt: isMarkSent ? new Date() : (lead.quotation?.sentAt || null),
        sentVia: isMarkSent ? sentVia : (lead.quotation?.sentVia || '')
      };

      const updateBody = {
        quotation: quotationPayload
      };

      if (isMarkSent) {
        updateBody.status = 'Quotation Sent';
        const remarksArr = Array.isArray(lead.remarks) ? [...lead.remarks] : [];
        remarksArr.push({
          text: `Official Quotation ${quotationNo} (Total: ₹${currentNet.toLocaleString('en-IN')}) sent via ${sentVia === 'whatsapp' ? 'WhatsApp Bill' : 'Invoice PDF'}.`,
          date: new Date()
        });
        updateBody.remarks = remarksArr;
      }

      const res = await fetch(getApiEndpoint(`/client-leads/${leadId}`), {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(updateBody)
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save quotation');
      }

      if (isMarkSent) {
        showToast(`Quotation sent & status updated to "Quotation Sent"!`, 'success');
      } else if (!isAutoSave) {
        showToast('Quotation draft saved successfully!', 'success');
      }

      setAutoSaveStatus('saved');
      setTimeout(() => {
        setAutoSaveStatus(prev => prev === 'saved' ? 'idle' : prev);
      }, 2500);

      if (onQuotationSent) {
        onQuotationSent(data.data);
      }

      return true;
    } catch (err) {
      console.error('Error saving lead quotation:', err);
      if (!isAutoSave) {
        showToast(err.message || 'Error saving quotation', 'error');
      }
      setAutoSaveStatus('idle');
      return false;
    } finally {
      if (!isAutoSave) {
        setIsSaving(false);
      }
    }
  };

  // Debounced auto-save effect when discount, terms, scope, date, or quotationNo change
  useEffect(() => {
    if (!isOpen || !lead || isInitialLoad.current) return;
    const leadId = lead._id || lead.id;
    if (!leadId) return;

    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }

    setAutoSaveStatus('saving');

    autoSaveTimeoutRef.current = setTimeout(() => {
      handleSaveQuotation(false, '', true);
    }, 600);

    return () => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, [quotationItems, quotationDiscount, terms, scope, quotationDate, quotationNo]);

  // Handle inline quick-add input change & auto-calculate total
  const handleQuoteQtyPriceChange = (qtyVal, priceVal) => {
    const q = parseFloat(qtyVal) || 0;
    const p = parseFloat(priceVal) || 0;
    const amt = Math.round((q * p) * 100) / 100;
    setQuoteForm(prev => ({
      ...prev,
      quantity: qtyVal,
      unitPrice: priceVal,
      amount: amt
    }));
  };

  // Add Item via Inline Form
  const handleAddQuotationItem = (e) => {
    e.preventDefault();
    if (!quoteForm.description.trim()) {
      showToast('Please enter an item or work scope description', 'warning');
      return;
    }

    const q = parseFloat(quoteForm.quantity) || 1;
    const p = parseFloat(quoteForm.unitPrice) || 0;
    const amt = Math.round((q * p) * 100) / 100;

    const newItem = {
      _id: `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      description: quoteForm.description.trim(),
      material: quoteForm.material || '',
      quantity: q,
      unit: quoteForm.unit || 'Sq.Ft',
      unitPrice: p,
      amount: amt,
      notes: quoteForm.notes || '',
      subItems: []
    };

    const nextItems = [...quotationItems, newItem];
    setQuotationItems(nextItems);
    showToast('Quotation item added & auto-saved', 'success');
    handleSaveQuotation(false, '', true, nextItems);

    // Reset inline form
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
  };

  // Open Edit Item Modal
  const openEditQuotationModal = (item) => {
    setEditingItem(item);
    const subItems = item.subItems ? JSON.parse(JSON.stringify(item.subItems)) : [];
    const q = parseFloat(item.quantity) || 0;
    const p = parseFloat(item.unitPrice) || 0;
    const baseAmount = q * p;
    const subSum = subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
    const totalAmount = Math.round((baseAmount + subSum) * 100) / 100;

    setEditForm({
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
    setIsEditModalOpen(true);
  };

  // Save changes from Edit Item Modal
  const handleSaveEditQuotationItem = (e) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editForm.description.trim()) {
      showToast('Please enter description', 'warning');
      return;
    }

    const q = parseFloat(editForm.quantity) || 1;
    const p = parseFloat(editForm.unitPrice) || 0;
    const baseGross = q * p;
    const subSum = (editForm.subItems || []).reduce((acc, s) => acc + (Number(s.price) || 0), 0);
    const totalAmount = Math.round((baseGross + subSum) * 100) / 100;

    const nextItems = quotationItems.map(it => {
      if (it._id === editingItem._id) {
        return {
          ...it,
          description: editForm.description.trim(),
          material: editForm.material || '',
          quantity: q,
          unit: editForm.unit || 'Sq.Ft',
          unitPrice: p,
          amount: totalAmount,
          notes: editForm.notes || '',
          subItems: editForm.subItems || []
        };
      }
      return it;
    });

    setQuotationItems(nextItems);
    showToast('Quotation item updated & auto-saved', 'success');
    setIsEditModalOpen(false);
    setEditingItem(null);
    handleSaveQuotation(false, '', true, nextItems);
  };

  // Delete line item
  const handleDeleteQuotationItem = (itemId) => {
    const nextItems = quotationItems.filter(it => it._id !== itemId);
    setQuotationItems(nextItems);
    showToast('Item removed & auto-saved', 'info');
    handleSaveQuotation(false, '', true, nextItems);
  };

  // Sub-Item Helpers in Quotation Table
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

  const handleAddSubItemInline = (itemId) => {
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

    const nextItems = quotationItems.map(it => {
      if (it._id === itemId) {
        const updatedSubs = [...(it.subItems || []), {
          _id: `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          title,
          quantity: qty,
          unit: form.unit || 'Nos',
          unitPrice,
          price,
          notes: form.notes || ''
        }];
        const subSum = updatedSubs.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
        const q = parseFloat(it.quantity) || 0;
        const p = parseFloat(it.unitPrice) || 0;
        const baseGross = q * p;
        return {
          ...it,
          subItems: updatedSubs,
          amount: Math.round((baseGross + subSum) * 100) / 100
        };
      }
      return it;
    });

    setQuotationItems(nextItems);
    setInlineSubForms(prev => ({
      ...prev,
      [itemId]: { title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' }
    }));
    showToast('Sub-item added & auto-saved', 'success');
    handleSaveQuotation(false, '', true, nextItems);
  };

  const handleDeleteSubItem = (itemId, subId) => {
    const nextItems = quotationItems.map(it => {
      if (it._id === itemId) {
        const updatedSubs = (it.subItems || []).filter(s => s._id !== subId);
        const subSum = updatedSubs.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
        const q = parseFloat(it.quantity) || 0;
        const p = parseFloat(it.unitPrice) || 0;
        const baseGross = q * p;
        return {
          ...it,
          subItems: updatedSubs,
          amount: Math.round((baseGross + subSum) * 100) / 100
        };
      }
      return it;
    });

    setQuotationItems(nextItems);
    showToast('Sub-item removed & auto-saved', 'info');
    handleSaveQuotation(false, '', true, nextItems);
  };

  // Sub-items management inside Edit Item Modal
  const handleModalAddSubItem = () => {
    if (!modalNewSub.title.trim()) {
      showToast('Enter sub-item title', 'warning');
      return;
    }
    const qty = Number(modalNewSub.quantity) || 1;
    const rate = Number(modalNewSub.unitPrice) || 0;
    const price = modalNewSub.price !== '' && modalNewSub.price !== undefined ? Number(modalNewSub.price) : (qty * rate);

    setEditForm(prev => {
      const updatedSubs = [...(prev.subItems || []), {
        _id: `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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
    setEditForm(prev => {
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

  // Callback triggered when QuotationInvoiceModal performs WhatsApp dispatch or PDF download
  const handleInvoiceQuotationSent = async (via) => {
    await handleSaveQuotation(true, via);
  };

  if (!isOpen || !lead) return null;

  const leadName = lead.companyName || lead.leadName || 'Client Lead';

  return createPortal(
    <div className="fixed inset-0 z-[9990] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-6xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5 max-h-[96vh] overflow-y-auto">
        
        {/* MODAL TOP HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 border border-indigo-100 dark:border-indigo-900/50">
              <Building2 size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  {leadName}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
                  Lead Quotation
                </span>
                {lead.status && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                    {lead.status}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400 mt-0.5 flex-wrap">
                {lead.phone && (
                  <span className="flex items-center gap-1 font-mono">
                    <Phone size={12} /> {lead.phone}
                  </span>
                )}
                {lead.city && (
                  <span className="flex items-center gap-1">
                    <MapPin size={12} /> {lead.city}
                  </span>
                )}
                <span className="font-mono text-indigo-500 font-semibold">
                  Ref: {quotationNo}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Auto-save status indicator */}
            {autoSaveStatus === 'saving' && (
              <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                <Loader2 size={12} className="animate-spin" /> Auto-saving...
              </span>
            )}
            {autoSaveStatus === 'saved' && (
              <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={12} /> Auto-saved to Workspace
              </span>
            )}

            <button
              type="button"
              disabled={isSaving || autoSaveStatus === 'saving'}
              onClick={() => handleSaveQuotation(false)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer shadow-xs disabled:opacity-50"
              title="Save Quotation Draft"
            >
              {isSaving || autoSaveStatus === 'saving' ? (
                <>
                  <Loader2 size={14} className="animate-spin text-indigo-600" />
                  <span>Saving...</span>
                </>
              ) : autoSaveStatus === 'saved' ? (
                <>
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                </>
              ) : (
                <>
                  <Save size={14} />
                  <span>Save Draft</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* WORKSPACE SECTION: 1. Quotation & Work Measurements                      */}
        {/* ========================================================================= */}
        <section id="section-quotation" className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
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

            <div className="flex items-center gap-3 flex-wrap">
              <div className="text-right hidden sm:block">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">Quotation Subtotal</span>
                <span className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(totalQuotation)}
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
          <form onSubmit={handleAddQuotationItem} className="p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-3">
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
                  list="lead-fab-work-scope-descriptions-list"
                  placeholder="e.g. Main Gate Tubular MS Frame (12x7 ft)"
                  value={quoteForm.description}
                  onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <datalist id="lead-fab-work-scope-descriptions-list">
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
                    {quotationItems.map((item, idx) => {
                      const isExpanded = expandedItemIds.has(item._id);
                      const subItems = item.subItems || [];
                      const subCount = subItems.length;
                      const subTotal = subItems.reduce((acc, s) => acc + (Number(s.price) || 0), 0);
                      const inlineForm = inlineSubForms[item._id] || { title: '', quantity: 1, unit: 'Nos', unitPrice: '', price: '' };

                      return (
                        <React.Fragment key={item._id || idx}>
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
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditQuotationModal(item)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Edit Item"
                                >
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuotationItem(item._id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                  title="Delete Item"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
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
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteSubItem(item._id, sub._id)}
                                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
                                                  title="Delete sub-item"
                                                >
                                                  <Trash2 size={13} />
                                                </button>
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
                                          onClick={() => handleAddSubItemInline(item._id)}
                                          className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center justify-center"
                                          title="Add Sub-item"
                                        >
                                          <Plus size={14} />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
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
                        {discountAmount > 0 ? (
                          <span>Gross Total: {formatCurrency(grossTotal)} • Discount: −{formatCurrency(discountAmount)} • Net Quoted:</span>
                        ) : (
                          <span>Total Quotation Value:</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right text-sm text-indigo-600 dark:text-indigo-400">
                        {formatCurrency(totalQuotation)}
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
                <span className="text-[11px] text-slate-400">
                  Applied as flat ₹ or % deduction on the gross quotation subtotal.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-0.5">
                <button
                  type="button"
                  onClick={() => setQuotationDiscount(prev => ({ ...prev, type: 'fixed' }))}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    quotationDiscount.type === 'fixed'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  Fixed ₹
                </button>
                <button
                  type="button"
                  onClick={() => setQuotationDiscount(prev => ({ ...prev, type: 'percentage' }))}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    quotationDiscount.type === 'percentage'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  Percentage %
                </button>
              </div>

              <div className="relative w-28">
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={quotationDiscount.value || ''}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value) || 0;
                    setQuotationDiscount(prev => ({
                      ...prev,
                      value: val
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                  {quotationDiscount.type === 'percentage' ? '%' : '₹'}
                </span>
              </div>

              {discountAmount > 0 && (
                <div className="text-right pl-2 border-l border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Deduction</span>
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                    −{formatCurrency(discountAmount)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* BOTTOM ACTION BAR */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500">
            <span>Net Quotation Value: </span>
            <span className="font-black text-indigo-600 dark:text-indigo-400 text-sm">
              {formatCurrency(totalQuotation)}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold ml-2">
              (Auto-synced to Workspace & MongoDB)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-200 cursor-pointer"
            >
              Close
            </button>

            <button
              type="button"
              disabled={isSaving || autoSaveStatus === 'saving'}
              onClick={() => handleSaveQuotation(false)}
              className="flex items-center gap-1.5 px-4 py-2 border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 rounded-xl text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer disabled:opacity-50"
            >
              {isSaving || autoSaveStatus === 'saving' ? (
                <>
                  <Loader2 size={13} className="animate-spin text-indigo-600" />
                  <span>Saving...</span>
                </>
              ) : autoSaveStatus === 'saved' ? (
                <>
                  <CheckCircle2 size={13} className="text-emerald-600" />
                  <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>Save Draft</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsInvoiceOpen(true)}
              className="flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
            >
              <MessageCircle size={14} />
              <span>Send WhatsApp Bill</span>
            </button>
          </div>
        </div>

      </div>

      {/* EDIT QUOTATION ITEM MODAL */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-[9995] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Quotation Item
              </h3>
              <button 
                type="button"
                onClick={() => { setIsEditModalOpen(false); setEditingItem(null); }} 
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditQuotationItem} className="space-y-3">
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
                  list="lead-fab-work-scope-descriptions-list"
                  placeholder="e.g. Main Gate Tubular MS Frame (12x7 ft)"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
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
                  value={editForm.material || ''}
                  onChange={(e) => setEditForm({ ...editForm, material: e.target.value })}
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
                    value={editForm.quantity}
                    onChange={(e) => {
                      const q = e.target.value;
                      const p = editForm.unitPrice;
                      const subSum = (editForm.subItems || []).reduce((acc, s) => acc + (Number(s.price) || 0), 0);
                      const baseGross = (parseFloat(q) || 0) * (parseFloat(p) || 0);
                      setEditForm(prev => ({
                        ...prev,
                        quantity: q,
                        amount: Math.round((baseGross + subSum) * 100) / 100
                      }));
                    }}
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
                        setUnitModalTarget({ type: 'edit' });
                        setIsUnitModalOpen(true);
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 hover:underline cursor-pointer"
                      title="Manage Units"
                    >
                      <Plus size={11} className="stroke-[3]" />
                      <span>Manage</span>
                    </button>
                  </div>
                  <select
                    value={editForm.unit}
                    onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {unitsList.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Unit Rate (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Rate"
                    value={editForm.unitPrice}
                    onChange={(e) => {
                      const p = e.target.value;
                      const q = editForm.quantity;
                      const subSum = (editForm.subItems || []).reduce((acc, s) => acc + (Number(s.price) || 0), 0);
                      const baseGross = (parseFloat(q) || 0) * (parseFloat(p) || 0);
                      setEditForm(prev => ({
                        ...prev,
                        unitPrice: p,
                        amount: Math.round((baseGross + subSum) * 100) / 100
                      }));
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Notes / Dimension Remarks (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Include 3 coats of synthetic enamel paint"
                  value={editForm.notes || ''}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Sub-Items in Modal */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Layers size={13} className="text-indigo-600" />
                    <span>Sub-Items / Components (Internal Breakdown)</span>
                  </span>
                  <span className="font-mono text-indigo-600">
                    Sub-Items: +{formatCurrency((editForm.subItems || []).reduce((acc, s) => acc + (Number(s.price) || 0), 0))}
                  </span>
                </div>

                {(editForm.subItems || []).length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {editForm.subItems.map((sub, sIdx) => (
                      <div key={sub._id || sIdx} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.title}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">{sub.quantity || 1} {sub.unit || 'Nos'}</span>
                          <span className="font-mono font-bold text-indigo-600">{formatCurrency(sub.price)}</span>
                          <button
                            type="button"
                            onClick={() => handleModalRemoveSubItem(sIdx)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-12 gap-1.5 items-center pt-1">
                  <div className="col-span-6">
                    <input
                      type="text"
                      placeholder="Sub-item description..."
                      value={modalNewSub.title}
                      onChange={e => setModalNewSub({ ...modalNewSub, title: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Qty"
                      value={modalNewSub.quantity}
                      onChange={e => setModalNewSub({ ...modalNewSub, quantity: e.target.value })}
                      className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Price (₹)"
                      value={modalNewSub.price}
                      onChange={e => setModalNewSub({ ...modalNewSub, price: e.target.value })}
                      className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>
                  <div className="col-span-1">
                    <button
                      type="button"
                      onClick={handleModalAddSubItem}
                      className="w-full py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 flex items-center justify-center cursor-pointer"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Total Amount: <span className="text-indigo-600 text-sm font-black">{formatCurrency(editForm.amount)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setIsEditModalOpen(false); setEditingItem(null); }}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WORK SCOPE DESCRIPTIONS MODAL */}
      <WorkScopeModal
        isOpen={isWorkScopeModalOpen}
        onClose={() => setIsWorkScopeModalOpen(false)}
        selectedDescription={quoteForm.description}
        onSelectDescription={(desc) => setQuoteForm(prev => ({ ...prev, description: desc }))}
        onDescriptionsChanged={(newDescs) => setWorkScopeDescriptions(newDescs)}
      />

      {/* FABRICATION MATERIAL MODAL */}
      <QuotationMaterialModal
        isOpen={isMaterialModalOpen}
        onClose={() => setIsMaterialModalOpen(false)}
        selectedMaterial={quoteForm.material}
        onSelectMaterial={(mat) => {
          setQuoteForm(prev => ({ ...prev, material: mat }));
          if (editingItem) setEditForm(prev => ({ ...prev, material: mat }));
        }}
        onMaterialsChanged={(newMats) => setMaterialsList(newMats)}
      />

      {/* FABRICATION UNIT MODAL */}
      <QuotationUnitModal
        isOpen={isUnitModalOpen}
        onClose={() => setIsUnitModalOpen(false)}
        selectedUnit={quoteForm.unit}
        onSelectUnit={(unit) => {
          if (unitModalTarget.type === 'edit') {
            setEditForm(prev => ({ ...prev, unit }));
          } else if (unitModalTarget.type === 'inlineSub' && unitModalTarget.itemId) {
            handleInlineSubFormChange(unitModalTarget.itemId, 'unit', unit);
          } else {
            setQuoteForm(prev => ({ ...prev, unit }));
          }
        }}
        onUnitsChanged={(newUnits) => setUnitsList(newUnits)}
      />

      {/* OFFICIAL FABTEC QUOTATION & WORK MEASUREMENTS INVOICE MODAL */}
      <QuotationInvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        isLeadQuotation={true}
        client={{
          companyName: lead.companyName || lead.leadName,
          clientName: lead.leadName || lead.companyName,
          phone: lead.phone,
          email: lead.email,
          address: lead.city
        }}
        job={{
          jobId: quotationNo || (lead.leadNumber ? `LEAD-${lead.leadNumber}` : '001'),
          quotationNo: quotationNo,
          clientName: lead.companyName || lead.leadName,
          clientPhone: lead.phone,
          clientEmail: lead.email,
          siteAddress: lead.city,
          startDate: quotationDate ? new Date(quotationDate) : new Date(),
          quotationDiscount: quotationDiscount,
          terms: terms
        }}
        quotationItems={quotationItems}
        financials={{
          grossQuotation: grossTotal,
          discountAmount: discountAmount,
          totalQuotation: totalQuotation
        }}
        onQuotationSent={handleInvoiceQuotationSent}
      />

    </div>,
    document.body
  );
};

export default LeadQuotationModal;
