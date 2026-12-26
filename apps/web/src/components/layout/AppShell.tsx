'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  LayoutDashboard, Users, FileText, CreditCard, Shield,
  Database, BarChart3, Building2, CheckSquare, LogOut,
  AlertTriangle, Banknote, ClipboardList, FileBadge, Tags
} from 'lucide-react';
import { SessionTimeoutWatcher } from '../auth/SessionTimeoutWatcher';
import { HelpCenterButton } from '../ui/HelpCenterButton';
import { canAccessRoute } from '@/lib/rbac';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  badgeColor?: 'green' | 'amber' | 'red' | 'cyan';
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [
      { label: 'Dashboard', href: '/', icon: LayoutDashboard },
    ],
  },
  {
    section: 'Loans',
    items: [
      { label: 'Borrowers', href: '/borrowers', icon: Users },
      { label: 'Loan Applications', href: '/loans', icon: FileText },
      { label: 'Contracts & Signing', href: '/contracts', icon: FileBadge },
      { label: 'DebiCheck / TT1', href: '/mandates', icon: CreditCard, badge: 'TT1' },
      { label: 'Collections', href: '/payments', icon: Banknote },
    ],
  },
  {
    section: 'Creditors',
    items: [
      { label: 'Creditor Portals', href: '/creditors', icon: Building2 },
      { label: 'Capital Tracking', href: '/capital', icon: BarChart3 },
    ],
  },
  {
    section: 'NCR Compliance',
    items: [
      { label: 'Compliance Centre', href: '/compliance', icon: CheckSquare, badge: '!', badgeColor: 'red' },
      { label: 'Form 39 / Form 40', href: '/compliance/forms', icon: ClipboardList },
      { label: 'Paid-Up Letters', href: '/compliance/paidup', icon: FileBadge, badge: 'Auto', badgeColor: 'green' },
      { label: 'SACRRA L700v2', href: '/l700', icon: Database, badge: '1-Click', badgeColor: 'cyan' },
    ],
  },
  {
    section: 'Security & Settings',
    items: [
      { label: 'Website Settings', href: '/settings/website', icon: Building2 },
      { label: 'Loan Products', href: '/settings/products', icon: Tags },
      { label: 'Fraud Guard', href: '/fraud', icon: Shield },
      { label: 'Audit Log', href: '/audit', icon: AlertTriangle },
    ],
  },
];

const SUPER_ADMIN_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'System Metrics',
    items: [
      { label: 'SaaS Dashboard', href: '/super-admin', icon: LayoutDashboard },
    ],
  },
  {
    section: 'Tenant Provisioning',
    items: [
      { label: 'Register Tenant', href: '/super-admin/tenants/new', icon: Building2 },
    ],
  },
  {
    section: 'Security & Logs',
    items: [
      { label: 'System Audit Logs', href: '/super-admin/audit', icon: AlertTriangle },
    ],
  },
];

const BADGE_STYLES: Record<string, React.CSSProperties> = {
  green: { background: 'rgba(0,230,118,.15)', color: '#00E676' },
  amber: { background: 'rgba(255,179,0,.15)', color: '#FFB300' },
  red: { background: 'rgba(255,68,68,.15)', color: '#FF4444' },
  cyan: { background: 'rgba(0,212,255,.15)', color: '#00D4FF' },
};

