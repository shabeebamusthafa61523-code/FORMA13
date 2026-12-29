import React, { Suspense } from 'react';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import { useLocation } from 'react-router-dom';
import { useUser } from '../contexts/UserContext';
import { PwaInstallPrompt } from '../components/PwaInstallPrompt';

const MainLayout = ({ children }) => {
  const location = useLocation();
  const { refetchUser } = useUser();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => {
    try {
      const saved = localStorage.getItem('sidebarCollapsed');
      return saved !== null ? JSON.parse(saved) : false;
    } catch (e) {
      return false;
    }
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);

  // --- Inactivity session timeout tracker (30 minutes) ---
  React.useEffect(() => {
    let timeoutId;
    const timeoutDuration = 30 * 60 * 1000;

    const handleLogout = () => {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('user_id');
      window.location.href = '/login?timeout=true';
    };

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(handleLogout, timeoutDuration);
    };

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];
    events.forEach(event => {
      window.addEventListener(event, resetTimer);
    });

    resetTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach(event => {
        window.removeEventListener(event, resetTimer);
      });
    };
  }, []);

  React.useEffect(() => {
    if (refetchUser) refetchUser();
  }, [location.pathname, refetchUser]);

  return (
    <div className="min-h-screen print:min-h-0 bg-[#f8f7f4] dark:bg-[#0c1810] print:bg-white text-[#142217] dark:text-[#f3efe6] selection:bg-lime-200 selection:text-indigo-950 transition-colors duration-200">
      <Sidebar 
        isCollapsed={sidebarCollapsed} 
        setIsCollapsed={setSidebarCollapsed} 
        isMobileOpen={mobileSidebarOpen} 
        setIsMobileOpen={setMobileSidebarOpen} 
      />

      <Navbar 
        isSidebarCollapsed={sidebarCollapsed} 
        toggleMobileSidebar={() => setMobileSidebarOpen(prev => !prev)} 
      />

      <main className={`pt-20 pb-8 px-3.5 sm:px-6 w-full max-w-full overflow-x-hidden min-h-screen print:min-h-0 print:pt-0 print:pb-0 print:px-0 print:pl-0 print:overflow-visible transition-all duration-200 ${sidebarCollapsed ? 'lg:pl-24' : 'lg:pl-70'}`}>
        <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center"><div className="w-8 h-8 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" /></div>}>
          {children}
        </Suspense>
      </main>

      <div className="print:hidden">
        <PwaInstallPrompt />
      </div>
    </div>
  );
};

export default MainLayout;
