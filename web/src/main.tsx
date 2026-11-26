import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './globals.css';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ToastProvider } from '@/components/ui/toast';
import { AppLayout } from '@/components/app/layout';
import { LoadingBlock } from '@/components/app/common';
import { EmptyState } from '@/components/ui/empty-state';
import { ShieldAlert } from 'lucide-react';
import LoginPage from '@/pages/Login';
import ChangePasswordPage from '@/pages/ChangePassword';
import OverviewPage from '@/pages/Overview';
import StudioPage from '@/pages/Studio';
import GroupsPage from '@/pages/Groups';
import FeedbackPage from '@/pages/Feedback';
import NotificationsPage from '@/pages/Notifications';
import NewsAdminPage from '@/pages/NewsAdmin';
import AnalyticsPage from '@/pages/Analytics';
import AdminHomePage, { AdminReviewsPage } from '@/pages/AdminHome';
import StudioEditPage from '@/pages/StudioEdit';
import DashboardsPage from '@/pages/Dashboards';
import DashboardViewPage from '@/pages/DashboardView';
import DashboardManagePage from '@/pages/DashboardManage';
import ConnectionsPage from '@/pages/Connections';
import DatasetsPage from '@/pages/Datasets';
import DatasetEditPage from '@/pages/DatasetEdit';
import EtlPage from '@/pages/Etl';
import PipelineEditPage from '@/pages/PipelineEdit';
import UsersPage from '@/pages/Users';
import RolesPage from '@/pages/Roles';
import AuditPage from '@/pages/Audit';
import SettingsPage from '@/pages/Settings';
import ProfilePage from '@/pages/Profile';
import KitPage from '@/pages/Kit';
import MonitoringPage from '@/pages/Monitoring';
import MonitoringRunPage from '@/pages/MonitoringRun';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="mx-auto max-w-md p-10"><LoadingBlock rows={3} /></div>;
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (me.mustChangePassword && loc.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}

function Guard({ perms, any, children }: { perms: string[]; any?: boolean; children: React.ReactNode }) {
  const { can, canAny } = useAuth();
  const ok = any ? canAny(...perms) : can(...perms);
  if (!ok) return <EmptyState icon={ShieldAlert} title="به این بخش دسترسی ندارید" description="اگر فکر می‌کنید باید به این صفحه دسترسی داشته باشید، با مدیر سامانه تماس بگیرید." />;
  return <>{children}</>;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/change-password" element={<RequireAuth><ChangePasswordPage /></RequireAuth>} />
      <Route path="/d/:id" element={<RequireAuth><Guard perms={['dashboards.view']}><DashboardViewPage /></Guard></RequireAuth>} />
      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route index element={<OverviewPage />} />
        <Route path="dashboards" element={<Guard perms={['dashboards.view']}><DashboardsPage /></Guard>} />
        <Route path="dashboards/:id" element={<Guard perms={['dashboards.view']}><DashboardManagePage /></Guard>} />
        <Route path="connections" element={<Guard perms={['connections.view']}><ConnectionsPage /></Guard>} />
        <Route path="datasets" element={<Guard perms={['datasets.view']}><DatasetsPage /></Guard>} />
        <Route path="datasets/:id" element={<Guard perms={['datasets.view']}><DatasetEditPage /></Guard>} />
        <Route path="etl" element={<Guard perms={['etl.view']}><EtlPage /></Guard>} />
        <Route path="etl/:id" element={<Guard perms={['etl.view']}><PipelineEditPage /></Guard>} />
        <Route path="admin" element={<Guard perms={['dashboards.approve', 'users.view', 'groups.manage', 'roles.view', 'connections.view', 'datasets.view', 'etl.view', 'monitoring.view', 'audit.view', 'settings.manage']} any><AdminHomePage /></Guard>} />
        <Route path="admin/reviews" element={<Guard perms={['dashboards.approve']}><AdminReviewsPage /></Guard>} />
        <Route path="admin/analytics" element={<Guard perms={['monitoring.view']}><AnalyticsPage /></Guard>} />
        <Route path="feedback" element={<FeedbackPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="admin/news" element={<Guard perms={['news.manage']}><NewsAdminPage /></Guard>} />
        <Route path="admin/groups" element={<Guard perms={['groups.manage']}><GroupsPage /></Guard>} />
        <Route path="admin/users" element={<Guard perms={['users.view']}><UsersPage /></Guard>} />
        <Route path="admin/roles" element={<Guard perms={['roles.view']}><RolesPage /></Guard>} />
        <Route path="admin/monitoring" element={<Guard perms={['monitoring.view']}><MonitoringPage /></Guard>} />
        <Route path="admin/monitoring/runs/:id" element={<Guard perms={['monitoring.view']}><MonitoringRunPage /></Guard>} />
        <Route path="admin/audit" element={<Guard perms={['audit.view']}><AuditPage /></Guard>} />
        <Route path="admin/settings" element={<Guard perms={['settings.manage']}><SettingsPage /></Guard>} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="studio" element={<Guard perms={['studio.use']}><StudioPage /></Guard>} />
        <Route path="studio/:id" element={<Guard perms={['studio.use', 'dashboards.approve', 'dashboards.view']} any><StudioEditPage /></Guard>} />
        <Route path="kit" element={<Guard perms={['dashboards.upload', 'dashboards.bind', 'datasets.manage']} any><KitPage /></Guard>} />
        <Route path="*" element={<EmptyState title="صفحه پیدا نشد" description="نشانی را بررسی کنید یا از منوی کناری یک بخش را انتخاب کنید." />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider position="bottom-start">
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
