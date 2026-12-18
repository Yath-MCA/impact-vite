import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { store } from '../middleware/redux/store.js';
import { AuthProvider } from '../middleware/providers/AuthProvider';
import Login from '../pages/login';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
    },
  },
});

const DashboardShell = lazy(() => import('../pages/dashboard/shell/DashboardShell.jsx'));
const ValidateUrlPage = lazy(() => import('../pages/landing/ValidateUrlPage.jsx'));

function RouteFallback() {
  return (
    <div className="tw:min-h-screen tw:flex tw:items-center tw:justify-center tw:text-slate-600" role="status">
      Loading…
    </div>
  );
}

export default function ReactApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <Provider store={store}>
        <AuthProvider>
          <HashRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/dashboard/*" element={<DashboardShell />} />
                <Route path="/doc-dashboard/*" element={<DashboardShell />} />
                <Route path="/config-manager/*" element={<DashboardShell />} />
                <Route path="/reports/*" element={<DashboardShell />} />
                <Route path="/history/*" element={<DashboardShell />} />
                <Route path="/admin/*" element={<DashboardShell />} />
                <Route path="/debug/*" element={<DashboardShell />} />
                <Route path="/documents/*" element={<DashboardShell />} />
                <Route path="/validateurl" element={<ValidateUrlPage />} />
                <Route path="/validateurl/:client" element={<ValidateUrlPage />} />
                <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            </Suspense>
          </HashRouter>
        </AuthProvider>
      </Provider>
    </QueryClientProvider>
  );
}
