import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import SplashScreen from './components/SplashScreen';

// Page Imports
import { UserProvider } from './contexts/UserContext'; 
const Dashboard = lazy(() => import('./pages/Dashboard'));
const LeadDashboard = lazy(() => import('./pages/LeadDashboard'));
const MarketingDashboard = lazy(() => import('./pages/Marketing Dashboard'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Todo = lazy(() => import('./pages/Todo'));
const Users = lazy(() => import('./pages/Users'));
const UserDetailPage = lazy(() => import('./pages/UserDetailPage'));
const Leads = lazy(() => import('./pages/Leads'));
const LeadsTelecaller = lazy(() => import('./pages/LeadsTelecaller'));
const LeadCounselor = lazy(() => import('./pages/LeadCounselor'));
const ClientLeads = lazy(() => import('./pages/ClientLeads'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));
const StudentAttendance = lazy(() => import('./pages/StudentAttendance'));
const CourseManagement = lazy(() => import('./pages/CourseManagement'));
const CourseDetails = lazy(() => import('./pages/CourseDetails'));
const BatchManagement = lazy(() => import('./pages/BatchManagement'));
const BatchDetails = lazy(() => import('./pages/BatchDetails'));
const EnrollmentTracking = lazy(() => import('./pages/EnrollmentTracking'));
const EnrollmentDetails = lazy(() => import('./pages/EnrollmentDetails'));
const StudentLmsPortal = lazy(() => import('./pages/StudentLmsPortal'));
const StudentCourseViewer = lazy(() => import('./pages/StudentCourseViewer'));
const DepartmentsPage = lazy(() => import('./modules/departments/DepartmentsPage'));
const DeveloperReportPage = lazy(() => import('./pages/DeveloperReportPage'));
const DeveloperDashboard = lazy(() => import('./pages/DeveloperDashboard'));
const HodRdReportPage = lazy(() => import('./pages/HodRdReportPage'));
const GraphicDesignerReportPage = lazy(() => import('./pages/GraphicDesignerReportPage'));
const GraphicDesignerDashboard = lazy(() => import('./pages/GraphicDesignerDashboard'));
const VideographerDashboard = lazy(() => import('./pages/VideographerDashboard'));
const AcademicCounselorReportPage = lazy(() => import('./pages/AcademicCounselorReportPage'));
const HrReportPage = lazy(() => import('./pages/HrReportPage'));
const HrDashboard = lazy(() => import('./pages/HrDashboard'));
const OpsReportPage = lazy(() => import('./pages/OpsReportPage'));
const AccountantReportPage = lazy(() => import('./pages/AccountantReportPage'));
const AccountantDashboard = lazy(() => import('./pages/AccountantDashboard'));
const MarketingReportPage = lazy(() => import('./pages/MarketingReportPage'));
const HodMarketingReportPage = lazy(() => import('./pages/HodMarketingReportPage'));
const VideographerReportPage = lazy(() => import('./pages/VideographerReportPage'));
const EmployeeReports = lazy(() => import('./pages/EmployeeReports'));
const CounselorDashboard = lazy(() => import('./pages/CounselorDashboard'));

const AiReport = lazy(() => import('./pages/AiReport'));
const CommonDashboard = lazy(() => import('./pages/CommonDashboard'));
const BasicReportPage = lazy(() => import('./pages/BasicReportPage'));
const NotificationPage = lazy(() => import('./pages/NotificationPage'));
const PerformanceDashboard = lazy(() => import('./pages/PerformanceDashboard'));
const UserPermissionsPage = lazy(() => import('./pages/UserPermissionsPage'));
const SidebarPermissionsPage = lazy(() => import('./pages/SidebarPermissionsPage'));
const MdDashboard = lazy(() => import('./pages/MdDashboard'));
const AccountsPage = lazy(() => import('./pages/AccountsPage'));
const AdditionalIncomePage = lazy(() => import('./pages/AdditionalIncomePage'));
const GeneralExpensePage = lazy(() => import('./pages/GeneralExpensePage'));
const EmployeeAdvancesPage = lazy(() => import('./pages/EmployeeAdvancesPage'));
const LeavesPage = lazy(() => import('./pages/LeavesPage'));
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage'));
const PayslipsPage = lazy(() => import('./pages/PayslipsPage'));
const PersonalPayslipPage = lazy(() => import('./pages/PersonalPayslipPage'));
const RecruitmentPage = lazy(() => import('./pages/RecruitmentPage'));
const CalendarWorkPage = lazy(() => import('./pages/CalendarWorkPage'));
const DailyOperationsPage = lazy(() => import('./pages/DailyOperationsPage'));

// Client & Project Management Module Pages
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage'));
const CreateClientPage = lazy(() => import('./pages/CreateClientPage'));
const ClientDetailsPage = lazy(() => import('./pages/ClientDetailsPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const CreateProjectPage = lazy(() => import('./pages/CreateProjectPage'));
const ProjectDetailsPage = lazy(() => import('./pages/ProjectDetailsPage'));
const VisibleWorkPage = lazy(() => import('./pages/VisibleWorkPage'));
const ProjectReportsPage = lazy(() => import('./pages/ProjectReportsPage'));
const FabricationPage = lazy(() => import('./pages/FabricationPage'));
const FabricationJobDetailsPage = lazy(() => import('./pages/FabricationJobDetailsPage'));
const MonthlyPnLPage = lazy(() => import('./pages/MonthlyPnLPage'));
const CurrentPnLPage = lazy(() => import('./pages/CurrentPnLPage'));




// Route Guards
const getStoredToken = () => {
  const rawToken = localStorage.getItem('token');
  const token = rawToken ? rawToken.replace(/^"(.*)"$/, '$1').replace(/"/g, '').replace(/^Bearer\s+/i, '').trim() : '';
  if (!token || ['undefined', 'null'].includes(token.toLowerCase())) {
    return '';
  }

  // Check if JWT token is expired
  try {
    const payloadBase64 = token.split('.')[1];
    if (payloadBase64) {
      const base64 = payloadBase64.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      const payload = JSON.parse(jsonPayload);
      if (payload.exp && payload.exp * 1000 < Date.now()) {
        console.warn('🔑 JWT token expired overnight. Clearing session.');
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('user_id');
        return '';
      }
    }
  } catch (err) {
    // If decoding fails, retain token and let server validate
  }

  return token;
};

const ProtectedRoute = ({ children }) => {
  const token = getStoredToken();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

const RestrictedRoute = ({ children }) => {
  return children;
};

const PublicRoute = ({ children }) => {
  const token = getStoredToken();
  if (token) {
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const userObj = JSON.parse(userStr);
        const role = String(userObj.role_id || userObj.roleId || userObj.role || '').toLowerCase().trim();
        const designation = String(userObj.designation || '').toLowerCase().trim();
        const designationId = String(userObj.designationId?._id || userObj.designationId || userObj.designation_id || '').trim();
        const isHr = role === 'hr' || designation.includes('hr');
        const isAdmin = ['1', '2', 'admin'].includes(role) || designation.includes('admin');
        
        if (isHr) {
          return <Navigate to="/hr-dashboard" replace />;
        }
        if (isAdmin) {
          return <Navigate to="/dashboard" replace />;
        }
        return <Navigate to="/attendance" replace />;
      }
    } catch (e) {
      console.error("Public redirect role parse failed:", e);
    }
    return <Navigate to="/dashboard" replace />;
  }
  return children;
};

import { resolveUserDashboardPath } from './utils/userDashboard';

const LandingRoute = () => {
  const token = getStoredToken();
  if (!token) return <Navigate to="/login" replace />;

  try {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userObj = JSON.parse(userStr);
      const targetDashboard = resolveUserDashboardPath(userObj);
      return <Navigate to={targetDashboard} replace />;
    }
  } catch (e) {
    console.error("Landing redirect role parse failed:", e);
  }

  return <Navigate to="/login" replace />;
};

function App() {
  return (
    <UserProvider>
      <SplashScreen duration={3000} />
      <Router>
        <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center"><div className="w-8 h-8 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" /></div>}>
        <Routes>
        {/* Auth Routes - No Sidebar */}
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />

        {/* Protected Routes - Wrapped in MainLayout */}
        <Route path="/dashboard" element={<ProtectedRoute><MainLayout><Dashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/lead-dashboard" element={<ProtectedRoute><MainLayout><LeadDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/marketing-dashboard" element={<ProtectedRoute><MainLayout><MarketingDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/attendance" element={<ProtectedRoute><MainLayout><Attendance /></MainLayout></ProtectedRoute>} />
        <Route path="/todo" element={<ProtectedRoute><MainLayout><RestrictedRoute><Todo /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/users" element={<ProtectedRoute><MainLayout><RestrictedRoute><Users /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/users/:userId" element={<ProtectedRoute><MainLayout><RestrictedRoute><UserDetailPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/sidebar-permissions" element={<ProtectedRoute><MainLayout><RestrictedRoute><SidebarPermissionsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/permissions/:userId" element={<ProtectedRoute><MainLayout><RestrictedRoute><UserPermissionsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/leads" element={<ProtectedRoute><MainLayout><RestrictedRoute><Leads /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/leads-telecaller" element={<ProtectedRoute><MainLayout><RestrictedRoute><LeadsTelecaller /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/client-leads" element={<ProtectedRoute><MainLayout><RestrictedRoute><ClientLeads /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/lead-counselor" element={<ProtectedRoute><MainLayout><RestrictedRoute><LeadCounselor /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><MainLayout><Settings /></MainLayout></ProtectedRoute>} />
        <Route path="/student-attendance" element={<ProtectedRoute><MainLayout><StudentAttendance /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/courses" element={<ProtectedRoute><MainLayout><CourseManagement /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/courses/:courseId" element={<ProtectedRoute><MainLayout><CourseDetails /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/batches" element={<ProtectedRoute><MainLayout><BatchManagement /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/batches/:batchId" element={<ProtectedRoute><MainLayout><BatchDetails /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/enrollments" element={<ProtectedRoute><MainLayout><EnrollmentTracking /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/enrollments/:enrollmentId" element={<ProtectedRoute><MainLayout><EnrollmentDetails /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/learning" element={<ProtectedRoute><MainLayout><StudentLmsPortal /></MainLayout></ProtectedRoute>} />
        <Route path="/academy/learning/:courseId" element={<ProtectedRoute><MainLayout><StudentCourseViewer /></MainLayout></ProtectedRoute>} />
        <Route path="/departments" element={<ProtectedRoute><MainLayout><RestrictedRoute><DepartmentsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/developer-report" element={<ProtectedRoute><MainLayout><DeveloperReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/developer-dashboard" element={<ProtectedRoute><MainLayout><DeveloperDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/hod-rd-report" element={<ProtectedRoute><MainLayout><HodRdReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/graphic-designer-report" element={<ProtectedRoute><MainLayout><GraphicDesignerReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/graphic-designer-dashboard" element={<ProtectedRoute><MainLayout><GraphicDesignerDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/videographer-dashboard" element={<ProtectedRoute><MainLayout><VideographerDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/academic-counselor-report" element={<ProtectedRoute><MainLayout><AcademicCounselorReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/counselor-dashboard" element={<ProtectedRoute><MainLayout><CounselorDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/hr-report" element={<ProtectedRoute><MainLayout><HrReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/hr-dashboard" element={<ProtectedRoute><MainLayout><HrDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/ops-report" element={<ProtectedRoute><MainLayout><OpsReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accountant-report" element={<ProtectedRoute><MainLayout><AccountantReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accountant-dashboard" element={<ProtectedRoute><MainLayout><AccountantDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/marketing-report" element={<ProtectedRoute><MainLayout><MarketingReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/hod-marketing-report" element={<ProtectedRoute><MainLayout><HodMarketingReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/videographer-report" element={<ProtectedRoute><MainLayout><VideographerReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/employee-reports" element={<ProtectedRoute><MainLayout><EmployeeReports /></MainLayout></ProtectedRoute>} />
        <Route path="/team-reports" element={<ProtectedRoute><MainLayout><EmployeeReports /></MainLayout></ProtectedRoute>} />
        <Route path="/ai-report" element={<ProtectedRoute><MainLayout><AiReport /></MainLayout></ProtectedRoute>} />
        <Route path="/common-dashboard" element={<ProtectedRoute><MainLayout><CommonDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/md-dashboard" element={<ProtectedRoute><MainLayout><RestrictedRoute><MdDashboard /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/basic-report" element={<ProtectedRoute><MainLayout><BasicReportPage /></MainLayout></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><MainLayout><NotificationPage /></MainLayout></ProtectedRoute>} />
        <Route path="/performance-dashboard" element={<ProtectedRoute><MainLayout><PerformanceDashboard /></MainLayout></ProtectedRoute>} />
        <Route path="/leaves" element={<ProtectedRoute><MainLayout><LeavesPage /></MainLayout></ProtectedRoute>} />
        <Route path="/approvals" element={<ProtectedRoute><MainLayout><ApprovalsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/payslips" element={<ProtectedRoute><MainLayout><PayslipsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/my-payslip" element={<ProtectedRoute><MainLayout><PersonalPayslipPage /></MainLayout></ProtectedRoute>} />
        <Route path="/recruitment" element={<ProtectedRoute><MainLayout><RecruitmentPage /></MainLayout></ProtectedRoute>} />

        {/* General Expense Module */}
        <Route path="/general-expenses" element={<ProtectedRoute><MainLayout><GeneralExpensePage /></MainLayout></ProtectedRoute>} />
        <Route path="/general-expense" element={<ProtectedRoute><MainLayout><GeneralExpensePage /></MainLayout></ProtectedRoute>} />

        {/* Employee Advances Standalone Module */}
        <Route path="/employee-advances" element={<ProtectedRoute><MainLayout><EmployeeAdvancesPage /></MainLayout></ProtectedRoute>} />

        {/* Accounts Department Module Routes */}
        <Route path="/accounts" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/income" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/additional-income" element={<ProtectedRoute><MainLayout><AdditionalIncomePage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/additional-income" element={<ProtectedRoute><MainLayout><AdditionalIncomePage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/proforma" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/sales" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/ledger" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/capital" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/purchase" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/create-invoice" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/income" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/proforma" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/sales" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/ledger" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/capital" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/categories" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/expenses" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/salary" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/employee-ledger" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/cash-book" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/operation" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/reports" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/accounts/share" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/share" element={<ProtectedRoute><MainLayout><AccountsPage /></MainLayout></ProtectedRoute>} />
        <Route path="/monthly-pnl" element={<ProtectedRoute><MainLayout><MonthlyPnLPage /></MainLayout></ProtectedRoute>} />
        <Route path="/current-pnl" element={<ProtectedRoute><MainLayout><CurrentPnLPage /></MainLayout></ProtectedRoute>} />

        {/* Client & Project Management Module Routes */}
        <Route path="/clients" element={<ProtectedRoute><MainLayout><RestrictedRoute><ClientsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/suppliers" element={<ProtectedRoute><MainLayout><SuppliersPage /></MainLayout></ProtectedRoute>} />
        <Route path="/clients/new" element={<ProtectedRoute><MainLayout><RestrictedRoute><CreateClientPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/clients/:id" element={<ProtectedRoute><MainLayout><RestrictedRoute><ClientDetailsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/projects" element={<ProtectedRoute><MainLayout><RestrictedRoute><ProjectsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/projects/new" element={<ProtectedRoute><MainLayout><RestrictedRoute><CreateProjectPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/projects/reports" element={<ProtectedRoute><MainLayout><RestrictedRoute><ProjectReportsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/projects/:id" element={<ProtectedRoute><MainLayout><RestrictedRoute><ProjectDetailsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/projects/:id/visible-work" element={<ProtectedRoute><MainLayout><RestrictedRoute><VisibleWorkPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />

        {/* Fabrication Operations & Job Ledger Routes */}
        <Route path="/fabrication" element={<ProtectedRoute><MainLayout><RestrictedRoute><FabricationPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />
        <Route path="/fabrication/:id" element={<ProtectedRoute><MainLayout><RestrictedRoute><FabricationJobDetailsPage /></RestrictedRoute></MainLayout></ProtectedRoute>} />

        {/* Content Calendar Module Route */}
        <Route path="/calendar-work" element={<ProtectedRoute><MainLayout><CalendarWorkPage /></MainLayout></ProtectedRoute>} />

        {/* Daily Operations OS Route */}
        <Route path="/daily-operations" element={<ProtectedRoute><MainLayout><DailyOperationsPage /></MainLayout></ProtectedRoute>} />

        {/* Default Landing Route */}
        <Route path="/" element={<LandingRoute />} />

        <Route path="/404" element={<NotFound />} />
        <Route path="*" element={<Navigate to="/404" />} />
      </Routes>
        </Suspense>
    </Router></UserProvider>
  );
}


export default App;