export function AppShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const u = localStorage.getItem('lm_user');
    if (u) setUser(JSON.parse(u));
    else router.push('/login');

    const savedTheme = (localStorage.getItem('theme') as 'dark' | 'light') || 'dark';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);
  }, [router]);

  const { data: tenant } = useQuery({
    queryKey: ['tenant-settings'],
    queryFn: () => api.get('/tenant-settings').then(res => res.data),
    enabled: typeof window !== 'undefined' && !!localStorage.getItem('lm_token') && user?.role !== 'SUPER_ADMIN',
    staleTime: 5 * 60_000
  });

  useEffect(() => {
    if (tenant?.primaryColor) {
      document.documentElement.style.setProperty('--accent', tenant.primaryColor);
    } else {
      document.documentElement.style.setProperty('--accent', '#00B4D8');
    }
  }, [tenant]);

  const logout = () => {
    localStorage.clear();
    router.push('/login');
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  const rawNav = user?.role === 'SUPER_ADMIN' ? SUPER_ADMIN_NAV : NAV;
  const currentNav = rawNav
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessRoute(user?.role, item.href)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Sidebar */}
      <aside style={{
        width: 220, background: 'var(--bg2)', borderRight: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column', flexShrink: 0,
      }}>
        {/* Logo */}
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid var(--border-muted)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div style={{ width: 30, height: 30, background: 'var(--accent)', borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--bg)', fontWeight: 700, fontSize: 11 }}>LM</div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 155 }}>
                {user?.role === 'SUPER_ADMIN' ? 'SaaS Controller' : (process.env.NEXT_PUBLIC_APP_NAME || 'Londolani Financial')}
              </div>
              <div style={{ fontSize: 9, color: 'var(--text2)', }}>
                {user?.role === 'SUPER_ADMIN' ? 'Platform Manager' : (process.env.NEXT_PUBLIC_NCR_REG || 'NCRCP21001') + ' · SA'}
              </div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: '10px 8px' }}>
          {currentNav.map(({ section, items }) => (
            <div key={section} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--text3)', letterSpacing: '1.2px', textTransform: 'uppercase', padding: '0 8px', marginBottom: 5 }}>{section}</div>
              {items.map(({ label, href, icon: Icon, badge, badgeColor = 'cyan' }) => {
                const active = pathname === href || (href !== '/' && pathname.startsWith(href));
                return (
                  <Link key={href} href={href} style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: active ? '7px 6px 7px 8px' : '7px 8px',
                    borderRadius: 7, textDecoration: 'none', marginBottom: 1,
                    background: active ? 'var(--border)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text2)',
                    fontWeight: active ? 500 : 400, fontSize: 12,
                    borderLeft: active ? '2px solid var(--accent)' : '2px solid transparent',
                    transition: 'all .12s',
                  }}>
                    <Icon size={14} style={{ opacity: active ? 1 : .7, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{label}</span>
                    {badge && (
                      <span style={{ ...BADGE_STYLES[badgeColor], fontSize: 9, fontWeight: 700, padding: '1px 5px', borderRadius: 8 }}>{badge}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* User */}
        <div style={{ padding: '12px 14px', borderTop: '1px solid var(--border-muted)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 28, height: 28, background: '#A78BFA', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#000', flexShrink: 0 }}>
            {user?.name?.substring(0, 2).toUpperCase() || 'U'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name || 'Loading…'}</div>
            <div style={{ fontSize: 9, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.4px' }}>{user?.role || ''}</div>
          </div>
          <button onClick={logout} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text3)', padding: 4 }} title="Logout">
            <LogOut size={14} />
          </button>
        </div>
      </aside>

      {/* Main */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Topbar */}
        <div style={{ padding: '13px 22px', borderBottom: '1px solid var(--border-muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, }}>{title || (process.env.NEXT_PUBLIC_APP_NAME || 'Londolani Financial')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <HelpCenterButton portalId={user?.role === 'SUPER_ADMIN' ? 'superadmin' : 'admin'} />
            <button
              onClick={toggleTheme}
              style={{
                background: 'var(--bg3)',
                border: '1px solid var(--border-secondary)',
                color: 'var(--text)',
                padding: '5px 10px',
                borderRadius: 7,
                cursor: 'pointer',
                fontSize: 11.5,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                transition: 'all 0.15s ease',
              }}
            >
              {theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                { label: 'NCR Reg. Active', color: 'var(--accent)' },
                { label: 'NCA 2005', color: 'var(--purple)' },
                { label: 'SACRRA L700v2', color: 'var(--green)' },
              ].map(({ label, color }) => (
                <span key={label} style={{ fontSize: 10, fontWeight: 600,  padding: '3px 10px', borderRadius: 12, background: 'var(--bg3)', border: `1px solid ${color}`, color }}>
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {children}
          <SessionTimeoutWatcher />
        </div>
      </div>
    </div>
  );
}
