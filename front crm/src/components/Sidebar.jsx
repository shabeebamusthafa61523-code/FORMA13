import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard,
  Coins,
  HandCoins,
  Users, 
  UserCheck,
  Building2,
  Truck,
  Hammer, 
  ReceiptText,
  Wallet, 
  ShieldCheck,
  TrendingUp,
  BarChart3,
  X,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon
} from 'lucide-react';
import { InstallAppSidebarItem } from './PwaInstallPrompt';

const accountsSubItems = [
  { label: 'Capital', path: '/accounts/capital' },
  { label: 'Sales', path: '/accounts/sales' },
  { label: 'Income', path: '/accounts/income' },
  { label: 'Purchase', path: '/accounts/purchase' },
  { label: 'Expense Categories', path: '/accounts/categories' },
  { label: 'Expense', path: '/accounts/expenses' },
  { label: 'Wage', path: '/accounts/salary' },
  { label: 'Ledger', path: '/accounts/ledger' },
  { label: 'Day Book', path: '/accounts/cash-book' },
  { label: 'Profit and Loss', path: '/accounts/reports' },
  { label: 'Share', path: '/accounts/share' }
];

const Sidebar = ({ isCollapsed, setIsCollapsed, isMobileOpen, setIsMobileOpen }) => {
  const location = useLocation();
  const activePath = location.pathname;

  const isAccountsActive = activePath.startsWith('/accounts');
  const [isAccountsOpen, setIsAccountsOpen] = useState(isAccountsActive);

  const [isDark, setIsDark] = useState(() => {
    return localStorage.getItem('theme') === 'dark' || 
      (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    if (isAccountsActive) {
      setIsAccountsOpen(true);
    }
  }, [isAccountsActive]);

  // Current logged in user permission check
  const currentUser = useMemo(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  }, []);

  const isSuper = useMemo(() => {
    if (!currentUser) return false;
    const role = String(currentUser.role_id || currentUser.roleId || currentUser.role?.name || currentUser.role || '').toLowerCase().trim();
    return Boolean(
      currentUser.isSuperAdmin === true ||
      role === 'superadmin' ||
      role === '0' ||
      currentUser.isSuper === true
    );
  }, [currentUser]);

  const userPermissions = useMemo(() => {
    if (!currentUser) return [];
    const perms = currentUser.permissions || currentUser.allowedRoutes || [];
    return Array.isArray(perms) ? perms.map(p => String(p).toLowerCase().trim()) : [];
  }, [currentUser]);

  const hasPerm = useCallback((label, path) => {
    if (isSuper) return true;
    if (!currentUser) return false;

    // If user has no custom permissions array configured yet:
    // Regular user default allows Dashboard
    if (!userPermissions || userPermissions.length === 0) {
      return path === '/dashboard' || String(label).toLowerCase() === 'dashboard';
    }

    const cleanLabel = String(label).toLowerCase().trim();
    const cleanPath = String(path).toLowerCase().trim();

    return userPermissions.some(p => 
      p === cleanLabel || 
      p === cleanPath || 
      cleanPath.includes(p) ||
      cleanLabel.includes(p)
    );
  }, [isSuper, currentUser, userPermissions]);

  const visibleAccountsSubItems = useMemo(() => {
    return accountsSubItems.filter(sub => hasPerm(sub.label, sub.path));
  }, [hasPerm]);

  const showDashboard = hasPerm('Dashboard', '/dashboard') || hasPerm('Admin Dashboard', '/dashboard');
  const showEmployees = hasPerm('Employees', '/users') || hasPerm('Users', '/users');
  const showEmployeeAdvances = isSuper || hasPerm('Employee Advances', '/employee-advances') || hasPerm('Advances', '/employee-advances') || showEmployees || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showClients = hasPerm('Clients', '/clients');
  const showSuppliers = isSuper || hasPerm('Suppliers', '/suppliers') || hasPerm('Vendors', '/suppliers') || hasPerm('Clients', '/clients') || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showClientLeads = isSuper || hasPerm('Client Leads', '/client-leads') || hasPerm('Leads', '/client-leads') || hasPerm('Clients', '/clients');
  const showFabrication = isSuper || hasPerm('Workspace', '/fabrication') || hasPerm('Fabrication', '/fabrication') || hasPerm('Fabrication Works', '/fabrication') || !userPermissions || userPermissions.length === 0;
  const showGeneralExpense = isSuper || hasPerm('General expense', '/general-expenses') || hasPerm('General Expense', '/general-expenses') || hasPerm('Expense', '/accounts/expenses') || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showAdditionalIncome = isSuper || hasPerm('Additional Income', '/additional-income') || hasPerm('Income', '/additional-income') || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showAccounts = isSuper || visibleAccountsSubItems.length > 0 || hasPerm('Accounts', '/accounts');
  const showMonthlyPnL = isSuper || hasPerm('Monthly P&L', '/monthly-pnl') || hasPerm('Monthly Profit & Loss', '/monthly-pnl') || hasPerm('Profit and Loss', '/accounts/reports') || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showCurrentPnL = isSuper || hasPerm('Current PnL', '/current-pnl') || hasPerm('Current P&L', '/current-pnl') || hasPerm('Monthly P&L', '/monthly-pnl') || hasPerm('Profit and Loss', '/accounts/reports') || hasPerm('Accounts', '/accounts') || !userPermissions || userPermissions.length === 0;
  const showShare = isSuper || hasPerm('Share', '/accounts/share') || hasPerm('Share', '/share') || hasPerm('Partner Share', '/accounts/share');
  const showPermissions = isSuper || hasPerm('Sidebar Permissions', '/sidebar-permissions');

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('user_id');
    window.location.href = '/login';
  };

  const toggleCollapse = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    try {
      localStorage.setItem('sidebarCollapsed', JSON.stringify(nextState));
    } catch (e) {}
  };

  return (
    <>
      {/* 1. Desktop Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 hidden lg:flex print:hidden flex-col bg-white border-r border-slate-200 transition-all duration-200 ${
          isCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        {/* Logo header with arrow toggle */}
        <div className={`h-20 flex items-center shrink-0 border-b border-slate-200 dark:border-slate-800 transition-all relative ${
          isCollapsed ? 'justify-center px-1' : 'justify-between px-4'
        }`}>
          {!isCollapsed ? (
            <>
              <div className="flex items-center flex-1 min-w-0 pr-2">
                <img 
                  src="/sidebar_logo.png" 
                  alt="FORMA13 Logo" 
                  className="h-14 w-auto max-w-[195px] object-contain transition-all" 
                />
              </div>
              <button
                onClick={toggleCollapse}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer shrink-0"
                title="Collapse sidebar"
              >
                <ChevronLeft size={20} />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={toggleCollapse}
                className="group flex items-center justify-center p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                title="Open sidebar"
              >
                <img 
                  src="/sidebar_collapsed_logo.png" 
                  alt="FORMA13 Monogram" 
                  className="h-14 w-auto max-w-[48px] object-contain transition-transform group-hover:scale-105 drop-shadow-xs" 
                />
              </button>

              {/* Open Sidebar Arrow Button */}
              <button
                onClick={toggleCollapse}
                className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white dark:bg-[#131e06] border border-slate-300 dark:border-[#c5a878]/40 text-slate-700 dark:text-[#c5a878] shadow-md flex items-center justify-center hover:bg-slate-50 dark:hover:bg-[#1b3d27] hover:scale-110 active:scale-95 transition-all cursor-pointer z-50"
                title="Open sidebar"
                aria-label="Open sidebar"
              >
                <ChevronRight size={16} className="stroke-[2.5]" />
              </button>
            </>
          )}
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {/* Dashboard */}
          {showDashboard && (
            <Link
              to="/dashboard"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/dashboard'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Dashboard' : undefined}
            >
              <LayoutDashboard size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Dashboard</span>}
            </Link>
          )}

          {/* Employees */}
          {showEmployees && (
            <Link
              to="/users"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/users'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Employees' : undefined}
            >
              <Users size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Employees</span>}
            </Link>
          )}

          {/* Employee Advances */}
          {showEmployeeAdvances && (
            <Link
              to="/employee-advances"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/employee-advances'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Employee Advances' : undefined}
            >
              <HandCoins size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Employee Advances</span>}
            </Link>
          )}

          {/* Client Leads */}
          {showClientLeads && (
            <Link
              to="/client-leads"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/client-leads'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Client Leads' : undefined}
            >
              <UserCheck size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Client Leads</span>}
            </Link>
          )}

          {/* Clients */}
          {showClients && (
            <Link
              to="/clients"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/clients'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Clients' : undefined}
            >
              <Building2 size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Clients</span>}
            </Link>
          )}

          {/* Suppliers */}
          {showSuppliers && (
            <Link
              to="/suppliers"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/suppliers'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Suppliers' : undefined}
            >
              <Truck size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Suppliers</span>}
            </Link>
          )}

          {/* Fabrication */}
          {showFabrication && (
            <Link
              to="/fabrication"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath.startsWith('/fabrication')
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Workspace' : undefined}
            >
              <Hammer size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Workspace</span>}
            </Link>
          )}

          {/* General expense */}
          {showGeneralExpense && (
            <Link
              to="/general-expenses"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath.startsWith('/general-expense')
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'General expense' : undefined}
            >
              <ReceiptText size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">General expense</span>}
            </Link>
          )}

          {/* Accounts Dropdown Item */}
          {showAccounts && (
            <div>
              <button
                onClick={() => setIsAccountsOpen(!isAccountsOpen)}
                className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl text-base font-semibold transition-all cursor-pointer ${
                  isAccountsActive
                    ? 'bg-indigo-50 text-indigo-600'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
                title={isCollapsed ? 'Accounts' : undefined}
              >
                <div className="flex items-center gap-3.5">
                  <Wallet size={20} className="shrink-0" />
                  {!isCollapsed && <span className="truncate">Accounts</span>}
                </div>
                {!isCollapsed && (
                  <ChevronDown
                    size={18}
                    className={`transition-transform duration-200 ${isAccountsOpen ? 'rotate-180' : ''}`}
                  />
                )}
              </button>

              {/* Sub-items */}
              {isAccountsOpen && !isCollapsed && visibleAccountsSubItems.length > 0 && (
                <div className="mt-1.5 ml-4 pl-3 border-l-2 border-slate-200 space-y-1">
                  {visibleAccountsSubItems.map((sub) => {
                    const isSubActive = activePath === sub.path;
                    return (
                      <Link
                        key={sub.path}
                        to={sub.path}
                        className={`block px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          isSubActive
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {sub.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Additional Income (Direct Top-Level Menu Item) */}
          {showAdditionalIncome && (
            <Link
              to="/additional-income"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/additional-income'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Additional Income' : undefined}
            >
              <Coins size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Additional Income</span>}
            </Link>
          )}

          {/* Current Profit & Loss (Live Consolidated P&L) */}
          {showCurrentPnL && (
            <Link
              to="/current-pnl"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/current-pnl'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Current PnL' : undefined}
            >
              <BarChart3 size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Current PnL</span>}
            </Link>
          )}

          {/* Monthly Profit & Loss (Pure P&L) */}
          {showMonthlyPnL && (
            <Link
              to="/monthly-pnl"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/monthly-pnl'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Monthly P&L' : undefined}
            >
              <TrendingUp size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Monthly P&L</span>}
            </Link>
          )}

          {/* Share (Partner Profit & Equity Share) */}
          {showShare && (
            <Link
              to="/accounts/share"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/accounts/share' || activePath === '/share'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Share' : undefined}
            >
              <Users size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Share</span>}
            </Link>
          )}

          {/* Sidebar Permissions */}
          {showPermissions && (
            <Link
              to="/sidebar-permissions"
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/sidebar-permissions'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
              title={isCollapsed ? 'Sidebar Permissions' : undefined}
            >
              <ShieldCheck size={20} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Sidebar Permissions</span>}
            </Link>
          )}
        </div>

        {/* Footer theme & logout */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-1">
          <button
            onClick={() => setIsDark(!isDark)}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
            title={isDark ? "Switch to Light Mode" : "Switch to Night Mode"}
          >
            {isDark ? (
              <>
                <Sun size={20} className="shrink-0 text-amber-400" />
                {!isCollapsed && <span>Light Mode</span>}
              </>
            ) : (
              <>
                <Moon size={20} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                {!isCollapsed && <span>Night Mode</span>}
              </>
            )}
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all cursor-pointer"
          >
            <LogOut size={20} className="shrink-0" />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* 2. Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden"
        />
      )}

      {/* 3. Mobile Sidebar Drawer */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 bg-white border-r border-slate-200 flex print:hidden flex-col transition-transform duration-200 lg:hidden ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-20 flex items-center justify-between px-5 border-b border-slate-200 shrink-0">
          <div className="flex items-center">
            <img src="/sidebar_logo.png" alt="FORMA13 Logo" className="h-14 w-auto max-w-[210px] object-contain transition-all" />
          </div>
          <button
            onClick={() => setIsMobileOpen(false)}
            className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {/* Dashboard */}
          {showDashboard && (
            <Link
              to="/dashboard"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/dashboard'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LayoutDashboard size={20} className="shrink-0" />
              <span>Dashboard</span>
            </Link>
          )}

          {/* Employees */}
          {showEmployees && (
            <Link
              to="/users"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/users'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users size={20} className="shrink-0" />
              <span>Employees</span>
            </Link>
          )}

          {/* Employee Advances */}
          {showEmployeeAdvances && (
            <Link
              to="/employee-advances"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/employee-advances'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <HandCoins size={20} className="shrink-0" />
              <span>Employee Advances</span>
            </Link>
          )}

          {/* Client Leads */}
          {showClientLeads && (
            <Link
              to="/client-leads"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/client-leads'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <UserCheck size={20} className="shrink-0" />
              <span>Client Leads</span>
            </Link>
          )}

          {/* Clients */}
          {showClients && (
            <Link
              to="/clients"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/clients'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Building2 size={20} className="shrink-0" />
              <span>Clients</span>
            </Link>
          )}

          {/* Suppliers */}
          {showSuppliers && (
            <Link
              to="/suppliers"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/suppliers'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Truck size={20} className="shrink-0" />
              <span>Suppliers</span>
            </Link>
          )}

          {/* Fabrication */}
          {showFabrication && (
            <Link
              to="/fabrication"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath.startsWith('/fabrication')
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Hammer size={20} className="shrink-0" />
              <span>Workspace</span>
            </Link>
          )}

          {/* General expense */}
          {showGeneralExpense && (
            <Link
              to="/general-expenses"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath.startsWith('/general-expense')
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ReceiptText size={20} className="shrink-0" />
              <span>General expense</span>
            </Link>
          )}

          {/* Accounts Dropdown Item */}
          {showAccounts && (
            <div>
              <button
                onClick={() => setIsAccountsOpen(!isAccountsOpen)}
                className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                  isAccountsActive
                    ? 'bg-indigo-50 text-indigo-600'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <Wallet size={20} className="shrink-0" />
                  <span>Accounts</span>
                </div>
                <ChevronDown
                  size={18}
                  className={`transition-transform duration-200 ${isAccountsOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {/* Sub-items */}
              {isAccountsOpen && visibleAccountsSubItems.length > 0 && (
                <div className="mt-1.5 ml-4 pl-3 border-l-2 border-slate-200 space-y-1">
                  {visibleAccountsSubItems.map((sub) => {
                    const isSubActive = activePath === sub.path;
                    return (
                      <Link
                        key={sub.path}
                        to={sub.path}
                        onClick={() => setIsMobileOpen(false)}
                        className={`block px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          isSubActive
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {sub.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Additional Income (Direct Top-Level Menu Item - Mobile) */}
          {showAdditionalIncome && (
            <Link
              to="/additional-income"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/additional-income'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Coins size={20} className="shrink-0" />
              <span>Additional Income</span>
            </Link>
          )}

          {/* Current Profit & Loss (Mobile) */}
          {showCurrentPnL && (
            <Link
              to="/current-pnl"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/current-pnl'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BarChart3 size={20} className="shrink-0" />
              <span>Current PnL</span>
            </Link>
          )}

          {/* Monthly Profit & Loss (Mobile) */}
          {showMonthlyPnL && (
            <Link
              to="/monthly-pnl"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/monthly-pnl'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <TrendingUp size={20} className="shrink-0" />
              <span>Monthly P&L</span>
            </Link>
          )}

          {/* Share (Mobile) */}
          {showShare && (
            <Link
              to="/accounts/share"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/accounts/share' || activePath === '/share'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users size={20} className="shrink-0" />
              <span>Share</span>
            </Link>
          )}

          {/* Sidebar Permissions */}
          {showPermissions && (
            <Link
              to="/sidebar-permissions"
              onClick={() => setIsMobileOpen(false)}
              className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl text-base font-semibold transition-all ${
                activePath === '/sidebar-permissions'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck size={20} className="shrink-0" />
              <span>Sidebar Permissions</span>
            </Link>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
          <InstallAppSidebarItem onActionDone={() => setIsMobileOpen(false)} />

          <button
            onClick={() => setIsDark(!isDark)}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun size={20} className="shrink-0 text-amber-400" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon size={20} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>Night Mode</span>
              </>
            )}
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all cursor-pointer"
          >
            <LogOut size={20} className="shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;