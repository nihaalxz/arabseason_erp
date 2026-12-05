/**
 * Centralized Route Constants for Arab Season ERP
 * Single source of truth for all application routes.
 */

export const ROUTES = {
  // Accounting & Accounts
  ACCOUNTING_DASHBOARD: '/accounting',
  CUSTOMERS: '/accounting/customers',
  VENDORS: '/accounting/vendors',
  ESTIMATIONS: '/accounting/estimations',
  ESTIMATIONS_NEW: '/accounting/estimations/new',
  ESTIMATION_EDIT: (id) => `/accounting/estimations/${id}/edit`,
  QUOTATIONS: '/accounting/quotations',
  QUOTATIONS_NEW: '/accounting/quotations/new',
  QUOTATION_EDIT: (id) => `/accounting/quotations/${id}/edit`,
  JOBS: '/jobs',
  INVOICES: '/invoices',
  INVOICES_NEW: '/invoices/new',
  INVOICE_EDIT: (id) => `/invoices/${id}/edit`,
  CREDIT_NOTES: '/credit-notes',
  CREDIT_NOTES_NEW: '/credit-notes/new',
  CREDIT_NOTE_EDIT: (id) => `/credit-notes/${id}/edit`,
  DELIVERY_NOTES: '/delivery-notes',
  DELIVERY_NOTES_NEW: '/delivery-notes/new',
  DELIVERY_NOTE_EDIT: (id) => `/delivery-notes/${id}/edit`,
  REPORTS: '/reports',
  SETTINGS: '/accounting/settings',
  USERS: '/accounting/users',

  // Office Book
  OFFICEBOOK: '/officebook',
  ENQUIRIES: '/officebook?tab=enquiries',
  PLANNING: '/officebook?tab=planning',
  EXPENSES: '/officebook?tab=expenses',
  BANKS: '/officebook?tab=bank_accounts',
  RECYCLE_BIN: '/officebook?tab=recycle_bin',

  // HR & Payroll
  HR: '/salary',
  SALARY: '/salary',

  // Search
  SEARCH: '/search',
}

export default ROUTES

