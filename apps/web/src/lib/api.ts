import axios from 'axios';

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: `${API_URL}/api`,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT from localStorage
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('lm_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-logout on 401
api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('lm_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Typed helpers
export const authApi = {
  login: (email: string, password: string) => api.post('/auth/login', { email, password }),
};

export const dashboardApi = {
  get: () => api.get('/dashboard'),
};

export const borrowersApi = {
  list: (params?: Record<string, string>) => api.get('/borrowers', { params }),
  get: (id: string) => api.get(`/borrowers/${id}`),
  create: (data: Record<string, unknown>) => api.post('/borrowers', data),
  verifyDha: (id: string) => api.post(`/borrowers/${id}/dha`),
  pullBankStatements: (id: string, data: Record<string, unknown>) => api.post(`/borrowers/${id}/bank-statements`, data),
};

export const loansApi = {
  list: (params?: Record<string, string>) => api.get('/loans', { params }),
  get: (id: string) => api.get(`/loans/${id}`),
  create: (data: Record<string, unknown>) => api.post('/loans', data),
  approve: (id: string) => api.post(`/loans/${id}/approve`),
  generateContract: (id: string, data?: Record<string, unknown>) => api.post(`/loans/${id}/contract`, data),
  createMandate: (id: string, data: Record<string, unknown>) => api.post(`/loans/${id}/mandate`, data),
  disburse: (id: string) => api.post(`/loans/${id}/disburse`),
  downloadDocument: (id: string, docType: string) => api.get(`/loans/${id}/document/${docType}`, { responseType: 'blob' }),
};

export const contractsApi = {
  sign: (loanId: string, data: Record<string, unknown>) => api.post(`/contracts/${loanId}/sign`, data),
  paidup: (loanId: string) => api.post(`/contracts/${loanId}/paidup`),
  downloadPdf: (loanId: string) => api.get(`/contracts/${loanId}/pdf`, { responseType: 'blob' }),
};

export const complianceApi = {
  summary: () => api.get('/compliance/summary'),
  form39Prefill: () => api.get('/compliance/form39/prefill'),
  form39Submit: (id: string) => api.post(`/compliance/form39/${id}/submit`),
  form40Prefill: () => api.get('/compliance/form40/prefill'),
  form40Submit: (id: string) => api.post(`/compliance/form40/${id}/submit`),
  assuranceList: () => api.get('/compliance/assurance'),
  assuranceCreate: (data: Record<string, unknown>) => api.post('/compliance/assurance', data),
  paidupList: () => api.get('/compliance/paidup'),
  submissions: () => api.get('/compliance/submissions'),
};

export const l700Api = {
  exports: () => api.get('/l700/exports'),
  generate: (month?: string) => api.post('/l700/generate', { month }),
  submit: (exportId: string) => api.post(`/l700/submit/${exportId}`),
  preview: () => api.get('/l700/preview'),
};

export const creditorsApi = {
  list: () => api.get('/creditors'),
  get: (id: string) => api.get(`/creditors/${id}`),
  create: (data: Record<string, unknown>) => api.post('/creditors', data),
};

export const fraudApi = {
  checks: () => api.get('/fraud/checks'),
  analyseStatement: (data: Record<string, unknown>) => api.post('/fraud/analyse-statement', data),
};

export const mandatesApi = {
  list: () => api.get('/mandates'),
  verify: (id: string) => api.get(`/mandates/${id}/verify`),
  cancel: (id: string) => api.post(`/mandates/${id}/cancel`),
  authenticateMock: (netcashRef: string) => api.post('/webhooks/netcash/mandate', { MandateReference: netcashRef, AuthStatus: 'Authenticated' }),
};

export const paymentsApi = {
  list: (params?: Record<string, string>) => api.get('/payments', { params }),
  record: (data: Record<string, unknown>) => api.post('/payments/record', data),
};

export const auditApi = {
  list: () => api.get('/audit'),
};

