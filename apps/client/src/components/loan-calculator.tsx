'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTenant } from '@/contexts/tenant-context';
import { api } from '@/lib/api';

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

export function LoanCalculator() {
  const router = useRouter();
  const tenant = useTenant();

  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<LoanProduct | null>(null);
  
  const [amount, setAmount] = useState(3000);
  const [termDays, setTermDays] = useState(30);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const host = window.location.hostname;
        const res = await api.get(`/api/tenants/resolve/${host}/products`);
        setProducts(res.data || []);
        if (res.data && res.data.length > 0) {
          const defaultProd = res.data[0];
          setSelectedProduct(defaultProd);
          setAmount(Number(defaultProd.min_principal) + 1000);
          setTermDays(defaultProd.min_term_days);
        }
      } catch (err) {
        console.error('Failed to load products', err);
      }
    };
    fetchProducts();
  }, []);

  const handleProductChange = (prodId: string) => {
    const prod = products.find(p => p.id === prodId);
    if (prod) {
      setSelectedProduct(prod);
      setAmount(Number(prod.min_principal));
      setTermDays(prod.min_term_days);
    }
  };

  // Fallback defaults if products aren't loaded yet
  const minAmount = selectedProduct ? Number(selectedProduct.min_principal) : 500;
  const maxAmount = selectedProduct ? Number(selectedProduct.max_principal) : 8000;
  const minTerm = selectedProduct ? selectedProduct.min_term_days : 30;
  const maxTerm = selectedProduct ? selectedProduct.max_term_days : 90;
  const dailyRate = selectedProduct ? Number(selectedProduct.daily_interest_rate) : 0.0015;

  // NCA compliant fee calculations (simulated client side)
  const initiationFee = selectedProduct ? Number(selectedProduct.initiation_fee_base) : 150;
  const monthlyServiceFee = selectedProduct ? Number(selectedProduct.service_fee_monthly) : 60;
  const monthsCeil = Math.ceil(termDays / 30);
  const serviceFee = monthlyServiceFee * monthsCeil;
  
  const interest = Math.round(amount * dailyRate * termDays);
  const totalRepayment = amount + initiationFee + serviceFee + interest;

  const handleApply = () => {
    // Save selected values to localstorage for the apply page
    localStorage.setItem('apply_product_id', selectedProduct?.id || '');
    localStorage.setItem('apply_principal', String(amount));
    localStorage.setItem('apply_term_days', String(termDays));
    router.push('/apply');
  };

  return (
    <div className="w-full max-w-md mx-auto p-6 bg-white rounded-2xl shadow-xl border border-gray-100/80">
      <h3 className="text-xl font-bold text-gray-800 mb-6 text-center">Customize Your Loan</h3>

      {/* Product Dropdown Select */}
      {products.length > 0 && (
        <div className="mb-6">
          <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-widest block mb-2 font-semibold">
            Select Loan Option
          </label>
          <select
            value={selectedProduct?.id || ''}
            onChange={(e) => handleProductChange(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-[#f8fafc] text-xs font-bold text-[#0B1628] focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-sky-400 transition-all cursor-pointer"
          >
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Amount Slider */}
      <div className="mb-6">
        <div className="flex justify-between items-center mb-2">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Borrow Amount</label>
          <span className="text-xl font-black text-gray-900">R {amount.toLocaleString()}</span>
        </div>
        <input
          type="range"
          min={minAmount}
          max={maxAmount}
          step={100}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer"
          style={{ accentColor: tenant.primaryColor }}
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1 font-mono">
          <span>R {minAmount}</span>
          <span>R {maxAmount}</span>
        </div>
      </div>

      {/* Term Slider */}
      <div className="mb-6">
        <div className="flex justify-between items-center mb-2">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Repayment Term</label>
          <span className="text-xl font-black text-gray-900">{termDays} Days ({monthsCeil} {monthsCeil > 1 ? 'Months' : 'Month'})</span>
        </div>
        <input
          type="range"
          min={minTerm}
          max={maxTerm}
          step={5}
          value={termDays}
          onChange={(e) => setTermDays(Number(e.target.value))}
          className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer"
          style={{ accentColor: tenant.primaryColor }}
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1 font-mono">
          <span>{minTerm} Days</span>
          <span>{maxTerm} Days</span>
        </div>
      </div>

      {/* Fee Disclosure List */}
      <div className="bg-gray-50/70 rounded-xl p-4 space-y-3 mb-6 border border-gray-100">
        <div className="flex justify-between text-xs text-gray-600">
          <span>Principal Amount</span>
          <span className="font-semibold text-gray-900 font-mono">R {amount.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-xs text-gray-600">
          <span>Initiation Fee (NCA S101)</span>
          <span className="font-semibold text-gray-900 font-mono">R {initiationFee.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-xs text-gray-600">
          <span>Service Fee (NCA S102)</span>
          <span className="font-semibold text-gray-900 font-mono">R {serviceFee.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-xs text-gray-600">
          <span>Estimated Interest ({(dailyRate * 100).toFixed(2)}% / day)</span>
          <span className="font-semibold text-gray-900 font-mono">R {interest.toFixed(2)}</span>
        </div>
        <div className="h-px bg-gray-200" />
        <div className="flex justify-between text-sm text-gray-800 font-bold">
          <span>Total Repayment Amount</span>
          <span className="text-lg font-black text-amber-500 font-mono">R {totalRepayment.toFixed(2)}</span>
        </div>
      </div>

      {/* Submit Button */}
      <button
        onClick={handleApply}
        className="w-full py-4 rounded-xl text-white font-bold text-sm tracking-wide shadow-md transition-all hover:brightness-105 active:scale-95"
        style={{ backgroundColor: tenant.primaryColor }}
      >
        Apply Online Now →
      </button>
      <div className="text-center text-[10px] text-gray-400 mt-3 font-medium">
        NCR Registration Required · Direct Bank-to-Bank Encrypted Clearing
      </div>
    </div>
  );
}
