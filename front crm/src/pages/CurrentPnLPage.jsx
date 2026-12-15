import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Loader2,
  Download,
  Printer,
  FileText,
  Wallet,
  AlertCircle
} from 'lucide-react';
import { getCurrentPnLSummary } from '../services/accountsService';
import { useToast } from '../components/ToastProvider';
import ExcelExportButton from '../components/ExcelExportButton';
import { exportTablePdf, printElementInIframe } from '../utils/reportExport';

const formatCurrency = (val, decimals = 2) => {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const hasFraction = decimals > 0 && Math.abs(abs - Math.round(abs)) > 0.004;
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? decimals : 0,
    maximumFractionDigits: hasFraction ? decimals : 0
  });
  return `${num < 0 ? '-' : ''}₹${formatted}`;
};

const formatSigned = (val, decimals = 2) => {
  const num = Number(val || 0);
  const prefix = num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const hasFraction = decimals > 0 && Math.abs(abs - Math.round(abs)) > 0.004;
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? decimals : 0,
    maximumFractionDigits: hasFraction ? decimals : 0
  });
  return `${prefix}₹${formatted}`;
};

const CurrentPnLPage = () => {
  const { showToast } = useToast();
  const printableRef = useRef(null);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getCurrentPnLSummary();
      if (res && res.success) {
        setReport(res);
      } else {
        showToast(res?.message || 'Failed to load Current P&L data', 'error');
      }
    } catch (err) {
      console.error('Failed to load Current P&L:', err);
      showToast(err.response?.data?.message || err.message || 'Error fetching Current P&L', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const s = useMemo(() => report?.summary || {}, [report]);

  const statementRows = useMemo(() => {
    if (!report) return [];
    return [
      {
        section: 'Revenue',
        label: 'Fabrication Client Sales',
        billed: s.billedClientSales || 0,
        cash: s.cashCollectedPrimary || 0
      },
      {
        section: 'Revenue',
        label: 'Additional Income',
        billed: s.additionalIncomeTotal || 0,
        cash: s.additionalIncomeTotal || 0
      },
      {
        section: 'Revenue',
        label: 'Total Revenue',
        billed: s.totalBilledRevenue || 0,
        cash: s.totalCashCollected || 0,
        isSubtotal: true
      },
      {
        section: 'Costs',
        label: 'Material Purchases & Advances',
        billed: s.netPurchases || 0,
        cash: s.netPurchases || 0
      },
      {
        section: 'Costs',
        label: 'Daily Wages & Salaries',
        billed: s.netSalaries || 0,
        cash: s.netSalaries || 0
      },
      {
        section: 'Costs',
        label: 'Site Direct Expenses',
        billed: s.siteExpensesTotal || 0,
        cash: s.siteExpensesTotal || 0
      },
      {
        section: 'Costs',
        label: 'General Overheads',
        billed: s.generalOverheadsTotal || 0,
        cash: s.generalOverheadsTotal || 0
      },
      {
        section: 'Costs',
        label: 'Total Operating Expenses',
        billed: s.totalOperatingExpenses || 0,
        cash: s.totalOperatingExpenses || 0,
        isSubtotal: true,
        isExpenseTotal: true
      },
      {
        section: 'Profit',
        label: 'Net Profit / (Loss)',
        billed: s.netProfitBilled || 0,
        cash: s.cashOperatingProfit || 0,
        isHighlight: true,
        positiveColor: true
      },
      {
        section: 'Drawings',
        label: 'Less: Owner Drawings',
        billed: s.ownerDrawingsTotal || 0,
        cash: s.ownerDrawingsTotal || 0
      },
      {
        section: 'Final',
        label: 'Net Retained Position',
        billed: s.netRetainedBilled || 0,
        cash: s.netRetainedCash || 0,
        isGrandTotal: true
      }
    ];
  }, [report, s]);

  const excelData = useMemo(() => {
    return statementRows.map((row, idx) => ({
      index: idx + 1,
      section: row.section,
      lineItem: row.label,
      billedBasis: row.billed,
      cashBasis: row.cash
    }));
  }, [statementRows]);

  const excelColumns = useMemo(() => [
    { header: '#', key: 'index', width: 6 },
    { header: 'Section', key: 'section', width: 14 },
    { header: 'Line Item', key: 'lineItem', width: 34 },
    { header: 'Billed Basis (₹)', key: 'billedBasis', width: 18 },
    { header: 'Cash Basis (₹)', key: 'cashBasis', width: 18 }
  ], []);

  const handleExportPdf = () => {
    if (!report) return;
    exportTablePdf({
      title: 'Current Profit & Loss',
      subtitle: `Consolidated Summary as of ${new Date(report.asOf || Date.now()).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`,
      summaryItems: [
        { label: 'Total Revenue (Billed)', value: formatCurrency(s.totalBilledRevenue) },
        { label: 'Cash Collected', value: formatCurrency(s.totalCashCollected, 0) },
        { label: 'Total Expenses', value: formatCurrency(s.totalOperatingExpenses, 0) },
        { label: 'Net Profit (Billed)', value: formatSigned(s.netProfitBilled) },
        { label: 'Cash Operating Profit', value: formatSigned(s.cashOperatingProfit, 0) },
        { label: 'Cash + Bank Balance', value: formatCurrency(s.totalLiquid, 0) }
      ],
      columns: ['Particulars', 'Billed Basis', 'Cash Basis'],
      rows: statementRows.slice(0, -1).map(r => [
        r.label,
        r.positiveColor ? formatSigned(r.billed) : formatCurrency(r.billed),
        r.positiveColor ? formatSigned(r.cash, 0) : formatCurrency(r.cash, 0)
      ]),
      totalRow: [
        'Net Retained Position (After Drawings)',
        formatSigned(s.netRetainedBilled),
        formatSigned(s.netRetainedCash, 0)
      ],
      filename: `Current_PnL_${new Date().toISOString().split('T')[0]}.pdf`,
      accentColor: [15, 23, 42],
      rightAlignCols: [1, 2]
    });
  };

  const handlePrint = () => {
    if (!printableRef.current) return;
    printElementInIframe(printableRef.current, {
      title: 'Current Profit & Loss',
      margin: '10mm',
      fitOnePage: true,
      minFitZoom: 0.75
    });
  };

  const isProfit = (s.netProfitBilled || 0) >= 0;

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-12">
      {/* Compact Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <TrendingUp size={18} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Current PnL
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Live consolidated summary
              {report?.asOf ? ` • Updated ${new Date(report.asOf).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {report && (
            <>
              <button
                onClick={handleExportPdf}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <Download size={13} />
                PDF
              </button>
              <button
                onClick={handlePrint}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <Printer size={13} />
                Print
              </button>
              <ExcelExportButton
                data={excelData}
                columns={excelColumns}
                filename={`Current_PnL_${new Date().toISOString().split('T')[0]}`}
                buttonText="Excel"
                className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
              />
            </>
          )}
          <button
            onClick={fetchData}
            disabled={loading}
            className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-20 flex flex-col items-center justify-center gap-2.5">
          <Loader2 size={28} className="animate-spin text-indigo-600" />
          <p className="text-xs text-slate-500 font-medium">Loading Current P&amp;L...</p>
        </div>
      ) : !report ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-16 flex flex-col items-center justify-center gap-2 text-center px-4">
          <AlertCircle size={28} className="text-rose-400" />
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Unable to load Current P&amp;L</h3>
          <button
            onClick={fetchData}
            className="mt-1 px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div ref={printableRef} className="space-y-4">
          {/* Minimal 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Revenue
                </span>
                <FileText size={15} className="text-blue-600" />
              </div>
              <div className="text-xl font-black font-mono text-slate-900 dark:text-white mt-1.5">
                {formatCurrency(s.totalBilledRevenue, 0)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Collected: {formatCurrency(s.totalCashCollected, 0)}
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Expenses
                </span>
                <TrendingDown size={15} className="text-rose-600" />
              </div>
              <div className="text-xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1.5">
                {formatCurrency(s.totalOperatingExpenses, 0)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Direct: {formatCurrency(s.totalSiteDirectCosts, 0)} • Gen: {formatCurrency(s.generalOverheadsTotal, 0)}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border shadow-xs ${
              isProfit
                ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/60'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Net {isProfit ? 'Profit' : 'Loss'}
                </span>
                <TrendingUp size={15} className={isProfit ? 'text-emerald-600' : 'text-rose-600'} />
              </div>
              <div className={`text-xl font-black font-mono mt-1.5 ${
                isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}>
                {formatSigned(s.netProfitBilled, 0)}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                Cash Basis: {formatSigned(s.cashOperatingProfit, 0)}
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-800 text-white shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Cash &amp; Bank
                </span>
                <Wallet size={15} className="text-emerald-400" />
              </div>
              <div className={`text-xl font-black font-mono mt-1.5 ${
                (s.totalLiquid || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}>
                {formatCurrency(s.totalLiquid, 0)}
              </div>
              <p className="text-[11px] text-slate-300 mt-1">
                Cash {formatCurrency(s.cashInHand, 0)} • Bank {formatCurrency(s.bankBalance, 0)}
              </p>
            </div>
          </div>

          {/* Minimal P&L Statement Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Profit &amp; Loss Summary
              </h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                isProfit
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
              }`}>
                {isProfit ? 'Profit' : 'Loss'} ({s.netMarginPct || 0}%)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-5">Particulars</th>
                    <th className="py-2.5 px-5 text-right w-40">Billed Basis</th>
                    <th className="py-2.5 px-5 text-right w-40">Cash Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {statementRows.map((row) => {
                    const rowClass = row.isGrandTotal
                      ? 'bg-slate-900 text-white dark:bg-slate-800 font-bold'
                      : row.isHighlight
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20 font-bold'
                        : row.isSubtotal
                          ? 'bg-slate-50 dark:bg-slate-800/40 font-bold'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30';

                    const getValueColor = (val) => {
                      if (row.isGrandTotal) return Number(val) >= 0 ? 'text-emerald-400' : 'text-rose-400';
                      if (row.isExpenseTotal) return 'text-rose-600 dark:text-rose-400';
                      if (row.positiveColor) return Number(val) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400';
                      return 'text-slate-800 dark:text-slate-200';
                    };

                    return (
                      <tr key={row.label} className={rowClass}>
                        <td className="py-2.5 px-5 font-medium">{row.label}</td>
                        <td className={`py-2.5 px-5 text-right font-mono font-bold whitespace-nowrap ${getValueColor(row.billed)}`}>
                          {row.positiveColor || row.isGrandTotal ? formatSigned(row.billed, 0) : formatCurrency(row.billed, 0)}
                        </td>
                        <td className={`py-2.5 px-5 text-right font-mono font-bold whitespace-nowrap ${getValueColor(row.cash)}`}>
                          {row.positiveColor || row.isGrandTotal ? formatSigned(row.cash, 0) : formatCurrency(row.cash, 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Subtle Pending Balances Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Pending Receivables: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(s.pendingReceivables, 0)}</strong>
            </span>
            <span>
              Supplier Payables: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(s.pendingSupplierPayables, 0)}</strong>
              {' · '}
              Wage Payables: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(s.pendingWagePayables || 0, 0)}</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default CurrentPnLPage;
