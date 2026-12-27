'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Table, Mono, Btn, Alert } from '@/components/ui/StatCard';
import { api } from '@/lib/api';
import { Plus, Trash2, Edit, AlertOctagon, HelpCircle } from 'lucide-react';
import toast from 'react-hot-toast';

interface LoanProduct {
  id: string;
  name: string;
  min_principal: string | number;
  max_principal: string | number;
  min_term_days: number;
  max_term_days: number;
  daily_interest_rate: string | number;
  initiation_fee_base: string | number;
  service_fee_monthly: string | number;
  active: boolean;
}

export default function LoanProductsPage() {
  const queryClient = useQueryClient();
  const [editingProduct, setEditingProduct] = useState<Partial<LoanProduct> | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  // Form error states
  const [rateError, setRateError] = useState<string | null>(null);
  const [feeError, setFeeError] = useState<string | null>(null);

  const { data: products, isLoading } = useQuery<LoanProduct[]>({
    queryKey: ['loan-products-list'],
    queryFn: () => api.get('/loans/products').then(res => res.data),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: any) => {
      if (payload.id) {
        return api.put(`/loans/products/${payload.id}`, payload);
      }
      return api.post('/loans/products', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loan-products-list'] });
      toast.success(editingProduct?.id ? 'Product updated successfully' : 'Product created successfully');
      setIsFormOpen(false);
      setEditingProduct(null);
    },
    onError: () => {
      toast.error('Failed to save loan product details');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/loans/products/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loan-products-list'] });
      toast.success('Product deactivated successfully');
    },
    onError: () => {
      toast.error('Failed to deactivate product');
    }
  });

  const handleEdit = (product: LoanProduct) => {
    setEditingProduct(product);
    setRateError(null);
    setFeeError(null);
    setIsFormOpen(true);
  };

  const handleCreate = () => {
    setEditingProduct({
      name: '',
      min_principal: 500,
      max_principal: 8000,
      min_term_days: 30,
      max_term_days: 180,
      daily_interest_rate: 0.0016, // NCR Max short term rate is approx 0.00166 daily (5% per month)
      initiation_fee_base: 150,
      service_fee_monthly: 60,
      active: true
    });
    setRateError(null);
    setFeeError(null);
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const dailyInterestRate = Number(formData.get('daily_interest_rate'));
    const serviceFeeMonthly = Number(formData.get('service_fee_monthly'));
    const initiationFeeBase = Number(formData.get('initiation_fee_base'));

    // 1. Enforce NCR Daily Interest Rate limit (5% per month = 0.166% per day = 0.00166)
    if (dailyInterestRate > 0.00166) {
      setRateError('Daily interest rate cannot exceed 0.00166 (statutory cap of 5% per month).');
      toast.error('NCR Compliance Violation: Interest rate too high.');
      return;
    }

    // 2. Enforce NCR Monthly Service Fee limit (R60 max)
    if (serviceFeeMonthly > 60) {
      setFeeError('Monthly service fee cannot exceed R60.');
      toast.error('NCR Compliance Violation: Monthly service fee exceeds R60 limit.');
      return;
    }

    // 3. Enforce NCR Initiation Fee limit (R1050 max)
    if (initiationFeeBase > 1050) {
      setFeeError('Initiation fee cannot exceed the statutory limit of R1050.');
      toast.error('NCR Compliance Violation: Initiation fee exceeds R1050 limit.');
      return;
    }

    const payload = {
      id: editingProduct?.id,
      name: formData.get('name') as string,
      minPrincipal: Number(formData.get('min_principal')),
      maxPrincipal: Number(formData.get('max_principal')),
      minTermDays: Number(formData.get('min_term_days')),
      maxTermDays: Number(formData.get('max_term_days')),
      dailyInterestRate,
      initiationFeeBase,
      serviceFeeMonthly,
      active: editingProduct?.id ? editingProduct.active : true
    };
    saveMutation.mutate(payload);
  };

  const rows = (products || []).map((p) => [
    <span key="n" className="font-bold text-[var(--text)]">{p.name}</span>,
    <Mono key="p">R{Number(p.min_principal).toLocaleString()} - R{Number(p.max_principal).toLocaleString()}</Mono>,
    <span key="t" className="text-gray-300 font-semibold">{p.min_term_days} - {p.max_term_days} Days</span>,
    <Mono key="r" color="var(--text)">{(Number(p.daily_interest_rate) * 100).toFixed(4)}% / day</Mono>,
    <Mono key="f">R{Number(p.initiation_fee_base).toLocaleString()} / R{Number(p.service_fee_monthly).toLocaleString()} pm</Mono>,
    <div key="act" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
      <Btn variant="secondary" size="sm" onClick={() => handleEdit(p)}>
        <Edit size={12} />
      </Btn>
      <Btn variant="danger" size="sm" onClick={() => deleteMutation.mutate(p.id)}>
        <Trash2 size={12} />
      </Btn>
    </div>
  ]);

  return (
    <AppShell title="NCR Settings > Loan Products">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* NCR Regulatory Warning Banner */}
        <Alert variant="info">
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ fontSize: 18 }}></span>
            <div>
              <strong style={{ display: 'block', marginBottom: 4, color: 'var(--text)' }}>National Credit Act (NCA) Regulations Enforced</strong>
              <span style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.5 }}>
                Under South African law, all micro-loans must strictly adhere to NCR stipulations. Interest rates for short-term transactions are capped at 5% per month (~0.166% daily). Monthly service fees are capped at R60. Initiation fees are capped at R1050.
              </span>
            </div>
          </div>
        </Alert>

        {/* Catalog List */}
        <Card 
          title="Active Loan Product Catalog"
          action={
            <Btn variant="primary" size="sm" onClick={handleCreate} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Plus size={14} />
              <span>Create Product</span>
            </Btn>
          }
        >
          <Table
            headers={['Product Name', 'Principal Limits (ZAR)', 'Term Limits', 'Daily Interest Rate', 'Fees (Init / Serv)', 'Actions']}
            rows={rows}
            loading={isLoading}
            emptyMsg="No loan products configured yet."
          />
        </Card>

        {/* Modal Form Overlay */}
        {isFormOpen && (
          <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 15, 26, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 20
          }}>
            <form onSubmit={handleSubmit} style={{
              background: 'var(--bg2)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              width: '100%',
              maxWidth: 520,
              padding: 30,
              boxShadow: '0 10px 40px rgba(0, 0, 0, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16
            }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
                  {editingProduct?.id ? 'Edit Loan Product' : 'Create Loan Product'}
                </h3>
                <p style={{ fontSize: 11, color: 'var(--text2)', marginTop: 4 }}>
                  Ensure parameters do not exceed South African NCR legal boundaries.
                </p>
              </div>

              {/* Product Name */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>Product Name</label>
                <input
                  name="name"
                  type="text"
                  required
                  defaultValue={editingProduct?.name}
                  style={{
                    background: 'var(--bg4)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    color: 'var(--text)',
                    fontSize: 12
                  }}
                  placeholder="e.g. Micro Payday Loan"
                />
              </div>

              {/* Limits Double Column */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>Min Principal (R)</label>
                  <input
                    name="min_principal"
                    type="number"
                    required
                    defaultValue={editingProduct ? Number(editingProduct.min_principal) : 500}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>Max Principal (R)</label>
                  <input
                    name="max_principal"
                    type="number"
                    required
                    defaultValue={editingProduct ? Number(editingProduct.max_principal) : 8000}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                </div>
              </div>

              {/* Term Double Column */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>Min Term (Days)</label>
                  <input
                    name="min_term_days"
                    type="number"
                    required
                    defaultValue={editingProduct?.min_term_days ?? 30}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>Max Term (Days)</label>
                  <input
                    name="max_term_days"
                    type="number"
                    required
                    defaultValue={editingProduct?.max_term_days ?? 180}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                </div>
              </div>

              {/* Rates Columns */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>
                    <span>Daily Interest Rate</span>
                    <span title="Max 0.00166 (5% / month)" style={{ cursor: 'help', display: 'inline-flex', alignItems: 'center', color: 'var(--text3)' }}>
                      <HelpCircle size={11} />
                    </span>
                  </label>
                  <input
                    name="daily_interest_rate"
                    type="number"
                    step="0.00001"
                    required
                    max="0.00166"
                    defaultValue={editingProduct ? Number(editingProduct.daily_interest_rate) : 0.0016}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                  {rateError && (
                    <span style={{ fontSize: 10, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 3 }}>
                      <AlertOctagon size={10} /> {rateError}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>
                    <span>Service Fee (Monthly R)</span>
                    <span title="Max R60 per month" style={{ cursor: 'help', display: 'inline-flex', alignItems: 'center', color: 'var(--text3)' }}>
                      <HelpCircle size={11} />
                    </span>
                  </label>
                  <input
                    name="service_fee_monthly"
                    type="number"
                    required
                    max="60"
                    defaultValue={editingProduct ? Number(editingProduct.service_fee_monthly) : 60}
                    style={{
                      background: 'var(--bg4)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 12px',
                      color: 'var(--text)',
                      fontSize: 12
                    }}
                  />
                </div>
              </div>

              {/* Initiation Fee */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>
                  <span>Base Initiation Fee (R)</span>
                  <span title="Max R1050" style={{ cursor: 'help', display: 'inline-flex', alignItems: 'center', color: 'var(--text3)' }}>
                    <HelpCircle size={11} />
                  </span>
                </label>
                <input
                  name="initiation_fee_base"
                  type="number"
                  required
                  max="1050"
                  defaultValue={editingProduct ? Number(editingProduct.initiation_fee_base) : 150}
                  style={{
                    background: 'var(--bg4)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    color: 'var(--text)',
                    fontSize: 12
                  }}
                />
                {feeError && (
                  <span style={{ fontSize: 10, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <AlertOctagon size={10} /> {feeError}
                  </span>
                )}
              </div>

              {/* Buttons Actions */}
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 12 }}>
                <Btn variant="secondary" onClick={() => setIsFormOpen(false)}>
                  Cancel
                </Btn>
                <Btn variant="primary" type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Saving...' : 'Save Product'}
                </Btn>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
