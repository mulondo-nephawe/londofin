'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  FileText,
  CreditCard,
  Shield,
  Database,
  BarChart3,
  Building2,
  CheckSquare,
  LogOut,
  Banknote,
  ClipboardList,
  FileBadge,
  Tags,
  Receipt,
  Activity,
  Settings,
  Sliders,
  Sun,
  Moon,
} from 'lucide-react';
import { SessionTimeoutWatcher } from '../auth/SessionTimeoutWatcher';
import { HelpCenterButton } from '../ui/HelpCenterButton';
import { canAccessRoute } from '@/lib/rbac';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  tag?: string;
}

const TENANT_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [{ label: 'Dashboard', href: '/', icon: LayoutDashboard }],
  },
  {
    section: 'Lending Operations',
    items: [
      { label: 'Leads Pipeline', href: '/leads', icon: Users },
      { label: 'Borrowers', href: '/borrowers', icon: Users },
      { label: 'Field Agents', href: '/agents', icon: Shield },
      { label: 'Loan Applications', href: '/loans', icon: FileText },
      { label: 'Contracts & Signing', href: '/contracts', icon: FileBadge },
      { label: 'Mandates & DebiCheck', href: '/mandates', icon: CreditCard },
      { label: 'Collections', href: '/payments', icon: Banknote },
    ],
  },
  {
    section: 'Treasury & Finance',
    items: [
      { label: 'Creditor Portals', href: '/creditors', icon: Building2 },
      { label: 'Capital Tracking', href: '/capital', icon: BarChart3 },
      { label: 'HR, Payroll & Payouts', href: '/payroll', icon: Receipt },
      { label: 'Reports & Exports', href: '/reports', icon: FileText },
    ],
  },
  {
    section: 'NCR & FICA Compliance',
    items: [
      { label: 'Compliance Centre', href: '/compliance', icon: CheckSquare },
      { label: 'Document Vault (FICA)', href: '/documents', icon: FileBadge },
      { label: 'Form 39 & Form 40', href: '/compliance/forms', icon: ClipboardList },
      { label: 'Paid-Up Letters', href: '/compliance/paidup', icon: FileBadge },
      { label: 'SACRRA L700v2', href: '/l700', icon: Database },
    ],
  },
  {
    section: 'Governance & Settings',
    items: [
      { label: 'Tenant Settings', href: '/settings', icon: Settings },
      { label: 'Website Customizer', href: '/settings/website', icon: Sliders },
      { label: 'Loan Products', href: '/settings/products', icon: Tags },
      { label: 'Fraud Guard', href: '/fraud', icon: Shield },
      { label: 'Audit Log', href: '/audit', icon: Activity },
    ],
  },
];

const MASTER_ADMIN_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Platform Command',
    items: [
      { label: 'Platform Overview', href: '/super-admin', icon: LayoutDashboard },
      { label: 'Tenants', href: '/super-admin/tenants', icon: Building2 },
      { label: 'Billing & Revenue', href: '/super-admin/billing', icon: Receipt },
      { label: 'Platform Analytics', href: '/super-admin/analytics', icon: BarChart3 },
    ],
  },
  {
    section: 'Governance & Infrastructure',
    items: [
      { label: 'Audit & System Health', href: '/super-admin/audit', icon: Activity },
      { label: 'Global Settings', href: '/super-admin/settings', icon: Settings },
    ],
  },
];

export function AppShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; role: string; email?: string } | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const raw = localStorage.getItem('lm_user');
    if (raw) {
      try {
        setUser(JSON.parse(raw));
      } catch {
        router.push('/login');
      }
    } else {
      router.push('/login');
    }

    const saved = (localStorage.getItem('yla_theme') as 'light' | 'dark') || 'light';
    setTheme(saved);
    document.documentElement.setAttribute('data-theme', saved);
  }, [router]);

  const logout = () => {
    localStorage.removeItem('lm_token');
    localStorage.removeItem('lm_user');
    router.push('/login');
  };

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    localStorage.setItem('yla_theme', next);
    document.documentElement.setAttribute('data-theme', next);
  };

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const rawNav = isSuperAdmin ? MASTER_ADMIN_NAV : TENANT_NAV;
  const currentNav = rawNav
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => isSuperAdmin || canAccessRoute(user?.role, item.href)),
    }))
    .filter((group) => group.items.length > 0);

  const initials = (user?.name || 'Admin')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)] antialiased">
      {/* Institutional Sidebar */}
      <aside className="flex w-[264px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg2)]">
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-6 py-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-xs font-bold tracking-tight text-[var(--bg)]">
            YL
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[var(--text)]">
              {isSuperAdmin ? 'YourLoanAdmin' : process.env.NEXT_PUBLIC_APP_NAME || 'LondoFin'}
            </div>
            <div className="truncate text-[11px] text-[var(--text3)]">
              {isSuperAdmin ? 'Master Admin Console' : 'NCRCP21001 · South Africa'}
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-4 py-6 space-y-7">
          {currentNav.map(({ section, items }) => (
            <div key={section}>
              <div className="mb-2.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text3)]">
                {section}
              </div>
              <div className="space-y-1">
                {items.map(({ label, href, icon: Icon, tag }) => {
                  const allHrefs = currentNav.flatMap((g) => g.items.map((i) => i.href));
                  const hasMoreSpecificMatch = allHrefs.some(
                    (other) => other !== href && other.startsWith(`${href}/`) && (pathname === other || pathname.startsWith(`${other}/`))
                  );
                  const isRoot = href === '/' || href === '/super-admin';
                  const active = isRoot
                    ? pathname === href
                    : !hasMoreSpecificMatch && (pathname === href || pathname.startsWith(`${href}/`));
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
                        active
                          ? 'bg-[var(--accent)] font-medium text-[var(--bg)]'
                          : 'font-normal text-[var(--text2)] hover:bg-[var(--bg3)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 stroke-[1.75]" />
                      <span className="flex-1 truncate">{label}</span>
                      {tag && (
                        <span className="rounded border border-current/20 px-1.5 py-0.5 text-[10px] font-medium opacity-75">
                          {tag}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Account Footer */}
        <div className="border-t border-[var(--border)] px-4 py-4">
          <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-secondary)] bg-[var(--bg3)] text-[11px] font-semibold text-[var(--text)]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-[var(--text)]">{user?.name || 'Loading...'}</div>
              <div className="truncate text-[10px] uppercase tracking-wider text-[var(--text3)]">
                {isSuperAdmin ? 'Master Owner' : user?.role || ''}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="rounded-lg p-1.5 text-[var(--text3)] transition hover:bg-[var(--bg3)] hover:text-[var(--text)]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Clean Institutional Topbar */}
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--bg2)] px-8 py-4">
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-[var(--text)]">
              {title || (isSuperAdmin ? 'Platform Overview' : 'Operations Overview')}
            </h1>
            {subtitle && <p className="mt-0.5 truncate text-xs text-[var(--text3)]">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-3">
            {actions}
            <HelpCenterButton portalId={isSuperAdmin ? 'superadmin' : 'admin'} />
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Switch to dark charcoal' : 'Switch to alabaster light'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-secondary)] bg-[var(--bg2)] text-[var(--text2)] transition hover:bg-[var(--bg3)] hover:text-[var(--text)]"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* Spacious Page Canvas */}
        <main className="flex-1 overflow-y-auto px-8 py-8">
          <div className="mx-auto w-full max-w-7xl space-y-8">
            {children}
          </div>
          <SessionTimeoutWatcher />
        </main>
      </div>
    </div>
  );
}
