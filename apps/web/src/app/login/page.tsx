'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@loanmaster.co.za');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await authApi.login(email, password);
      localStorage.setItem('lm_token', data.token);
      localStorage.setItem('lm_user', JSON.stringify(data.user));
      toast.success(`Welcome, ${data.user.name}`);
      if (data.user.role === 'SUPER_ADMIN') {
        router.push('/super-admin');
      } else {
        router.push('/');
      }
    } catch {
      toast.error('Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
      <div style={{ background: 'var(--bg2)', border: '1px solid rgba(0,212,255,.15)', borderRadius: 16, padding: '40px 36px', width: 400 }}>
        <div className="flex items-center gap-3 mb-8">
          <div style={{ width: 36, height: 36, background: 'var(--accent)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', fontWeight: 700, fontSize: 14 }}>LM</div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>LoanMaster Pro</div>
            <div style={{ fontSize: 10, color: 'var(--text2)', }}>NCR CP-12345 · NCA 2005</div>
          </div>
        </div>

        <form onSubmit={handleLogin}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 10, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '.6px', display: 'block', marginBottom: 4 }}>Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              style={{ width: '100%', background: 'var(--bg3)', border: '1px solid rgba(0,212,255,.15)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13, outline: 'none' }}
              required
            />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 10, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '.6px', display: 'block', marginBottom: 4 }}>Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Admin@2025!"
              style={{ width: '100%', background: 'var(--bg3)', border: '1px solid rgba(0,212,255,.15)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13, outline: 'none' }}
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            style={{ width: '100%', background: 'var(--accent)', border: 'none', borderRadius: 8, padding: '10px', color: '#000', fontWeight: 700, fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? .7 : 1 }}
          >
            {loading ? 'Signing in…' : 'Sign In →'}
          </button>
        </form>

        <div style={{ marginTop: 20, fontSize: 11, color: 'var(--text3)', textAlign: 'center' }}>
          Default: admin@loanmaster.co.za / Admin@2025!
        </div>
      </div>
    </div>
  );
}
