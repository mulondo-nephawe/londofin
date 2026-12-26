'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi, api } from '@/lib/api';
import { AppShell } from '@/components/layout/AppShell';
import { StatCard } from '@/components/ui/StatCard';
import { LoanPipeline, RecentLoans, ComplianceWidget } from '@/components/dashboard/LoanPipeline';
import { formatCurrency } from '@/lib/utils';
import { CheckCircle2, Circle, Sparkles, ArrowRight } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();

  useEffect(() => {
    const userStr = localStorage.getItem('lm_user');
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user.role === 'SUPER_ADMIN') {
        router.push('/super-admin');
      }
    }
  }, [router]);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => dashboardApi.get().then(r => r.data),
    refetchInterval: 60_000,
  });

  const { data: tenant } = useQuery({
    queryKey: ['tenant-settings'],
    queryFn: () => api.get('/tenant-settings').then(res => res.data),
    staleTime: 5 * 60_000,
  });

  const stats = data?.loanStats;
  const col = data?.collectionStats;

  // Evaluate checklist completion state dynamically
  const profileSetup = !!(tenant?.name && tenant?.address && tenant?.ncrNumber);
  const logoSetup = !!tenant?.logoUrl;
  const ratesSetup = !!tenant?.landingPageConfig?.rates?.exampleAmount;
  const faqSetup = !!(tenant?.landingPageConfig?.faqs && tenant.landingPageConfig.faqs.length > 0);

  const checklistItems = [
    { label: 'Setup Company Profile', completed: profileSetup, desc: 'Configure company name, address, and NCR registration code.' },
    { label: 'Upload Brand Logo', completed: logoSetup, desc: 'Add a custom light-themed corporate logo for the site header.' },
    { label: 'Configure Example Rates', completed: ratesSetup, desc: 'Define baseline worked example parameters and calculator ranges.' },
    { label: 'Populate Landing FAQs', completed: faqSetup, desc: 'Add dynamic question & answer accordion items for prospective clients.' }
  ];

  const completedCount = checklistItems.filter(item => item.completed).length;
  const showChecklist = completedCount < 4;

  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (tenant && !isLoading) {
      const dismissed = localStorage.getItem('lm_welcome_dismissed');
      const incomplete = completedCount < 4;
      if (incomplete && !dismissed) {
        setShowModal(true);
      }
    }
  }, [tenant, isLoading, completedCount]);

  return (
    <AppShell title="Dashboard">
      {/* Onboarding Welcome Modal Dialog */}
      {showModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(7, 15, 26, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: 20,
        }}>
          <div style={{
            background: 'var(--bg2)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            width: '100%',
            maxWidth: 480,
            padding: 30,
            boxShadow: '0 10px 40px rgba(0, 0, 0, 0.4)',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <div style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--bg)',
                fontWeight: 800,
                fontSize: 16
              }}>LM</div>
            </div>

            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.025em' }}>
                Welcome to LoanMaster Pro!
              </h2>
              <p style={{ fontSize: 12, color: 'var(--text2)', marginTop: 6, lineHeight: 1.5 }}>
                Your multi-tenant workspace has been provisioned. Let's get your lending portal fully customized and ready for borrowers.
              </p>
            </div>

            {/* Checklist steps list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg3)', padding: 16, borderRadius: 12, border: '1px solid var(--border)' }}>
              {checklistItems.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {item.completed ? (
                    <CheckCircle2 size={15} style={{ color: '#00E676' }} />
                  ) : (
                    <Circle size={15} style={{ color: 'var(--text3)' }} />
                  )}
                  <span style={{ fontSize: 11.5, color: item.completed ? '#00E676' : 'var(--text)', textDecoration: item.completed ? 'line-through' : 'none', opacity: item.completed ? 0.7 : 1 }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
              <a
                href="/settings/website"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--bg)',
                  padding: '12px 20px',
                  borderRadius: 10,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: 'none',
                  textAlign: 'center',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(0, 180, 216, 0.2)',
                  transition: 'all 0.15s ease'
                }}
              >
                Let's Configure Branding
              </a>
              <button
                onClick={() => {
                  localStorage.setItem('lm_welcome_dismissed', 'true');
                  setShowModal(false);
                }}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--text2)',
                  padding: '11px 20px',
                  borderRadius: 10,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'center',
                  transition: 'all 0.15s ease'
                }}
              >
                Skip and Configure Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Getting Started Onboarding Checklist */}
      {showChecklist && (
        <div style={{
          background: 'var(--bg2)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          padding: '20px 24px',
          marginBottom: 20,
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)'
        }}>
          {/* Header row */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 12
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent)' }}>
                <Sparkles size={16} />
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  Getting Started Checklist
                </span>
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 4 }}>
                Complete these configuration items to launch your fully customized lending brand portal.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text)', background: 'var(--bg3)', padding: '4px 10px', borderRadius: 20, border: '1px solid var(--border)' }}>
                {completedCount}/4 Steps Done
              </span>
              <div style={{ width: 120, background: 'var(--bg3)', borderRadius: 10, height: 6, overflow: 'hidden' }}>
                <div style={{
                  width: `${(completedCount / 4) * 100}%`,
                  background: 'var(--accent)',
                  height: '100%',
                  transition: 'width 0.4s ease'
                }} />
              </div>
            </div>
          </div>

          {/* Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16
          }}>
            {checklistItems.map((item, idx) => (
              <div
                key={idx}
                style={{
                  background: item.completed ? 'rgba(0, 230, 118, 0.03)' : 'var(--bg3)',
                  border: item.completed ? '1px solid rgba(0, 230, 118, 0.15)' : '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: 125,
                  transition: 'all 0.2s ease',
                }}
                className="premium-card"
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ flexShrink: 0, marginTop: 2 }}>
                    {item.completed ? (
                      <CheckCircle2 size={16} style={{ color: '#00E676' }} />
                    ) : (
                      <Circle size={16} style={{ color: 'var(--text3)' }} />
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: item.completed ? '#00E676' : 'var(--text)',
                      textDecoration: item.completed ? 'line-through' : 'none',
                      opacity: item.completed ? 0.75 : 1
                    }}>
                      {item.label}
                    </span>
                    <span style={{ fontSize: 10.5, color: 'var(--text2)', lineHeight: 1.4 }}>
                      {item.desc}
                    </span>
                  </div>
                </div>

                {!item.completed && (
                  <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-start' }}>
                    <a
                      href="/settings/website"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: 'var(--accent)',
                        textDecoration: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      <span>Configure Setup</span>
                      <ArrowRight size={10} />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}


      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatCard label="Active Loan Book" value={formatCurrency(stats?.totalBook)} sub={`${stats?.activeLoans ?? '–'} accounts`} color="cyan" loading={isLoading} />
        <StatCard label="Arrears (30d+)" value={formatCurrency(stats?.totalArrears)} sub={`${stats?.arrears30 ?? '–'} accounts`} color="amber" loading={isLoading} />
        <StatCard label="Collection Rate" value={col ? `${col.collectionRate}%` : '–'} sub="DebiCheck TT1 verified" color="green" loading={isLoading} />
        <StatCard label="Pending Applications" value={stats?.pendingLoans ?? '–'} sub={`${stats?.approvedLoans ?? '–'} approved`} color="purple" loading={isLoading} />
      </div>

      <LoanPipeline pipeline={data?.pipeline} loading={isLoading} />

      <div className="grid grid-cols-2 gap-4">
        <RecentLoans loans={data?.recentLoans} loading={isLoading} />
        <ComplianceWidget />
      </div>
    </AppShell>
  );
}
