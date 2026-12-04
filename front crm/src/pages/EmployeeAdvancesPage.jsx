import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  HandCoins,
  Plus,
  Search,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  Trash2,
  X,
  Loader2,
  Users,
  History,
  CheckCircle2,
  Briefcase,
  Wallet
} from 'lucide-react';
import { useSearchParams, Link } from 'react-router-dom';
import { useToast } from '../components/ToastProvider';

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const getApiEndpoint = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (API_BASE.endsWith('/v1')) return `${API_BASE}${cleanPath}`;
  if (API_BASE.endsWith('/api')) return `${API_BASE}/v1${cleanPath}`;
  return `${API_BASE}/api/v1${cleanPath}`;
};

const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const EmployeeAdvancesPage = () => {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    totalGiven: 0,
    totalRecovered: 0,
    totalRecoveredInWages: 0,
    totalRepaidDirect: 0,
    pendingAdvanceBalance: 0,
    employeesWithPending: 0
  });
  const [employeeSummaries, setEmployeeSummaries] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [usersList, setUsersList] = useState([]);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState('balances'); // 'balances' | 'ledger'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState(() => searchParams.get('employeeKey') || '');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');

  // Modals
  const [showGiveModal, setShowGiveModal] = useState(false);
  const [showRepayModal, setShowRepayModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [editForm, setEditForm] = useState({
    amount: '',
    date: '',
    paymentMode: 'Cash',
    referenceNo: '',
    notes: ''
  });

  const todayISO = () => new Date().toISOString().split('T')[0];

  const [giveForm, setGiveForm] = useState({
    employeeId: '',
    employeeName: '',
    customWorkerMode: false,
    amount: '',
    date: todayISO(),
    paymentMode: 'Cash',
    referenceNo: '',
    notes: ''
  });

  const [repayForm, setRepayForm] = useState({
    employeeKey: '',
    employeeId: '',
    employeeName: '',
    pendingBalance: 0,
    amount: '',
    date: todayISO(),
    paymentMode: 'Cash',
    referenceNo: '',
    notes: ''
  });

  const getAuthHeaders = useCallback(() => {
    const rawToken = localStorage.getItem('token');
    const cleanToken = rawToken ? rawToken.replace(/"/g, '') : '';
    return {
      'Content-Type': 'application/json',
      Authorization: cleanToken.startsWith('Bearer ') ? cleanToken : `Bearer ${cleanToken}`
    };
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [advRes, usersRes] = await Promise.all([
        fetch(getApiEndpoint('/accounts/employee-advances'), { headers: getAuthHeaders() }),
        fetch(getApiEndpoint('/users'), { headers: getAuthHeaders() })
      ]);

      const advData = await advRes.json();
      if (advRes.ok && advData.success) {
        setSummary(advData.summary || {});
        setEmployeeSummaries(advData.employeeSummaries || []);
        setLedger(advData.ledger || []);
      } else {
        showToast(advData.message || 'Failed to load employee advances', 'error');
      }

      if (usersRes.ok) {
        const uData = await usersRes.json();
        const rawUsers = Array.isArray(uData.data) ? uData.data : [];
        setUsersList(
          rawUsers
            .filter(u => u.isActive !== false)
            .map(u => ({ ...u, _id: String(u._id || u.id || '') }))
            .filter(u => u._id)
        );
      }
    } catch (err) {
      console.error('Error fetching employee advances:', err);
      showToast('Error connecting to server', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const keyFromQuery = searchParams.get('employeeKey');
    if (keyFromQuery) {
      setSelectedEmployeeKey(keyFromQuery);
      setActiveTab('ledger');
    }
  }, [searchParams]);

  // Known worker names for datalist suggestions
  const knownWorkerNames = useMemo(() => {
    const names = new Set();
    usersList.forEach(u => u.name && names.add(u.name));
    employeeSummaries.forEach(e => e.employeeName && names.add(e.employeeName));
    return Array.from(names).sort();
  }, [usersList, employeeSummaries]);

  const filteredBalances = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return employeeSummaries.filter(emp => {
      if (!q) return true;
      return `${emp.employeeName || ''} ${emp.designation || ''} ${emp.department || ''} ${emp.employeeCode || ''}`.toLowerCase().includes(q);
    });
  }, [employeeSummaries, searchTerm]);

  const filteredLedger = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return ledger.filter(row => {
      if (selectedEmployeeKey && row.employeeKey !== selectedEmployeeKey) {
        const empIdStr = row.employee?._id ? String(row.employee._id) : (row.employee ? String(row.employee) : null);
        const derivedKey = empIdStr ? `user:${empIdStr}` : '';
        if (derivedKey !== selectedEmployeeKey) return false;
      }
      if (typeFilter !== 'ALL' && row.type !== typeFilter) return false;
      if (modeFilter !== 'ALL' && row.paymentMode !== modeFilter) return false;
      if (q) {
        const hay = `${row.employeeName || ''} ${row.notes || ''} ${row.fabricationJobId || ''} ${row.referenceNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledger, selectedEmployeeKey, typeFilter, modeFilter, searchTerm]);

  const openGiveModalFor = (emp = null) => {
    setGiveForm({
      employeeId: emp?.employee || '',
      employeeName: emp?.employeeName || '',
      customWorkerMode: Boolean(emp && !emp.employee),
      amount: '',
      date: todayISO(),
      paymentMode: 'Cash',
      referenceNo: '',
      notes: ''
    });
    setShowGiveModal(true);
  };

  const openRepayModalFor = (emp = null) => {
    const defaultEmp = emp || employeeSummaries.find(e => e.pendingBalance > 0) || null;
    setRepayForm({
      employeeKey: defaultEmp?.employeeKey || '',
      employeeId: defaultEmp?.employee || '',
      employeeName: defaultEmp?.employeeName || '',
      pendingBalance: defaultEmp?.pendingBalance || 0,
      amount: defaultEmp?.pendingBalance ? String(defaultEmp.pendingBalance) : '',
      date: todayISO(),
      paymentMode: 'Cash',
      referenceNo: '',
      notes: ''
    });
    setShowRepayModal(true);
  };

  const handleGiveSubmit = async (e) => {
    e.preventDefault();
    const numericAmt = Number(giveForm.amount);
    if (!numericAmt || numericAmt <= 0) {
      showToast('Enter a valid advance amount greater than 0.', 'error');
      return;
    }

    const selectedUser = giveForm.employeeId ? usersList.find(u => u._id === giveForm.employeeId) : null;
    const resolvedName = giveForm.customWorkerMode
      ? giveForm.employeeName.trim()
      : (selectedUser?.name || giveForm.employeeName.trim());

    if (!resolvedName) {
      showToast('Please select an employee or enter a worker name.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getApiEndpoint('/accounts/employee-advances'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          employeeId: giveForm.customWorkerMode ? null : (giveForm.employeeId || null),
          employeeName: resolvedName,
          amount: numericAmt,
          date: giveForm.date,
          paymentMode: giveForm.paymentMode,
          referenceNo: giveForm.referenceNo,
          notes: giveForm.notes
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Advance recorded successfully', 'success');
        setShowGiveModal(false);
        fetchData();
      } else {
        showToast(data.message || 'Failed to record advance', 'error');
      }
    } catch (err) {
      showToast('Network error while saving advance', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepaySubmit = async (e) => {
    e.preventDefault();
    const numericAmt = Number(repayForm.amount);
    if (!numericAmt || numericAmt <= 0) {
      showToast('Enter a valid repayment amount greater than 0.', 'error');
      return;
    }
    if (!repayForm.employeeName) {
      showToast('Select an employee with a pending advance.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getApiEndpoint('/accounts/employee-advances/repay'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          employeeId: repayForm.employeeId || null,
          employeeName: repayForm.employeeName,
          amount: numericAmt,
          date: repayForm.date,
          paymentMode: repayForm.paymentMode,
          referenceNo: repayForm.referenceNo,
          notes: repayForm.notes
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Repayment recorded successfully', 'success');
        setShowRepayModal(false);
        fetchData();
      } else {
        showToast(data.message || 'Failed to record repayment', 'error');
      }
    } catch (err) {
      showToast('Network error while recording repayment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (row) => {
    if (row.type === 'ADVANCE_RECOVERED') {
      setDeleteTarget(row);
      return;
    }
    const isoDate = row.date ? new Date(row.date).toISOString().split('T')[0] : todayISO();
    setEditForm({
      amount: String(row.amount || ''),
      date: isoDate,
      paymentMode: row.paymentMode || 'Cash',
      referenceNo: row.referenceNo || '',
      notes: row.notes || ''
    });
    setEditTarget(row);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    const numericAmt = Number(editForm.amount);
    if (!numericAmt || numericAmt <= 0) {
      showToast('Enter a valid amount greater than 0.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(getApiEndpoint(`/accounts/employee-advances/${editTarget._id}`), {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          amount: numericAmt,
          date: editForm.date,
          paymentMode: editForm.paymentMode,
          referenceNo: editForm.referenceNo,
          notes: editForm.notes
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Transaction updated', 'success');
        setEditTarget(null);
        fetchData();
      } else {
        showToast(data.message || 'Failed to update transaction', 'error');
      }
    } catch (err) {
      showToast('Network error while updating transaction', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(getApiEndpoint(`/accounts/employee-advances/${deleteTarget._id}`), {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Transaction deleted', 'success');
        setDeleteTarget(null);
        fetchData();
      } else {
        showToast(data.message || 'Cannot delete transaction', 'error');
      }
    } catch (err) {
      showToast('Failed to delete transaction', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const giveModalMatchedBalance = useMemo(() => {
    const match = employeeSummaries.find(e =>
      (giveForm.employeeId && e.employee === giveForm.employeeId) ||
      (giveForm.employeeName && e.employeeName.toLowerCase() === giveForm.employeeName.trim().toLowerCase())
    );
    return match?.pendingBalance || 0;
  }, [employeeSummaries, giveForm.employeeId, giveForm.employeeName]);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-sm">
              <HandCoins size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Employee Advances
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Advances paid immediately deduct from P&amp;L &amp; Cash/UPI, and auto-adjust when wages or payslips are logged.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openRepayModalFor(null)}
            disabled={employeeSummaries.filter(e => e.pendingBalance > 0).length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ArrowDownLeft size={16} />
            Record Repayment
          </button>
          <button
            type="button"
            onClick={() => openGiveModalFor(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm transition-colors cursor-pointer"
          >
            <Plus size={16} />
            Give Advance
          </button>
          <button
            type="button"
            onClick={fetchData}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white dark:from-slate-800 dark:to-slate-900 dark:border-amber-900/50 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <span>Pending Advance Balance</span>
            <Wallet size={16} />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {formatINR(summary.pendingAdvanceBalance)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.employeesWithPending || 0} employee{summary.employeesWithPending === 1 ? '' : 's'} with open advance
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white dark:bg-slate-800 dark:border-slate-700 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Total Advances Given</span>
            <ArrowUpRight size={16} className="text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {formatINR(summary.totalGiven)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Deducted immediately from P&amp;L
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white dark:bg-slate-800 dark:border-slate-700 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Adjusted in Wages / Salary</span>
            <Briefcase size={16} className="text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {formatINR(summary.totalRecoveredInWages)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Minused automatically from wage payouts
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white dark:bg-slate-800 dark:border-slate-700 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Direct Cash / UPI Repaid</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
            {formatINR(summary.totalRepaidDirect)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Returned directly to Cash / Bank
          </div>
        </div>
      </div>

      {/* Tabs + Search Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('balances')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'balances'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
              }`}
            >
              <Users size={16} />
              Employee Balances ({employeeSummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'ledger'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
              }`}
            >
              <History size={16} />
              Advance Ledger ({ledger.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'ledger' && (
              <>
                <select
                  value={selectedEmployeeKey}
                  onChange={(e) => setSelectedEmployeeKey(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
                >
                  <option value="">All Employees</option>
                  {employeeSummaries.map((emp, idx) => (
                    <option key={emp.employeeKey || `filter-emp-${idx}`} value={emp.employeeKey}>
                      {emp.employeeName} (Bal: {formatINR(emp.pendingBalance)})
                    </option>
                  ))}
                </select>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
                >
                  <option value="ALL">All Types</option>
                  <option value="ADVANCE_GIVEN">Advance Given</option>
                  <option value="ADVANCE_RECOVERED">Adjusted in Wage/Salary</option>
                  <option value="DIRECT_REPAYMENT">Direct Repayment</option>
                </select>
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200"
                >
                  <option value="ALL">All Modes</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Wage Deduction">Wage Deduction</option>
                  <option value="Salary Deduction">Salary Deduction</option>
                </select>
              </>
            )}

            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search employee or notes..."
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Loader2 size={28} className="animate-spin text-indigo-600" />
            <span className="text-sm font-medium">Loading employee advances...</span>
          </div>
        ) : activeTab === 'balances' ? (
          filteredBalances.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <HandCoins size={24} />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">No Advance Records Yet</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Click <strong>Give Advance</strong> to issue an employee advance. It will immediately update P&amp;L and automatically adjust against future daily wages or payslips.
              </p>
              <button
                type="button"
                onClick={() => openGiveModalFor(null)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Plus size={16} />
                Give First Advance
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs uppercase text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Employee / Worker</th>
                    <th className="px-4 py-3 text-right">Total Given</th>
                    <th className="px-4 py-3 text-right">Adjusted in Wage/Salary</th>
                    <th className="px-4 py-3 text-right">Direct Repaid</th>
                    <th className="px-4 py-3 text-right">Pending Advance</th>
                    <th className="px-4 py-3">Last Activity</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {filteredBalances.map(emp => (
                    <tr key={emp.employeeKey} className="hover:bg-slate-50/80 dark:hover:bg-slate-700/30 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {emp.employee ? (
                            <Link to={`/users/${emp.employee}`} className="hover:text-indigo-600 hover:underline">
                              {emp.employeeName}
                            </Link>
                          ) : (
                            emp.employeeName
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {emp.designation || (emp.employee ? 'CRM Employee' : 'Site Worker')}
                          {emp.employeeCode ? ` • ${emp.employeeCode}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-slate-800 dark:text-slate-200">
                        {formatINR(emp.totalGiven)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-indigo-600 font-medium">
                        {formatINR(emp.totalRecovered)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-emerald-600 font-medium">
                        {formatINR(emp.totalRepaidDirect)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                          emp.pendingBalance > 0
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        }`}>
                          {formatINR(emp.pendingBalance)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {formatDate(emp.lastTransactionDate)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openGiveModalFor(emp)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                          >
                            + Advance
                          </button>
                          {emp.pendingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => openRepayModalFor(emp)}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            >
                              Repay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeKey(emp.employeeKey);
                              setActiveTab('ledger');
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                          >
                            Edit / Ledger
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          filteredLedger.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No advance transactions match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs uppercase text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Mode / Source</th>
                    <th className="px-4 py-3">Notes / Ref</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {filteredLedger.map(row => {
                    const isGiven = row.type === 'ADVANCE_GIVEN';
                    const isRecovered = row.type === 'ADVANCE_RECOVERED';
                    return (
                      <tr key={row._id} className="hover:bg-slate-50/80 dark:hover:bg-slate-700/30">
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDate(row.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                          {row.employeeName}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isGiven
                              ? 'bg-rose-100 text-rose-700'
                              : isRecovered
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {isGiven ? 'Advance Given' : isRecovered ? 'Wage / Salary Adjusted' : 'Direct Repayment'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          <div>{row.paymentMode}</div>
                          {row.fabricationJobId && (
                            <div className="text-[11px] font-semibold text-indigo-600">{row.fabricationJobId}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                          {row.notes || row.referenceNo || '—'}
                        </td>
                        <td className={`px-4 py-3 text-right font-bold ${
                          isGiven ? 'text-rose-600' : 'text-emerald-600'
                        }`}>
                          {isGiven ? `+${formatINR(row.amount)}` : `−${formatINR(row.amount)}`}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                              title={isRecovered ? 'Linked to wage/salary entry' : 'Edit transaction'}
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title={isRecovered ? 'Linked to wage/salary entry' : 'Delete & reverse transaction'}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Give Advance Modal (Portal) */}
      {showGiveModal && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          style={{ zIndex: 999999 }}
          onClick={() => !submitting && setShowGiveModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-600">
                  <HandCoins size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Give Employee Advance</h2>
                  <p className="text-xs text-slate-500">Immediately deducts from P&amp;L &amp; Cash/UPI balance</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGiveModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleGiveSubmit} className="p-6 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                    Employee / Worker *
                  </label>
                  <button
                    type="button"
                    onClick={() => setGiveForm(prev => ({
                      ...prev,
                      customWorkerMode: !prev.customWorkerMode,
                      employeeId: '',
                      employeeName: ''
                    }))}
                    className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    {giveForm.customWorkerMode ? 'Select CRM Employee' : 'Type Site Worker Name'}
                  </button>
                </div>

                {giveForm.customWorkerMode ? (
                  <>
                    <input
                      type="text"
                      list="known-workers-datalist"
                      required
                      value={giveForm.employeeName}
                      onChange={(e) => setGiveForm(prev => ({ ...prev, employeeName: e.target.value }))}
                      placeholder="Enter worker name..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <datalist id="known-workers-datalist">
                      {knownWorkerNames.map(n => <option key={n} value={n} />)}
                    </datalist>
                  </>
                ) : (
                  <select
                    required
                    value={giveForm.employeeId}
                    onChange={(e) => {
                      const u = usersList.find(item => item._id === e.target.value);
                      setGiveForm(prev => ({
                        ...prev,
                        employeeId: e.target.value,
                        employeeName: u?.name || ''
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Choose Employee --</option>
                    {usersList.map((u, idx) => (
                      <option key={u._id || `user-${idx}`} value={u._id}>
                        {u.name}{u.designation ? ` (${u.designation})` : ''}
                      </option>
                    ))}
                  </select>
                )}

                {(giveForm.employeeId || giveForm.employeeName.trim()) && (
                  <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded-lg">
                    <span>Current Pending Advance:</span>
                    <span className="font-bold text-amber-600">{formatINR(giveModalMatchedBalance)}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={giveForm.amount}
                    onChange={(e) => setGiveForm(prev => ({ ...prev, amount: e.target.value }))}
                    placeholder="e.g. 5000"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={giveForm.date}
                    onChange={(e) => setGiveForm(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Payment Mode
                  </label>
                  <select
                    value={giveForm.paymentMode}
                    onChange={(e) => setGiveForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={giveForm.referenceNo}
                    onChange={(e) => setGiveForm(prev => ({ ...prev, referenceNo: e.target.value }))}
                    placeholder="UPI / Voucher No."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={giveForm.notes}
                  onChange={(e) => setGiveForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Reason or remarks..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowGiveModal(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  Save Advance
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Direct Repayment Modal (Portal) */}
      {showRepayModal && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          style={{ zIndex: 999999 }}
          onClick={() => !submitting && setShowRepayModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-emerald-50 dark:bg-slate-900/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                  <ArrowDownLeft size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Record Direct Repayment</h2>
                  <p className="text-xs text-slate-500">Cash/UPI returned by employee restores P&amp;L</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRepayModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRepaySubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                  Employee With Pending Advance *
                </label>
                <select
                  required
                  value={repayForm.employeeKey}
                  onChange={(e) => {
                    const emp = employeeSummaries.find(item => item.employeeKey === e.target.value);
                    setRepayForm(prev => ({
                      ...prev,
                      employeeKey: e.target.value,
                      employeeId: emp?.employee || '',
                      employeeName: emp?.employeeName || '',
                      pendingBalance: emp?.pendingBalance || 0,
                      amount: emp?.pendingBalance ? String(emp.pendingBalance) : ''
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select Employee --</option>
                  {employeeSummaries.filter(e => e.pendingBalance > 0).map((emp, idx) => (
                    <option key={emp.employeeKey || `repay-emp-${idx}`} value={emp.employeeKey}>
                      {emp.employeeName} — Pending {formatINR(emp.pendingBalance)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Repaid Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={repayForm.pendingBalance || undefined}
                    step="0.01"
                    required
                    value={repayForm.amount}
                    onChange={(e) => setRepayForm(prev => ({ ...prev, amount: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={repayForm.date}
                    onChange={(e) => setRepayForm(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Mode
                  </label>
                  <select
                    value={repayForm.paymentMode}
                    onChange={(e) => setRepayForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={repayForm.referenceNo}
                    onChange={(e) => setRepayForm(prev => ({ ...prev, referenceNo: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  value={repayForm.notes}
                  onChange={(e) => setRepayForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Optional remark"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowRepayModal(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  Confirm Repayment
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Transaction Modal (Portal) */}
      {editTarget && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          style={{ zIndex: 999999 }}
          onClick={() => !submitting && setEditTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-600">
                  <Edit3 size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Edit {editTarget.type === 'DIRECT_REPAYMENT' ? 'Repayment' : 'Advance'} — {editTarget.employeeName}
                  </h2>
                  <p className="text-xs text-slate-500">Updates P&amp;L, Day Book, and advance balance</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={editForm.amount}
                    onChange={(e) => setEditForm(prev => ({ ...prev, amount: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={editForm.date}
                    onChange={(e) => setEditForm(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Payment Mode
                  </label>
                  <select
                    value={editForm.paymentMode}
                    onChange={(e) => setEditForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={editForm.referenceNo}
                    onChange={(e) => setEditForm(prev => ({ ...prev, referenceNo: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal (Portal) */}
      {deleteTarget && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          style={{ zIndex: 999999 }}
          onClick={() => !submitting && setDeleteTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-sm p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {deleteTarget.type === 'ADVANCE_RECOVERED' ? 'Linked Wage/Salary Recovery' : 'Delete Advance Transaction?'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {deleteTarget.type === 'ADVANCE_RECOVERED'
                ? (deleteTarget.fabricationJobId
                    ? `This ${formatINR(deleteTarget.amount)} deduction was created automatically from Daily Wage in ${deleteTarget.fabricationJobId}. Edit or delete that daily wage record inside Workspace instead.`
                    : `This ${formatINR(deleteTarget.amount)} deduction is tied to a Salary Payslip. Edit or delete that payslip instead.`)
                : `Are you sure you want to delete this ${formatINR(deleteTarget.amount)} entry for ${deleteTarget.employeeName}? Linked P&L and Day Book records will be reversed cleanly.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                {deleteTarget.type === 'ADVANCE_RECOVERED' ? 'Close' : 'Cancel'}
              </button>
              {deleteTarget.type !== 'ADVANCE_RECOVERED' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteConfirm}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default EmployeeAdvancesPage;
