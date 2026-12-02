import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router';
import { lazy, Suspense, useEffect } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { systemSettings } from './store';
import { getUserPerms } from './api';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Events = lazy(() => import('./pages/Events'));
const RegistrationManagement = lazy(() => import('./pages/RegistrationManagement'));
const SignInManagement = lazy(() => import('./pages/SignInManagement'));
const ExhibitorPortal = lazy(() => import('./pages/ExhibitorPortal'));
const GuestPortal = lazy(() => import('./pages/GuestPortal'));
const Tickets = lazy(() => import('./pages/Tickets'));
const Settings = lazy(() => import('./pages/Settings'));
const Scan = lazy(() => import('./pages/Scan'));
const Login = lazy(() => import('./pages/Login'));
const Layout = lazy(() => import('./components/Layout'));

function RouteFallback() {
  return <div className="min-h-screen bg-[#F2F5FA] flex items-center justify-center text-sm font-medium text-slate-500">加载中...</div>;
}

import PermissionDeniedCard from './components/PermissionDeniedCard';

// Route guards defined outside component to avoid recreation on every render
const PrivateRoute = () => <Outlet />;

function PermissionRoute({
  permission,
  permissions: requiredPermissions,
  moduleLabel,
}: {
  permission?: string;
  permissions?: string[];
  moduleLabel: string;
}) {
  const permissions = getUserPerms();
  const required = requiredPermissions || (permission ? [permission] : []);
  if (permissions.includes('all') || required.some(candidate => permissions.includes(candidate))) return <Outlet />;
  return <PermissionDeniedCard moduleLabel={moduleLabel} />;
}

export default function App() {
  useEffect(() => {
    if (systemSettings.theme === 'light') {
      document.body.classList.add('theme-light');
    } else {
      document.body.classList.remove('theme-light');
    }

    const handleSettingsChange = () => {
      if (systemSettings.theme === 'light') {
        document.body.classList.add('theme-light');
      } else {
        document.body.classList.remove('theme-light');
      }
    };
    const handleSaveConflict = () => {
      toast.error('其他管理员已更新数据，当前修改尚未保存。请处理完当前内容后刷新页面。', { duration: 9000 });
    };
    window.addEventListener('system-settings-changed', handleSettingsChange);
    window.addEventListener('save-conflict', handleSaveConflict);
    return () => {
      window.removeEventListener('system-settings-changed', handleSettingsChange);
      window.removeEventListener('save-conflict', handleSaveConflict);
    };
  }, []);

  return (
    <>
      <Toaster position="top-center" toastOptions={{ duration: 3000, className: 'text-sm font-medium' }} />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            {systemSettings.loginPath && systemSettings.loginPath !== '/login' && (
              <Route path={systemSettings.loginPath} element={<Login />} />
            )}
            {/* External portal for exhibitors to fill info */}
            <Route path={`${systemSettings.portalPath}/:eventId`} element={<ExhibitorPortal />} />
            {/* VIP Guest portal */}
            <Route path={`${systemSettings.guestPortalPath}/:eventId`} element={<GuestPortal />} />

            <Route element={<PrivateRoute />}>
              <Route path="/" element={<Layout />}>
                <Route element={<PermissionRoute permission="dashboard" moduleLabel="数据面板" />}><Route index element={<Dashboard />} /></Route>
                <Route element={<PermissionRoute permission="events" moduleLabel="活动管理" />}><Route path="events" element={<Events />} /></Route>
                <Route element={<PermissionRoute permissions={['events', 'sign_in']} moduleLabel="登记管理" />}><Route path="registrations" element={<RegistrationManagement />} /></Route>
                <Route path="exhibitors" element={<Navigate to="/registrations" replace />} />
                <Route element={<PermissionRoute permission="sign_in" moduleLabel="证件管理" />}><Route path="sign-in" element={<SignInManagement />} /></Route>
                <Route element={<PermissionRoute permission="tickets" moduleLabel="赠票管理" />}><Route path="tickets" element={<Tickets />} /></Route>
                <Route element={<PermissionRoute permissions={['settings', 'users', 'api_monitor']} moduleLabel="系统设置" />}><Route path="settings" element={<Settings />} /></Route>
                <Route element={<PermissionRoute permission="scan" moduleLabel="扫码核销" />}><Route path="scan" element={<Scan />} /></Route>
                <Route path="data-cleaning" element={<Navigate to="/" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </>
  );
}
