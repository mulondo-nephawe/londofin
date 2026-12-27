'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '@/lib/api';
import { AppShell } from '@/components/layout/AppShell';
import { StatCard, Btn } from '@/components/ui/StatCard';
import { LoanPipeline, RecentLoans, ComplianceWidget } from '@/components/dashboard/LoanPipeline';
import { formatCurrency } from '@/lib/utils';
import Link from 'next/link';
import { Plus, Smartphone } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();

  useEffect(() => {
    const userStr = localStorage.getItem('lm_user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user.role === 'SUPER_ADMIN') {
          router.push('/super-admin');
        }
      } catch {
        // Ignore parse error
      }
    }
  }, [router]);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => dashboardApi.get().then((r) => r.data),
    refetchInterval: 60_000,
  });

  const stats = data?.loanStats;
  const col = data?.collectionStats;

  return (
    <AppShell
      title="Operations Overview"
      subtitle="Live portfolio book, collections telemetry, and NCA statutory compliance"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/agent">
            <Btn variant="secondary" size="sm">
              <Smartphone className="h-3.5 w-3.5" />
              Field Onboarding
            </Btn>
          </Link>
          <Link href="/loans/new">
            <Btn variant="primary" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Originate Loan
            </Btn>
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Loan Book"
          value={formatCurrency(stats?.totalBook)}
          sub={`${stats?.activeLoans ?? 0} active facilities`}
          loading={isLoading}
        />
        <StatCard
          label="Arrears (30d+)"
          value={formatCurrency(stats?.totalArrears)}
          sub={`${stats?.arrears30 ?? 0} accounts in arrears`}
          loading={isLoading}
        />
        <StatCard
          label="Collection Rate"
          value={col ? `${col.collectionRate}%` : '—'}
          sub="DebiCheck TT1 & EFT verified"
          loading={isLoading}
        />
        <StatCard
          label="Pending Applications"
          value={stats?.pendingLoans ?? 0}
          sub={`${stats?.approvedLoans ?? 0} approved awaiting payout`}
          loading={isLoading}
        />
      </div>

      <LoanPipeline pipeline={data?.pipeline} loading={isLoading} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RecentLoans loans={data?.recentLoans} loading={isLoading} />
        <ComplianceWidget />
      </div>
    </AppShell>
  );
}
