import React, { useState, useEffect, useMemo } from 'react';
import { getCashBook, getExpenseCategories, getOpeningBalance, setOpeningBalance as saveOpeningBalanceApi } from '../../services/accountsService';
import { 
  BookOpen, 
  ArrowDownLeft,
  ArrowUpRight, 
  RefreshCw, 
  FileSpreadsheet, 
  FileText, 
  Wallet, 
  CreditCard, 
  Search, 
  Filter, 
  Loader2, 
  TrendingUp, 
  TrendingDown, 
  Coins, 
  ShoppingCart, 
  DollarSign, 
  X,
  Calendar,
  ArrowUpDown
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const CashBookTab = () => {
  const [cashBookData, setCashBookData] = useState([]);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState({ 
    incomeOpeningBalance: 0, 
    baseExpenseOpeningBalance: 0,
    categoryOpeningBalance: 0,
    expenseOpeningBalance: 0, 
    totalIncome: 0, 
    effectiveTotalIncome: 0, 
    totalGeneralExpense: 0, 
    totalPurchase: 0, 
    totalExpense: 0, 
    effectiveTotalOutflow: 0, 
    netBalance: 0, 
    closingBalance: 0, 
    totalEntries: 0 
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const getISTDateKey = (val = new Date()) => {
    try {
      const d = val instanceof Date ? val : new Date(val);
      if (isNaN(d.getTime())) return '';
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    } catch {
      return '';
    }
  };

  // Day Book Date Filtering
  const [selectedDate, setSelectedDate] = useState(() => getISTDateKey(new Date()));

  // Filters & Sorting
  const [entryTypeFilter, setEntryTypeFilter] = useState(''); // '' (All), 'INCOME', 'EXPENSE', 'PURCHASE'
  const [filterType, setFilterType] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterMode, setFilterMode] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('mode');
      return p || '';
    } catch (e) {
      return '';
    }
  });
  const [sortBy, setSortBy] = useState('date-desc');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchCashBook = async () => {
    setLoading(true);
    setError('');
    const effectiveStartDate = startDate || selectedDate;
    const effectiveEndDate = endDate || selectedDate;
    const matchesLocalFilters = (entry) => {
      if (effectiveStartDate || effectiveEndDate) {
        const dKey = getISTDateKey(entry.date);
        if (!dKey) return false;
        if (effectiveStartDate && dKey < effectiveStartDate) return false;
        if (effectiveEndDate && dKey > effectiveEndDate) return false;
      }
      if (filterMode === 'Cash' && !/^cash$/i.test(String(entry.paymentMode || '').trim())) return false;
      if (filterMode === 'UPI_BANK' && /^cash$/i.test(String(entry.paymentMode || '').trim())) return false;
      if (entryTypeFilter === 'INCOME' && entry.entryType !== 'INCOME') return false;
      if (entryTypeFilter === 'EXPENSE' && (entry.entryType !== 'EXPENSE' || entry.isPurchase)) return false;
      if (entryTypeFilter === 'PURCHASE' && !(entry.entryType === 'EXPENSE' && entry.isPurchase)) return false;
      return true;
    };

    try {
      const [cashRes, catRes] = await Promise.all([
        getCashBook({
          entryType: entryTypeFilter === 'PURCHASE' ? 'PURCHASE' : entryTypeFilter,
          type: filterType,
          category: filterCategory,
          paymentMode: filterMode,
          startDate: effectiveStartDate,
          endDate: effectiveEndDate
        }),
        getExpenseCategories()
      ]);

      let backendEntries = cashRes.success ? (cashRes.data || []) : [];

      // Merge only un-synced offline purchases (starting with 'pur_') if available
      try {
        const localPurchasesRaw = JSON.parse(localStorage.getItem('crm_purchase_records') || '[]');
        const offlinePurchases = localPurchasesRaw.filter(p => String(p._id || p.id || '').startsWith('pur_'));
        if (offlinePurchases.length > 0) {
          const formattedLocalPurchases = offlinePurchases.map(p => ({
            _id: p._id || p.id,
            entryType: 'EXPENSE',
            isPurchase: true,
            type: 'Purchase',
            categoryName: 'Inventory & Purchase',
            paidTo: p.paidTo || p.vendorName || 'N/A',
            paymentMode: p.paymentMode || p.paymentMethod || 'Cash',
            amount: p.amount || 0,
            date: p.date || p.purchaseDate || p.createdAt,
            referenceNo: p.billNo || p.referenceNo || 'PUR-LOCAL',
            description: p.description || p.itemName || p.remarks || ''
          })).filter(matchesLocalFilters);

          const existingIds = new Set(backendEntries.map(e => String(e._id)));
          formattedLocalPurchases.forEach(p => {
            if (!existingIds.has(String(p._id))) {
              backendEntries.push(p);
            }
          });
        }
      } catch (localErr) {
        console.warn('Error reading local purchase records:', localErr);
      }

      // Merge only un-synced offline capital records (starting with 'cap_') if available
      try {
        const localCapitalRaw = JSON.parse(localStorage.getItem('crm_capital_records') || '[]');
        const offlineCapital = localCapitalRaw.filter(c => String(c._id || c.id || '').startsWith('cap_'));
        if (offlineCapital.length > 0) {
          const formattedCapital = offlineCapital.map(c => ({
            _id: c._id || c.id,
            entryType: 'INCOME',
            isCapital: true,
            type: 'Capital Inflow',
            categoryName: 'Capital Contribution',
            paidTo: c.investorName || 'Investor / Contributor',
            paymentMode: c.paymentMethod || 'Bank Transfer',
            amount: Number(c.totalCapital || 0) || (Number(c.amount || 0) + Number(c.openingBalance || 0)),
            date: c.date || c.createdAt,
            referenceNo: c.voucherNo || c.referenceNo || 'CAP-LOCAL',
            description: `Capital Contribution: ${c.remarks || ''}`
          })).filter(matchesLocalFilters);

          const existingIds = new Set(backendEntries.map(e => String(e._id)));
          formattedCapital.forEach(c => {
            if (!existingIds.has(String(c._id))) {
              backendEntries.push(c);
            }
          });
        }
      } catch (capErr) {
        console.warn('Error reading local capital records:', capErr);
      }

      // Sort combined entries by date descending
      backendEntries.sort((a, b) => new Date(b.date) - new Date(a.date));

      setCashBookData(backendEntries);

      // Compute summary metrics
      const incOb = (cashRes.success && cashRes.summary && typeof cashRes.summary.incomeOpeningBalance === 'number')
        ? cashRes.summary.incomeOpeningBalance
        : (cashRes.success && cashRes.summary && typeof cashRes.summary.openingBalance === 'number' ? cashRes.summary.openingBalance : 0);

      const categoryObTotal = (catRes.success && Array.isArray(catRes.data))
        ? catRes.data.reduce((s, c) => s + (Number(c.openingBalance) || 0), 0)
        : (cashRes.summary?.categoryOpeningBalance || 0);

      const baseExpOb = (cashRes.success && cashRes.summary && typeof cashRes.summary.baseExpenseOpeningBalance === 'number')
        ? cashRes.summary.baseExpenseOpeningBalance
        : (cashRes.success && cashRes.summary && typeof cashRes.summary.expenseOpeningBalance === 'number'
            ? Math.max(0, cashRes.summary.expenseOpeningBalance - categoryObTotal)
            : 0);

      // The categories OB is added to the expense OB in cashbook
      const expOb = (cashRes.success && cashRes.summary && typeof cashRes.summary.expenseOpeningBalance === 'number')
        ? cashRes.summary.expenseOpeningBalance
        : (baseExpOb + categoryObTotal);

      const isCreditEntry = (e) => e.paymentMode === 'Credit/Pay Later' && e.status !== 'APPROVED';
      const totInc = backendEntries.filter(e => e.entryType === 'INCOME').reduce((s, i) => s + (i.amount || 0), 0);
      const totPurGross = backendEntries.filter(e => e.entryType === 'EXPENSE' && (e.isPurchase || (e.categoryName || '').toLowerCase().includes('purchase') || e.type === 'Purchase')).reduce((s, i) => s + (i.amount || 0), 0);
      const totPurCredit = backendEntries.filter(e => e.entryType === 'EXPENSE' && (e.isPurchase || (e.categoryName || '').toLowerCase().includes('purchase') || e.type === 'Purchase') && isCreditEntry(e)).reduce((s, i) => s + (i.amount || 0), 0);
      const totPur = (cashRes.success && cashRes.summary && typeof cashRes.summary.totalPurchase === 'number')
        ? cashRes.summary.totalPurchase
        : Math.max(0, totPurGross - totPurCredit);

      const totGenExp = (cashRes.success && cashRes.summary && typeof cashRes.summary.totalGeneralExpense === 'number')
        ? cashRes.summary.totalGeneralExpense
        : backendEntries.filter(e => e.entryType === 'EXPENSE' && !e.isPurchase && !(e.categoryName || '').toLowerCase().includes('purchase') && e.type !== 'Purchase' && !isCreditEntry(e)).reduce((s, i) => s + (i.amount || 0), 0);

      const totOutflow = (cashRes.success && cashRes.summary && typeof cashRes.summary.totalExpense === 'number')
        ? cashRes.summary.totalExpense
        : (totGenExp + totPur);
      
      const effInc = incOb + totInc;
      const effExp = expOb + totOutflow;
      const netBal = totInc - totOutflow;
      const closeBal = effInc - effExp;

      setSummary({
        incomeOpeningBalance: incOb,
        baseExpenseOpeningBalance: baseExpOb,
        categoryOpeningBalance: categoryObTotal,
        expenseOpeningBalance: expOb,
        totalIncome: totInc,
        effectiveTotalIncome: effInc,
        totalGeneralExpense: totGenExp,
        totalPurchase: totPur,
        totalExpense: totOutflow,
        effectiveTotalOutflow: effExp,
        netBalance: netBal,
        closingBalance: closeBal,
        totalEntries: backendEntries.length
      });

      if (catRes.success) {
        setCategories(catRes.data || []);
      }
    } catch (err) {
      console.error('Cash book error:', err);
      setError('Failed to load cash book entries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('mode');
      if (p && p !== filterMode) {
        setFilterMode(p);
      }
    } catch (e) {}
  }, [window.location.search]);

  useEffect(() => {
    fetchCashBook();
  }, [entryTypeFilter, filterType, filterCategory, filterMode, startDate, endDate, selectedDate]);

  // Client-side search & sorting logic
  const filteredAndSortedData = useMemo(() => {
    let data = [...cashBookData];

    if (selectedDate) {
      data = data.filter(item => {
        if (!item.date) return false;
        const dStr = getISTDateKey(item.date);
        return dStr === selectedDate;
      });
    }

    if (entryTypeFilter === 'PURCHASE') {
      data = data.filter(item => item.isPurchase || (item.categoryName || '').toLowerCase().includes('purchase') || item.type === 'Purchase');
    } else if (entryTypeFilter === 'INCOME') {
      data = data.filter(item => item.entryType === 'INCOME');
    } else if (entryTypeFilter === 'EXPENSE') {
      data = data.filter(item => item.entryType === 'EXPENSE' && !item.isPurchase && !(item.categoryName || '').toLowerCase().includes('purchase'));
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      data = data.filter(item => 
        (item.paidTo || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.type || '').toLowerCase().includes(q) ||
        (item.categoryName || '').toLowerCase().includes(q) ||
        (item.entryType || '').toLowerCase().includes(q)
      );
    }

    if (sortBy === 'date-desc') {
      data.sort((a, b) => new Date(b.date) - new Date(a.date));
    } else if (sortBy === 'date-asc') {
      data.sort((a, b) => new Date(a.date) - new Date(b.date));
    } else if (sortBy === 'amount-desc') {
      data.sort((a, b) => (b.amount || 0) - (a.amount || 0));
    } else if (sortBy === 'amount-asc') {
      data.sort((a, b) => (a.amount || 0) - (b.amount || 0));
    } else if (sortBy === 'income-first') {
      data.sort((a, b) => {
        if (a.entryType === b.entryType) return new Date(b.date) - new Date(a.date);
        return a.entryType === 'INCOME' ? -1 : 1;
      });
    } else if (sortBy === 'expense-first') {
      data.sort((a, b) => {
        if (a.entryType === b.entryType) return new Date(b.date) - new Date(a.date);
        return a.entryType === 'EXPENSE' ? -1 : 1;
      });
    }
    return data;
  }, [cashBookData, selectedDate, entryTypeFilter, searchTerm, sortBy]);

  // Export to Excel
  const handleExportExcel = () => {
    if (filteredAndSortedData.length === 0) {
      alert('No cash book records to export.');
      return;
    }

    const exportData = filteredAndSortedData.map((item, idx) => ({
      'S.No': idx + 1,
      'Date': new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      'Entry Type': item.entryType === 'INCOME' ? 'INCOME (INFLOW)' : (item.isPurchase ? 'PURCHASE (PROCUREMENT)' : 'EXPENSE (OUTFLOW)'),
      'Category / Dept': item.categoryName || 'General',
      'Party / Vendor / Source': item.paidTo || 'N/A',
      'Payment Mode': item.paymentMode || 'Cash',
      'Inflow Amount (INR)': item.entryType === 'INCOME' ? (item.amount || 0) : 0,
      'Outflow Amount (INR)': item.entryType === 'EXPENSE' ? (item.amount || 0) : 0,
      'Description / Notes': item.description || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Cash Book Income Expense Purchase');

    worksheet['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 24 },
      { wch: 22 },
      { wch: 28 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
      { wch: 35 }
    ];

    XLSX.writeFile(workbook, `Cash_Book_Ledger_Profit_Loss_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Export to PDF
  const handleExportPDF = () => {
    if (filteredAndSortedData.length === 0) {
      alert('No cash book records to export.');
      return;
    }

    const doc = new jsPDF('p', 'pt', 'a4');

    doc.setFontSize(15);
    doc.setTextColor(30, 41, 59);
    doc.text('CASH BOOK LEDGER & PROFIT AND LOSS STATEMENT', 40, 40);

    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 40, 55);
    doc.text(`Total Income: RS. ${(summary.totalIncome || 0).toLocaleString('en-IN')} | General Expense: RS. ${(summary.totalGeneralExpense || 0).toLocaleString('en-IN')} | Purchases: RS. ${(summary.totalPurchase || 0).toLocaleString('en-IN')} | Net Profit/Loss: RS. ${(summary.netBalance || 0).toLocaleString('en-IN')}`, 40, 68);

    const tableRows = filteredAndSortedData.map((item, idx) => [
      idx + 1,
      new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      item.entryType === 'INCOME' ? 'INCOME' : (item.isPurchase ? 'PURCHASE' : 'EXPENSE'),
      item.categoryName || 'General',
      item.paidTo || 'N/A',
      item.paymentMode || 'Cash',
      item.entryType === 'INCOME' ? `+ RS. ${(item.amount || 0).toLocaleString('en-IN')}` : '-',
      item.entryType === 'EXPENSE' ? `- RS. ${(item.amount || 0).toLocaleString('en-IN')}` : '-'
    ]);

    autoTable(doc, {
      startY: 85,
      head: [['#', 'Date', 'Type', 'Category / Dept', 'Party / Source', 'Mode', 'Inflow (₹)', 'Outflow (₹)']],
      body: tableRows,
      theme: 'grid',
      headStyles: {
        fillColor: [79, 70, 229],
        textColor: [255, 255, 255],
        fontSize: 9,
        fontStyle: 'bold'
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [51, 65, 85]
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252]
      },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 65 },
        2: { cellWidth: 60 },
        3: { cellWidth: 85 },
        4: { cellWidth: 120 },
        5: { cellWidth: 55 },
        6: { cellWidth: 65, halign: 'right' },
        7: { cellWidth: 65, halign: 'right' }
      }
    });

    doc.save(`Cash_Book_Profit_Loss_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  return (
    <div className="space-y-4">
      {/* Day Book Date Filter Bar at the Top */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 sm:p-3.5 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
        {/* Left: Day Book Date Selector */}
        <div className="flex items-center gap-3 flex-wrap w-full lg:w-auto">
          <div className="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/80 px-3 py-1.5 rounded-xl">
            <Calendar size={16} className="text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">Day Book Date:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            />
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-slate-200/60 dark:bg-slate-800 cursor-pointer"
                title="Show All Dates"
              >
                All Dates
              </button>
            )}
          </div>
        </div>

        {/* Right: Sorting Controls */}
        <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto justify-start lg:justify-end">
          {/* Sorting Dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ArrowUpDown size={13} className="text-indigo-600 dark:text-indigo-400" />
              <span>Sort:</span>
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 cursor-pointer"
            >
              <option value="date-desc">Newest First</option>
              <option value="date-asc">Oldest First</option>
              <option value="amount-desc">💰 Highest Amount First</option>
              <option value="amount-asc">💰 Lowest Amount First</option>
              <option value="income-first">🟢 Income (Inflow) First</option>
              <option value="expense-first">🔴 Expense (Outflow) First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sleek 5-Column Stats Strip with Income & Expense Opening Balances */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Income Opening Balance Stat Card */}
        <div className="bg-white dark:bg-slate-900 border border-emerald-500/20 dark:border-emerald-500/30 rounded-2xl p-3 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Income Opening</p>
            <h3 className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
              ₹{(summary.incomeOpeningBalance || 0).toLocaleString('en-IN')}
            </h3>
            <p className="text-[9px] text-slate-400">Brought Forward</p>
          </div>
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl shrink-0">
            <Coins size={16} />
          </div>
        </div>

        {/* Total Income Received (Including Opening Balance) Stat Card */}
        <div className="bg-white dark:bg-slate-900 border border-emerald-500/20 dark:border-emerald-500/30 rounded-2xl p-3 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Total Income Received</p>
            <h3 className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
              +₹{(summary.effectiveTotalIncome || ((summary.incomeOpeningBalance || 0) + (summary.totalIncome || 0))).toLocaleString('en-IN')}
            </h3>
            <p className="text-[9px] text-slate-400">Inc. OB ₹{(summary.incomeOpeningBalance || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl shrink-0">
            <ArrowDownLeft size={16} />
          </div>
        </div>

        {/* Expense Opening Balance Stat Card */}
        <div className="bg-white dark:bg-slate-900 border border-rose-500/20 dark:border-rose-500/30 rounded-2xl p-3 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Expense Opening</p>
            <h3 className="text-base font-black text-rose-600 dark:text-rose-400 mt-0.5 font-mono">
              ₹{(summary.expenseOpeningBalance || 0).toLocaleString('en-IN')}
            </h3>
            <p className="text-[9px] text-slate-400">
              {summary.categoryOpeningBalance > 0
                ? (summary.baseExpenseOpeningBalance > 0
                    ? `OB ₹${summary.baseExpenseOpeningBalance.toLocaleString('en-IN')} + Cat ₹${summary.categoryOpeningBalance.toLocaleString('en-IN')}`
                    : `Incl. Cat. OB ₹${summary.categoryOpeningBalance.toLocaleString('en-IN')}`)
                : 'Brought Forward'}
            </p>
          </div>
          <div className="p-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl shrink-0">
            <TrendingDown size={16} />
          </div>
        </div>

        {/* Total Expenses & Purchases (Including Opening Balance) Stat Card */}
        <div className="bg-white dark:bg-slate-900 border border-rose-500/20 dark:border-rose-500/30 rounded-2xl p-3 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Total Expenses & Purchases</p>
            <h3 className="text-base font-black text-rose-600 dark:text-rose-400 mt-0.5 font-mono">
              -₹{(summary.effectiveTotalOutflow || ((summary.expenseOpeningBalance || 0) + (summary.totalExpense || 0))).toLocaleString('en-IN')}
            </h3>
            <p className="text-[9px] text-slate-400">Inc. OB ₹{(summary.expenseOpeningBalance || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="p-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl shrink-0">
            <ArrowUpRight size={16} />
          </div>
        </div>

        {/* Closing Net Balance Stat Card */}
        <div className="bg-white dark:bg-slate-900 border border-indigo-500/20 dark:border-indigo-500/30 rounded-2xl p-3 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Closing Net Balance</p>
            <h3 className={`text-base font-black mt-0.5 font-mono ${
              (summary.closingBalance || 0) >= 0 
                ? 'text-indigo-600 dark:text-indigo-400' 
                : 'text-amber-600 dark:text-amber-400'
            }`}>
              ₹{(summary.closingBalance || 0).toLocaleString('en-IN')}
            </h3>
            <p className="text-[9px] text-slate-400">Net Total Balance</p>
          </div>
          <div className="p-2 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 rounded-xl shrink-0">
            <Wallet size={16} />
          </div>
        </div>
      </div>

      {/* Sleek Toolbar & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl p-3 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Left Title */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-600/10 dark:bg-indigo-400/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Cash Book Ledger (Inflows & Outflows)
            </h3>
          </div>
        </div>

        {/* Right Search, Filters & Export Actions */}
        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap justify-end">
          {/* Search Input */}
          <div className="relative w-full md:w-44">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search vendor, party..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
          </div>

          {/* Entry Type Filter (All / Income / Expense / Purchase) */}
          <select
            value={entryTypeFilter}
            onChange={(e) => setEntryTypeFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="">All Ledger Entries</option>
            <option value="INCOME">🟢 Income Only (Inflow)</option>
            <option value="EXPENSE">🔴 Expense Only (Outflow)</option>
            <option value="PURCHASE">🛒 Purchase Only (Procurement)</option>
          </select>

          {/* Payment Mode Filter */}
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="">All Payment Modes</option>
            <option value="Cash">Cash</option>
            <option value="UPI_BANK">UPI / Bank</option>
          </select>

          {/* Custom Date Pickers */}
          <div className="flex items-center gap-1">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setSelectedDate('');
                setStartDate(e.target.value);
              }}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2 py-1 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
              title="Custom Start Date"
            />
            <span className="text-slate-400 text-xs">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setSelectedDate('');
                setEndDate(e.target.value);
              }}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2 py-1 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
              title="Custom End Date"
            />
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchCashBook}
            className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            title="Refresh Ledger"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>

          {/* Export Excel Button */}
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition border border-emerald-200 dark:border-emerald-900 cursor-pointer"
          >
            <FileSpreadsheet size={13} />
            Excel
          </button>

          {/* Export PDF Button */}
          <button
            type="button"
            onClick={handleExportPDF}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition border border-indigo-200 dark:border-indigo-900 cursor-pointer"
          >
            <FileText size={13} />
            PDF
          </button>
        </div>
      </div>

      {/* Main Ledger Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-950/60 text-slate-400 text-[10px] font-bold uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Category / Dept</th>
                <th className="py-3 px-4">Party / Vendor / Source</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4 text-right">Inflow (₹)</th>
                <th className="py-3 px-4 text-right">Outflow (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50 text-slate-700 dark:text-slate-300 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Loader2 className="animate-spin text-indigo-600 mx-auto mb-2" size={24} />
                    Loading entries...
                  </td>
                </tr>
              ) : filteredAndSortedData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No entries found matching current filters.
                  </td>
                </tr>
              ) : (
                filteredAndSortedData.map((item) => {
                  const isIncome = item.entryType === 'INCOME';
                  const isPur = item.isPurchase || (item.categoryName || '').toLowerCase().includes('purchase') || item.type === 'Purchase';

                  return (
                    <tr key={`${item.entryType}-${item._id}`} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/30 transition">
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-500 dark:text-slate-400">
                        {new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold tracking-wider ${
                          isIncome 
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/80' 
                            : isPur
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/80'
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/80'
                        }`}>
                          {isIncome ? '🟢 INCOME' : isPur ? '🛒 PURCHASE' : '🔴 EXPENSE'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {item.categoryName || 'General'}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
                        {item.paidTo}
                        {item.description && (
                          <p className="text-[11px] font-normal text-slate-400 line-clamp-1">{item.description}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          String(item.paymentMode || '').toUpperCase() === 'CASH'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                        }`}>
                          {item.paymentMode || 'Cash'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {isIncome ? `+₹${(item.amount || 0).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {!isIncome ? `-₹${(item.amount || 0).toLocaleString('en-IN')}` : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default CashBookTab;
