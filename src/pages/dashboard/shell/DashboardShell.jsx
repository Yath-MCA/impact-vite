import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useDarkMode } from '../../../hooks/useDarkMode';
import { DashboardProvider, useDashboard } from '../context/DashboardContext';
import DashboardSidebar from '../layout/DashboardSidebar';
import DashboardHome from '../pages/DashboardHome';
import DashboardShellHeader from './DashboardShellHeader';
import ProtectedRoute from '../../../core/router/ProtectedRoute';
import '../styles.css';

const LiveDashboard = lazy(() => import('../LiveDashboard.jsx'));
const ReportsDashboard = lazy(() => import('../ReportsDashboard.jsx'));
const PeakHoursDashboard = lazy(() => import('../PeakHoursDashboard.jsx'));

function DashboardMainLayout() {
  const { sidebarOpen } = useDashboard();
  const isDark = useDarkMode();

  return (
    <div className={'dashboard-layout' + (isDark ? ' is-dark' : '')}>
      <DashboardSidebar />
      <div className={'dashboard-main ' + (sidebarOpen ? 'sidebar-open' : 'sidebar-closed')}>
        <header className="dashboard-header">
          <h1>Dashboard</h1>
          <DashboardShellHeader />
        </header>
        <div className="dashboard-content">
          <Suspense fallback={<div className="p-4">Loading…</div>}>
            <Routes>
              <Route index element={<DashboardHome />} />
              <Route path="live" element={<LiveDashboard />} />
              <Route
                path="reports"
                element={
                  <ProtectedRoute requireAdmin>
                    <ReportsDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="peak-hours"
                element={
                  <ProtectedRoute requireAdmin>
                    <PeakHoursDashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<DashboardHome />} />
            </Routes>
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export default function DashboardShell() {
  return (
    <ProtectedRoute>
      <DashboardProvider>
        <DashboardMainLayout />
      </DashboardProvider>
    </ProtectedRoute>
  );
}
