import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: API_URL,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('borrower_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export const clientApi = {
  /**
   * Resolve tenant branding configuration by hostname.
   * 
   * Resolution order:
   * 1. Platform subdomain: lendgo.yourloanadmin.co.za → slug "lendgo"
   * 2. Custom domain: lendgo.africa → domain lookup in DB
   * 3. Localhost fallback: returns first active tenant (dev convenience)
   */
  getTenantByHostname: async (hostname: string) => {
    try {
      const cleanHost = hostname.split(':')[0]; // Strip port for dev
      const res = await api.get(`/api/tenants/resolve/${cleanHost}`);
      return res.data;
    } catch {
      // Fallback mock config for when API is unreachable (dev/demo)
      return {
        id: 'default-tenant-uuid',
        name: 'LendGo',
        slug: 'lendgo',
        domain: 'localhost',
        logoUrl: null,
        primaryColor: '#00B4D8',
        ncrNumber: 'NCRCP12345',
        calculatorConfig: {
          minAmount: 500,
          maxAmount: 8000,
          defaultAmount: 3000,
          minTerm: 1,
          maxTerm: 12,
          defaultTerm: 3,
        },
      };
    }
  },

  submitApplication: async (payload: {
    tenantId: string;
    idNumber: string;
    firstName: string;
    surname: string;
    mobile: string;
    email: string;
    monthlyNet: number;
    monthlyGross: number;
    monthlyExpenses: number;
    existingDebtPm: number;
    employerName: string;
    employmentType: string;
    principal: number;
    termMonths: number;
    debitDay: number;
    bankAccountNo: string;
    bankName: string;
    bankBranchCode: string;
    productId?: string;
  }) => {
    // 1. Create or ensure borrower is registered under tenant
    const borrowerRes = await api.post('/api/borrowers', {
      idNumber: payload.idNumber,
      firstName: payload.firstName,
      surname: payload.surname,
      mobile: payload.mobile,
      email: payload.email,
      monthlyNet: payload.monthlyNet,
      monthlyGross: payload.monthlyGross,
      monthlyExpenses: payload.monthlyExpenses,
      existingDebtPm: payload.existingDebtPm,
      employerName: payload.employerName,
      employmentType: payload.employmentType,
    }, {
      headers: {
        'x-tenant-slug': payload.tenantId,
      }
    });

    const borrowerId = borrowerRes.data.borrowerId;

    // 2. Submit statements pull mock / verify
    await api.post(`/api/borrowers/${borrowerId}/bank-statements`, {
      bankAccountNo: payload.bankAccountNo,
      consentToken: 'mock_consent',
    }, {
      headers: {
        'x-tenant-slug': payload.tenantId,
      }
    });

    // 3. Submit loan application
    const loanRes = await api.post('/api/loans', {
      borrowerId,
      principal: payload.principal,
      termMonths: payload.termMonths,
      loanPurpose: 'Personal White-Label Portal Use',
      debitDay: payload.debitDay,
      productId: payload.productId,
    }, {
      headers: {
        'x-tenant-slug': payload.tenantId,
      }
    });

    const loanId = loanRes.data.loanId;

    // 4. Create DebiCheck Mandate (simulated init)
    await api.post(`/api/loans/${loanId}/mandate`, {
      bankAccountNo: payload.bankAccountNo,
      bankBranchCode: payload.bankBranchCode,
      bankName: payload.bankName,
    }, {
      headers: {
        'x-tenant-slug': payload.tenantId,
      }
    });

    return loanRes.data;
  },
};
