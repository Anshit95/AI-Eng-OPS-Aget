import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  Bot,
  CheckSquare,
  Cpu,
  CreditCard,
  FileText,
  GitCommit,
  Lock,
  LogOut,
  Menu,
  Moon,
  Plug,
  Search,
  Server,
  Shield,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { api, clearAuth, getCurrentUser } from '../services/api';
import { Badge, BadgeVariant } from './ui/Badge';
import { CommandPalette } from './CommandPalette';
import { usePlan } from './PlanContext';
import { useTheme } from './ThemeContext';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  name: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredFeature?: string;
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Monitor',
    items: [
      { name: 'Overview', path: '/', icon: Activity },
      { name: 'Services', path: '/services', icon: Server },
      { name: 'Incidents', path: '/incidents', icon: AlertTriangle },
    ],
  },
  {
    label: 'Investigate',
    items: [
      { name: 'AI Investigation', path: '/investigation', icon: Search },
      { name: 'Ask Drishti', path: '/drishti', icon: Bot },
      { name: 'Knowledge Base', path: '/knowledge', icon: BookOpen },
      { name: 'Reports', path: '/reports', icon: FileText, requiredFeature: 'reports' },
    ],
  },
  {
    label: 'Operate',
    items: [
      { name: 'Approval Queue', path: '/approvals', icon: CheckSquare, requiredFeature: 'approval_queue' },
      { name: 'Deployment Risk', path: '/deployments', icon: GitCommit, requiredFeature: 'deployment_risk' },
      { name: 'Security Intelligence', path: '/security', icon: Shield, requiredFeature: 'security_intelligence' },
      { name: 'Agent Activity', path: '/agent-activity', icon: Activity },
    ],
  },
  {
    label: 'Admin',
    items: [
      { name: 'Model Evaluation', path: '/models', icon: Cpu, requiredFeature: 'model_evaluation' },
      { name: 'Integrations', path: '/integrations', icon: Plug },
      { name: 'Plan & Usage', path: '/plan', icon: CreditCard },
      { name: 'Pricing', path: '/pricing', icon: CreditCard },
      { name: 'User Management', path: '/settings', icon: Users },
    ],
  },
];

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const user = getCurrentUser();
  const role = user?.role || 'Viewer';

  const [systemStatus, setSystemStatus] = useState<'Healthy' | 'Degraded' | 'Outage'>('Degraded');
  const [dataSource, setDataSource] = useState<string>('Simulator');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [freezeActive, setFreezeActive] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [notifOpen, setNotifOpen] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; subtitle: string; path: string }>>([]);
  const { theme, toggleTheme } = useTheme();
  const { planState, hasFeature, refreshPlan } = usePlan();

  useEffect(() => {
    refreshPlan();
  }, [location.pathname, refreshPlan]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    api
      .getDashboardOverview()
      .then((res) => {
        const derivedStatus =
          res.system_status ||
          (res.incidents.p0 > 0
            ? 'Outage'
            : res.incidents.total_active > 0
            ? 'Degraded'
            : 'Healthy');
        setSystemStatus(derivedStatus);
        setDataSource(res.data_source === 'simulator' || !res.data_source ? 'Simulator' : res.data_source);
        const ts = res.last_updated ? new Date(res.last_updated) : new Date();
        setLastUpdated(
          ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      })
      .catch(() => {
        setSystemStatus('Degraded');
        setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      });

    api
      .getFreezeStatus()
      .then((res) => setFreezeActive(Boolean(res.emergency_freeze_active)))
      .catch(() => {});

    Promise.all([
      api.getIncidents().catch(() => []),
      api.getActions('PENDING_APPROVAL').catch(() => []),
    ]).then(([incs, pendingActs]) => {
      const active = (incs || []).filter(
        (i: any) => i.status === 'TRIGGERED' || i.status === 'INVESTIGATING'
      );
      const items = [
        ...active.map((i: any) => ({
          id: `inc-${i.id}`,
          title: `[${i.severity}] ${i.incident_number}`,
          subtitle: i.title,
          path: `/incidents/${i.id}`,
        })),
        ...(pendingActs || []).map((a: any) => ({
          id: `act-${a.id}`,
          title: `Pending approval: ${a.action_type}`,
          subtitle: `${a.target_resource} · requested by ${a.requested_by_email}`,
          path: '/approvals',
        })),
      ];
      setNotifications(items);
    });
  }, [location.pathname]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore if session already expired
    }
    clearAuth();
    navigate('/login');
  };

  const statusBadgeVariant: BadgeVariant =
    systemStatus === 'Outage' ? 'critical' : systemStatus === 'Degraded' ? 'warning' : 'ok';

  const roleBadgeVariant: BadgeVariant =
    role === 'Administrator'
      ? 'accent'
      : role === 'Security Analyst'
      ? 'warning'
      : role === 'Engineer'
      ? 'info'
      : 'neutral';

  return (
    <div className="min-h-screen flex bg-canvas text-ink-1">
      {/* Mobile navigation backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink-1/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar (240px) */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-sidebar border-r border-border flex flex-col justify-between transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div className="h-14 px-4 border-b border-border flex items-center justify-between flex-shrink-0">
            <Link to="/" className="flex items-center gap-2.5 min-w-0">
              <img
                src="/drishti-icon.svg"
                alt="Drishti logo"
                className="h-7 w-7 rounded-md flex-shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink-1 truncate">Drishti</div>
                <div className="text-xs text-ink-3 truncate">Incident Operations</div>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="p-1.5 rounded-card text-ink-2 hover:bg-subtle hover:text-ink-1 lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Grouped Navigation */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 mb-1.5 text-xs font-medium text-ink-3">
                  {group.label}
                </div>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      location.pathname === item.path ||
                      (item.path !== '/' && location.pathname.startsWith(item.path));
                    const isLocked = Boolean(item.requiredFeature && !hasFeature(item.requiredFeature));

                    return (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-card text-sm transition-colors duration-150 ${
                            isActive
                              ? 'bg-accent-tint text-accent font-medium'
                              : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 flex-shrink-0 ${
                                isActive ? 'text-accent' : 'text-ink-3'
                              }`}
                            />
                            <span className="truncate">{item.name}</span>
                          </span>
                          {isLocked && (
                            <Lock className="w-3.5 h-3.5 text-ink-3 flex-shrink-0" aria-label="Plan upgrade required" />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* Account Footer */}
        <div className="p-3 border-t border-border bg-sidebar">
          <div className="px-2 py-2 rounded-card bg-surface border border-border">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-1 truncate">
                {user?.full_name || 'Ops User'}
              </span>
              <Badge variant={roleBadgeVariant}>{role}</Badge>
            </div>
            <div className="mt-1 text-xs text-ink-3 font-mono truncate">
              {user?.email || 'session@nexatech.internal'}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-card border border-border bg-surface text-xs font-medium text-ink-2 hover:bg-subtle hover:text-ink-1 transition-colors duration-150"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="h-14 bg-surface border-b border-border px-4 sm:px-6 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="p-1.5 rounded-card border border-border text-ink-2 hover:bg-subtle hover:text-ink-1 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-ink-2 truncate tabular-nums">
              <span className="font-medium text-ink-1">Data source: {dataSource}</span>
              {lastUpdated && (
                <span className="hidden sm:inline text-ink-3"> · Last updated {lastUpdated}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open quick search (Ctrl+K)"
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-card border border-border bg-surface text-xs text-ink-2 hover:bg-subtle hover:text-ink-1 transition-colors duration-150"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden md:inline px-1.5 py-0.5 text-xs font-mono bg-sidebar border border-border rounded">
                Ctrl K
              </kbd>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Notifications (${notifications.length} active)`}
                className="relative p-1.5 rounded-card border border-border bg-surface text-ink-2 hover:bg-subtle hover:text-ink-1 transition-colors duration-150"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-semantic-critical text-white dark:text-[#111318] text-xs font-mono leading-4 text-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div
                  role="region"
                  aria-label="In-app notifications"
                  className="absolute right-0 mt-2 w-80 bg-surface border border-border rounded-card shadow-popover z-50 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-sidebar border-b border-border flex items-center justify-between text-xs font-semibold text-ink-1">
                    <span>Notifications ({notifications.length})</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-ink-3 hover:text-ink-1"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-border">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-ink-2 text-center">
                        No open incidents or pending approvals.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          to={n.path}
                          onClick={() => setNotifOpen(false)}
                          className="block px-3.5 py-2.5 hover:bg-sidebar transition-colors"
                        >
                          <div className="text-xs font-semibold text-ink-1 truncate">{n.title}</div>
                          <div className="text-xs text-ink-2 truncate mt-0.5">{n.subtitle}</div>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-1.5 rounded-card border border-border bg-surface text-ink-2 hover:bg-subtle hover:text-ink-1 transition-colors duration-150"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {freezeActive && (
              <Badge variant="critical" dot>
                Freeze active
              </Badge>
            )}
            {planState && (
              <Link to="/plan" className="hidden xl:inline-flex">
                <Badge variant="neutral">{planState.plan_name}</Badge>
              </Link>
            )}
            <Badge variant={statusBadgeVariant} dot>
              Status: {systemStatus}
            </Badge>
            <Link
              to="/drishti"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-card border border-border bg-surface text-xs font-medium text-ink-1 hover:bg-subtle hover:border-border-strong transition-colors duration-150"
            >
              <img src="/drishti-icon.svg" alt="" className="h-3.5 w-3.5 rounded-sm" aria-hidden="true" />
              <span className="hidden sm:inline">Ask Drishti</span>
            </Link>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
          <div className="max-w-[1280px] mx-auto">{children}</div>
        </main>
      </div>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};

export default Layout;
