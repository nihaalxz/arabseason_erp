/**
 * Centralized Permission & Access Control Registry for Arab Season ERP
 */

export const PERMISSIONS = {
  // ── Office Book Module ──
  OFFICEBOOK_SHELF: 'cashbook',
  CASHBOOK_SHELF: 'cashbook',
  EXPENSES: 'expenses',
  LABOUR: 'labour',
  ENQUIRIES: 'enquiries',
  PROJECT_PLANNING: 'planning',
  BANKS: 'banks',
  RECYCLE_BIN: 'recycle_bin',

  // ── Accounting Module ──
  ACCOUNTING_DASHBOARD: 'accounting',
  CUSTOMERS: 'customers',
  VENDORS: 'vendors',
  ESTIMATIONS: 'estimations',
  QUOTATIONS: 'quotations',
  INVOICES: 'invoices',
  CREDIT_NOTES: 'credit_notes',
  JOB_ORDERS: 'jobs',
  DELIVERY_NOTES: 'delivery_notes',
  REPORTS: 'reports',
  ACCOUNTING_SETTINGS: 'accounting_settings',

  // ── HR Module ──
  SALARY: 'salary',
}

export const MODULE_PERMISSION_GROUPS = [
  {
    moduleId: 'officebook',
    title: 'Office Book & Operations',
    description: 'Office Books, Petty Cash, Enquiries, Planning, Expenses & Labour',
    permissions: [
      { key: 'cashbook', label: 'Office Book View', description: 'Access Office Book module and ledger overview', defaultRoute: '/officebook' },
      { key: 'cash_staff', label: 'Cash Staff (Restricted)', description: 'Restrict user to own petty cash allowance & expense entries', defaultRoute: '/officebook' },
      { key: 'expenses', label: 'Company Expenses', description: 'View and manage company expenses', defaultRoute: '/officebook?tab=expenses' },
      { key: 'labour', label: 'Labour Payments', description: 'Manage worker and labour costs', defaultRoute: '/officebook?tab=labour' },
      { key: 'salesmen', label: 'Salesmen Ledger', description: 'View sales representatives, deal tracking and commission statements', defaultRoute: '/officebook?tab=salesmen' },
      { key: 'enquiries', label: 'Enquiries & CRM', description: 'Manage client inquiries, leads & RFQs', defaultRoute: '/officebook?tab=enquiries' },
      { key: 'planning', label: 'Project Planning', description: 'Manage project schedule, gantt and tasks', defaultRoute: '/officebook?tab=planning' },
      { key: 'banks', label: 'Bank & Cash Accounts', description: 'Manage company bank and petty cash accounts', defaultRoute: '/officebook?tab=bank_accounts' },
      { key: 'recycle_bin', label: 'Office Book Recycle Bin', description: 'View and restore deleted Office Book items', defaultRoute: '/officebook?tab=recycle_bin' },
    ]
  },
  {
    moduleId: 'accounting',
    title: 'Accounting & Sales',
    description: 'Invoicing, Billing, Job Orders, Delivery Notes, Balances & Financials',
    permissions: [
      { key: 'accounting', label: 'Accounting Dashboard', description: 'Accounting overview, metrics and KPI stats', defaultRoute: '/accounting' },
      { key: 'customers', label: 'Customers', description: 'Customer directory, statements and balances', defaultRoute: '/accounting/customers' },
      { key: 'vendors', label: 'Vendors', description: 'Vendor directory, statements and payables', defaultRoute: '/accounting/vendors' },
      { key: 'estimations', label: 'Estimations', description: 'Cost sheet estimation builder and approvals', defaultRoute: '/accounting/estimations' },
      { key: 'quotations', label: 'Quotations', description: 'Create and issue client price quotations', defaultRoute: '/accounting/quotations' },
      { key: 'invoices', label: 'Tax Invoices', description: 'Issue VAT tax invoices and payment tracking', defaultRoute: '/invoices' },
      { key: 'credit_notes', label: 'Credit Notes', description: 'Generate customer returns and credit notes', defaultRoute: '/credit-notes' },
      { key: 'jobs', label: 'Job Orders', description: 'Create and track production job orders', defaultRoute: '/jobs' },
      { key: 'delivery_notes', label: 'Delivery Notes', description: 'Generate delivery challans and dispatch notes', defaultRoute: '/delivery-notes' },
      { key: 'reports', label: 'Financial Reports', description: 'Ledgers, trial balances, statements and cash flows', defaultRoute: '/reports' },
      { key: 'accounting_settings', label: 'Accounting Settings', description: 'Tax configurations, bank accounts and workspace settings', defaultRoute: '/accounting/settings' },
    ]
  },
  {
    moduleId: 'hr',
    title: 'HR & Payroll',
    description: 'Employee Salaries, Payroll Vouchers & Timesheets',
    permissions: [
      { key: 'salary', label: 'Salary & Payroll', description: 'Staff payroll, salary vouchers and timesheets', defaultRoute: '/salary' },
    ]
  }
]

