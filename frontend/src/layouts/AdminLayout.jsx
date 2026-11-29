import { useState } from 'react';
import { useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard, Users, BarChart3, ShieldCheck, FileText
} from 'lucide-react';
import { SidebarShell, TopBar } from './shared/AppShell';
import { ErrorBoundary } from '../components/ErrorBoundary';

const NAV = [
  { path: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/admin/approval',  icon: ShieldCheck,     label: 'Request & Approval' },
  { path: '/admin/evidence',  icon: FileText,        label: 'Evidence Management' },
  { path: '/admin/users',     icon: Users,           label: 'User Management' },
  { path: '/admin/analytics', icon: BarChart3,       label: 'Analytics' },
];

const PAGE_LABELS = {
  '/admin/dashboard': 'Admin Dashboard',
  '/admin/approval':  'Request & Approval Management',
  '/admin/evidence':  'Enterprise Evidence Management',
  '/admin/users':     'User Governance',
  '/admin/analytics': 'System Analytics',
};

export function AdminLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleNav = (item) => {
    if (item.path) {
      navigate(item.path);
    }
  };

  const currentLabel = PAGE_LABELS[location.pathname] || 'Admin Console';

  return (
    <div style={{
      display: 'flex',
      height: '100vh',
      background: 'var(--bg-surface, #0a0a0f)',
      color: 'var(--text-primary, #f1f5f9)',
      fontFamily: 'var(--font, sans-serif)',
      overflow: 'hidden',
    }}>
      <SidebarShell
        role="admin"
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        activePath={location.pathname}
        onNavClick={handleNav}
        nav={NAV}
      />
      <div style={{ flex: 1, minWidth: 0, width: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <TopBar
          role="admin"
          pageLabel={currentLabel}
        />
        <main style={{ flex: 1, minWidth: 0, width: '100%', overflowY: 'auto' }}>
          <ErrorBoundary fallbackTitle="Admin Workspace Error">
            {children || <Outlet />}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
