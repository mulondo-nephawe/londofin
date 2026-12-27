/**
 * Single Source of Truth — Frontend RBAC Matrix (Pillar 02)
 * Enforced across Sidebar navigation filtering and route guards.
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
  | 'partner:portal'
  | 'dashboard:view'
  | 'borrowers:read'
  | 'loans:read'
  | 'contracts:manage'
  | 'mandates:manage'
  | 'payments:read'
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
    'partner:portal',
    'dashboard:view',
    'borrowers:read',
    'loans:read',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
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
    'loans:read',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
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
    'loans:read',
    'contracts:manage',
    'mandates:manage',
    'payments:read',
    'compliance:manage',
    'fraud:manage',
    'audit:read',
    'agent:field_capture',
  ],
  finance_officer: [
    'dashboard:view',
    'borrowers:read',
    'loans:read',
    'mandates:manage',
    'payments:read',
    'creditors:manage',
    'l700:manage',
    'audit:read',
  ],
  operations_specialist: [
    'dashboard:view',
    'borrowers:read',
    'loans:read',
    'contracts:manage',
    'mandates:manage',
    'compliance:manage',
    'l700:manage',
    'fraud:manage',
    'audit:read',
  ],
  office_clerk: ['dashboard:view', 'borrowers:read', 'loans:read', 'contracts:manage', 'payments:read'],
  field_agent: ['dashboard:view', 'borrowers:read', 'loans:read', 'agent:field_capture'],
  hr_officer: ['dashboard:view', 'audit:read', 'settings:manage'],
  logistics_driver: ['dashboard:view', 'agent:field_capture'],
  partner: ['partner:portal', 'creditors:manage', 'payments:read'],
  borrower: [],
};

export const ROUTE_PERMISSION_MAP: Record<string, Permission> = {
  '/super-admin': 'superadmin:manage',
  '/partner': 'partner:portal',
  '/agent': 'agent:field_capture',
  '/agents': 'settings:manage',
  '/leads': 'borrowers:read',
  '/borrowers': 'borrowers:read',
  '/loans': 'loans:read',
  '/contracts': 'contracts:manage',
  '/mandates': 'mandates:manage',
  '/payments': 'payments:read',
  '/payroll': 'payments:read',
  '/reports': 'payments:read',
  '/documents': 'compliance:manage',
  '/creditors': 'creditors:manage',
  '/capital': 'creditors:manage',
  '/compliance': 'compliance:manage',
  '/l700': 'l700:manage',
  '/fraud': 'fraud:manage',
  '/audit': 'audit:read',
  '/settings': 'settings:manage',
};

export function normalizeRole(rawRole?: string | null): Role {
  if (!rawRole) return 'office_clerk';
  return LEGACY_ROLE_MAP[rawRole.trim().toUpperCase()] || 'office_clerk';
}

export function hasPermission(rawRole: string | undefined | null, permission: Permission): boolean {
  const role = normalizeRole(rawRole);
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function canAccessRoute(rawRole: string | undefined | null, pathname: string): boolean {
  const match = Object.keys(ROUTE_PERMISSION_MAP).find(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!match) return true;
  return hasPermission(rawRole, ROUTE_PERMISSION_MAP[match]);
}