/**
 * Quick Role Presets for User Management
 */
export const ROLE_PRESETS = {
  Admin: {
    label: 'Administrator',
    description: 'Full, unrestricted access to all modules, pages and administration',
    permissions: 'ALL'
  },
  Accountant: {
    label: 'Accountant',
    description: 'Full access to Accounting & Cashbook ledgers and financial reports',
    permissions: [
      'accounting', 'customers', 'vendors', 'estimations', 'quotations',
      'invoices', 'credit_notes', 'salary', 'reports', 'accounting_settings',
      'cashbook', 'expenses', 'labour', 'salesmen', 'banks', 'recycle_bin'
    ]
  },
  Operations: {
    label: 'Operations / Project Manager',
    description: 'Access to CRM enquiries, job orders, project planning and delivery notes',
    permissions: [
      'dashboard', 'enquiries', 'jobs', 'planning', 'delivery_notes',
      'customers', 'quotations', 'estimations'
    ]
  },
  Staff: {
    label: 'Staff / Viewer',
    description: 'Standard access for operations tracking',
    permissions: [
      'dashboard', 'enquiries', 'jobs', 'delivery_notes'
    ]
  },
  Custom: {
    label: 'Custom Role',
    description: 'Manually select granular module and page permissions',
    permissions: []
  }
}

/**
 * Check if a user is an administrator
 */
export const isUserAdmin = (user) => {
  if (!user) return false
  return Boolean(user.role === 'Admin' || user.is_admin || user.is_superuser)
}

/**
 * Check if the currently active user is an administrator
 * @param {Object} [userProp] - Optional user object to test. If omitted, reads from localStorage.
 */
export const isCurrentUserAdmin = (userProp = null) => {
  if (userProp && typeof userProp === 'object') {
    return isUserAdmin(userProp)
  }
  try {
    const raw = localStorage.getItem('user')
    if (raw) {
      const u = JSON.parse(raw)
      return isUserAdmin(u)
    }
  } catch (e) {
    // ignore json error
  }
  return false
}

export const isUserCashStaff = (user) => {
  if (!user || isUserAdmin(user)) return false
  const list = (user.access_list || []).map(x => String(x).toLowerCase())
  return list.includes('cash_staff') || list.includes('cashbook_staff')
}

/**
 * Universal Permission Evaluator
 */
export const canAccessPermission = (user, permissionKey) => {
  if (!user) return false
  if (isUserAdmin(user)) return true

  const list = (user.access_list || []).map(x => String(x).toLowerCase())

  // If asking for a specific permission
  if (!permissionKey) return true
  const key = String(permissionKey).toLowerCase()

  if (key === 'cashbook' || key === 'officebook') {
    return list.includes('cashbook') || list.includes('officebook') || isUserCashStaff(user)
  }

  if (key === 'cash_staff' || key === 'cashbook_staff') {
    return isUserCashStaff(user)
  }

  if (key === 'expenses') {
    return list.includes('expenses') || isUserCashStaff(user)
  }

  return list.includes(key)
}

/**
 * Check if user has access to at least one page in a top-level module (officebook, accounting, hr)
 */
export const hasModuleAccess = (user, moduleId) => {
  if (!user) return false
  if (isUserAdmin(user)) return true
  let mod = moduleId ? moduleId.toLowerCase() : ''
  if (mod === 'cashbook') mod = 'officebook'

  const group = MODULE_PERMISSION_GROUPS.find(g => g.moduleId.toLowerCase() === mod)
  if (!group) return false

  return group.permissions.some(p => canAccessPermission(user, p.key))
}

/**
 * Get the first accessible route for a user in a given module
 */
export const getFirstAccessibleRoute = (user, moduleId) => {
  if (!user) return '/login'
  let mod = moduleId ? moduleId.toLowerCase() : ''
  if (mod === 'cashbook') mod = 'officebook'
  const group = MODULE_PERMISSION_GROUPS.find(g => g.moduleId.toLowerCase() === mod)
  if (!group) return '/officebook'

  if (isUserAdmin(user)) {
    return group.permissions[0]?.defaultRoute || '/officebook'
  }

  const allowed = group.permissions.find(p => canAccessPermission(user, p.key))
  return allowed ? allowed.defaultRoute : '/officebook'
}

/**
 * Get the initial landing page for a user after login based on their permissions
 */
export const getUserInitialRoute = (user) => {
  if (!user) return '/login'
  if (isUserAdmin(user)) return '/officebook'

  if (hasModuleAccess(user, 'officebook')) {
    return getFirstAccessibleRoute(user, 'officebook')
  }
  if (hasModuleAccess(user, 'accounting')) {
    return getFirstAccessibleRoute(user, 'accounting')
  }
  if (hasModuleAccess(user, 'hr')) {
    return getFirstAccessibleRoute(user, 'hr')
  }
  return '/officebook'
}
