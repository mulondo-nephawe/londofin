/**
 * Single Source of Truth — Enterprise RBAC Matrix (Pillar 02)
 * Shared role definitions and permission checks across API & portals.
 */

export type Role =
  | 'superadmin'
  | 'partner'
  | 'owner'
  | 'manager'
  | 'office_clerk'
  | 'finance_officer'
  | 'operations_specialist'
  | 'hr_officer'
  | 'logistics_driver'
  | 'field_agent'
  | 'borrower';

export type Permission =
  | 'superadmin:manage'
  | 'tenants:manage'
  | 'partners:verify'
  | 'partner:portal'
  | 'dashboard:view'
  | 'borrowers:read'
  | 'borrowers:write'
  | 'loans:read'
  | 'loans:write'
  | 'loans:approve'
  | 'loans:disburse'
  | 'loans:dual_approve'
  | 'contracts:manage'
  | 'mandates:manage'
  | 'payments:read'
  | 'payments:write'
  | 'creditors:manage'
  | 'compliance:manage'
  | 'l700:manage'
  | 'fraud:manage'
  | 'audit:read'
  | 'settings:manage'
  | 'agent:field_capture';

const LEGACY_ROLE_MAP: Record<string, Role> = {
  SUPER_ADMIN: 'superadmin',
  SUPERADMIN: 'superadmin',
  ADMIN: 'owner',
  OWNER: 'owner',
  MANAGER: 'manager',
  LOAN_OFFICER: 'field_agent',
  FIELD_AGENT: 'field_agent',
  AGENT: 'field_agent',
  OFFICE_CLERK: 'office_clerk',
  CLERK: 'office_clerk',
  FINANCE: 'finance_officer',
  FINANCE_OFFICER: 'finance_officer',
  COMPLIANCE: 'operations_specialist',
  COMPLIANCE_OFFICER: 'operations_specialist',
  OPERATIONS_SPECIALIST: 'operations_specialist',
  HR_OFFICER: 'hr_officer',
  LOGISTICS_DRIVER: 'logistics_driver',
  PARTNER: 'partner',
  SUPPLIER: 'partner',
  CREDITOR: 'partner',
  BORROWER: 'borrower',
};

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  superadmin: [
    'superadmin:manage',
    'tenants:manage',
    'partners:verify',
    'partner:portal',
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'loans:approve',
    'loans:disburse',
    'loans:dual_approve',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
    'payments:write',
    'creditors:manage',
    'compliance:manage',
    'l700:manage',
    'fraud:manage',
    'audit:read',
    'settings:manage',
    'agent:field_capture',
  ],
  owner: [
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'loans:approve',
    'loans:disburse',
    'loans:dual_approve',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
    'payments:write',
    'creditors:manage',
    'compliance:manage',
    'l700:manage',
    'fraud:manage',
    'audit:read',
    'settings:manage',
    'agent:field_capture',
  ],
  manager: [
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'loans:approve',
    'loans:dual_approve',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
    'payments:write',
    'compliance:manage',
    'fraud:manage',
    'audit:read',
    'agent:field_capture',
  ],
  finance_officer: [
    'dashboard:view',
    'borrowers:read',
    'loans:read',
    'loans:disburse',
    'loans:dual_approve',
    'mandates:manage',
    'payments:read',
    'payments:write',
    'creditors:manage',
    'l700:manage',
    'audit:read',
  ],
  operations_specialist: [
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'contracts:manage',
    'mandates:manage',
    'compliance:manage',
    'l700:manage',
    'fraud:manage',
    'audit:read',
  ],
  office_clerk: [
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'contracts:manage',
    'payments:read',
  ],
  field_agent: [
    'dashboard:view',
    'borrowers:read',
    'borrowers:write',
    'loans:read',
    'loans:write',
    'agent:field_capture',
  ],
  hr_officer: ['dashboard:view', 'audit:read', 'settings:manage'],
  logistics_driver: ['dashboard:view', 'agent:field_capture'],
  partner: ['partner:portal', 'creditors:manage', 'payments:read'],
  borrower: [],
};

export function normalizeRole(rawRole?: string | null): Role {
  if (!rawRole) return 'office_clerk';
  const upper = rawRole.trim().toUpperCase();
  return LEGACY_ROLE_MAP[upper] || 'office_clerk';
}

export function hasPermission(rawRole: string | undefined | null, permission: Permission): boolean {
  const role = normalizeRole(rawRole);
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
