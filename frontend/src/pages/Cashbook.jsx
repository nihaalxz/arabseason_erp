import { useState, useEffect, useMemo, useCallback, useRef, Children } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams, Navigate, useNavigate, useOutletContext } from 'react-router-dom'
import { useSettings } from '../contexts/SettingsContext'
import { getIsDarkMode, applyTheme, toggleTheme } from '../utils/theme'
import { 
  Plus, Minus, RefreshCw, AlertCircle, AlertTriangle, Trash2, Edit, 
  Settings as SettingsIcon, UserPlus, CloudUpload, Download, 
  Search, ChevronDown, Check, X, Image as ImageIcon,
  Calendar, FileSpreadsheet, Eye, ArrowLeft, MoreVertical,
  SlidersHorizontal, BookOpen, ChevronRight, Landmark,
  ArrowUpRight, ArrowDownRight, TrendingUp, Filter, Building2, CreditCard,
  Users, User, Wallet, Receipt, Banknote, Squares2X2
} from '../components/icons'
import { 
  ArrowRight, Moon, Sun, 
  BookMarked, ChevronLeft, ChevronRight as LucideChevronRight, 
  ChevronDown as LucideChevronDown, ArrowLeftRight, ArrowUpDown, 
  ArrowDownLeft,
  Settings as LucideSettings, Settings2, ShieldCheck, LayoutDashboard,
  ArrowUpRight as LucideArrowUpRight,
  ArrowDownRight as LucideArrowDownRight,
  TrendingUp as LucideTrendingUp,
  Landmark as LucideLandmark,
  Wallet as LucideWallet,
  CreditCard as LucideCreditCard,
  Building2 as LucideBuilding2,
  Users as LucideUsers,
  UserCheck as LucideUserCheck,
  User as LucideUser,
  Receipt as LucideReceipt,
  Banknote as LucideBanknote,
  SlidersHorizontal as LucideSlidersHorizontal,
  Download as LucideDownload,
  Filter as LucideFilter,
  Search as LucideSearch,
  FileSpreadsheet as LucideFileSpreadsheet,
  Coins, Briefcase, Pencil, Phone, Mail, Paperclip, HardHat, Clock,
  Menu as LucideMenu, Library
} from 'lucide-react'
import api from '../api'
import Modal from '../components/common/Modal'
import SkeletonLoader from '../components/common/SkeletonLoader'
import DynamicCustomFields from '../components/common/DynamicCustomFields'
import CashbookSelect from '../components/common/CashbookSelect'
import CustomerCombobox from '../components/common/CustomerCombobox'
import VendorCombobox from '../components/common/VendorCombobox'
import BankNameCombobox from '../components/common/BankNameCombobox'
import { handlePdfResponse } from '../utils/pdfDownload'
import { buildEntryVoucherPayload } from '../utils/cashbookPdfGenerator'
import VoucherPreviewModal from '../components/cashbook/common/VoucherPreviewModal'
import { showConfirm, showError, showWarning, showSuccess } from '../utils/swal'
import RecycleBin from './RecycleBin'
import { canAccessPermission, hasModuleAccess, isUserAdmin, isUserCashStaff } from '../constants/permissions'
import CashbookJobOrders from '../components/cashbook/CashbookJobOrders'
import CashbookLabour from '../components/cashbook/CashbookLabour'
import PersonalCashLedger from '../components/cashbook/PersonalCashLedger'
import BookEntryModal from '../components/cashbook/BookEntryModal'
import CashbookEntryModal from '../components/cashbook/CashbookEntryModal'
import AppShell from '../components/cashbook/cred/AppShell'
import TopBar from '../components/cashbook/cred/TopBar'
import BottomNav from '../components/cashbook/cred/BottomNav'
import SideRail from '../components/cashbook/cred/SideRail'
import CredHomeView from '../components/cashbook/cred/pages/CredHomeView'
import CredBooksView from '../components/cashbook/cred/pages/CredBooksView'
import CredOverviewView from '../components/cashbook/cred/pages/CredOverviewView'
import CredMoreView from '../components/cashbook/cred/pages/CredMoreView'
import CredCashLedgerView from '../components/cashbook/cred/pages/CredCashLedgerView'
import CredListPageView from '../components/cashbook/cred/pages/CredListPageView'
import CredExpensesView from '../components/cashbook/cred/pages/CredExpensesView'
import CredCustomersView from '../components/cashbook/cred/pages/CredCustomersView'
import CredVendorsView from '../components/cashbook/cred/pages/CredVendorsView'
import CredSalesmenView from '../components/cashbook/cred/pages/CredSalesmenView'
import CredAccountsView from '../components/cashbook/cred/pages/CredAccountsView'
import CredCustomerChartView from '../components/cashbook/cred/pages/CredCustomerChartView'
import CredAssignedJobOrdersView from '../components/cashbook/cred/pages/CredAssignedJobOrdersView'
import CredVendorPriceChartView from '../components/cashbook/cred/pages/CredVendorPriceChartView'
import CredLabourChartView from '../components/cashbook/cred/pages/CredLabourChartView'
import CredMyHistoryView from '../components/cashbook/cred/pages/CredMyHistoryView'
import Snackbar from '../components/cashbook/cred/Snackbar'
import Enquiries from './Enquiries'
import ProjectPlanning from '../components/planning/ProjectPlanning'

const DURATION_CHOICES = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '14d', label: 'Last 14 Days' },
  { id: '28d', label: 'Last 28 Days' },
  { id: 'this_month', label: 'This Month' },
]

const MONTHS_LIST = [
  ['Jan', 1, 'January'],
  ['Feb', 2, 'February'],
  ['Mar', 3, 'March'],
  ['Apr', 4, 'April'],
  ['May', 5, 'May'],
  ['Jun', 6, 'June'],
  ['Jul', 7, 'July'],
  ['Aug', 8, 'August'],
  ['Sep', 9, 'September'],
  ['Oct', 10, 'October'],
  ['Nov', 11, 'November'],
  ['Dec', 12, 'December']
]

const PAYMENT_MODES = [
  'All', 'Petty Cash', 'Bank Transfer'
]

const DEFAULT_CATEGORIES = [
  'General', 'Food', 'Petrol', 'Rent', 'Sales', 'Customer Payment', 
  'Office Supplies', 'Salary Advance', 'Maintenance', 'Utility'
]
const CATEGORIES = ['All', ...DEFAULT_CATEGORIES]

const POPULAR_BANKS = [
  'Al Rajhi Bank',
  'SNB AlAhli (National Commercial Bank)',
  'Riyad Bank',
  'Alinma Bank',
  'Banque Saudi Fransi',
  'Arab National Bank (ANB)',
  'Saudi Awwal Bank (SAB)',
  'Bank AlJazira',
  'Bank Albilad',
  'Gulf International Bank (GIB)'
]

const EXPENSE_CATEGORY_GROUPS = {
  Project: [
    'Materials',
    'Labor / Wages',
    'Subcontractor',
    'Equipment & Machinery',
    'Equipment & Tools',
    'Transportation & Logistics',
    'Project - Other'
  ],
  Salary: [
    'Salary',
    'Staff Salary',
    'Worker Wages',
    'Salary Advance',
    'Bonus / Incentive',
    'Allowance',
    'End of Service'
  ],
  Company: [
    'Company',
    'Office Supplies',
    'Rent & Facilities',
    'Utilities',
    'Maintenance',
    'Software & Subscriptions',
    'Marketing & Advertising',
    'Legal & Professional Fees'
  ],
  Venture: [
    'Venture',
    'Venture Investment',
    'Business Development',
    'Partnership Share',
    'Consulting'
  ],
  Other: [
    'Other',
    'General',
    'Food',
    'Petrol',
    'Fuel & Transportation',
    'Travel & Lodging',
    'Miscellaneous'
  ]
}

// Outgoing payment financial channel classification
const isBankEntry = (entry) => {
  if (!entry) return false
  if (entry.bank_account || entry.bank_account_name) return true
  const mode = (entry.payment_mode || '').trim().toLowerCase()
  return mode === 'bank transfer' || mode === 'card' || mode === 'cheque' || mode === 'online'
}

const isCashInHandEntry = (entry) => {
  if (!entry) return false
  if (entry.petty_cash_account || entry.petty_cash_account_name) return true
  const mode = (entry.payment_mode || '').trim().toLowerCase()
  return mode === 'petty cash' || mode === 'cash' || mode === 'self account' || !mode || mode === 'cash (general)' || mode === 'by hand'
}

// Cashbook Book Icon using Heroicons BookOpen
const CashbookIcon = ({ size = 20, color = '#22C55E' }) => (
  <BookOpen size={size} color={color} style={{ flexShrink: 0 }} />
)

const formatTimeDisplay = (timeStr) => {
  if (!timeStr) return ''
  if (timeStr.includes('AM') || timeStr.includes('PM')) return timeStr
  const parts = timeStr.split(':')
  if (parts.length >= 2) {
    let hour = parseInt(parts[0], 10)
    const minute = parts[1]
    const ampm = hour >= 12 ? 'PM' : 'AM'
    hour = hour % 12 || 12
    return `${hour}:${minute} ${ampm}`
  }
  return timeStr
}

const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '—'
  try {
    const d = new Date(dateStr)
    const day = d.getDate()
    const month = d.toLocaleDateString('en-US', { month: 'short' })
    const year = d.getFullYear()
    return `${day} ${month}, ${year}`
  } catch (e) {
    return dateStr
  }
}

const MONTH_NAMES_LIST = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

const getCurrentMonthDisplay = () => {
  return new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
}

const getSalaryMonthOptions = () => {
  const currentYear = new Date().getFullYear()
  const options = []
  for (let y = currentYear - 1; y <= currentYear + 1; y++) {
    for (let m = 0; m < 12; m++) {
      options.push(`${MONTH_NAMES_LIST[m]} ${y}`)
    }
  }
  return options
}

const EntryPartyBadge = ({ entry, isDark }) => {
  if (!entry) return null
  const isIn = entry.entry_type === 'in'

  if (isIn) {
    if (!entry.party_name && !entry.customer_name) return null
    return (
      <div style={{
        fontSize: '0.72rem',
        color: isDark ? '#86efac' : '#15803d',
        marginTop: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 6px',
        borderRadius: '5px',
        background: isDark ? 'rgba(34, 197, 94, 0.12)' : '#f0fdf4',
        border: isDark ? '1px solid rgba(34, 197, 94, 0.25)' : '1px solid #bbf7d0',
        fontWeight: '600'
      }}>
        <LucideUser size={11} strokeWidth={2.2} />
        <span>Customer: {entry.party_name || entry.customer_name}</span>
        {entry.job_order_title && (
          <span style={{
            marginLeft: '4px',
            color: isDark ? '#93c5fd' : '#2563eb',
            background: isDark ? 'rgba(59, 130, 246, 0.2)' : '#dbeafe',
            padding: '1px 5px',
            borderRadius: '4px',
            fontSize: '0.68rem',
            fontWeight: '700'
          }}>
            {entry.job_order_number ? `[${entry.job_order_number}] ` : ''}{entry.job_order_title}
          </span>
        )}
        {!entry.job_order_title && entry.pending_job_order_title && (
          <span style={{
            marginLeft: '4px',
            color: isDark ? '#fca5a5' : '#b91c1c',
            background: isDark ? 'rgba(239, 68, 68, 0.2)' : '#fee2e2',
            padding: '1px 5px',
            borderRadius: '4px',
            fontSize: '0.68rem',
            fontWeight: '700'
          }}>
            [Pending Job] {entry.pending_job_order_title}
          </span>
        )}
      </div>
    )
  }

  // Cash Out
  const dType = (entry.debit_type || '').toUpperCase()
  if (dType === 'VENDOR') {
    return (
      <div style={{
        fontSize: '0.72rem',
        color: isDark ? '#93c5fd' : '#1d4ed8',
        marginTop: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 6px',
        borderRadius: '5px',
        background: isDark ? 'rgba(59, 130, 246, 0.15)' : '#eff6ff',
        border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid #bfdbfe',
        fontWeight: '600'
      }}>
        <Building2 size={11} strokeWidth={2.2} />
        <span>Vendor: {entry.vendor_name || entry.party_name || 'Vendor'}</span>
      </div>
    )
  }

  if (dType === 'SALARY') {
    return (
      <div style={{
        fontSize: '0.72rem',
        color: isDark ? '#c084fc' : '#7e22ce',
        marginTop: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 6px',
        borderRadius: '5px',
        background: isDark ? 'rgba(168, 85, 247, 0.15)' : '#faf5ff',
        border: isDark ? '1px solid rgba(168, 85, 247, 0.3)' : '1px solid #e9d5ff',
        fontWeight: '600'
      }}>
        <Users size={11} strokeWidth={2.2} />
        <span>Salary: {entry.staff_name || entry.staff_user_name || entry.party_name || 'Staff'}{entry.paid_month ? ` (${entry.paid_month})` : ''}</span>
      </div>
    )
  }

  if (dType === 'CUSTOMER') {
    return (
      <div style={{
        fontSize: '0.72rem',
        color: isDark ? '#fb923c' : '#c2410c',
        marginTop: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 6px',
        borderRadius: '5px',
        background: isDark ? 'rgba(249, 115, 22, 0.15)' : '#fff7ed',
        border: isDark ? '1px solid rgba(249, 115, 22, 0.3)' : '1px solid #fed7aa',
        fontWeight: '600'
      }}>
        <Receipt size={11} strokeWidth={2.2} />
        <span>Customer Refund: {entry.customer_name || entry.party_name || 'Customer'}</span>
      </div>
    )
  }

  if (entry.party_name) {
    return (
      <div style={{
        fontSize: '0.72rem',
        color: isDark ? '#cbd5e1' : '#475569',
        marginTop: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '1px 6px',
        borderRadius: '5px',
        background: isDark ? '#191b1f' : '#f1f5f9',
        border: isDark ? '1px solid #282a2e' : '1px solid #e2e8f0',
        fontWeight: '600'
      }}>
        <Coins size={11} strokeWidth={2.2} />
        <span>Payee: {entry.party_name}</span>
      </div>
    )
  }

  return null
}

const MobileCardCarousel = ({ 
  children, 
  isMobile, 
  isDarkMode, 
  desktopColumns = 4, 
  gap = '0.65rem', 
  marginBottom = '1.25rem',
  style = {} 
}) => {
  const scrollRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(0)

  const validChildren = Children.toArray(children).filter(Boolean)
  const count = validChildren.length

  const handleScroll = (e) => {
    const el = e.currentTarget
    if (!el || count <= 1) return
    const scrollLeft = el.scrollLeft
    const maxScroll = el.scrollWidth - el.clientWidth
    if (maxScroll <= 0) {
      setActiveIndex(0)
      return
    }
    const firstChild = el.firstElementChild
    const cardStep = firstChild ? (firstChild.getBoundingClientRect().width + 10) : (el.clientWidth * 0.78 + 10)
    const idx = Math.round(scrollLeft / (cardStep || 1))
    setActiveIndex(Math.min(count - 1, Math.max(0, idx)))
  }

  const scrollToCard = (index) => {
    if (!scrollRef.current) return
    const container = scrollRef.current
    const items = container.children
    if (items[index]) {
      items[index].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' })
      setActiveIndex(index)
    }
  }

  if (!isMobile) {
    return (
      <div style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${desktopColumns}, 1fr)`,
        gap: gap,
        marginBottom: marginBottom,
        ...style
      }}>
        {validChildren}
      </div>
    )
  }

  return (
    <div style={{ marginBottom: marginBottom, ...style }}>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="cb-mobile-carousel-scroll"
        style={{
          display: 'flex',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          gap: '0.65rem',
          paddingBottom: '4px',
          paddingLeft: '0.1rem',
          paddingRight: '1.25rem',
          boxSizing: 'border-box'
        }}
      >
        {validChildren.map((child, idx) => (
          <div
            key={idx}
            style={{
              flex: '0 0 78%',
              minWidth: '78%',
              maxWidth: '78%',
              scrollSnapAlign: 'start',
              scrollSnapStop: 'always',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {child}
          </div>
        ))}
      </div>
      {/* Subtle Pagination Indicators */}
      {count > 1 && (
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '5px',
          marginTop: '0.45rem',
          marginBottom: '0.25rem'
        }}>
          {validChildren.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => scrollToCard(idx)}
              aria-label={`Go to card ${idx + 1}`}
              style={{
                width: activeIndex === idx ? '16px' : '5px',
                height: '5px',
                borderRadius: '999px',
                background: activeIndex === idx 
                  ? (isDarkMode ? '#ffffff' : '#0f172a') 
                  : (isDarkMode ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.2)'),
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

const Cashbook = ({ currentUser = null }) => {
  const outletCtx = useOutletContext() || {}
  const onLogout = outletCtx.onLogout || (() => {
    localStorage.clear()
    window.location.href = '/login'
  })

  // Security Guard: Cashbook module is strictly accessible to role = Admin only
  const user = currentUser || (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}')
    } catch (e) {
      return {}
    }
  })()
  const isAdmin = isUserAdmin(user)
  const isCashStaff = isUserCashStaff(user)
  const hasAccess = isAdmin || hasModuleAccess(user, 'cashbook')

  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [books, setBooks] = useState([])
  const [selectedBook, setSelectedBook] = useState(null)
  const curBook = selectedBook || books[0] || null
  const recentBook = useMemo(() => {
    if (!books || books.length === 0) return null
    return [...books].sort((a, b) => (new Date(b.created_at || 0) - new Date(a.created_at || 0)) || (Number(b.id) || 0) - (Number(a.id) || 0))[0]
  }, [books])
  const [banks, setBanks] = useState([])
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [entriesLoading, setEntriesLoading] = useState(false)
  const [error, setError] = useState('')
  const [cashbookRecycleCount, setCashbookRecycleCount] = useState(0)

  useEffect(() => {
    let isMounted = true
    const fetchRecycleCount = async () => {
      try {
        const res = await api.get('recycle-bin/stats/?module=cashbook')
        if (isMounted && res.data) {
          setCashbookRecycleCount(res.data.cashbook?.total_active ?? res.data.total_active ?? 0)
        }
      } catch (err) {
      }
    }
    fetchRecycleCount()
    const handleUpdate = () => fetchRecycleCount()
    window.addEventListener('recycle-bin-updated', handleUpdate)
    return () => {
      isMounted = false
      window.removeEventListener('recycle-bin-updated', handleUpdate)
    }
  }, [])

  // Scopes all modals, portals, SweetAlert2 popups to Cashbook design language
  useEffect(() => {
    document.body.setAttribute('data-cashbook-active', 'true')
    return () => {
      document.body.removeAttribute('data-cashbook-active')
    }
  }, [])



  // Filters (matching real cashbook pills)
  const officePlanningRef = useRef(null)
  const [duration, setDuration] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all') // 'all' | 'in' | 'out'
  const [modeFilter, setModeFilter] = useState('All')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')

  const getPermittedTab = useCallback((reqTab) => {
    if (reqTab === 'my_history') return 'my_history'
    if (isAdmin) return reqTab || 'ledger'
    if (reqTab === 'recycle_bin') {
      return canAccessPermission(user, 'recycle_bin') ? 'recycle_bin' : (canAccessPermission(user, 'cashbook') ? 'ledger' : 'expenses')
    }
    const tabMap = {
      expenses: 'expenses',
      labour: 'labour',
      labour_chart: 'labour',
      bank_accounts: 'banks',
      recycle_bin: 'recycle_bin',
      vendors: 'vendors',
      vendor_price_chart: 'vendors',
      vendor_chart: 'vendors',
      customers: 'customers',
      customer_chart: 'customers',
      salesmen: 'salesmen',
      job_orders: 'jobs',
      enquiries: 'enquiries',
      planning: 'planning',
      ledger: 'cashbook',
      home: 'cashbook',
      books: 'cashbook',
      book: 'cashbook',
      cash_ledger: 'cashbook',
      bank_dashboard: 'cashbook',
      overview: 'cashbook',
      more: 'cashbook'
    }
    const perm = tabMap[reqTab]
    if (perm) {
      if (reqTab === 'books' || reqTab === 'book' || reqTab === 'bank_dashboard' || reqTab === 'overview') {
        if (!isCashStaff && canAccessPermission(user, 'cashbook')) return reqTab
      } else if (perm === 'cashbook') {
        if (canAccessPermission(user, 'cashbook') || isCashStaff) return reqTab
      } else if (canAccessPermission(user, perm)) {
        return reqTab
      }
    }
    // Fallback: Pick first permitted tab in order of priority
    if (canAccessPermission(user, 'cashbook') || isCashStaff) return 'ledger'
    if (canAccessPermission(user, 'expenses')) return 'expenses'
    if (canAccessPermission(user, 'labour')) return 'labour'
    if (canAccessPermission(user, 'salesmen')) return 'salesmen'
    if (canAccessPermission(user, 'banks')) return 'bank_accounts'
    if (canAccessPermission(user, 'recycle_bin')) return 'recycle_bin'
    if (canAccessPermission(user, 'vendors')) return 'vendors'
    if (canAccessPermission(user, 'jobs')) return 'job_orders'
    if (canAccessPermission(user, 'enquiries')) return 'enquiries'
    if (canAccessPermission(user, 'planning')) return 'planning'
    if (canAccessPermission(user, 'customers')) return 'customers'
    return 'ledger'
  }, [isAdmin, isCashStaff, user])

  // View mode tab: 'bank_dashboard' | 'ledger' | 'books' | 'more' | 'cash_ledger' | list views
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab')
    return getPermittedTab(t)
  })

  useEffect(() => {
    const t = searchParams.get('tab')
    const valid = getPermittedTab(t)
    if (t && valid !== t) {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev)
        next.set('tab', valid)
        return next
      }, { replace: true })
    }
    setActiveTab(valid)
  }, [searchParams, getPermittedTab])

  // Bank Flow Dashboard State
  const [bankFlowData, setBankFlowData] = useState(null)
  const [reportsAllEntries, setReportsAllEntries] = useState([])
  const [reportsEditedEntries, setReportsEditedEntries] = useState([])
  const [bankFlowLoading, setBankFlowLoading] = useState(false)
  const [bankFlowDuration, setBankFlowDuration] = useState('all')
  const [bankFlowBankId, setBankFlowBankId] = useState('all')
  const [bankFlowType, setBankFlowType] = useState('all') // 'all' | 'deposit' | 'withdrawal'
  const [bankFlowSearch, setBankFlowSearch] = useState('')
  const [mobileBankFlowTab, setMobileBankFlowTab] = useState('bank_flow') // 'bank_flow' | 'monthly' | 'books'
  const [mobileDashboardSection, setMobileDashboardSection] = useState('overview') // 'overview' | 'banks' | 'petty_cash' | 'customers'
  const [mobileBankTxSearch, setMobileBankTxSearch] = useState('')
  const [cashbookPdfLoading, setCashbookPdfLoading] = useState(false)
  const [bankFlowPdfLoading, setBankFlowPdfLoading] = useState(false)

  // Reorganized Dashboard Section State ('banks' | 'customers' | 'petty_cash')
  const [dashboardSection, setDashboardSection] = useState('banks')
  // Active filter for Overview table triggered by clicking KPI cards: 'all' | 'received' | 'credit_due' | 'expenses' | 'customers'
  const [overviewTableFilter, setOverviewTableFilter] = useState('all')
  const [customers, setCustomers] = useState([])
  const [customersLoading, setCustomersLoading] = useState(false)
  const [vendors, setVendors] = useState([])
  const [vendorsLoading, setVendorsLoading] = useState(false)
  const [vendorSearch, setVendorSearch] = useState('')
  const [vendorTypeFilter, setVendorTypeFilter] = useState('All') // 'All' | 'Payables Due' | 'Settled'
  const [isVendorModalOpen, setIsVendorModalOpen] = useState(false)
  const [editingVendor, setEditingVendor] = useState(null)
  const [vendorFormData, setVendorFormData] = useState({ name: '', company: '', email: '', phone: '', address: '', opening_balance: '' })
  const [vendorFormError, setVendorFormError] = useState('')
  const [vendorSubmitting, setVendorSubmitting] = useState(false)
  const [salesmen, setSalesmen] = useState([])
  const [salesmenLoading, setSalesmenLoading] = useState(false)
  const [salesmenSummary, setSalesmenSummary] = useState(null)
  const [isSalesmanModalOpen, setIsSalesmanModalOpen] = useState(false)
  const [editingSalesman, setEditingSalesman] = useState(null)
  const [salesmanFormData, setSalesmanFormData] = useState({ name: '', phone: '', email: '', commission_rate: '', is_active: true })
  const [salesmanFormError, setSalesmanFormError] = useState('')
  const [salesmanSubmitting, setSalesmanSubmitting] = useState(false)
  const [jobOrders, setJobOrders] = useState([])
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerTypeFilter, setCustomerTypeFilter] = useState(() => searchParams.get('due') === '1' ? 'Credit Due' : 'All') // 'All' | 'Credit Due' | 'Settled'
  const [customerSummary, setCustomerSummary] = useState({ total_billed: 0, paid_amount: 0, pending_balance: 0, total_count: 0, pending_count: 0 })
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState(null)
  const [customerFormData, setCustomerFormData] = useState({ name: '', company_name: '', email: '', phone: '', address: '', salesperson: '' })
  const [customerFormError, setCustomerFormError] = useState('')
  const [customerSubmitting, setCustomerSubmitting] = useState(false)
  const [customerPayments, setCustomerPayments] = useState([])
  const [allCashEntries, setAllCashEntries] = useState([])
  const [allEntriesLoading, setAllEntriesLoading] = useState(false)
  const [pettyCashSearch, setPettyCashSearch] = useState('')
  const [pettyCashCategory, setPettyCashCategory] = useState('All')
  const [pettyCashAccountFilter, setPettyCashAccountFilter] = useState('All')
  const [pettyCashAccounts, setPettyCashAccounts] = useState([])
  const [pettyCashAccountsLoading, setPettyCashAccountsLoading] = useState(false)
  const [customColumns, setCustomColumns] = useState([])

  // Match petty cash account for a user (by owner id, linked_user id, or username/firstname)
  const findUserPettyCashAccount = (accounts, userObj) => {
    if (!accounts || accounts.length === 0) return null
    if (!userObj) return null

    const userId = userObj.id ? String(userObj.id) : null
    const username = (userObj.username || '').toLowerCase().trim()
    const firstName = (userObj.first_name || '').toLowerCase().trim()

    // 1. By ID (owner / linked_user)
    if (userId) {
      const byId = accounts.find(a => String(a.owner || a.linked_user || '') === userId)
      if (byId) return byId
    }

    // 2. By name match - ONLY for non-admin users with specific names
    if (username && username !== 'admin') {
      const byName = accounts.find(a => {
        const accName = (a.name || '').toLowerCase()
        const holder = (a.holder_name || '').toLowerCase()
        return accName.includes(username) || holder.includes(username)
      })
      if (byName) return byName
    }

    if (firstName && firstName !== 'admin') {
      const byFirstName = accounts.find(a => {
        const accName = (a.name || '').toLowerCase()
        const holder = (a.holder_name || '').toLowerCase()
        return accName.includes(firstName) || holder.includes(firstName)
      })
      if (byFirstName) return byFirstName
    }

    // No account linked to this user - do NOT return another user's account
    return null
  }

  // Petty Cash accounts relevant to the currently logged in user
  const userPettyCashAccounts = useMemo(() => {
    if (!pettyCashAccounts || pettyCashAccounts.length === 0) return []
    if (!user || (!user.id && !user.username)) return []

    const userId = user.id ? String(user.id) : null
    const username = (user.username || '').toLowerCase().trim()
    const firstName = (user.first_name || '').toLowerCase().trim()

    // 1. By ID (owner / primary_user / is_own_account)
    if (userId) {
      const byId = pettyCashAccounts.filter(a =>
        Boolean(a.is_own_account) ||
        String(a.owner || a.linked_user || '') === userId ||
        String(a.primary_user || '') === userId
      )
      if (byId.length > 0) return byId
    }

    // 2. By Name - ONLY for non-admin users
    if (username && username !== 'admin') {
      const byName = pettyCashAccounts.filter(a => {
        const accName = (a.name || '').toLowerCase()
        const holder = (a.holder_name || '').toLowerCase()
        return accName.includes(username) || holder.includes(username)
      })
      if (byName.length > 0) return byName
    }

    if (firstName && firstName !== 'admin') {
      const byFirstName = pettyCashAccounts.filter(a => {
        const accName = (a.name || '').toLowerCase()
        const holder = (a.holder_name || '').toLowerCase()
        return accName.includes(firstName) || holder.includes(firstName)
      })
      if (byFirstName.length > 0) return byFirstName
    }

    // If user has no personal linked accounts, return empty list (do NOT return all accounts)
    return []
  }, [pettyCashAccounts, user])

  // Primary Petty Cash Account assigned to the active user (if cash staff)
  const staffPrimaryAccount = useMemo(() => {
    return pettyCashAccounts.find(a => a.is_own_account || a.primary_user === user?.id || a.owner === user?.id) || userPettyCashAccounts[0] || pettyCashAccounts[0] || null
  }, [pettyCashAccounts, userPettyCashAccounts, user])

  // Bank & Petty Cash Accounts Page & Statement States
  const [selectedAccountForStatement, setSelectedAccountForStatement] = useState(null) // { type: 'bank'|'petty_cash', account: ... }
  const [statementData, setStatementData] = useState(null)
  const [statementLoading, setStatementLoading] = useState(false)
  const [statementDateRangePreset, setStatementDateRangePreset] = useState('all')
  const [statementStartDate, setStatementStartDate] = useState('')
  const [statementEndDate, setStatementEndDate] = useState('')
  const [statementFlowFilter, setStatementFlowFilter] = useState('all') // 'all' | 'in' | 'out' | 'transfer'
  const [statementChannelFilter, setStatementChannelFilter] = useState('all') // 'all' | 'bank' | 'petty_cash' | 'transfer'
  const [statementSearchQuery, setStatementSearchQuery] = useState('')
  const [accountsFilterTab, setAccountsFilterTab] = useState('all') // 'all' | 'banks' | 'petty_cash'
  const [accountsSearchQuery, setAccountsSearchQuery] = useState('')
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false)
  const accountDropdownRef = useRef(null)

  // Staff Allowance & Approval States
  const [adminCashInMode, setAdminCashInMode] = useState('customer') // 'customer' | 'allowance'
  const [pendingAllowances, setPendingAllowances] = useState([])
  const [isPendingApprovalsModalOpen, setIsPendingApprovalsModalOpen] = useState(false)
  const [actioningApprovalId, setActioningApprovalId] = useState(null)

  useEffect(() => {
    const handleAccountDropdownOutsideClick = (e) => {
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(e.target)) {
        setIsAccountDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleAccountDropdownOutsideClick)
    return () => document.removeEventListener('mousedown', handleAccountDropdownOutsideClick)
  }, [])

  const fetchAccountStatement = useCallback(async (target = null, overrideParams = {}) => {
    const accountTarget = target || selectedAccountForStatement
    const isAllMode = accountTarget?.type === 'all' || (!accountTarget && accountsFilterTab === 'all')
    if (!isAllMode && (!accountTarget || !accountTarget.account?.id)) return

    try {
      setStatementLoading(true)
      const params = {}
      const sDate = overrideParams.startDate !== undefined ? overrideParams.startDate : statementStartDate
      const eDate = overrideParams.endDate !== undefined ? overrideParams.endDate : statementEndDate
      const fFlow = overrideParams.flow !== undefined ? overrideParams.flow : statementFlowFilter
      const fChannel = overrideParams.channel !== undefined ? overrideParams.channel : statementChannelFilter
      const sQuery = overrideParams.search !== undefined ? overrideParams.search : statementSearchQuery

      if (sDate) params.start_date = sDate
      if (eDate) params.end_date = eDate
      if (fFlow && fFlow !== 'all') params.flow_type = fFlow
      if (isAllMode && fChannel && fChannel !== 'all') params.channel = fChannel
      if (sQuery && sQuery.trim()) params.search = sQuery.trim()

      const endpoint = isAllMode
        ? 'accounts-statement/'
        : (accountTarget.type === 'bank'
          ? `banks/${accountTarget.account.id}/statement/`
          : `petty-cash-accounts/${accountTarget.account.id}/statement/`)

      const res = await api.get(endpoint, { params })
      setStatementData(res.data)
    } catch (err) {
      console.error('Fetch statement error:', err)
      showError('Failed to load statement details')
    } finally {
      setStatementLoading(false)
    }
  }, [selectedAccountForStatement, accountsFilterTab, statementStartDate, statementEndDate, statementFlowFilter, statementChannelFilter, statementSearchQuery])

  useEffect(() => {
    if (activeTab === 'bank_accounts') {
      const targetFilterTab = (isCashStaff && accountsFilterTab === 'banks') ? 'all' : accountsFilterTab
      if (isCashStaff && accountsFilterTab === 'banks') {
        setAccountsFilterTab('all')
      }
      const isTypeMismatch = selectedAccountForStatement && (
        (targetFilterTab === 'all' && selectedAccountForStatement.type !== 'all') ||
        (targetFilterTab === 'banks' && selectedAccountForStatement.type !== 'bank') ||
        (targetFilterTab === 'petty_cash' && selectedAccountForStatement.type !== 'petty_cash')
      )
      if (!selectedAccountForStatement || isTypeMismatch) {
        if (targetFilterTab === 'all') {
          setSelectedAccountForStatement({ type: 'all', account: { id: 'all', name: 'All Accounts' } })
        } else if (!isCashStaff && targetFilterTab === 'banks' && banks.length > 0) {
          setSelectedAccountForStatement({ type: 'bank', account: banks[0] })
        } else if (targetFilterTab === 'petty_cash' && pettyCashAccounts.length > 0) {
          const staffAcc = (isCashStaff ? (staffPrimaryAccount || findUserPettyCashAccount(pettyCashAccounts, user)) : null) || pettyCashAccounts[0]
          setSelectedAccountForStatement({ type: 'petty_cash', account: staffAcc })
        }
      } else {
        fetchAccountStatement(selectedAccountForStatement)
      }
    } else {
      setStatementData(null)
    }
  }, [selectedAccountForStatement, activeTab, accountsFilterTab, isCashStaff, staffPrimaryAccount, user, banks, pettyCashAccounts, fetchAccountStatement])

  const handleStatementPresetChange = (preset) => {
    setStatementDateRangePreset(preset)
    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]
    let start = ''
    let end = todayStr

    if (preset === 'today') {
      start = todayStr
    } else if (preset === '7d') {
      const d = new Date()
      d.setDate(d.getDate() - 7)
      start = d.toISOString().split('T')[0]
    } else if (preset === '30d') {
      const d = new Date()
      d.setDate(d.getDate() - 30)
      start = d.toISOString().split('T')[0]
    } else if (preset === 'month') {
      const d = new Date(today.getFullYear(), today.getMonth(), 1)
      start = d.toISOString().split('T')[0]
    } else if (preset === 'year') {
      const d = new Date(today.getFullYear(), 0, 1)
      start = d.toISOString().split('T')[0]
    } else if (preset === 'all') {
      start = ''
      end = ''
    }

    if (preset !== 'custom') {
      setStatementStartDate(start)
      setStatementEndDate(end)
      if (selectedAccountForStatement) {
        fetchAccountStatement(selectedAccountForStatement, { startDate: start, endDate: end })
      }
    }
  }

  const handleExportStatementCSV = () => {
    if (!statementData || !statementData.transactions || statementData.transactions.length === 0) {
      showSuccess('No statement transactions to export')
      return
    }
    const isAllMode = accountsFilterTab === 'all' || selectedAccountForStatement?.type === 'all'
    const acc = statementData.bank || statementData.account || selectedAccountForStatement?.account || {}
    const accName = isAllMode ? 'All_Accounts' : (acc.bank_name || acc.name || 'Account')
    const headers = isAllMode
      ? ['Date', 'Time', 'Voucher / Ref #', 'Account / Channel', 'Done By', 'Description / Remark', 'Party / Payee', 'Category', 'Debit (Out)', 'Credit (In)', 'Transfer', 'Running Balance', 'Book / Channel']
      : ['Date', 'Time', 'Voucher / Ref #', 'Description / Remark', 'Party / Payee', 'Category', 'Debit (Out)', 'Credit (In)', 'Running Balance', 'Book / Channel']
    const rows = statementData.transactions.map(t => (
      isAllMode
        ? [
            `"${t.date || ''}"`,
            `"${t.time || ''}"`,
            `"${(t.reference_number || '').replace(/"/g, '""')}"`,
            `"${(t.account_name || '').replace(/"/g, '""')}"`,
            `"${(t.created_by_name || '').replace(/"/g, '""')}"`,
            `"${(t.remark || '').replace(/"/g, '""')}"`,
            `"${(t.party_name || '').replace(/"/g, '""')}"`,
            `"${(t.category || '').replace(/"/g, '""')}"`,
            t.debit || 0,
            t.credit || 0,
            t.transfer_amount || 0,
            t.running_balance || 0,
            `"${(t.cashbook_name || '').replace(/"/g, '""')}"`
          ]
        : [
            `"${t.date || ''}"`,
            `"${t.time || ''}"`,
            `"${(t.reference_number || '').replace(/"/g, '""')}"`,
            `"${(t.remark || '').replace(/"/g, '""')}"`,
            `"${(t.party_name || '').replace(/"/g, '""')}"`,
            `"${(t.category || '').replace(/"/g, '""')}"`,
            t.debit || 0,
            t.credit || 0,
            t.running_balance || 0,
            `"${(t.cashbook_name || '').replace(/"/g, '""')}"`
          ]
    ))
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Statement_${accName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    showSuccess('Statement exported successfully')
  }

  const fetchCustomColumns = useCallback(async () => {
    try {
      const res = await api.get('custom-fields/', { params: { form_type: 'cashbook' } })
      setCustomColumns((res.data || []).filter(f => f.show_in_table))
    } catch (err) {
      console.error('Failed to load custom columns for cashbook:', err)
    }
  }, [])

  useEffect(() => {
    fetchCustomColumns()
  }, [fetchCustomColumns])

  // =========================================================
  // EXPENSES SECTION STATE & HANDLERS
  // =========================================================
  const [expensesList, setExpensesList] = useState([])
  const [expensesLoading, setExpensesLoading] = useState(false)
  const [expensesSearch, setExpensesSearch] = useState('')
  const [expensesTypeFilter, setExpensesTypeFilter] = useState('All')
  const [jobOrdersList, setJobOrdersList] = useState([])
  const [invoicesList, setInvoicesList] = useState([])
  const [isManualInvoiceInput, setIsManualInvoiceInput] = useState(false)
  const [expenseSubmitting, setExpenseSubmitting] = useState(false)
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false)
  const [expenseCustomCategories, setExpenseCustomCategories] = useState(() => {
    try {
      const saved = localStorage.getItem('cashbook_expense_custom_categories')
      return saved ? JSON.parse(saved) : []
    } catch (e) {
      return []
    }
  })
  const [isAddingExpenseCategory, setIsAddingExpenseCategory] = useState(false)
  const [newExpenseCategoryInput, setNewExpenseCategoryInput] = useState('')

  const [expenseFormData, setExpenseFormData] = useState({
    type: 'Project',
    category: 'Materials',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    payment_method: 'Petty Cash',
    bank_account: '',
    bank_account_name: '',
    petty_cash_account: '',
    petty_cash_account_name: '',
    project: '',
    vendor: '',
    payee: '',
    invoice_number: '',
    description: '',
    syncCashbook: false
  })

  // Lock body scroll when expense modal is open (prevent background scroll-chaining on mobile)
  useEffect(() => {
    if (isExpenseModalOpen || isCustomerModalOpen) {
      const scrollY = window.scrollY
      document.body.style.overflow = 'hidden'
      document.body.style.position = 'fixed'
      document.body.style.top = `-${scrollY}px`
      document.body.style.width = '100%'
      return () => {
        document.body.style.overflow = ''
        document.body.style.position = ''
        document.body.style.top = ''
        document.body.style.width = ''
        window.scrollTo(0, scrollY)
      }
    }
  }, [isExpenseModalOpen, isCustomerModalOpen])

  // Auto-open expense modal when navigated here with ?openCreate=1
  useEffect(() => {
    if (searchParams.get('openCreate') === '1') {
      setActiveTab('expenses')
      setIsExpenseModalOpen(true)
      setSearchParams(prev => {
        const next = new URLSearchParams(prev)
        next.delete('openCreate')
        return next
      }, { replace: true })
    }
  }, [searchParams])

  const handleAddCustomExpenseCategory = () => {
    const trimmed = newExpenseCategoryInput.trim()
    if (!trimmed) return
    if (!expenseCustomCategories.includes(trimmed)) {
      const updated = [...expenseCustomCategories, trimmed]
      setExpenseCustomCategories(updated)
      try {
        localStorage.setItem('cashbook_expense_custom_categories', JSON.stringify(updated))
      } catch (e) {
        console.warn('Failed to save custom category to localStorage:', e)
      }
    }
    setExpenseFormData(prev => ({ ...prev, category: trimmed }))
    setNewExpenseCategoryInput('')
    setIsAddingExpenseCategory(false)
    showSuccess(`Category "${trimmed}" added!`)
  }

  const isTransferExpense = useCallback((item) => {
    if (!item) return false
    const cat = (item.category || '').toLowerCase().trim()
    const desc = (item.description || '').toLowerCase().trim()
    const notes = (item.notes || '').toLowerCase().trim()
    const type = (item.type || '').toLowerCase().trim()
    if (cat === 'transfer' || type === 'transfer') return true
    if (notes.includes('internal transfer') || notes.includes('➔') || notes.includes('->')) return true
    if (desc.startsWith('internal transfer') || desc.includes('bank withdrawal to petty cash') || desc.includes('petty cash to bank')) return true
    return false
  }, [])

  const isTransferFundEntry = (e) => {
    if (!e) return false
    const cat = (e.category || '').toLowerCase().trim()
    const party = (e.party_name || e.party || '').toLowerCase().trim()
    const remark = (e.remark || '').toLowerCase().trim()
    const txType = (e.transaction_type || '').toLowerCase().trim()
    const debitType = (e.debit_type || '').toLowerCase().trim()

    if (cat === 'transfer' || debitType === 'transfer') return true

    if (
      party.includes('internal transfer') ||
      party.includes('internal bank transfer') ||
      party.includes('internal petty cash transfer') ||
      party.includes('➔') ||
      party.includes('->')
    ) return true

    if (
      remark.includes('bank withdrawal to petty cash') ||
      remark.includes('petty cash to bank') ||
      remark.includes('internal transfer')
    ) return true

    if (e.petty_cash_account && e.bank_account) return true
    if (txType === 'bank withdrawal' && !e.customer && !e.customer_name) return true

    return false
  }

  const isBookEntry = (e) => {
    return Boolean(e && (e.cashbook != null && e.cashbook !== '' && e.cashbook !== false))
  }

  const [expenseSummary, setExpenseSummary] = useState(null)
  const fetchExpensesSummary = useCallback(async () => {
    try {
      const res = await api.get('expenses/summary/')
      if (res.data) setExpenseSummary(res.data)
    } catch (err) {
      console.warn('Failed to load expense summary:', err)
    }
  }, [])

  const fetchExpensesList = useCallback(async () => {
    try {
      setExpensesLoading(true)
      const res = await api.get('expenses/?page_size=50')
      const raw = Array.isArray(res.data) ? res.data : (res.data?.results || [])
      const seen = new Set()
      const uniqueData = raw.filter(item => {
        if (!item || item.id == null) return false
        if (isTransferExpense(item)) return false
        if (item.cashbook || item.cashbook_id || item.cashbook_name) return false
        if (item.cashbook_entries && item.cashbook_entries.some(ce => ce.cashbook)) return false
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return true
      })
      setExpensesList(uniqueData)
    } catch (err) {
      console.warn('Failed to load expenses list, trying fallback:', err)
      try {
        const res2 = await api.get('expenses/?page_size=25')
        const raw2 = res2.data?.results || res2.data || []
        const seen2 = new Set()
        const uniqueData2 = (Array.isArray(raw2) ? raw2 : []).filter(item => {
          if (!item || item.id == null) return false
          if (isTransferExpense(item)) return false
          if (seen2.has(item.id)) return false
          seen2.add(item.id)
          return true
        })
        setExpensesList(uniqueData2)
      } catch (e2) {
        console.error('Failed to load expenses fallback:', e2)
      }
    } finally {
      setExpensesLoading(false)
    }
  }, [isTransferExpense])

  const fetchJobOrdersList = useCallback(async () => {
    try {
      const res = await api.get('job-orders/?view_scope=all&page_size=50')
      const data = res.data?.results || res.data || []
      setJobOrdersList(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to load job orders:', err)
    }
  }, [])

  const handleRefreshJobOrders = useCallback((updatedList) => {
    if (Array.isArray(updatedList) && updatedList.length > 0) {
      setJobOrdersList(updatedList)
    } else {
      fetchJobOrdersList()
    }
  }, [fetchJobOrdersList])

  const [vendorSummary, setVendorSummary] = useState(null)
  const fetchVendorsSummary = useCallback(async () => {
    try {
      const res = await api.get('vendors/summary/')
      if (res.data) setVendorSummary(res.data)
    } catch (err) {
      console.warn('Failed to load vendor summary:', err)
    }
  }, [])

  const fetchVendorsList = useCallback(async () => {
    try {
      setVendorsLoading(true)
      const res = await api.get('vendors/?page_size=50')
      const data = res.data?.results || res.data || []
      setVendors(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to load vendors list:', err)
    } finally {
      setVendorsLoading(false)
    }
  }, [])

  const fetchInvoicesList = useCallback(async () => {
    try {
      const res = await api.get('invoices/?page_size=50')
      const data = res.data?.results || res.data || []
      setInvoicesList(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to load invoices for expense picker:', err)
    }
  }, [])

  const fetchCustomersSummary = useCallback(async () => {
    try {
      const res = await api.get('customers/summary/')
      if (res.data) {
        setCustomerSummary(res.data)
      }
    } catch (err) {
      console.warn('Failed to load customer summary:', err)
    }
  }, [])

  const fetchCustomersList = useCallback(async () => {
    try {
      setCustomersLoading(true)
      const res = await api.get('customers/?page_size=50')
      const raw = Array.isArray(res.data) ? res.data : (res.data?.results || [])
      const seen = new Set()
      const uniqueData = raw.filter(item => {
        if (!item || item.id == null) return false
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return true
      })
      setCustomers(uniqueData)
    } catch (err) {
      console.warn('Failed to load customers list, trying fallback:', err)
      try {
        const res2 = await api.get('customers/?page_size=25')
        const raw2 = res2.data?.results || res2.data || []
        const seen2 = new Set()
        const uniqueData2 = (Array.isArray(raw2) ? raw2 : []).filter(item => {
          if (!item || item.id == null) return false
          if (seen2.has(item.id)) return false
          seen2.add(item.id)
          return true
        })
        setCustomers(uniqueData2)
      } catch (e2) {
        console.error('Failed to load customers fallback:', e2)
      }
    } finally {
      setCustomersLoading(false)
    }
  }, [])

  const handleOpenCustomerModal = (cust = null) => {
    if (cust) {
      setEditingCustomer(cust)
      setCustomerFormData({
        name: cust.name || '',
        company_name: cust.company_name || cust.company || '',
        email: cust.email || '',
        phone: cust.phone || '',
        address: cust.address || '',
        salesperson: cust.salesperson ? String(cust.salesperson) : ''
      })
    } else {
      setEditingCustomer(null)
      setCustomerFormData({
        name: '',
        company_name: '',
        email: '',
        phone: '',
        address: '',
        salesperson: ''
      })
    }
    setCustomerFormError('')
    setIsCustomerModalOpen(true)
  }

  const handleSubmitCustomer = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    if (!customerFormData.name.trim()) {
      setCustomerFormError('Customer name is required.')
      return
    }
    setCustomerSubmitting(true)
    setCustomerFormError('')
    try {
      const payload = {
        name: customerFormData.name.trim(),
        company_name: (customerFormData.company_name || '').trim(),
        email: customerFormData.email.trim(),
        phone: customerFormData.phone.trim(),
        address: customerFormData.address.trim(),
        salesperson: customerFormData.salesperson ? parseInt(customerFormData.salesperson, 10) : null
      }
      if (editingCustomer) {
        const res = await api.patch(`customers/${editingCustomer.id}/`, payload)
        setCustomers(prev => prev.map(c => c.id === editingCustomer.id ? { ...c, ...res.data } : c))
        showSuccess(`Customer "${customerFormData.name}" updated successfully!`)
      } else {
        const res = await api.post('customers/', payload)
        setCustomers(prev => [res.data, ...prev.filter(c => c.id !== res.data.id)])
        showSuccess(`Customer "${customerFormData.name}" created successfully!`)
      }
      fetchCustomersSummary()
      setIsCustomerModalOpen(false)
      setCustomerFormData({ name: '', company_name: '', email: '', phone: '', address: '', salesperson: '' })
      setEditingCustomer(null)
    } catch (err) {
      console.error('Failed to save customer:', err)
      const errDetail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : (err.message || 'Failed to save customer.')
      setCustomerFormError(errDetail)
    } finally {
      setCustomerSubmitting(false)
    }
  }

  const handleDeleteCustomer = async (id, name = 'Customer') => {
    const confirmed = await showConfirm(
      `Delete Customer "${name}"?`,
      'Are you sure you want to move this customer to the Recycle Bin? You can restore it anytime.'
    )
    if (!confirmed) return
    try {
      await api.delete(`customers/${id}/`)
      setCustomers(prev => prev.filter(c => c.id !== id))
      fetchCustomersSummary()
      showSuccess(`Customer "${name}" deleted.`)
    } catch (err) {
      console.error('Failed to delete customer:', err)
      showError('Failed to delete customer.')
    }
  }

  const handleCustomerQuickCashIn = (cust) => {
    if (!cust) return
    handleOpenEntryModal('in')
    setEntryFormData(prev => ({
      ...prev,
      party_name: cust.name || '',
      customer: cust.id || '',
      remark: `Cash receipt from ${cust.name}`,
      category: 'Sales'
    }))
  }

  const handleCustomerQuickCashOut = (cust) => {
    if (!cust) return
    handleOpenEntryModal('out')
    const pa = parseFloat(cust.remaining_payable ?? cust.payable_amount) || 0
    setEntryFormData(prev => ({
      ...prev,
      party_name: cust.name || '',
      customer: cust.id || '',
      debit_type: 'CUSTOMER',
      amount: pa > 0 ? pa.toFixed(2) : '',
      remark: `Cash disbursement / refund to ${cust.name}`,
      category: 'Customer Refund'
    }))
  }

  const handleOpenVendorModal = (v = null) => {
    if (v) {
      setEditingVendor(v)
      const ob = v.opening_balance != null ? parseFloat(v.opening_balance) : 0
      setVendorFormData({
        name: v.name || '',
        company: v.company || '',
        email: v.email || '',
        phone: v.phone || '',
        address: v.address || '',
        opening_balance: ob > 0 ? String(ob) : (v.opening_balance != null && String(v.opening_balance).trim() !== '' && String(v.opening_balance).trim() !== '0.00' ? String(v.opening_balance) : '')
      })
    } else {
      setEditingVendor(null)
      setVendorFormData({
        name: '',
        company: '',
        email: '',
        phone: '',
        address: '',
        opening_balance: ''
      })
    }
    setVendorFormError('')
    setIsVendorModalOpen(true)
  }

  const handleSubmitVendor = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    if (!vendorFormData.name.trim() && !vendorFormData.company.trim()) {
      setVendorFormError('Vendor contact name or company name is required.')
      return
    }
    setVendorSubmitting(true)
    setVendorFormError('')
    try {
      const payload = {
        name: vendorFormData.name.trim() || vendorFormData.company.trim(),
        company: vendorFormData.company.trim(),
        email: vendorFormData.email.trim(),
        phone: vendorFormData.phone.trim(),
        address: vendorFormData.address.trim(),
        opening_balance: parseFloat(vendorFormData.opening_balance) || 0
      }
      if (editingVendor) {
        const res = await api.put(`vendors/${editingVendor.id}/`, payload)
        setVendors(prev => prev.map(v => v.id === editingVendor.id ? { ...v, ...res.data } : v))
        fetchVendorsList()
        showSuccess(`Vendor "${payload.company || payload.name}" updated successfully!`)
      } else {
        const res = await api.post('vendors/', payload)
        setVendors(prev => [res.data, ...prev.filter(v => v.id !== res.data.id)])
        fetchVendorsList()
        showSuccess(`Vendor "${payload.company || payload.name}" created successfully!`)
      }
      setIsVendorModalOpen(false)
      setVendorFormData({ name: '', company: '', email: '', phone: '', address: '', opening_balance: '' })
      setEditingVendor(null)
    } catch (err) {
      console.error('Failed to save vendor:', err)
      const errDetail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : (err.message || 'Failed to save vendor.')
      setVendorFormError(errDetail)
    } finally {
      setVendorSubmitting(false)
    }
  }

  const handleDeleteVendor = async (id, name = 'Vendor') => {
    const confirmed = await showConfirm(
      `Delete Vendor "${name}"?`,
      'Are you sure you want to move this vendor to the Recycle Bin? You can restore it anytime.'
    )
    if (!confirmed) return
    try {
      await api.delete(`vendors/${id}/`)
      setVendors(prev => prev.filter(v => v.id !== id))
      showSuccess(`Vendor "${name}" deleted.`)
    } catch (err) {
      console.error('Failed to delete vendor:', err)
      showError('Failed to delete vendor.')
    }
  }

  const handleVendorQuickCashOut = (v) => {
    if (!v) return
    handleOpenEntryModal('out')
    setEntryFormData(prev => ({
      ...prev,
      party_name: v.company || v.name || '',
      vendor: v.id || '',
      remark: `Cash disbursement to ${v.company || v.name}`,
      category: 'General'
    }))
  }

  const fetchSalesmenList = useCallback(async () => {
    try {
      setSalesmenLoading(true)
      const res = await api.get('salespersons/?page_size=200')
      const raw = Array.isArray(res.data) ? res.data : (res.data?.results || [])
      setSalesmen(raw)
    } catch (err) {
      console.error('Failed to load salesmen list:', err)
    } finally {
      setSalesmenLoading(false)
    }
  }, [])

  const fetchSalesmenSummary = useCallback(async () => {
    try {
      const res = await api.get('salespersons/summary/')
      if (res.data) setSalesmenSummary(res.data)
    } catch (err) {
      console.warn('Failed to load salesmen summary:', err)
    }
  }, [])

  const handleOpenSalesmanModal = (sp = null) => {
    if (sp) {
      setEditingSalesman(sp)
      setSalesmanFormData({
        name: sp.name || '',
        phone: sp.phone || '',
        email: sp.email || '',
        commission_rate: sp.commission_rate != null ? String(sp.commission_rate) : '',
        is_active: sp.is_active !== false
      })
    } else {
      setEditingSalesman(null)
      setSalesmanFormData({
        name: '',
        phone: '',
        email: '',
        commission_rate: '',
        is_active: true
      })
    }
    setSalesmanFormError('')
    setIsSalesmanModalOpen(true)
  }

  const handleSubmitSalesman = async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    if (!salesmanFormData.name.trim()) {
      setSalesmanFormError('Salesman name is required.')
      return
    }
    setSalesmanSubmitting(true)
    setSalesmanFormError('')
    try {
      const payload = {
        name: salesmanFormData.name.trim(),
        phone: salesmanFormData.phone.trim(),
        email: salesmanFormData.email.trim(),
        commission_rate: salesmanFormData.commission_rate !== '' ? parseFloat(salesmanFormData.commission_rate) || 0 : 0,
        is_active: Boolean(salesmanFormData.is_active)
      }
      if (editingSalesman) {
        const res = await api.put(`salespersons/${editingSalesman.id}/`, payload)
        setSalesmen(prev => prev.map(s => s.id === editingSalesman.id ? { ...s, ...res.data } : s))
        fetchSalesmenList()
        showSuccess(`Salesman "${payload.name}" updated successfully!`)
      } else {
        const res = await api.post('salespersons/', payload)
        setSalesmen(prev => [res.data, ...prev.filter(s => s.id !== res.data.id)])
        fetchSalesmenList()
        showSuccess(`Salesman "${payload.name}" added successfully!`)
      }
      fetchSalesmenSummary()
      setIsSalesmanModalOpen(false)
      setSalesmanFormData({ name: '', phone: '', email: '', commission_rate: '', is_active: true })
      setEditingSalesman(null)
    } catch (err) {
      console.error('Failed to save salesman:', err)
      const errDetail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : (err.message || 'Failed to save salesman.')
      setSalesmanFormError(errDetail)
    } finally {
      setSalesmanSubmitting(false)
    }
  }

  const handleDeleteSalesman = async (id, name = 'Salesman') => {
    const confirmed = await showConfirm(
      `Delete Salesman "${name}"?`,
      'Are you sure you want to remove this sales representative? Historical job orders will retain their data.',
      'Yes, delete',
      'Cancel'
    )
    if (!confirmed) return
    try {
      await api.delete(`salespersons/${id}/`)
      setSalesmen(prev => prev.filter(s => s.id !== id))
      showSuccess(`Salesman "${name}" deleted.`)
      fetchSalesmenSummary()
    } catch (err) {
      console.error('Failed to delete salesman:', err)
      showError('Failed to delete salesman.')
    }
  }

  useEffect(() => {
    if (activeTab === 'expenses' || isExpenseModalOpen) {
      if (expensesList.length === 0) fetchExpensesList()
      fetchExpensesSummary()
      if (jobOrdersList.length === 0) fetchJobOrdersList()
      if (vendors.length === 0) fetchVendorsList()
      if (invoicesList.length === 0) fetchInvoicesList()
    }
    if (activeTab === 'customers' || isCustomerModalOpen) {
      if (customers.length === 0) {
        fetchCustomersList()
        fetchCustomersSummary()
      }
      if (salesmen.length === 0) fetchSalesmenList()
    }
    if (activeTab === 'vendors' || isVendorModalOpen) {
      if (vendors.length === 0) fetchVendorsList()
      fetchVendorsSummary()
    }
    if (activeTab === 'salesmen' || isSalesmanModalOpen) {
      if (salesmen.length === 0) fetchSalesmenList()
      fetchSalesmenSummary()
    }
    if (activeTab === 'job_orders' || activeTab === 'planning') {
      if (jobOrdersList.length === 0) fetchJobOrdersList()
    }
  }, [activeTab, isExpenseModalOpen, isCustomerModalOpen, isVendorModalOpen, isSalesmanModalOpen, fetchExpensesList, fetchExpensesSummary, fetchJobOrdersList, fetchVendorsList, fetchVendorsSummary, fetchInvoicesList, fetchCustomersList, fetchCustomersSummary, fetchSalesmenList, fetchSalesmenSummary])

  const handleSaveExpense = async (e) => {
    if (e && e.preventDefault) e.preventDefault()

    const rawAmt = String(expenseFormData.amount || '').replace(/[^0-9.]/g, '')
    const parsedAmount = parseFloat(rawAmt)

    if (!parsedAmount || parsedAmount <= 0 || isNaN(parsedAmount)) {
      showError('Please enter a valid expense amount greater than 0.')
      return
    }

    if (!expenseFormData.date) {
      showError('Please select a valid date for this expense.')
      return
    }

    // Validation for Bank Transfer
    if (expenseFormData.payment_method === 'Bank Transfer' && banks.length > 0 && !expenseFormData.bank_account) {
      showError('Please select a bank account for the Bank Transfer.')
      return
    }

    // Validation for Petty Cash
    if (expenseFormData.payment_method === 'Petty Cash' && pettyCashAccounts.length > 0 && !expenseFormData.petty_cash_account && !selectedPettyCashAccountId) {
      showError('Please select a Petty Cash account.')
      return
    }

    const effectivePettyCashId = expenseFormData.petty_cash_account || selectedPettyCashAccountId || ''
    const effectivePettyCashObj = pettyCashAccounts.find(p => String(p.id) === String(effectivePettyCashId))

    try {
      setExpenseSubmitting(true)

      const effectiveType = expenseFormData.type || 'Project'
      const effectiveCategory = expenseFormData.category || (EXPENSE_CATEGORY_GROUPS[effectiveType] || ['General'])[0]

      const fallbackDesc = expenseFormData.payee?.trim() 
        ? `${effectiveCategory} - ${expenseFormData.payee.trim()}`
        : `${effectiveCategory}`

      const matchedVendor = vendors.find(v => 
        (expenseFormData.vendor && String(v.id) === String(expenseFormData.vendor)) ||
        (expenseFormData.payee && (v.name || '').trim().toLowerCase() === expenseFormData.payee.trim().toLowerCase())
      )
      const matchedVendorId = matchedVendor ? matchedVendor.id : (expenseFormData.vendor ? parseInt(expenseFormData.vendor, 10) : null)

      const payload = {
        amount: parsedAmount,
        category: effectiveCategory,
        type: effectiveType,
        date: expenseFormData.date,
        description: expenseFormData.description?.trim() || fallbackDesc,
        job_order: expenseFormData.project ? parseInt(expenseFormData.project, 10) : null,
        vendor: matchedVendorId,
        custom_fields: {
          payment_method: expenseFormData.payment_method || 'Petty Cash',
          bank_account: expenseFormData.bank_account || null,
          bank_account_name: expenseFormData.bank_account_name || '',
          petty_cash_account: effectivePettyCashId || null,
          petty_cash_account_name: effectivePettyCashObj?.name || expenseFormData.petty_cash_account_name || '',
          vendor: matchedVendorId,
          payee: expenseFormData.payee?.trim() || (matchedVendor ? matchedVendor.name : ''),
          invoice_number: expenseFormData.invoice_number?.trim() || ''
        }
      }

      const res = await api.post('expenses/', payload)

      // Optionally sync to active Cashbook if checked
      if (expenseFormData.syncCashbook && selectedBook) {
        try {
          await api.post(`cashbooks/${selectedBook.id}/entries/`, {
            entry_type: 'out',
            amount: parsedAmount,
            date: expenseFormData.date,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            remark: expenseFormData.description?.trim() || `Expense: ${expenseFormData.category}`,
            category: expenseFormData.category || 'Expense',
            payment_mode: expenseFormData.payment_method || 'Petty Cash',
            transaction_type: expenseFormData.payment_method || 'Petty Cash',
            bank_account: expenseFormData.bank_account || null,
            bank_account_name: expenseFormData.bank_account_name || '',
            petty_cash_account: effectivePettyCashId || null,
            petty_cash_account_name: effectivePettyCashObj?.name || '',
            party_name: expenseFormData.payee?.trim() || (matchedVendor ? matchedVendor.name : ''),
            vendor: matchedVendorId,
            job_order: expenseFormData.project ? parseInt(expenseFormData.project, 10) : null,
            reference_number: expenseFormData.invoice_number?.trim() || ''
          })
          fetchLedger(selectedBook.id)
        } catch (syncErr) {
          console.warn('Failed to sync expense to cashbook ledger:', syncErr)
        }
      }

      showSuccess('Expense recorded successfully!')
      setIsExpenseModalOpen(false)

      if (res.data) {
        setExpensesList(prev => {
          const filtered = (prev || []).filter(item => item.id !== res.data.id)
          return [res.data, ...filtered]
        })
      } else {
        fetchExpensesList()
      }

      // Reset form but retain Type and Date for fast repetitive entry
      setExpenseFormData(prev => ({
        ...prev,
        amount: '',
        description: '',
        vendor: '',
        payee: '',
        invoice_number: '',
        project: ''
      }))
    } catch (err) {
      console.error('Failed to save expense:', err)
      const errDetail = err.response?.data?.message || err.response?.data?.detail || 'Failed to save expense record. Please check the values and try again.'
      showError(errDetail)
    } finally {
      setExpenseSubmitting(false)
    }
  }

  const handleDeleteExpense = async (id) => {
    const choice = await showConfirm({
      title: 'Delete Expense Record?',
      text: 'Are you sure you want to move this expense to the Recycle Bin? It can be restored at any time.',
      confirmButtonText: 'Move to Recycle Bin',
      permanentCheckboxLabel: 'Delete permanently (cannot be undone)',
      allowPermanent: true
    })
    if (!choice) return

    const isPermanent = choice === 'permanent'
    try {
      await api.delete(`expenses/${id}/${isPermanent ? '?permanent=true' : ''}`)
      setExpensesList(prev => prev.filter(item => item.id !== id))
      showSuccess(isPermanent ? 'Expense permanently deleted.' : 'Expense moved to Recycle Bin.')
    } catch (err) {
      console.error('Failed to delete expense:', err)
      showError('Failed to delete expense record.')
    }
  }

  const handleOpenExpenseModal = (expenseItem = null) => {
    if (expenseItem) {
      setExpenseFormData({
        type: expenseItem.type || 'Project',
        category: expenseItem.category || 'Materials',
        amount: expenseItem.amount || '',
        date: expenseItem.date || new Date().toISOString().split('T')[0],
        payment_method: expenseItem.payment_method || 'Petty Cash',
        bank_account: expenseItem.bank_account || expenseItem.custom_fields?.bank_account || '',
        bank_account_name: expenseItem.bank_account_name || expenseItem.custom_fields?.bank_account_name || '',
        petty_cash_account: expenseItem.petty_cash_account || expenseItem.custom_fields?.petty_cash_account || '',
        petty_cash_account_name: expenseItem.petty_cash_account_name || expenseItem.custom_fields?.petty_cash_account_name || '',
        project: expenseItem.job_order ? String(expenseItem.job_order) : '',
        vendor: expenseItem.vendor ? String(expenseItem.vendor) : '',
        payee: expenseItem.custom_fields?.payee || expenseItem.vendor_name || expenseItem.payee || '',
        invoice_number: expenseItem.custom_fields?.invoice_number || expenseItem.reference_number || '',
        description: expenseItem.description || '',
        syncCashbook: false
      })
    } else {
      setExpenseFormData({
        type: 'Project',
        category: 'Materials',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        payment_method: 'Petty Cash',
        bank_account: '',
        bank_account_name: '',
        petty_cash_account: '',
        petty_cash_account_name: '',
        project: '',
        vendor: '',
        payee: '',
        invoice_number: '',
        description: '',
        syncCashbook: false
      })
    }
    setIsExpenseModalOpen(true)
  }

  // Personal Book Entry Modal (Lightweight Cash In / Cash Out)
  const [isBookEntryModalOpen, setIsBookEntryModalOpen] = useState(false)
  const [bookEntryType, setBookEntryType] = useState('in')
  const [editingBookEntry, setEditingBookEntry] = useState(null)

  const handleOpenBookEntryModal = (type = 'in', entry = null) => {
    const isEdit = Boolean(entry && entry.id)
    setBookEntryType(entry ? (entry.entry_type || type) : type)
    setEditingBookEntry(isEdit ? entry : null)
    setIsBookEntryModalOpen(true)
  }

  // Entry Modal
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false)
  const [entryType, setEntryType] = useState('in')
  const [editingEntry, setEditingEntry] = useState(null)
  const [entryFormData, setEntryFormData] = useState({
    cashbook: '',
    amount: '',
    billed_amount: '',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    remark: '',
    category: 'Food',
    payment_mode: 'Petty Cash',
    transaction_type: 'Petty Cash',
    bank_account: '',
    bank_account_name: '',
    petty_cash_account: '',
    petty_cash_account_name: '',
    party_name: '',
    customer: '',
    vendor: '',
    labour: '',
    debit_type: 'Company Expense',
    staff_user: '',
    staff_name: '',
    paid_month: getCurrentMonthDisplay(),
    job_order: '',
    job_order_title: '',
    pending_job_order: '',
    rough_job_title: '',
    rough_job_description: '',
    rough_job_attachment: '',
    rough_job_attachment_name: '',
    rough_job_attachment_type: '',
    is_creating_rough_job: false,
    reference_number: '',
    total_salary: '',
    custom_fields: {}
  })
  const [submittingEntry, setSubmittingEntry] = useState(false)
  const [entryError, setEntryError] = useState('')
  const [salaryVoucherLookup, setSalaryVoucherLookup] = useState(null)
  const [salaryLookupLoading, setSalaryLookupLoading] = useState(false)
  const [salaryTotalConfirmed, setSalaryTotalConfirmed] = useState(false)
  const [selectedPettyCashAccountId, setSelectedPettyCashAccountId] = useState('')
  const [isAddingPettyCashAccount, setIsAddingPettyCashAccount] = useState(false)
  const [newPettyCashAccountName, setNewPettyCashAccountName] = useState('')
  const [newPettyCashAccountHolder, setNewPettyCashAccountHolder] = useState('')
  const [savingPettyCashAccount, setSavingPettyCashAccount] = useState(false)

  // Funding source accounts available for disbursing staff allowances (Nizam, Shuhaib)
  const fundingSources = useMemo(() => {
    return pettyCashAccounts.filter(a => a.is_funding_source && a.status === 'Active')
  }, [pettyCashAccounts])

  // Resolve active cashout channel and calculate available balance
  const selectedCashoutAccount = useMemo(() => {
    if (entryType !== 'out') return null
    const mode = entryFormData.payment_mode || 'Petty Cash'
    if (mode === 'Bank Transfer') {
      const bankId = entryFormData.bank_account || (banks.length > 0 ? banks[0].id : null)
      const b = banks.find(x => String(x.id) === String(bankId))
      if (!b) return null
      let bal = parseFloat(b.balance || 0)
      if (editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.bank_account) === String(b.id)) {
        bal += parseFloat(editingEntry.amount || 0)
      }
      return {
        type: 'bank',
        id: b.id,
        name: b.bank_name,
        currency: b.currency || 'SAR',
        balance: bal
      }
    } else if (mode === 'Petty Cash') {
      const pca = userPettyCashAccounts.find(a => String(a.id) === String(selectedPettyCashAccountId)) ||
        pettyCashAccounts.find(a => String(a.id) === String(selectedPettyCashAccountId))
      if (!pca) return null
      let bal = parseFloat(pca.balance || 0)
      if (editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.petty_cash_account) === String(pca.id)) {
        bal += parseFloat(editingEntry.amount || 0)
      }
      return {
        type: 'petty_cash',
        id: pca.id,
        name: pca.name,
        currency: pca.currency || 'SAR',
        balance: bal
      }
    }
    return null
  }, [entryType, entryFormData.payment_mode, entryFormData.bank_account, banks, selectedPettyCashAccountId, userPettyCashAccounts, pettyCashAccounts, editingEntry])

  const currentCashoutAvailableBalance = selectedCashoutAccount ? selectedCashoutAccount.balance : null
  const cashoutRequestedAmount = parseFloat(entryFormData.amount) || 0
  const isInsufficientCashoutBalance = Boolean(
    entryType === 'out' &&
    currentCashoutAvailableBalance !== null &&
    cashoutRequestedAmount > 0 &&
    cashoutRequestedAmount > currentCashoutAvailableBalance
  )

  useEffect(() => {
    if (entryType === 'out' && entryFormData.debit_type === 'SALARY' && entryFormData.staff_user) {
      const monthToFetch = entryFormData.paid_month || getCurrentMonthDisplay()
      setSalaryLookupLoading(true)
      api.get(`salaries/lookup/?staff=${entryFormData.staff_user}&paid_month=${encodeURIComponent(monthToFetch)}`)
        .then(res => {
          setSalaryVoucherLookup(res.data)
          if (!res.data.exists && res.data.suggested_total_salary > 0 && !entryFormData.total_salary) {
            setEntryFormData(prev => ({ ...prev, total_salary: String(res.data.suggested_total_salary) }))
          }
        })
        .catch(err => {
          const errData = err.response?.data
          setSalaryVoucherLookup({ error: errData?.error || 'Failed to check salary records.' })
        })
        .finally(() => setSalaryLookupLoading(false))
    } else {
      setSalaryVoucherLookup(null)
      setSalaryTotalConfirmed(false)
    }
  }, [entryType, entryFormData.debit_type, entryFormData.staff_user, entryFormData.paid_month])

  // Create/Edit Book Modal
  const [isBookModalOpen, setIsBookModalOpen] = useState(false)
  const [editingBook, setEditingBook] = useState(null)
  const [bookFormData, setBookFormData] = useState({
    name: '',
    description: '',
    opening_balance: '0.00',
    linked_year: new Date().getFullYear(),
    linked_months: []
  })
  const [submittingBook, setSubmittingBook] = useState(false)
  const [bookError, setBookError] = useState('')

  // Bulk Entries Modal
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false)
  const [bulkEntries, setBulkEntries] = useState([
    { amount: '', entry_type: 'in', remark: '', category: 'Food', payment_mode: 'Petty Cash' },
    { amount: '', entry_type: 'out', remark: '', category: 'Petrol', payment_mode: 'Petty Cash' }
  ])

  // Members Modal
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false)

  // Voucher PDF Preview Modal
  const [previewVoucherData, setPreviewVoucherData] = useState(null)

  // Monochrome Black & White Dark Mode State (Synchronized across all modules)
  const [isDarkMode, setIsDarkMode] = useState(() => getIsDarkMode())

  useEffect(() => {
    const handleThemeSync = (e) => {
      const current = typeof e?.detail?.isDarkMode === 'boolean'
        ? e.detail.isDarkMode
        : getIsDarkMode()
      setIsDarkMode(current)
    }
    window.addEventListener('app:theme-change', handleThemeSync)
    window.addEventListener('storage', handleThemeSync)
    return () => {
      window.removeEventListener('app:theme-change', handleThemeSync)
      window.removeEventListener('storage', handleThemeSync)
    }
  }, [])

  useEffect(() => {
    applyTheme(isDarkMode)
  }, [isDarkMode])

  const handleToggleDarkMode = useCallback(() => {
    const next = toggleTheme()
    setIsDarkMode(next)
  }, [])

  // Collapsed Bank Accounts State (UPDATE 2.5)
  const [isBankAccountsExpanded, setIsBankAccountsExpanded] = useState(false)
  const [showBankTrackingSnackbar, setShowBankTrackingSnackbar] = useState(false)

  // Mobile Drawer & Viewport Responsiveness
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [mobileSidebarMode, setMobileSidebarMode] = useState('books') // 'books' | 'menu'
  const [mobileActionMenuOpen, setMobileActionMenuOpen] = useState(false)
  const [isMobileScreen, setIsMobileScreen] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768)

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 768
      setIsMobileScreen(mobile)
      if (!mobile) {
        setMobileSidebarOpen(false)
        setMobileActionMenuOpen(false)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Desktop redirection: Task 2 removes "More" from desktop navigation entirely. If ?tab=more on desktop, redirect to Home.
  useEffect(() => {
    if (!isMobileScreen && activeTab === 'more') {
      setActiveTab('ledger')
      setSearchParams(prev => {
        const p = new URLSearchParams(prev)
        p.set('tab', 'ledger')
        return p
      }, { replace: true })
    }
  }, [isMobileScreen, activeTab, setSearchParams])

  // Desktop Book selection & URL backward-compatibility redirect (Task 4)
  useEffect(() => {
    const tabParam = searchParams.get('tab')
    const bookParam = searchParams.get('book')
    const bookIdParam = searchParams.get('bookId')

    // Task 4: Accept old links: tab=book&book=<id> and bookId=<id> must redirect (replace) to ?tab=books&book=<id>
    if (tabParam === 'book' || bookIdParam) {
      const effectiveBook = bookParam || bookIdParam
      setSearchParams(prev => {
        const p = new URLSearchParams(prev)
        if (tabParam === 'book') p.set('tab', 'books')
        if (bookIdParam) p.delete('bookId')
        if (effectiveBook) p.set('book', effectiveBook)
        return p
      }, { replace: true })
      return
    }

    if (activeTab === 'books') {
      if (bookParam && books.length > 0) {
        const found = books.find(b => String(b.id) === String(bookParam))
        if (found && (!selectedBook || String(selectedBook.id) !== String(found.id))) {
          setSelectedBook(found)
        }
      } else if (!bookParam) {
        // Task 2: ?tab=books shows the LIST. Do NOT auto-select a book.
        if (selectedBook !== null) {
          setSelectedBook(null)
        }
      }
    }
  }, [activeTab, books, searchParams, selectedBook, setSearchParams])

  // Settings Quick Dropdown Menu State (UPDATE 2.6)
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false)
  const settingsMenuRef = useRef(null)

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target)) {
        setIsSettingsMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  // Month Dropdown Menu State
  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState(false)
  const monthDropdownRef = useRef(null)

  useEffect(() => {
    const handleMonthOutsideClick = (e) => {
      if (monthDropdownRef.current && !monthDropdownRef.current.contains(e.target)) {
        setIsMonthDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMonthOutsideClick)
    return () => document.removeEventListener('mousedown', handleMonthOutsideClick)
  }, [])

  // Ledger Consolidated Filter Menu State
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false)
  const filterMenuRef = useRef(null)

  useEffect(() => {
    const handleFilterOutsideClick = (e) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target)) {
        setIsFilterMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleFilterOutsideClick)
    return () => document.removeEventListener('mousedown', handleFilterOutsideClick)
  }, [])

  // Ledger Export Dropdown Menu State
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false)
  const exportMenuRef = useRef(null)

  useEffect(() => {
    const handleExportOutsideClick = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setIsExportMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleExportOutsideClick)
    return () => document.removeEventListener('mousedown', handleExportOutsideClick)
  }, [])

  // Extra Data for Group 2 Summary Cards (UPDATE 2.3)
  const [vendorsReport, setVendorsReport] = useState([])
  const [salariesList, setSalariesList] = useState([])
  const [salariesLoading, setSalariesLoading] = useState(false)

  const fetchSalaries = async () => {
    try {
      setSalariesLoading(true)
      const res = await api.get('salaries/')
      setSalariesList(res.data?.results || res.data || [])
    } catch (e) {
      console.error('Error fetching salaries:', e)
    } finally {
      setSalariesLoading(false)
    }
  }
  const [staffUsers, setStaffUsers] = useState([])
  const [staffUsersLoading, setStaffUsersLoading] = useState(false)

  const fetchStaffUsers = async () => {
    try {
      setStaffUsersLoading(true)
      let list = []
      try {
        const res = await api.get('timesheets/staff-users/')
        const data = res.data?.results || res.data || []
        if (Array.isArray(data) && data.length > 0) {
          list = data
        }
      } catch (err1) {
        console.warn('timesheets/staff-users/ attempt failed:', err1)
      }

      if (list.length === 0) {
        try {
          const res = await api.get('staff-timesheets/staff-users/')
          const data = res.data?.results || res.data || []
          if (Array.isArray(data) && data.length > 0) {
            list = data
          }
        } catch (err2) {
          console.warn('staff-timesheets/staff-users/ attempt failed:', err2)
        }
      }

      if (list.length === 0) {
        try {
          const res = await api.get('accounts/users/')
          const data = res.data?.results || res.data || []
          if (Array.isArray(data) && data.length > 0) {
            list = data.map(u => ({
              id: u.id,
              username: u.username,
              full_name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.username,
              email: u.email,
              role: u.role || 'Staff'
            }))
          }
        } catch (err3) {
          console.warn('accounts/users/ attempt failed:', err3)
        }
      }

      setStaffUsers(list)
    } catch (e) {
      console.warn('Failed to fetch staff users:', e)
    } finally {
      setStaffUsersLoading(false)
    }
  }

  // Labour Data for Debit (Expense) payouts
  const [labourList, setLabourList] = useState([])
  const [labourLoading, setLabourLoading] = useState(false)

  const fetchLabourList = useCallback(async () => {
    try {
      setLabourLoading(true)
      const res = await api.get('labours/')
      const data = res.data?.results || res.data || []
      setLabourList(Array.isArray(data) ? data : [])
    } catch (err) {
      console.warn('Failed to fetch labour list:', err)
    } finally {
      setLabourLoading(false)
    }
  }, [])

  // Group labourers and aggregate pending wage balances
  const pendingLabourers = useMemo(() => {
    const map = new Map()
    labourList.forEach(item => {
      const name = (item.name || '').trim()
      if (!name) return
      const key = name.toLowerCase()
      const total = parseFloat(item.payment_amount) || 0
      const paid = parseFloat(item.paid_amount) || 0
      const due = Math.max(0, total - paid)

      if (!map.has(key)) {
        map.set(key, {
          name,
          phone: item.phone || '',
          totalDue: 0,
          totalAgreed: 0,
          totalPaid: 0,
          entries: []
        })
      }
      const rec = map.get(key)
      rec.totalDue += due
      rec.totalAgreed += total
      rec.totalPaid += paid
      rec.entries.push(item)
    })
    return Array.from(map.values()).sort((a, b) => b.totalDue - a.totalDue || a.name.localeCompare(b.name))
  }, [labourList])

  const selectedLabourer = useMemo(() => {
    if (!entryFormData.party_name || entryFormData.debit_type !== 'LABOUR') return null
    return pendingLabourers.find(l => l.name.toLowerCase() === entryFormData.party_name.trim().toLowerCase()) || null
  }, [entryFormData.party_name, entryFormData.debit_type, pendingLabourers])

  const selectedLabourWorkEntry = useMemo(() => {
    if (!entryFormData.labour || !selectedLabourer) return null
    return selectedLabourer.entries.find(e => String(e.id) === String(entryFormData.labour)) || null
  }, [entryFormData.labour, selectedLabourer])

  const handleSelectLabourer = (labourerName) => {
    const l = pendingLabourers.find(p => p.name === labourerName)
    if (!l) {
      setEntryFormData(prev => ({
        ...prev,
        party_name: labourerName,
        labour: '',
        job_order: '',
        job_order_title: ''
      }))
      return
    }

    const firstEntry = l.entries.length === 1 ? l.entries[0] : null

    setEntryFormData(prev => ({
      ...prev,
      party_name: l.name,
      labour: firstEntry ? String(firstEntry.id) : '',
      job_order: firstEntry?.job_order ? String(firstEntry.job_order) : '',
      job_order_title: firstEntry?.job_order_title || '',
      amount: prev.amount || '',
      remark: firstEntry?.job_order_title 
        ? `Wages for ${l.name} - Job: ${firstEntry.job_order_title}`
        : `Pending wages for ${l.name}`,
      category: 'Labour'
    }))
  }

  const handleSelectLabourWorkEntry = (labourEntryId) => {
    if (!selectedLabourer) return
    const entry = selectedLabourer.entries.find(e => String(e.id) === String(labourEntryId))
    if (entry) {
      setEntryFormData(prev => ({
        ...prev,
        labour: String(entry.id),
        job_order: entry.job_order ? String(entry.job_order) : '',
        job_order_title: entry.job_order_title || '',
        amount: prev.amount || '',
        remark: entry.job_order_title 
          ? `Wages for ${selectedLabourer.name} - Job: ${entry.job_order_title}`
          : `Wages for ${selectedLabourer.name} - Work Entry #${entry.id}`
      }))
    } else {
      setEntryFormData(prev => ({
        ...prev,
        labour: '',
        job_order: '',
        job_order_title: '',
        amount: prev.amount || '',
        remark: `Pending wages for ${selectedLabourer.name}`
      }))
    }
  }

  // Inline Labourer Creation state & handler
  const [isAddingLabourer, setIsAddingLabourer] = useState(false)
  const [newLabourerName, setNewLabourerName] = useState('')
  const [newLabourerPhone, setNewLabourerPhone] = useState('')
  const [savingLabourer, setSavingLabourer] = useState(false)

  const handleCreateLabourerInline = async () => {
    const trimmedName = newLabourerName.trim()
    if (!trimmedName) {
      showError('Required', 'Please enter a labourer name.')
      return
    }

    try {
      setSavingLabourer(true)
      const payload = {
        name: trimmedName,
        phone: newLabourerPhone.trim(),
        date: entryFormData.date || new Date().toISOString().split('T')[0],
        payment_amount: 0.00,
        paid_amount: 0.00,
        work_done: 'General Labour'
      }

      await api.post('labours/', payload)
      showSuccess(`Labourer "${trimmedName}" created successfully!`)
      await fetchLabourList()

      setEntryFormData(prev => ({
        ...prev,
        party_name: trimmedName,
        labour: '',
        job_order: '',
        job_order_title: '',
        category: 'Labour',
        remark: prev.remark || `Wages for ${trimmedName}`
      }))

      setIsAddingLabourer(false)
      setNewLabourerName('')
      setNewLabourerPhone('')
    } catch (err) {
      console.error('Failed to create labourer:', err)
      showError('Creation Failed', err.response?.data?.message || err.response?.data?.error || 'Failed to create labourer.')
    } finally {
      setSavingLabourer(false)
    }
  }

  // Month Selector & Sidebar state
  const [monthYearView, setMonthYearView] = useState(new Date().getFullYear())
  const [selectedSidebarMonth, setSelectedSidebarMonth] = useState(() => new Date().getMonth() + 1)
  const [monthEntries, setMonthEntries] = useState({}) // { 'YYYY-MM': { totalIn, totalOut, count, books: [{id,name,totalIn,totalOut,count}] } }
  const [monthEntriesLoading, setMonthEntriesLoading] = useState(false)
  // Which month accordions are open (Set of 'YYYY-MM' keys)
  const _curMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2,'0')}`
  const [expandedMonths, setExpandedMonths] = useState(new Set([_curMonthKey]))
  // Outflow Channel Filter: 'all' | 'bank' | 'cash'
  const [outflowChannelFilter, setOutflowChannelFilter] = useState('all')
  // Quick Entry Modal (from month cards)
  const [isMonthQuickEntryOpen, setIsMonthQuickEntryOpen] = useState(false)
  const [monthQuickEntryData, setMonthQuickEntryData] = useState({
    amount: '',
    remark: '',
    category: 'General',
    payment_mode: 'Petty Cash',
    selectedMonths: [], // array of month numbers 1..12
    entryType: 'in',
    cashbookId: null  // which book to post entries to
  })
  const [monthQuickEntrySubmitting, setMonthQuickEntrySubmitting] = useState(false)
  const [monthQuickEntryError, setMonthQuickEntryError] = useState('')

  // Bank Account Modal (Add / Edit)
  const [isBankModalOpen, setIsBankModalOpen] = useState(false)
  const [editingBank, setEditingBank] = useState(null)
  const [bankFormData, setBankFormData] = useState({
    bank_name: '',
    account_number: '',
    account_holder_name: '',
    iban: '',
    branch_name: '',
    balance: '0.00',
    currency: 'SAR',
    status: 'Active',
    notes: ''
  })
  const [submittingBank, setSubmittingBank] = useState(false)
  const [bankFormError, setBankFormError] = useState('')

  // Petty Cash Account Modal (Add / Edit)
  const [isPettyCashAccountModalOpen, setIsPettyCashAccountModalOpen] = useState(false)
  const [editingPettyCashAccount, setEditingPettyCashAccount] = useState(null)
  const [pettyCashAccountFormData, setPettyCashAccountFormData] = useState({
    name: '',
    holder_name: '',
    linked_user: '',
    balance: '0.00',
    currency: 'SAR',
    status: 'Active',
    notes: ''
  })
  const [submittingPettyCashAccount, setSubmittingPettyCashAccount] = useState(false)
  const [pettyCashAccountFormError, setPettyCashAccountFormError] = useState('')

  // Transfer Funds Modal (Between Petty Cash and Bank Account)
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState(null)
  const [transferFormData, setTransferFormData] = useState({
    from_account: '',
    to_account: '',
    amount: '',
    date: '',
    time: '',
    reference_number: '',
    notes: ''
  })
  const [submittingTransfer, setSubmittingTransfer] = useState(false)
  const [transferFormError, setTransferFormError] = useState('')

  // Dynamic Category Management
  const [customCategories, setCustomCategories] = useState(() => {
    try {
      const saved = localStorage.getItem('cashbook_custom_categories')
      return saved ? JSON.parse(saved) : []
    } catch (e) {
      return []
    }
  })
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)
  const [isAddingCategory, setIsAddingCategory] = useState(false)
  const [newCategoryInput, setNewCategoryInput] = useState('')
  const [isAddingMonthCategory, setIsAddingMonthCategory] = useState(false)
  const [newMonthCategoryInput, setNewMonthCategoryInput] = useState('')

  const allCategories = useMemo(() => {
    const set = new Set([...DEFAULT_CATEGORIES, ...customCategories])
    if (Array.isArray(entries)) {
      entries.forEach(e => { if (e.category && e.category !== 'All') set.add(e.category) })
    }
    if (Array.isArray(allCashEntries)) {
      allCashEntries.forEach(e => { if (e.category && e.category !== 'All') set.add(e.category) })
    }
    return Array.from(set)
  }, [customCategories, entries, allCashEntries])

  const filterCategories = useMemo(() => ['All', ...allCategories], [allCategories])

  const handleSaveCategory = (name, target = 'entry') => {
    const trimmed = name?.trim()
    if (!trimmed) return
    if (!allCategories.includes(trimmed)) {
      const updated = [...customCategories, trimmed]
      setCustomCategories(updated)
      try {
        localStorage.setItem('cashbook_custom_categories', JSON.stringify(updated))
      } catch (e) {}
    }
    if (target === 'entry') {
      setEntryFormData(prev => ({ ...prev, category: trimmed }))
      setIsAddingCategory(false)
      setNewCategoryInput('')
    } else if (target === 'month') {
      setMonthQuickEntryData(prev => ({ ...prev, category: trimmed }))
      setIsAddingMonthCategory(false)
      setNewMonthCategoryInput('')
    }
  }

  // Mobile App View Management ('books' | 'detail')
  const [mobileView, setMobileView] = useState(() => searchParams.get('view') || 'books')
  const [mobileBookSearch, setMobileBookSearch] = useState('')
  const [mobileBookSearchOpen, setMobileBookSearchOpen] = useState(false)
  const [mobileBookActionOpen, setMobileBookActionOpen] = useState(false)
  const [selectedBookForAction, setSelectedBookForAction] = useState(null)
  const [mobileSortDesc, setMobileSortDesc] = useState(true)

  const { settings, formatCurrency } = useSettings()

  const safeFormatAmount = (val) => {
    try {
      const num = parseFloat(val || 0)
      return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    } catch (e) {
      return val || '0'
    }
  }

  // Fetch all books
  const fetchBooks = async (selectBookId = null) => {
    try {
      setLoading(true)
      const res = await api.get('cashbooks/')
      const data = res.data.results || res.data || []
      setBooks(data)
      setError('')

      if (data.length > 0) {
        const bookParam = searchParams.get('book') || searchParams.get('bookId')
        const tabParam = searchParams.get('tab')
        if (selectBookId) {
          const found = data.find(b => b.id === selectBookId)
          setSelectedBook(found || data[0])
        } else if (bookParam) {
          const found = data.find(b => String(b.id) === String(bookParam))
          setSelectedBook(found || null)
        } else if (tabParam === 'ledger' || activeTab === 'ledger') {
          // Cash Ledger tab without a book parameter: viewing personal ledger, not a specific book
          setSelectedBook(null)
        } else if (!selectedBook) {
          setSelectedBook(null)
        } else {
          const stillThere = data.find(b => b.id === selectedBook.id)
          setSelectedBook(stillThere || null)
        }
      } else {
        setSelectedBook(null)
      }
    } catch (err) {
      console.error('Fetch Cashbooks error:', err)
      setError('Failed to fetch cashbooks.')
    } finally {
      setLoading(false)
    }
  }

  // High-performance in-memory ledger cache ref for instant 0ms tab and book switching
  const ledgerCacheRef = useRef({})

  // Fetch ledger for active book (all entries are fetched and cached in `entries`;
  // duration filtering is handled by `periodEntries`, and table filtering (type, mode, category, channel, search)
  // is handled client-side by `filteredEntries`. This guarantees KPI cards remain stable when clicked)
  const fetchLedger = async (bookId, background = false) => {
    if (!bookId) return
    const cached = ledgerCacheRef.current[bookId]
    if (cached && !background) {
      setEntries(cached)
      background = true
    }
    try {
      if (!background) {
        setEntriesLoading(true)
      }
      const params = { cashbook: bookId }
      const res = await api.get('cashbook-entries/ledger/', { params })
      if (res.data) {
        const fetchedEntries = res.data.entries || []
        ledgerCacheRef.current[bookId] = fetchedEntries
        setEntries(fetchedEntries)
      }
    } catch (err) {
      console.error('Fetch ledger error:', err)
    } finally {
      if (!background) {
        setEntriesLoading(false)
      }
    }
  }

  const fetchBanks = async () => {
    if (isCashStaff) {
      setBanks([])
      return
    }
    try {
      const res = await api.get('banks/')
      const data = res.data.results || res.data || []
      setBanks(data.filter(b => b.status === 'Active'))
    } catch (err) {
      console.error('Fetch banks error:', err)
    }
  }

  const fetchPettyCashAccounts = async (autoSelectId = null) => {
    try {
      setPettyCashAccountsLoading(true)
      const res = await api.get('petty-cash-accounts/')
      const data = res.data.results || res.data || []
      let activeList = data.filter(a => a.status === 'Active')
      if (isCashStaff) {
        const staffOnly = activeList.filter(a => a.is_own_account || a.primary_user === user?.id || a.owner === user?.id)
        if (staffOnly.length > 0) {
          activeList = staffOnly
        }
      }
      setPettyCashAccounts(activeList)
      if (autoSelectId) {
        setSelectedPettyCashAccountId(String(autoSelectId))
      } else {
        const matched = findUserPettyCashAccount(activeList, user)
        setSelectedPettyCashAccountId(matched ? String(matched.id) : (activeList[0] ? String(activeList[0].id) : ''))
      }
      return activeList
    } catch (err) {
      console.error('Fetch petty cash accounts error:', err)
      return []
    } finally {
      setPettyCashAccountsLoading(false)
    }
  }

  const fetchPendingAllowances = useCallback(async () => {
    try {
      const res = await api.get('cashbook-entries/', {
        params: {
          approval_status: 'pending',
          transaction_type: 'Petty Cash Allowance',
          page_size: 50
        }
      })
      const results = res.data?.results || res.data || []
      setPendingAllowances(results)
      return results
    } catch (err) {
      console.warn('Failed to fetch pending allowances', err)
      return []
    }
  }, [])

  const handleApproveAllowance = async (entry) => {
    try {
      setActioningApprovalId(entry.id)
      await api.post(`cashbook-entries/${entry.id}/approve/`)
      showToast(`Allowance of ${entry.amount} SAR for ${entry.staff_name || 'Staff'} approved successfully!`, 'success')
      await fetchPendingAllowances()
      await fetchDashboardData()
      await fetchPettyCashAccounts()
    } catch (err) {
      showError(err.response?.data?.detail || 'Failed to approve allowance request.')
    } finally {
      setActioningApprovalId(null)
    }
  }

  const handleRejectAllowance = async (entry) => {
    try {
      setActioningApprovalId(entry.id)
      await api.post(`cashbook-entries/${entry.id}/reject/`)
      showToast(`Allowance request for ${entry.staff_name || 'Staff'} rejected.`, 'info')
      await fetchPendingAllowances()
      await fetchDashboardData()
    } catch (err) {
      showError(err.response?.data?.detail || 'Failed to reject allowance request.')
    } finally {
      setActioningApprovalId(null)
    }
  }

  const fetchBankFlow = async () => {
    try {
      setBankFlowLoading(true)
      const params = {}
      if (bankFlowBankId !== 'all') params.bank_account = bankFlowBankId
      if (bankFlowType !== 'all') params.flow_type = bankFlowType
      if (bankFlowSearch.trim()) params.search = bankFlowSearch.trim()

      if (bankFlowDuration !== 'all') {
        const today = new Date()
        const todayStr = today.toISOString().split('T')[0]
        if (bankFlowDuration === 'today') {
          params.start_date = todayStr
          params.end_date = todayStr
        } else if (bankFlowDuration === 'yesterday') {
          const yesterday = new Date(today)
          yesterday.setDate(yesterday.getDate() - 1)
          const yStr = yesterday.toISOString().split('T')[0]
          params.start_date = yStr
          params.end_date = yStr
        } else if (bankFlowDuration === 'this_week' || bankFlowDuration === '7d') {
          const d7 = new Date(today)
          d7.setDate(d7.getDate() - 7)
          params.start_date = d7.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === '14d') {
          const d14 = new Date(today)
          d14.setDate(d14.getDate() - 14)
          params.start_date = d14.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === '28d') {
          const d28 = new Date(today)
          d28.setDate(d28.getDate() - 28)
          params.start_date = d28.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === 'this_month') {
          params.start_date = `${todayStr.substring(0, 7)}-01`
          params.end_date = todayStr
        }
      }

      const res = await api.get('cashbook-entries/bank-flow/', { params })
      setBankFlowData(res.data)
    } catch (err) {
      console.error('Fetch bank flow error:', err)
    } finally {
      setBankFlowLoading(false)
    }
  }

  const dashboardDataLoadedRef = useRef(false)
  const bankFlowLoadedRef = useRef(false)
  const bankFlowFilterMountedRef = useRef(false)
  const staffLabourLoadedRef = useRef(false)
  const monthEntriesLoadedYearRef = useRef(null)

  const fetchDashboardData = async ({ includeOverviewExtras = false, force = false } = {}) => {
    if (!force && dashboardDataLoadedRef.current && (!includeOverviewExtras || reportsAllEntries.length > 0)) {
      return
    }
    try {
      setCustomersLoading(true)
      setAllEntriesLoading(true)
      const [custRes, paysRes, entriesRes, repRes, salRes, expRes, jobsRes, venRes] = await Promise.all([
        api.get('customers/', { params: { page_size: 100 } }).catch(() => ({ data: [] })),
        includeOverviewExtras ? api.get('customer-payments/', { params: { page_size: 100 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: null }),
        api.get('cashbook-entries/', { params: { page_size: 500 } }).catch(() => ({ data: [] })),
        includeOverviewExtras ? api.get('reports/').catch(() => ({ data: {} })) : Promise.resolve({ data: null }),
        includeOverviewExtras ? api.get('salaries/', { params: { page_size: 100 } }).catch(() => ({ data: [] })) : Promise.resolve({ data: null }),
        api.get('expenses/', { params: { page_size: 100 } }).catch(() => ({ data: [] })),
        api.get('job-orders/', { params: { view_scope: 'all', page_size: 100 } }).catch(() => ({ data: [] })),
        api.get('vendors/', { params: { page_size: 100 } }).catch(() => ({ data: [] }))
      ])
      const fetchedCust = custRes.data?.results || custRes.data
      if (Array.isArray(fetchedCust) && fetchedCust.length > 0) setCustomers(fetchedCust)

      const fetchedVen = venRes.data?.results || venRes.data
      if (Array.isArray(fetchedVen) && fetchedVen.length > 0) setVendors(fetchedVen)

      if (paysRes.data) setCustomerPayments(paysRes.data?.results || paysRes.data || [])
      setAllCashEntries(entriesRes.data?.results || entriesRes.data || [])
      if (repRes.data) {
        setVendorsReport(repRes.data?.vendors || [])
        setReportsAllEntries(repRes.data?.all_entries || [])
        setReportsEditedEntries(repRes.data?.edited_entries || [])
      }
      if (salRes.data) setSalariesList(salRes.data?.results || salRes.data || [])

      const fetchedExp = expRes.data?.results || expRes.data
      if (Array.isArray(fetchedExp) && fetchedExp.length > 0) setExpensesList(fetchedExp)

      const fetchedJobs = jobsRes.data?.results || jobsRes.data || []
      setJobOrders(fetchedJobs)
      if (Array.isArray(fetchedJobs) && fetchedJobs.length > 0) {
        setJobOrdersList(prev => (prev.length === 0 ? fetchedJobs : prev))
      }
      dashboardDataLoadedRef.current = true
      fetchPendingAllowances()
    } catch (e) {
      console.error('Error fetching dashboard extra data:', e)
    } finally {
      setCustomersLoading(false)
      setAllEntriesLoading(false)
    }
  }

  // Universal Refresh: Refreshes all accounts, statements, ledgers, expenses, customers, and dashboard data in one click
  const [isUniversalRefreshing, setIsUniversalRefreshing] = useState(false)
  const handleUniversalRefresh = async () => {
    try {
      setIsUniversalRefreshing(true)
      const isOverview = activeTab === 'bank_dashboard' || activeTab === 'overview' || activeTab === 'dashboard' || activeTab === 'bank_flow'
      const tasks = [
        fetchBanks(),
        fetchPettyCashAccounts(),
        fetchPendingAllowances(),
        fetchDashboardData({ includeOverviewExtras: isOverview, force: true }),
        fetchBooks()
      ]
      if (isOverview) tasks.push(fetchBankFlow())
      if (activeTab === 'expenses') tasks.push(fetchExpensesList())
      if (activeTab === 'customers') tasks.push(fetchCustomersList(), fetchCustomersSummary())
      if (activeTab === 'vendors') tasks.push(fetchVendorsList())
      if (activeTab === 'job_orders' || activeTab === 'planning') tasks.push(fetchJobOrdersList())
      if (activeTab === 'labour') tasks.push(fetchStaffUsers(), fetchLabourList())
      if (activeTab === 'books' || activeTab === 'book') tasks.push(fetchMonthEntries(monthYearView, true))
      if (selectedAccountForStatement) {
        tasks.push(fetchAccountStatement(selectedAccountForStatement))
      }
      if (selectedBook?.id) {
        tasks.push(fetchLedger(selectedBook.id))
      }
      await Promise.allSettled(tasks)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('refresh-cash-ledger'))
      }
    } catch (err) {
      console.error('Universal refresh error:', err)
    } finally {
      setIsUniversalRefreshing(false)
    }
  }

  const isDashboardOrLedgerTab = (tab) => (
    tab === 'overview' ||
    tab === 'dashboard' ||
    tab === 'bank_flow' ||
    tab === 'bank_dashboard' ||
    tab === 'ledger' ||
    tab === 'home' ||
    tab === 'cash_ledger'
  )

  const isOverviewBankFlowTab = (tab) => (
    tab === 'overview' ||
    tab === 'dashboard' ||
    tab === 'bank_flow' ||
    tab === 'bank_dashboard'
  )

  useEffect(() => {
    fetchBooks()
    fetchBanks()
    fetchPettyCashAccounts()

    const handlePettyUpdated = () => {
      fetchPettyCashAccounts()
      fetchBanks()
      if (isOverviewBankFlowTab(activeTab)) {
        fetchBankFlow()
      }
      if (isDashboardOrLedgerTab(activeTab)) {
        fetchDashboardData({ includeOverviewExtras: isOverviewBankFlowTab(activeTab), force: true })
      }
    }
    window.addEventListener('petty-cash-updated', handlePettyUpdated)
    return () => window.removeEventListener('petty-cash-updated', handlePettyUpdated)
  }, [])

  useEffect(() => {
    if (isOverviewBankFlowTab(activeTab) && !bankFlowLoadedRef.current) {
      bankFlowLoadedRef.current = true
      fetchBankFlow()
    }
    if (isDashboardOrLedgerTab(activeTab)) {
      fetchDashboardData({ includeOverviewExtras: isOverviewBankFlowTab(activeTab) })
    }
    if (activeTab === 'labour' && !staffLabourLoadedRef.current) {
      staffLabourLoadedRef.current = true
      fetchStaffUsers()
      fetchLabourList()
    }
    if ((activeTab === 'books' || activeTab === 'book') && monthEntriesLoadedYearRef.current !== monthYearView) {
      fetchMonthEntries(monthYearView)
    }
  }, [activeTab])

  useEffect(() => {
    if (!bankFlowFilterMountedRef.current) {
      bankFlowFilterMountedRef.current = true
      return
    }
    if (isOverviewBankFlowTab(activeTab)) {
      fetchBankFlow()
    }
  }, [bankFlowDuration, bankFlowBankId, bankFlowType, bankFlowSearch])

  useEffect(() => {
    if (selectedBook?.id) {
      fetchLedger(selectedBook.id)
    }
  }, [selectedBook?.id])

  // Fetch per-month aggregated entry stats (including per-book breakdown) for the given year
  const fetchMonthEntries = async (year, force = false) => {
    if (!year) return
    if (!force && monthEntriesLoadedYearRef.current === year) return
    monthEntriesLoadedYearRef.current = year
    try {
      setMonthEntriesLoading(true)
      const res = await api.get('cashbook-entries/', {
        params: { start_date: `${year}-01-01`, end_date: `${year}-12-31`, page_size: 1000 }
      })
      const allEnts = res.data?.results || res.data || []

      // Build month aggregations with per-book breakdown and Outgoing Bank vs Cash in Hand
      const agg = {}
      for (let m = 1; m <= 12; m++) {
        const key = `${year}-${String(m).padStart(2,'0')}`
        agg[key] = { totalIn: 0, totalOut: 0, outBank: 0, outCash: 0, count: 0, books: {} }
      }
      allEnts.forEach(e => {
        const monthKey = (e.date || '').substring(0, 7)
        if (!agg[monthKey]) return
        const amt = parseFloat(e.amount || 0)
        if (e.entry_type === 'in') {
          agg[monthKey].totalIn += amt
        } else {
          agg[monthKey].totalOut += amt
          if (isBankEntry(e)) {
            agg[monthKey].outBank += amt
          } else {
            agg[monthKey].outCash += amt
          }
        }
        agg[monthKey].count += 1
        // Per-book aggregation within month
        const bid = e.cashbook
        if (!agg[monthKey].books[bid]) {
          agg[monthKey].books[bid] = {
            id: bid,
            name: e.cashbook_name || `Book #${bid}`,
            totalIn: 0, totalOut: 0, outBank: 0, outCash: 0, count: 0
          }
        }
        if (e.entry_type === 'in') {
          agg[monthKey].books[bid].totalIn += amt
        } else {
          agg[monthKey].books[bid].totalOut += amt
          if (isBankEntry(e)) {
            agg[monthKey].books[bid].outBank += amt
          } else {
            agg[monthKey].books[bid].outCash += amt
          }
        }
        agg[monthKey].books[bid].count += 1
      })
      // Convert books dict to sorted array
      Object.keys(agg).forEach(key => {
        agg[key].books = Object.values(agg[key].books).sort((a, b) => b.count - a.count)
      })
      setMonthEntries(agg)
    } catch (err) {
      console.error('fetchMonthEntries error:', err)
    } finally {
      setMonthEntriesLoading(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'books' || activeTab === 'book') {
      fetchMonthEntries(monthYearView)
    }
  }, [monthYearView])

  // Toggle month accordion open/close
  const toggleMonthExpand = (monthKey) => {
    setExpandedMonths(prev => {
      const next = new Set(prev)
      if (next.has(monthKey)) next.delete(monthKey)
      else next.add(monthKey)
      return next
    })
  }

  // Get all books associated with a given month in monthYearView:
  // 1) Explicitly linked to month/year via linked_months & linked_year
  // 2) Or has entries recorded in that month
  const getBooksForMonth = (monthNum, monthShort) => {
    const monthKey = `${monthYearView}-${String(monthNum).padStart(2, '0')}`
    const mData = monthEntries[monthKey] || { totalIn: 0, totalOut: 0, outBank: 0, outCash: 0, count: 0, books: [] }

    const entryStatsByBook = {}
    ;(mData.books || []).forEach(b => {
      entryStatsByBook[String(b.id)] = b
    })

    const list = books.filter(b => {
      const isLinkedToMonth = Array.isArray(b.linked_months) && b.linked_months.includes(monthShort)
      const isLinkedYearMatch = !b.linked_year || Number(b.linked_year) === Number(monthYearView)
      const hasEntriesInMonth = !!entryStatsByBook[String(b.id)]
      return (isLinkedToMonth && isLinkedYearMatch) || hasEntriesInMonth
    }).map(b => {
      const stats = entryStatsByBook[String(b.id)] || { totalIn: 0, totalOut: 0, outBank: 0, outCash: 0, count: 0 }
      return {
        ...b,
        totalIn: stats.totalIn,
        totalOut: stats.totalOut,
        outBank: stats.outBank || 0,
        outCash: stats.outCash || 0,
        count: stats.count,
        net: stats.totalIn - stats.totalOut
      }
    })

    // Include any book from entry stats that wasn't in books state
    ;(mData.books || []).forEach(eb => {
      if (!list.some(item => String(item.id) === String(eb.id))) {
        list.push({
          id: eb.id,
          name: eb.name,
          totalIn: eb.totalIn,
          totalOut: eb.totalOut,
          outBank: eb.outBank || 0,
          outCash: eb.outCash || 0,
          count: eb.count,
          net: eb.totalIn - eb.totalOut
        })
      }
    })

    return {
      monthKey,
      mData,
      monthBooks: list,
      hasBooks: list.length > 0,
      hasActivity: mData.count > 0,
      net: mData.totalIn - mData.totalOut
    }
  }

  // Open the month quick-entry modal pre-filled with selected month & optional specific book
  const handleOpenMonthQuickEntry = (monthNum, entryTypeDefault = 'in', specificBookId = null) => {
    const defaultBookId = specificBookId || selectedBook?.id || (books.length > 0 ? books[0].id : null)
    setMonthQuickEntryData({
      amount: '',
      remark: '',
      category: 'General',
      payment_mode: 'Petty Cash',
      selectedMonths: [monthNum],
      entryType: entryTypeDefault,
      cashbookId: defaultBookId
    })
    setMonthQuickEntryError('')
    setIsMonthQuickEntryOpen(true)
  }

  // Submit month quick entry — creates one entry per selected month (1st of each month)
  const handleSubmitMonthQuickEntry = async (e) => {
    e.preventDefault()
    const { amount, remark, category, payment_mode, selectedMonths, entryType, cashbookId } = monthQuickEntryData
    if (!amount || parseFloat(amount) <= 0) {
      setMonthQuickEntryError('Please enter a valid amount.')
      return
    }
    if (!selectedMonths || selectedMonths.length === 0) {
      setMonthQuickEntryError('Please select at least one month.')
      return
    }
    const targetBook = books.find(b => b.id === cashbookId) || selectedBook || books[0]
    if (!targetBook) {
      setMonthQuickEntryError('Please select a cashbook first.')
      return
    }
    setMonthQuickEntrySubmitting(true)
    setMonthQuickEntryError('')
    try {
      const now = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      const curTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
      const promises = selectedMonths.map(monthNum => {
        const dateVal = `${monthYearView}-${pad(monthNum)}-01`
        return api.post('cashbook-entries/', {
          cashbook: targetBook.id,
          entry_type: entryType,
          amount: parseFloat(amount),
          date: dateVal,
          time: curTime,
          remark: remark || (entryType === 'in' ? 'Cash Inflow' : 'Cash Outflow'),
          category: category || 'General',
          payment_mode: payment_mode || 'Petty Cash',
          transaction_type: payment_mode || 'Petty Cash',
          bank_account: null,
          bank_account_name: '',
          party_name: '',
          reference_number: ''
        })
      })
      await Promise.all(promises)
      setIsMonthQuickEntryOpen(false)
      fetchMonthEntries(monthYearView)
      if (targetBook?.id) {
        fetchBooks(targetBook.id)
        fetchLedger(targetBook.id)
      }
      showSuccess(`${selectedMonths.length} entr${selectedMonths.length > 1 ? 'ies' : 'y'} added to "${targetBook.name}" successfully`)
    } catch (err) {
      const detail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
        : (err.message || 'Failed to save entry')
      setMonthQuickEntryError(detail)
    } finally {
      setMonthQuickEntrySubmitting(false)
    }
  }

  // Filter entries according to Duration dropdown
  const periodEntries = useMemo(() => {
    const baseEntries = selectedBook ? entries : (allCashEntries || []).filter(e => !isBookEntry(e))
    if (duration === 'all') return baseEntries

    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]

    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    const yesterdayStr = yesterday.toISOString().split('T')[0]

    return baseEntries.filter(e => {
      if (duration === 'today') return e.date === todayStr
      if (duration === 'yesterday') return e.date === yesterdayStr
      if (duration === 'this_week') {
        const d = new Date(e.date)
        const diff = (today - d) / (1000 * 60 * 60 * 24)
        return diff >= 0 && diff <= 7
      }
      if (duration === 'this_month') {
        return (e.date || '').startsWith(todayStr.substring(0, 7))
      }
      if (typeof duration === 'string' && duration.startsWith('month-')) {
        const targetMonth = duration.replace('month-', '')
        return (e.date || '').startsWith(targetMonth)
      }
      return true
    })
  }, [selectedBook, entries, allCashEntries, duration])

  // Compute active book summary metrics (Cash In, Cash Out, Net Balance, Outflow Bank vs Cash)
  const bookSummary = useMemo(() => {
    if (!selectedBook) return { totalIn: 0, totalOut: 0, outBank: 0, outCash: 0, netBal: 0, opening: 0 }
    let totalIn = 0
    let totalOut = 0
    let outBank = 0
    let outCash = 0
    periodEntries.forEach(e => {
      const amt = parseFloat(e.amount || 0)
      if (e.entry_type === 'in') {
        totalIn += amt
      } else {
        totalOut += amt
        if (isBankEntry(e)) {
          outBank += amt
        } else {
          outCash += amt
        }
      }
    })
    const opening = parseFloat(selectedBook.opening_balance || 0)
    let netBal
    if (duration === 'all' || !duration) {
      netBal = opening + totalIn - totalOut
    } else {
      let preIn = 0
      let preOut = 0
      const periodIds = new Set(periodEntries.map(e => e.id))
      const earliestPeriodDate = periodEntries.length > 0 ? periodEntries[periodEntries.length - 1].date : null
      entries.forEach(e => {
        if (!periodIds.has(e.id) && earliestPeriodDate && e.date < earliestPeriodDate) {
          const amt = parseFloat(e.amount || 0)
          if (e.entry_type === 'in') preIn += amt
          else preOut += amt
        }
      })
      netBal = opening + preIn - preOut + totalIn - totalOut
    }
    return { totalIn, totalOut, outBank, outCash, netBal, opening }
  }, [selectedBook, periodEntries, entries, duration])

  // CRED Design System: Home KPI metrics derived across General Cash Ledger (strictly excluding custom books & internal transfers)
  const credHomeKpi = useMemo(() => {
    // General Cash Ledger is strictly separate from custom Cash Books and internal transfers
    const sourceEntries = (allCashEntries || []).filter(e => !isBookEntry(e) && !isTransferFundEntry(e))
    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]
    const currentMonthPrefix = todayStr.substring(0, 7)

    const filtered = sourceEntries.filter(e => {
      if (!e) return false
      if (duration === 'today') return (e.date || '').startsWith(todayStr)
      if (duration === 'this_month') return (e.date || '').startsWith(currentMonthPrefix)
      if (duration === 'yesterday') {
        const yest = new Date(today)
        yest.setDate(yest.getDate() - 1)
        return (e.date || '').startsWith(yest.toISOString().split('T')[0])
      }
      return true
    })

    const q = (searchQuery || '').trim().toLowerCase()
    const finalEntries = q ? filtered.filter(e => {
      const party = (e.party_name || e.party || e.customer_name || e.vendor_name || '').toLowerCase()
      const remark = (e.remark || e.category || '').toLowerCase()
      const mode = (e.payment_mode || '').toLowerCase()
      const amt = String(e.amount || '')
      return party.includes(q) || remark.includes(q) || mode.includes(q) || amt.includes(q)
    }) : filtered

    let inSum = 0
    let outSum = 0
    let inCount = 0
    let outCount = 0

    finalEntries.forEach(e => {
      const amt = parseFloat(e.amount || 0) || 0
      if (e.entry_type === 'in') {
        inSum += amt
        inCount += 1
      } else {
        outSum += amt
        outCount += 1
      }
    })

    const totalFlowVal = inSum + outSum
    const netBalVal = inSum - outSum

    return {
      totalFlow: safeFormatAmount(totalFlowVal),
      cashIn: safeFormatAmount(inSum),
      cashOut: safeFormatAmount(outSum),
      netFlow: safeFormatAmount(netBalVal),
      entriesCount: finalEntries.length,
      inCount,
      outCount,
      filteredTransactions: finalEntries
    }
  }, [allCashEntries, duration, searchQuery])

  // Filter period entries according to Type, Mode, Category, Outflow Channel, and Search
  const filteredEntries = useMemo(() => {
    return periodEntries.filter(e => {
      if (isTransferFundEntry(e)) return false
      // 1. Type filter
      if (typeFilter !== 'all' && e.entry_type !== typeFilter) return false

      // 2. Payment Mode filter
      if (modeFilter !== 'All') {
        if (modeFilter === 'Petty Cash') {
          if (e.payment_mode !== 'Petty Cash' && e.payment_mode !== 'Self Account' && e.payment_mode !== 'Cash') return false
        } else if (e.payment_mode !== modeFilter) {
          return false
        }
      }

      // 3. Category filter
      if (categoryFilter !== 'All' && (e.category || 'General') !== categoryFilter) return false

      // 4. Outflow Channel filter
      if (outflowChannelFilter === 'bank') {
        if (e.entry_type !== 'out' || !isBankEntry(e)) return false
      } else if (outflowChannelFilter === 'cash') {
        if (e.entry_type !== 'out' || !isCashInHandEntry(e)) return false
      }

      // 5. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const remark = (e.remark || '').toLowerCase()
        const party = (e.party_name || '').toLowerCase()
        const ref = (e.reference_number || '').toLowerCase()
        const bank = (e.bank_account_name || '').toLowerCase()
        const petty = (e.petty_cash_account_name || '').toLowerCase()
        const cat = (e.category || '').toLowerCase()
        if (!remark.includes(q) && !party.includes(q) && !ref.includes(q) && !bank.includes(q) && !petty.includes(q) && !cat.includes(q)) {
          return false
        }
      }

      return true
    })
  }, [periodEntries, typeFilter, modeFilter, categoryFilter, outflowChannelFilter, searchQuery])

  // Format date display for table (e.g. "Today 11:48 AM" or "30 Nov, 2021 10:23 AM")
  const formatDateTimeDisplay = (dateStr, timeStr) => {
    return (
      <div>
        <div style={{ fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a', fontSize: '0.875rem' }}>
          {formatDateDisplay(dateStr)}
        </div>
        {timeStr && (
          <div style={{ fontSize: '0.75rem', color: isDarkMode ? '#94a3b8' : '#64748b', marginTop: '1px' }}>
            {formatTimeDisplay(timeStr)}
          </div>
        )}
      </div>
    )
  }

  // Format created date for book drawer
  const formatBookCreatedDate = (dateStr) => {
    if (!dateStr) return '01/01/2026'
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('en-GB') // DD/MM/YYYY
    } catch (e) {
      return '01/01/2026'
    }
  }

  // Mobile: Time ago formatter
  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'Created recently'
    try {
      const now = new Date()
      const d = new Date(dateStr)
      const diffMs = now - d
      const diffMins = Math.floor(diffMs / (1000 * 60))
      if (diffMins < 1) return 'Created just now'
      if (diffMins < 60) return `Updated ${diffMins} mins ago`
      const diffHours = Math.floor(diffMins / 60)
      if (diffHours < 24) return `Updated ${diffHours} hr${diffHours > 1 ? 's' : ''} ago`
      const diffDays = Math.floor(diffHours / 24)
      if (diffDays === 1) return 'Updated yesterday'
      if (diffDays < 7) return `Updated ${diffDays} days ago`
      return `Created ${formatBookCreatedDate(dateStr)}`
    } catch (e) {
      return 'Created recently'
    }
  }

  // Mobile: Grouped entries header formatter
  const formatGroupDateHeader = (dateStr) => {
    if (!dateStr) return 'No Date'
    try {
      const d = new Date(dateStr)
      const day = String(d.getDate()).padStart(2, '0')
      const month = d.toLocaleDateString('en-US', { month: 'long' })
      const year = d.getFullYear()
      return `${day} ${month} ${year}`
    } catch (e) {
      return dateStr
    }
  }

  // Filter books for mobile list
  const filteredBooksForMobile = useMemo(() => {
    let list = [...books]
    if (mobileBookSearch.trim()) {
      const q = mobileBookSearch.toLowerCase().trim()
      list = list.filter(b => (b.name || '').toLowerCase().includes(q))
    }
    list.sort((a, b) => {
      const dateA = new Date(a.created_at || 0)
      const dateB = new Date(b.created_at || 0)
      return mobileSortDesc ? dateB - dateA : dateA - dateB
    })
    return list
  }, [books, mobileBookSearch, mobileSortDesc])

  // Mobile: Group entries by date
  const groupedMobileEntries = useMemo(() => {
    const groups = {}
    filteredEntries.forEach(entry => {
      const d = entry.date || 'unknown'
      if (!groups[d]) {
        groups[d] = []
      }
      groups[d].push(entry)
    })
    return Object.keys(groups)
      .sort((a, b) => new Date(b) - new Date(a))
      .map(dateKey => ({
        date: dateKey,
        header: formatGroupDateHeader(dateKey),
        items: groups[dateKey]
      }))
  }, [filteredEntries])

  // Sync mobile view and tab with search params
  useEffect(() => {
    const v = searchParams.get('view')
    if (v === 'books' || v === 'detail') {
      setMobileView(v)
    }
    const tabParam = searchParams.get('tab')
    if (tabParam === 'ledger' || tabParam === 'book' || tabParam === 'books' || tabParam === 'bank_dashboard' || tabParam === 'expenses' || tabParam === 'customers' || tabParam === 'vendors' || tabParam === 'labour' || tabParam === 'job_orders' || tabParam === 'jobs' || tabParam === 'recycle_bin' || tabParam === 'bank_accounts') {
      setActiveTab((tabParam === 'jobs' || tabParam === 'job_orders') ? 'job_orders' : tabParam)
    }
    if (tabParam === 'customers') {
      if (searchParams.get('due') === '1') {
        setCustomerTypeFilter('Credit Due')
      }
      if (searchParams.get('openCreate') === '1' || searchParams.get('action') === 'new') {
        handleOpenCustomerModal()
      }
    }
    if (tabParam === 'vendors' && (searchParams.get('openCreate') === '1' || searchParams.get('action') === 'new')) {
      handleOpenVendorModal()
    }
    if (tabParam === 'expenses' && searchParams.get('openCreate') === '1') {
      handleOpenEntryModal('out')
    }
    const bId = searchParams.get('bookId') || searchParams.get('book')
    if (bId && books.length > 0) {
      const found = books.find(b => String(b.id) === String(bId))
      if (found) {
        setSelectedBook(found)
      }
    } else if ((tabParam === 'ledger' || tabParam === 'books') && !bId) {
      setSelectedBook(null)
    }
  }, [searchParams, books])

  const navigateToMobileView = (view, book = null) => {
    setMobileView(view)
    if (book) {
      setSelectedBook(book)
      fetchLedger(book.id)
      setSearchParams({ view, bookId: book.id })
    } else {
      setSearchParams({ view })
    }
  }

  const handleSelectBookMobile = (book) => {
    navigateToMobileView('detail', book)
  }

  // Create petty cash account inline
  const handleCreatePettyCashAccountInline = async () => {
    if (!newPettyCashAccountName.trim()) return
    try {
      setSavingPettyCashAccount(true)
      const payload = {
        name: newPettyCashAccountName.trim(),
        holder_name: newPettyCashAccountHolder.trim() || newPettyCashAccountName.trim(),
        owner: user?.id || null,
        balance: '0.00',
        currency: 'SAR',
        status: 'Active',
        notes: 'Created via Cash In/Out modal'
      }
      const res = await api.post('petty-cash-accounts/', payload)
      const createdAccount = res.data
      await fetchPettyCashAccounts(createdAccount.id)
      setSelectedPettyCashAccountId(createdAccount.id)
      setIsAddingPettyCashAccount(false)
      setNewPettyCashAccountName('')
      setNewPettyCashAccountHolder('')
      showSuccess('Created', `Created "${createdAccount.name}"`)
    } catch (err) {
      console.error(err)
      const detail = err.response?.data?.name?.[0] || err.response?.data?.detail || err.message || 'Failed to create petty cash account'
      setEntryError('Failed to create petty cash account: ' + detail)
    } finally {
      setSavingPettyCashAccount(false)
    }
  }

  // Open entry modal
  const handleOpenEntryModal = (type = 'in', entry = null) => {
    const isEdit = Boolean(entry && entry.id)
    const effectiveType = isCashStaff ? 'out' : (entry?.entry_type || type)
    setEntryType(effectiveType)
    setEditingEntry(isEdit ? entry : null)
    setEntryError('')
    setIsAddingCategory(false)
    setNewCategoryInput('')
    setIsAddingPettyCashAccount(false)
    setNewPettyCashAccountName('')
    setNewPettyCashAccountHolder('')
    setSavingPettyCashAccount(false)
    fetchStaffUsers()
    fetchLabourList()
    fetchVendorsList()
    fetchExpensesList()
    const matchedUserPettyAcc = findUserPettyCashAccount(pettyCashAccounts, user)
    if (isEdit) {
      setEntryType(isCashStaff ? 'out' : (entry.entry_type || type))
      const isInsideBook = (activeTab === 'book' || activeTab === 'books') && selectedBook?.id
      const fallbackBookId = isInsideBook ? String(selectedBook.id) : ''
      setEntryFormData({
        cashbook: entry.cashbook ? String(entry.cashbook) : fallbackBookId,
        amount: entry.amount,
        billed_amount: (entry.billed_amount != null && entry.billed_amount !== '') ? String(entry.billed_amount) : (entry.expense_amount ? String(entry.expense_amount) : ''),
        date: entry.date,
        time: entry.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        remark: entry.remark || '',
        category: entry.category || (entry.entry_type === 'in' ? 'Sales' : 'Food'),
        payment_mode: entry.payment_mode === 'Bank Transfer' ? 'Bank Transfer' : 'Petty Cash',
        transaction_type: entry.payment_mode === 'Bank Transfer' ? (entry.entry_type === 'in' ? 'Bank Deposit' : 'Bank Transfer') : 'Petty Cash',
        bank_account: entry.bank_account || (banks.length > 0 ? banks[0].id : ''),
        bank_account_name: entry.bank_account_name || (banks.length > 0 ? banks[0].bank_name : ''),
        petty_cash_account: entry.petty_cash_account ? String(entry.petty_cash_account) : (matchedUserPettyAcc ? String(matchedUserPettyAcc.id) : ''),
        petty_cash_account_name: entry.petty_cash_account_name || (matchedUserPettyAcc ? matchedUserPettyAcc.name : ''),
        party_name: entry.party_name || '',
        customer: entry.customer || '',
        vendor: entry.vendor || '',
        labour: entry.labour ? String(entry.labour) : '',
        debit_type: entry.debit_type || (entry.vendor ? 'VENDOR' : (entry.labour ? 'LABOUR' : (entry.salary_payment || entry.staff_name ? 'SALARY' : (entry.customer && entry.entry_type === 'out' ? 'CUSTOMER' : 'Company Expense')))),
        staff_user: entry.staff_user || '',
        staff_name: entry.staff_name || '',
        paid_month: entry.paid_month || getCurrentMonthDisplay(),
        job_order: entry.job_order || '',
        job_order_title: entry.job_order_title || '',
        pending_job_order: entry.pending_job_order || '',
        rough_job_title: '',
        rough_job_description: '',
        rough_job_attachment: '',
        rough_job_attachment_name: '',
        rough_job_attachment_type: '',
        is_creating_rough_job: false,
        reference_number: entry.reference_number || '',
        custom_fields: entry.custom_fields || {}
      })
      setSelectedPettyCashAccountId(entry.petty_cash_account ? String(entry.petty_cash_account) : (matchedUserPettyAcc ? String(matchedUserPettyAcc.id) : ''))
    } else {
      const now = new Date()
      const pad = (num) => String(num).padStart(2, '0')
      const curDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      const curTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
      const isInsideBook = (activeTab === 'book' || activeTab === 'books') && (selectedBook?.id || searchParams.get('book'))
      const defaultBookId = isInsideBook ? String(selectedBook?.id || searchParams.get('book')) : (entry?.cashbook ? String(entry.cashbook) : '')
      
      const presetMode = isCashStaff ? 'Petty Cash' : ((entry?.payment_mode && entry.payment_mode !== 'Cash') ? entry.payment_mode : 'Petty Cash')
      const defaultPettyAcc = staffPrimaryAccount || matchedUserPettyAcc || null
      const presetPettyAcc = entry?.petty_cash_account ? String(entry.petty_cash_account) : (defaultPettyAcc ? String(defaultPettyAcc.id) : '')
      const presetPettyName = entry?.petty_cash_account_name || (defaultPettyAcc ? defaultPettyAcc.name : '')
      const presetBankAcc = entry?.bank_account || (banks.length > 0 ? banks[0].id : '')
      const presetBankName = entry?.bank_account_name || (banks.length > 0 ? banks[0].bank_name : '')
      
      setSelectedPettyCashAccountId(presetPettyAcc)
      setAdminCashInMode('customer')
      
      setEntryFormData({
        cashbook: entry?.cashbook ? String(entry.cashbook) : defaultBookId,
        amount: entry?.amount || '',
        billed_amount: (entry?.billed_amount != null && entry?.billed_amount !== '') ? String(entry.billed_amount) : '',
        date: entry?.date || curDate,
        time: entry?.time || curTime,
        remark: entry?.remark || (isCashStaff ? 'Company Expense' : ''),
        category: entry?.category || (isCashStaff ? 'General' : (type === 'in' ? 'Sales' : 'Food')),
        payment_mode: presetMode,
        transaction_type: entry?.transaction_type || (presetMode === 'Bank Transfer' ? (type === 'in' ? 'Bank Deposit' : 'Bank Transfer') : 'Petty Cash'),
        bank_account: presetBankAcc,
        bank_account_name: presetBankName,
        petty_cash_account: presetPettyAcc,
        petty_cash_account_name: presetPettyName,
        party_name: entry?.party_name || '',
        customer: entry?.customer || '',
        vendor: entry?.vendor || '',
        labour: entry?.labour ? String(entry.labour) : '',
        debit_type: isCashStaff ? 'Company Expense' : (entry?.debit_type || 'Company Expense'),
        staff_user: isCashStaff ? user?.id : (entry?.staff_user || ''),
        staff_name: isCashStaff ? (user?.get_full_name || user?.username || '') : (entry?.staff_name || ''),
        source_account: fundingSources[0] ? String(fundingSources[0].id) : '',
        paid_month: getCurrentMonthDisplay(),
        job_order: entry?.job_order || '',
        job_order_title: entry?.job_order_title || '',
        pending_job_order: entry?.pending_job_order || '',
        rough_job_title: '',
        rough_job_description: '',
        rough_job_attachment: '',
        rough_job_attachment_name: '',
        rough_job_attachment_type: '',
        is_creating_rough_job: false,
        reference_number: entry?.reference_number || '',
        customer_company_name: '',
        custom_fields: entry?.custom_fields || {}
      })
      setSelectedPettyCashAccountId(presetPettyAcc)
    }
    if (invoicesList.length === 0) {
      fetchInvoicesList()
    }
    setIsEntryModalOpen(true)
  }

  const roughJobFileInputRef = useRef(null)

  const handleRoughJobAttachmentFile = (file) => {
    if (!file) return
    const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg']
    const fileExtension = (file.name.split('.').pop() || '').toLowerCase()
    const isAllowedExt = ['pdf', 'png', 'jpg', 'jpeg'].includes(fileExtension)
    const isAllowedMime = allowedTypes.includes(file.type)

    if (!isAllowedMime && !isAllowedExt) {
      showWarning('Invalid File Type', 'Please upload a PDF, PNG, or JPEG file.')
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      showWarning('File Too Large', 'Please upload a file smaller than 10MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      setEntryFormData(prev => ({
        ...prev,
        rough_job_attachment: event.target.result,
        rough_job_attachment_name: file.name,
        rough_job_attachment_type: file.type || (fileExtension === 'pdf' ? 'application/pdf' : `image/${fileExtension}`)
      }))
    }
    reader.onerror = () => {
      showError('Failed to read attached file.')
    }
    reader.readAsDataURL(file)
  }

  const handleRoughJobAttachmentChange = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      handleRoughJobAttachmentFile(file)
    }
  }

  const handlePreviewRoughJobAttachment = (dataUrl, fileName, mimeType) => {
    if (!dataUrl) return
    try {
      const arr = dataUrl.split(',')
      const bstr = atob(arr[1])
      let n = bstr.length
      const u8arr = new Uint8Array(n)
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n)
      }
      const blob = new Blob([u8arr], { type: mimeType || 'application/octet-stream' })
      const blobUrl = URL.createObjectURL(blob)
      window.open(blobUrl, '_blank')
    } catch (err) {
      console.error('Failed to preview file:', err)
      const w = window.open('')
      if (w) {
        if (mimeType && mimeType.includes('pdf')) {
          w.document.write(`<iframe src="${dataUrl}" frameborder="0" style="border:0; width:100%; height:100%;" allowfullscreen></iframe>`)
        } else {
          w.document.write(`<img src="${dataUrl}" style="max-width:100%; height:auto;" />`)
        }
      }
    }
  }

  const handleDownloadRoughJobAttachment = (dataUrl, fileName, mimeType) => {
    if (!dataUrl) return
    try {
      const arr = dataUrl.split(',')
      const bstr = atob(arr[1])
      let n = bstr.length
      const u8arr = new Uint8Array(n)
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n)
      }
      const blob = new Blob([u8arr], { type: mimeType || 'application/octet-stream' })
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = fileName || 'attachment'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    } catch (err) {
      console.error('Failed to download file:', err)
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = fileName || 'attachment'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
  }

  const handleRemoveRoughJobAttachment = () => {
    setEntryFormData(prev => ({
      ...prev,
      rough_job_attachment: '',
      rough_job_attachment_name: '',
      rough_job_attachment_type: ''
    }))
    if (roughJobFileInputRef.current) {
      roughJobFileInputRef.current.value = ''
    }
  }

  // Submit entry
  const handleSubmitEntry = async (e) => {
    e.preventDefault()
    
    // Effective Book resolution - Cash Ledger entries (tab === 'ledger') are completely separate from Books
    const isInsideBook = (activeTab === 'book' || activeTab === 'books') && (selectedBook?.id || searchParams.get('book'))
    let effectiveBookId = isInsideBook
      ? String(selectedBook?.id || searchParams.get('book'))
      : (activeTab === 'ledger' ? null : ((entryFormData.cashbook && String(entryFormData.cashbook).trim()) ? String(entryFormData.cashbook).trim() : null))

    let resolvedParty = (entryFormData.party_name || '').trim()
    if (!resolvedParty && entryFormData.customer) {
      const foundC = customers.find(c => String(c.id) === String(entryFormData.customer))
      if (foundC) resolvedParty = (foundC.name || '').trim()
    }

    if (isCashStaff) {
      if (!staffPrimaryAccount) {
        setEntryError('No primary petty cash account assigned to you. Please contact an administrator.')
        return
      }
      const reqAmt = parseFloat(entryFormData.amount) || 0
      const availBal = parseFloat(staffPrimaryAccount.balance || 0)
      if (reqAmt > availBal) {
        setEntryError(`Cannot record expense: Insufficient balance in ${staffPrimaryAccount.name}. Available: ${safeFormatAmount(availBal)} SAR, Requested: ${safeFormatAmount(reqAmt)} SAR.`)
        return
      }
    } else {
      if (entryType === 'in') {
        if (!resolvedParty && !entryFormData.customer) {
          setEntryError('Customer Name is required for every Cash In (Credit) entry.')
          return
        }
        if (entryFormData.is_creating_rough_job) {
          if (!entryFormData.rough_job_title?.trim()) {
            setEntryError('Job Order Title is required.')
            return
          }
        } else {
          if (!entryFormData.job_order) {
            setEntryError('Job Order is required for customer credit transactions.')
            return
          }
        }
      } else {
        // entryType === 'out'
        const dType = entryFormData.debit_type || 'Company Expense'
        if (dType === 'VENDOR' && (!resolvedParty && !entryFormData.vendor)) {
          setEntryError('Vendor Name is required for Vendor Debit entries.')
          return
        }
        if (dType === 'LABOUR' && (!resolvedParty && !entryFormData.labour)) {
          setEntryError('Labourer selection is required for Labour Debit entries.')
          return
        }
        if (dType === 'SALARY') {
          if (!entryFormData.staff_user) {
            setEntryError('Staff/User selection is required for Salary entries.')
            return
          }
          if (salaryVoucherLookup?.error) {
            setEntryError(salaryVoucherLookup.error)
            return
          }
          const pAmt = parseFloat(entryFormData.amount || 0)
          if (salaryVoucherLookup?.exists) {
            const rem = parseFloat(salaryVoucherLookup.remaining_amount || 0)
            if (pAmt > rem) {
              setEntryError(`Payment amount (${pAmt} SAR) exceeds remaining voucher balance (${rem} SAR).`)
              return
            }
          } else {
            const totAmt = parseFloat(entryFormData.total_salary || 0)
            if (totAmt <= 0) {
              setEntryError('Total salary entitlement must be specified and confirmed for new salary vouchers.')
              return
            }
            if (pAmt > totAmt) {
              setEntryError(`Payment amount (${pAmt} SAR) cannot exceed total salary entitlement (${totAmt} SAR).`)
              return
            }
          }
        }
        if (dType === 'CUSTOMER' && (!resolvedParty && !entryFormData.customer)) {
          setEntryError('Customer selection is required for Customer Refund entries.')
          return
        }
      }
    }

    const isVendorDebit = entryType === 'out' && (entryFormData.debit_type || 'Company Expense') === 'VENDOR'
    const isCustomerCredit = entryType === 'in' && !isCashStaff

    if (isVendorDebit) {
      const pAmt = parseFloat(entryFormData.amount || 0)
      const bAmt = parseFloat(entryFormData.billed_amount || 0)
      if (pAmt < 0 || bAmt < 0) {
        setEntryError('Amount cannot be negative.')
        return
      }
      if (pAmt === 0 && bAmt === 0) {
        setEntryError('Please enter either a Total Billed Amount, a Paid Amount, or both.')
        return
      }
    } else if (isCustomerCredit) {
      const rawAmt = entryFormData.amount
      const rAmt = (rawAmt === '' || rawAmt === null || rawAmt === undefined) ? 0 : parseFloat(rawAmt)
      if (isNaN(rAmt) || rAmt < 0) {
        setEntryError('Amount received cannot be negative.')
        return
      }
      if (entryFormData.is_creating_rough_job) {
        const estRaw = entryFormData.rough_job_estimated_amount
        const estAmt = (estRaw === '' || estRaw === null || estRaw === undefined) ? 0 : parseFloat(estRaw)
        if (isNaN(estAmt) || estAmt < 0) {
          setEntryError('Total Job Amount cannot be negative.')
          return
        }
      } else if (rAmt <= 0) {
        setEntryError('To record a receipt on an existing job order, enter an amount greater than 0 (or choose "+ Create Job order" when received amount is 0).')
        return
      }
    } else {
      if (!entryFormData.amount || parseFloat(entryFormData.amount) <= 0) {
        setEntryError('Please enter a valid amount greater than 0.')
        return
      }
    }

    if (!entryType || (entryType !== 'in' && entryType !== 'out')) {
      setEntryError('Credit/Debit designation (Cash In / Cash Out) is required.')
      return
    }

    if (entryType === 'out' && selectedCashoutAccount) {
      const reqAmt = parseFloat(entryFormData.amount) || 0
      if (reqAmt > 0 && reqAmt > selectedCashoutAccount.balance) {
        setEntryError(`Cannot cash out: Insufficient balance in ${selectedCashoutAccount.name}. Available: ${safeFormatAmount(selectedCashoutAccount.balance)} ${selectedCashoutAccount.currency || 'SAR'}, Requested: ${safeFormatAmount(reqAmt)} ${selectedCashoutAccount.currency || 'SAR'}.`)
        return
      }
    }

    if (activeDueLimit !== null) {
      const reqAmt = parseFloat(entryFormData.amount) || 0
      if (reqAmt > activeDueLimit.max + 0.001) {
        setEntryError(`Amount (SAR ${safeFormatAmount(reqAmt)}) cannot exceed ${activeDueLimit.label} (SAR ${safeFormatAmount(activeDueLimit.max)}).`)
        return
      }
    }
    const targetBookId = effectiveBookId

    if (activeTab === 'book' && !targetBookId) {
      setEntryError('Please create or select a cashbook first.')
      return
    }

    try {
      setSubmittingEntry(true)
      const now = new Date()
      const pad = (num) => String(num).padStart(2, '0')
      const curDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      const curTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`

      const dateVal = entryFormData.date || curDate
      let timeVal = editingEntry ? (entryFormData.time || curTime) : curTime

      if (timeVal && (timeVal.includes('AM') || timeVal.includes('PM'))) {
        try {
          const [t, modifier] = timeVal.trim().split(' ')
          let [hours, minutes] = t.split(':')
          let h = parseInt(hours, 10)
          if (modifier === 'PM' && h < 12) h += 12
          if (modifier === 'AM' && h === 12) h = 0
          timeVal = `${String(h).padStart(2, '0')}:${minutes}:00`
        } catch (e) {
          timeVal = curTime
        }
      }

      const isBankTransfer = entryFormData.payment_mode === 'Bank Transfer'
      let finalTxType = entryFormData.payment_mode || 'Petty Cash'
      let finalBankAcc = null
      let finalBankName = ''
      let finalPettyCashAcc = null
      let finalPettyCashName = ''

      if (isBankTransfer) {
        if (entryType === 'in') {
          finalTxType = 'Bank Deposit'
        } else if (entryFormData.transaction_type === 'Bank Deposit' && !entryFormData.debit_type && !entryFormData.customer && !entryFormData.vendor) {
          finalTxType = 'Bank Deposit'
        } else {
          finalTxType = 'Bank Transfer'
        }
        if (!entryFormData.bank_account && banks.length > 0) {
          finalBankAcc = banks[0].id
          finalBankName = banks[0].bank_name
        } else if (entryFormData.bank_account) {
          finalBankAcc = entryFormData.bank_account
          const foundB = banks.find(b => String(b.id) === String(finalBankAcc))
          finalBankName = foundB?.bank_name || entryFormData.bank_account_name || ''
          if (entryType === 'out' && foundB && parseFloat(entryFormData.amount || 0) > 0) {
            let avail = parseFloat(foundB.balance || 0)
            if (editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.bank_account) === String(foundB.id)) {
              avail += parseFloat(editingEntry.amount || 0)
            }
            if (parseFloat(entryFormData.amount) > avail) {
              setEntryError(`Cannot cash out: Insufficient balance in bank account '${foundB.bank_name}'. Available: ${safeFormatAmount(avail)} ${foundB.currency || 'SAR'}, Requested: ${safeFormatAmount(entryFormData.amount)} ${foundB.currency || 'SAR'}.`)
              setSubmittingEntry(false)
              return
            }
          }
        } else if (parseFloat(entryFormData.amount || 0) > 0) {
          setEntryError('Please configure at least one active bank account in the Banks module before recording a Bank Transfer.')
          setSubmittingEntry(false)
          return
        }
      } else if (entryFormData.payment_mode === 'Petty Cash') {
        finalTxType = 'Petty Cash'
        if (selectedPettyCashAccountId) {
          finalPettyCashAcc = selectedPettyCashAccountId
          const foundA = pettyCashAccounts.find(a => String(a.id) === String(selectedPettyCashAccountId))
          finalPettyCashName = foundA?.name || ''
          if (entryType === 'out' && foundA && parseFloat(entryFormData.amount || 0) > 0) {
            let avail = parseFloat(foundA.balance || 0)
            if (editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.petty_cash_account) === String(foundA.id)) {
              avail += parseFloat(editingEntry.amount || 0)
            }
            if (parseFloat(entryFormData.amount) > avail) {
              setEntryError(`Cannot cash out: Insufficient balance in petty cash account '${foundA.name}'. Available: ${safeFormatAmount(avail)} ${foundA.currency || 'SAR'}, Requested: ${safeFormatAmount(entryFormData.amount)} ${foundA.currency || 'SAR'}.`)
              setSubmittingEntry(false)
              return
            }
          }
        } else if (parseFloat(entryFormData.amount || 0) > 0) {
          setEntryError('Please select a petty cash account before recording a Petty Cash entry.')
          setSubmittingEntry(false)
          return
        }
      } else if (entryFormData.payment_mode === 'Self Account') {
        finalTxType = 'Self Account'
      }

      let finalParty = resolvedParty || entryFormData.party_name?.trim() || ''
      if (entryType === 'out') {
        if (entryFormData.debit_type === 'SALARY') {
          finalParty = entryFormData.staff_name || finalParty || 'Staff'
        } else if (entryFormData.debit_type === 'Company Expense' && !finalParty) {
          finalParty = entryFormData.remark?.trim() || entryFormData.category || 'Company Expense'
        }
      }

      let pendingJobId = entryFormData.pending_job_order || null
      let targetCustomerId = (entryType === 'in' || (entryType === 'out' && entryFormData.debit_type === 'CUSTOMER'))
        ? (entryFormData.customer || (customers.find(c => (c.name || '').trim().toLowerCase() === finalParty.toLowerCase())?.id) || null)
        : null

      // If customer is not yet registered in database, auto-create to allow pending job order and relations to link
      if (!targetCustomerId && finalParty && (entryType === 'in' || (entryType === 'out' && entryFormData.debit_type === 'CUSTOMER'))) {
        try {
          const custPayload = {
            name: finalParty,
            company_name: entryFormData.customer_company_name?.trim() || '',
            company: entryFormData.customer_company_name?.trim() || ''
          }
          const cRes = await api.post('customers/', custPayload)
          if (cRes.data?.id) {
            targetCustomerId = cRes.data.id
            setCustomers(prev => [cRes.data, ...prev.filter(c => c.id !== cRes.data.id)])
          }
        } catch (cErr) {
          console.error('Failed to auto-create customer:', cErr)
        }
      }

      // If vendor is not yet registered in database, auto-create to allow vendor relations to link
      let targetVendorId = (entryType === 'out' && entryFormData.debit_type === 'VENDOR')
        ? (entryFormData.vendor || (vendors.find(v => (v.name || '').trim().toLowerCase() === finalParty.toLowerCase())?.id) || null)
        : null

      if (!targetVendorId && finalParty && entryType === 'out' && entryFormData.debit_type === 'VENDOR') {
        try {
          const venPayload = {
            name: finalParty,
            company: entryFormData.vendor_company_name?.trim() || ''
          }
          const vRes = await api.post('vendors/', venPayload)
          if (vRes.data?.id) {
            targetVendorId = vRes.data.id
            setVendors(prev => [vRes.data, ...prev.filter(v => v.id !== vRes.data.id)])
          }
        } catch (vErr) {
          console.error('Failed to auto-create vendor:', vErr)
        }
      }

      let createdJobOrderId = null
      if ((!entryFormData.job_order || entryFormData.job_order === '__rough__' || entryFormData.is_creating_rough_job) && entryFormData.rough_job_title?.trim() && (targetCustomerId || targetVendorId)) {
        try {
          const estAmt = parseFloat(entryFormData.rough_job_estimated_amount) || parseFloat(entryFormData.amount) || 0
          const jobRes = await api.post('job-orders/', {
            title: entryFormData.rough_job_title.trim(),
            customer: targetCustomerId || null,
            vendor: targetVendorId || null,
            status: 'In Progress',
            total_amount: estAmt,
            advance_amount: 0, // Recorded by the CashBookEntry being saved immediately below
            payment_type: 'advance',
            description: entryFormData.rough_job_description?.trim() || '',
            attachment: entryFormData.rough_job_attachment || '',
            attachment_name: entryFormData.rough_job_attachment_name || '',
            attachment_type: entryFormData.rough_job_attachment_type || '',
            custom_fields: {
              ...(entryFormData.rough_job_attachment ? {
                attachment: entryFormData.rough_job_attachment,
                attachment_name: entryFormData.rough_job_attachment_name || '',
                attachment_type: entryFormData.rough_job_attachment_type || ''
              } : {})
            }
          })
          if (jobRes.data?.id) {
            createdJobOrderId = jobRes.data.id
            if (jobRes.data) {
              setJobOrders(prev => [jobRes.data, ...prev])
            }
          }
        } catch (jErr) {
          console.error('Failed to create instant job order:', jErr)
          throw jErr
        }
      }

      if (entryType === 'in' && targetCustomerId) {
        finalTxType = 'Customer Payment'
      }

      const assignedJobOrderId = createdJobOrderId || (entryFormData.job_order && entryFormData.job_order !== '__rough__' ? parseInt(entryFormData.job_order) : null)

      if (entryType === 'in' && !assignedJobOrderId) {
        setEntryError('Job Order is required for customer credit transactions.')
        setSubmittingEntry(false)
        return
      }

      const parsedAmount = parseFloat(entryFormData.amount || 0) || 0
      const isZeroReceiptNewJob = Boolean(createdJobOrderId && isCustomerCredit && !editingEntry && parsedAmount === 0)

      let res = null
      if (isZeroReceiptNewJob) {
        const createdJobAmt = parseFloat(entryFormData.rough_job_estimated_amount || 0) || 0
        const jobTitle = entryFormData.rough_job_title.trim()
        showSuccess(
          createdJobAmt > 0
            ? `Job order "${jobTitle}" created (SAR ${safeFormatAmount(createdJobAmt)} receivable, SAR 0.00 received).`
            : `Job order "${jobTitle}" created successfully.`
        )
      } else {
        let payload = null

        if (isCashStaff) {
          const resolvedStaffParty = (entryFormData.party_name || '').trim() || (entryFormData.remark || '').trim() || entryFormData.category || 'Company Expense'
          payload = {
            entry_type: 'out',
            amount: parseFloat(entryFormData.amount),
            date: dateVal,
            time: timeVal,
            remark: entryFormData.remark || 'Company Expense',
            category: entryFormData.category || 'General',
            debit_type: 'Company Expense',
            payment_mode: 'Petty Cash',
            party_name: resolvedStaffParty,
            petty_cash_account: staffPrimaryAccount?.id || null,
            petty_cash_account_name: staffPrimaryAccount?.name || ''
          }
        } else {
          payload = {
            cashbook: (activeTab === 'ledger' || !targetBookId) ? null : parseInt(targetBookId),
            entry_type: entryType,
            amount: parseFloat(entryFormData.amount || 0),
            billed_amount: isVendorDebit ? parseFloat(entryFormData.billed_amount || 0) : 0,
            date: dateVal,
            time: timeVal,
            remark: entryFormData.remark || (createdJobOrderId ? `Advance payment for Job Order ${entryFormData.rough_job_title.trim()}` : (isVendorDebit && parseFloat(entryFormData.amount || 0) === 0 ? `Vendor Bill - ${finalParty}` : (entryType === 'in' ? 'Cash Inflow' : 'Cash Outflow'))),
            category: entryFormData.category,
            payment_mode: entryFormData.payment_mode,
            transaction_type: finalTxType,
            bank_account: finalBankAcc,
            bank_account_name: finalBankName,
            petty_cash_account: finalPettyCashAcc,
            petty_cash_account_name: finalPettyCashName,
            party_name: finalParty,
            debit_type: entryType === 'out' ? (entryFormData.debit_type || 'Company Expense') : '',
            staff_user: entryType === 'out' && entryFormData.debit_type === 'SALARY' ? (entryFormData.staff_user || null) : null,
            staff_name: entryType === 'out' && entryFormData.debit_type === 'SALARY' ? (entryFormData.staff_name || finalParty) : '',
            paid_month: entryType === 'out' && entryFormData.debit_type === 'SALARY' ? (entryFormData.paid_month || getCurrentMonthDisplay()) : '',
            total_salary: entryType === 'out' && entryFormData.debit_type === 'SALARY' ? (entryFormData.total_salary || undefined) : undefined,
            customer: targetCustomerId,
            vendor: targetVendorId,
            labour: (entryType === 'out' && entryFormData.debit_type === 'LABOUR')
              ? (entryFormData.labour ? parseInt(entryFormData.labour) : null)
              : null,
            job_order: assignedJobOrderId,
            pending_job_order: null,
            reference_number: entryFormData.reference_number,
            custom_fields: entryFormData.custom_fields || {}
          }
        }

        if (editingEntry && editingEntry.id) {
          try {
            res = await api.put(`cashbook-entries/${editingEntry.id}/`, payload)
          } catch (putErr) {
            if (putErr.response?.status === 404) {
              res = await api.post('cashbook-entries/', payload)
            } else {
              throw putErr
            }
          }
        } else {
          res = await api.post('cashbook-entries/', payload)
        }

        if (res?.data?.is_bill_only) {
          showSuccess(res.data.detail || 'Vendor credit bill recorded successfully.')
        }
      }

      setIsEntryModalOpen(false)
      setEditingEntry(null)
      if (targetBookId && activeTab !== 'ledger') {
        const chosenBook = books.find(b => String(b.id) === String(targetBookId))
        if (chosenBook) {
          setSelectedBook(chosenBook)
        }
        fetchLedger(targetBookId)
        fetchBooks(targetBookId)
      }
      fetchBanks()
      fetchPettyCashAccounts()
      fetchBankFlow()
      fetchDashboardData()
      fetchStaffUsers()
      fetchLabourList()
      await handleUniversalRefresh()
    } catch (err) {
      console.error(err)
      const data = err.response?.data
      let detail = 'Failed to save transaction'
      if (typeof data === 'string') {
        detail = data.includes('<html') ? 'A server error occurred. Please check your inputs or try again.' : data
      } else if (data && typeof data === 'object') {
        detail = Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
      } else if (err.message) {
        detail = err.message
      }
      setEntryError(detail)
    } finally {
      setSubmittingEntry(false)
    }
  }

  // Delete entry
  const handleDeleteEntry = async (id) => {
    const choice = await showConfirm({
      title: 'Delete Transaction?',
      text: 'Are you sure you want to move this transaction to the Recycle Bin? It can be restored at any time.',
      confirmButtonText: 'Move to Recycle Bin',
      permanentCheckboxLabel: 'Delete permanently (cannot be undone)',
      allowPermanent: true,
      isDangerous: true
    })
    if (!choice) return
    const isPermanent = choice === 'permanent'
    try {
      await api.delete(`cashbook-entries/${id}/${isPermanent ? '?permanent=true' : ''}`)
      if (selectedBook?.id) {
        fetchLedger(selectedBook.id)
        fetchBooks(selectedBook.id)
      } else if (books.length > 0) {
        fetchLedger(books[0].id)
        fetchBooks(books[0].id)
      }
      window.dispatchEvent(new CustomEvent('refresh-cash-ledger'))
      await handleUniversalRefresh()
      showSuccess(isPermanent ? 'Transaction permanently deleted' : 'Transaction moved to Recycle Bin')
    } catch (err) {
      const msg = err.response?.data?.detail || err.response?.data?.error || 'Failed to delete transaction'
      showError('Action Failed', msg)
    }
  }

  // Open book modal
  const handleOpenBookModal = (book = null, defaultMonth = null, defaultYear = null) => {
    setEditingBook(book)
    setBookError('')
    if (book) {
      setBookFormData({
        name: book.name,
        description: book.description || '',
        opening_balance: book.opening_balance || '0.00',
        linked_year: book.linked_year || new Date().getFullYear(),
        linked_months: Array.isArray(book.linked_months) ? book.linked_months : []
      })
    } else {
      const curYear = defaultYear || monthYearView || new Date().getFullYear()
      const curMonthName = defaultMonth || ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][new Date().getMonth()]
      setBookFormData({
        name: '',
        description: '',
        opening_balance: '0.00',
        linked_year: curYear,
        linked_months: [curMonthName]
      })
    }
    setIsBookModalOpen(true)
  }

  // Save book
  const handleSubmitBook = async (e) => {
    e.preventDefault()
    if (!bookFormData.name.trim()) {
      setBookError('Book name is required')
      return
    }

    try {
      setSubmittingBook(true)
      setBookError('')
      const payload = {
        name: bookFormData.name.trim(),
        description: bookFormData.description,
        opening_balance: parseFloat(bookFormData.opening_balance || 0),
        linked_year: bookFormData.linked_year ? parseInt(bookFormData.linked_year, 10) : null,
        linked_months: Array.isArray(bookFormData.linked_months) ? bookFormData.linked_months : [],
        color: '#1366D9',
        icon: 'book'
      }

      let targetId = null
      if (editingBook) {
        const res = await api.put(`cashbooks/${editingBook.id}/`, payload)
        targetId = res.data.id
      } else {
        const res = await api.post('cashbooks/', payload)
        targetId = res.data.id
      }

      setIsBookModalOpen(false)
      setEditingBook(null)
      fetchBooks(targetId)
      fetchMonthEntries(monthYearView)
    } catch (err) {
      setBookError('Failed to save book')
    } finally {
      setSubmittingBook(false)
    }
  }

  // Delete book
  const handleDeleteBook = async (bookId) => {
    const choice = await showConfirm({
      title: 'Delete Cashbook?',
      text: 'Are you sure you want to move this book and all its entries to the Recycle Bin? They can be restored at any time.',
      confirmButtonText: 'Move to Recycle Bin',
      permanentCheckboxLabel: 'Delete permanently (cannot be undone)',
      allowPermanent: true,
      isDangerous: true
    })
    if (!choice) return
    const isPermanent = choice === 'permanent'
    try {
      await api.delete(`cashbooks/${bookId}/${isPermanent ? '?permanent=true' : ''}`)
      setIsBookModalOpen(false)
      setEditingBook(null)
      fetchBooks()
      fetchMonthEntries(monthYearView)
      showSuccess(isPermanent ? 'Cashbook permanently deleted' : 'Cashbook moved to Recycle Bin')
    } catch (err) {
      showError('Action Failed', 'Failed to delete cashbook')
    }
  }

  // Export CSV / Report
  const handleExportCSV = () => {
    const sourceEntries = (activeTab === 'ledger' || activeTab === 'home')
      ? (credHomeKpi?.filteredTransactions || allCashEntries || [])
      : (filteredEntries && filteredEntries.length > 0 ? filteredEntries : (selectedBook ? entries : allCashEntries || []))

    if (!sourceEntries || sourceEntries.length === 0) {
      showWarning('No Entries', 'No entries to export')
      return
    }
    const headers = ['Date', 'Time', 'Type', 'Party / Name', 'Remark / Description', 'Category', 'Payment Mode', 'Account / Channel', 'Cash In (SAR)', 'Cash Out (SAR)', 'Balance (SAR)', 'Reference']
    const escapeCsv = (str) => `"${String(str || '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`
    const rows = sourceEntries.map(e => {
      const isIn = e.entry_type === 'in' || e.type === 'in'
      const isOut = e.entry_type === 'out' || e.type === 'out'
      const amt = parseFloat(e.amount) || 0
      const channel = e.petty_cash_account_name || e.bank_account_name || e.payment_mode || 'Cash'
      const bal = e.display_running_balance ?? e.running_balance ?? e.calculated_running_balance ?? ''
      return [
        e.date || '',
        e.time || '',
        isIn ? 'Cash In' : (isOut ? 'Cash Out' : ''),
        escapeCsv(e.party_name || e.customer_name || e.vendor_name || e.staff_name || ''),
        escapeCsv(e.remark || ''),
        escapeCsv(e.category || ''),
        escapeCsv(e.payment_mode || 'Cash'),
        escapeCsv(channel),
        isIn ? amt.toFixed(2) : '',
        isOut ? amt.toFixed(2) : '',
        bal !== '' && !isNaN(parseFloat(bal)) ? parseFloat(bal).toFixed(2) : '',
        escapeCsv(e.reference_number || '')
      ].join(',')
    })
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `${selectedBook?.name || 'Cash_Ledger'}_Report_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showSuccess('Exported CSV successfully!')
  }

  // Export Bank Flow CSV
  const handleExportBankFlowCSV = () => {
    if (!bankFlowData?.transactions || bankFlowData.transactions.length === 0) {
      showWarning('No Entries', 'No bank flow transactions to export')
      return
    }
    const headers = ['Date', 'Time', 'Cashbook', 'Flow Direction', 'Bank Name', 'Account Number', 'Category', 'Remark', 'Party/Member', 'Amount (SAR)']
    const rows = bankFlowData.transactions.map(e => [
      e.date,
      e.time || '',
      `"${(e.cashbook_name || '').replace(/"/g, '""')}"`,
      `"${e.flow_direction || ''}"`,
      `"${(e.bank_account_name || '').replace(/"/g, '""')}"`,
      `"${e.bank_account_number || ''}"`,
      `"${(e.category || '').replace(/"/g, '""')}"`,
      `"${(e.remark || '').replace(/"/g, '""')}"`,
      `"${(e.party_name || '').replace(/"/g, '""')}"`,
      e.amount
    ])
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Bank_Flow_Transactions_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Export Cashbook Ledger PDF (Server-side Universal PDF Generator)
  const handleExportCashbookPDF = async () => {
    const bookId = selectedBook?.id || (books.length > 0 ? books[0].id : null)
    if (!bookId) {
      showWarning('Select Cashbook', 'Please select a cashbook first.')
      return
    }
    try {
      setCashbookPdfLoading(true)
      const params = { cashbook: bookId }
      if (typeFilter !== 'all') params.entry_type = typeFilter
      if (categoryFilter !== 'All') params.category = categoryFilter
      if (modeFilter !== 'All') params.payment_mode = modeFilter
      if (searchQuery.trim()) params.search = searchQuery.trim()

      if (duration !== 'all') {
        const today = new Date()
        const todayStr = today.toISOString().split('T')[0]
        if (duration === 'today') {
          params.start_date = todayStr
          params.end_date = todayStr
        } else if (duration === 'yesterday') {
          const yesterday = new Date(today)
          yesterday.setDate(yesterday.getDate() - 1)
          params.start_date = yesterday.toISOString().split('T')[0]
          params.end_date = yesterday.toISOString().split('T')[0]
        } else if (duration === 'this_week') {
          const weekAgo = new Date(today)
          weekAgo.setDate(weekAgo.getDate() - 7)
          params.start_date = weekAgo.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (duration === 'this_month') {
          params.start_date = `${todayStr.substring(0, 7)}-01`
          params.end_date = todayStr
        }
      }

      const res = await api.get('cashbook-entries/ledger-pdf/', {
        params,
        responseType: 'blob'
      })
      const bookSlug = (selectedBook?.name || 'cashbook').toLowerCase().replace(/[^a-z0-9]/g, '_')
      handlePdfResponse(res, `cashbook_${bookSlug}_${new Date().toISOString().slice(0, 10)}.pdf`)
    } catch (err) {
      console.error('Failed to export cashbook PDF:', err)
      const statusPrefix = err.response?.status ? `[HTTP ${err.response.status}] ` : ''
      let serverMessage = err.message || 'Unknown network error'
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text()
          try {
            const json = JSON.parse(text)
            serverMessage = json.detail || json.error || text
          } catch (_) {
            serverMessage = text.slice(0, 300)
          }
        } catch (_) {}
      } else if (err.response?.data) {
        const d = err.response.data
        serverMessage = typeof d === 'object' ? (d.detail || d.error || JSON.stringify(d)) : String(d)
      }
      showError('Export Failed', `Failed to generate cashbook PDF ledger from server: ${statusPrefix}${serverMessage}`)
    } finally {
      setCashbookPdfLoading(false)
    }
  }

  // Export Bank Flow PDF (Server-side Universal PDF Generator)
  const handleExportBankFlowPDF = async () => {
    try {
      setBankFlowPdfLoading(true)
      const params = {}
      if (bankFlowBankId !== 'all') params.bank_account = bankFlowBankId
      if (bankFlowType !== 'all') params.flow_type = bankFlowType
      if (bankFlowSearch.trim()) params.search = bankFlowSearch.trim()

      if (bankFlowDuration !== 'all') {
        const today = new Date()
        const todayStr = today.toISOString().split('T')[0]
        if (bankFlowDuration === 'today') {
          params.start_date = todayStr
          params.end_date = todayStr
        } else if (bankFlowDuration === 'yesterday') {
          const yesterday = new Date(today)
          yesterday.setDate(yesterday.getDate() - 1)
          params.start_date = yesterday.toISOString().split('T')[0]
          params.end_date = yesterday.toISOString().split('T')[0]
        } else if (bankFlowDuration === 'this_week' || bankFlowDuration === '7d') {
          const d7 = new Date(today)
          d7.setDate(d7.getDate() - 7)
          params.start_date = d7.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === '14d') {
          const d14 = new Date(today)
          d14.setDate(d14.getDate() - 14)
          params.start_date = d14.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === '28d') {
          const d28 = new Date(today)
          d28.setDate(d28.getDate() - 28)
          params.start_date = d28.toISOString().split('T')[0]
          params.end_date = todayStr
        } else if (bankFlowDuration === 'this_month') {
          params.start_date = `${todayStr.substring(0, 7)}-01`
          params.end_date = todayStr
        }
      }

      const res = await api.get('cashbook-entries/bank-flow-pdf/', {
        params,
        responseType: 'blob'
      })
      handlePdfResponse(res, `cashbook_bank_flow_${new Date().toISOString().slice(0, 10)}.pdf`)
    } catch (err) {
      console.error('Failed to export bank flow PDF:', err)
      const statusPrefix = err.response?.status ? `[HTTP ${err.response.status}] ` : ''
      let serverMessage = err.message || 'Unknown network error'
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text()
          try {
            const json = JSON.parse(text)
            serverMessage = json.detail || json.error || text
          } catch (_) {
            serverMessage = text.slice(0, 300)
          }
        } catch (_) {}
      } else if (err.response?.data) {
        const d = err.response.data
        serverMessage = typeof d === 'object' ? (d.detail || d.error || JSON.stringify(d)) : String(d)
      }
      showError('Export Failed', `Failed to generate bank flow PDF from server: ${statusPrefix}${serverMessage}`)
    } finally {
      setBankFlowPdfLoading(false)
    }
  }

  // Bank Account Management Handlers
  const handleOpenBankModal = (bank = null) => {
    if (bank) {
      setEditingBank(bank)
      setBankFormData({
        bank_name: bank.bank_name || '',
        account_number: bank.account_number || '',
        account_holder_name: bank.account_holder_name || '',
        iban: bank.iban || '',
        branch_name: bank.branch_name || '',
        balance: bank.balance !== undefined ? String(bank.balance) : '0.00',
        currency: bank.currency || 'SAR',
        status: bank.status || 'Active',
        notes: bank.notes || ''
      })
    } else {
      setEditingBank(null)
      setBankFormData({
        bank_name: '',
        account_number: '',
        account_holder_name: '',
        iban: '',
        branch_name: '',
        balance: '0.00',
        currency: 'SAR',
        status: 'Active',
        notes: ''
      })
    }
    setBankFormError('')
    setIsBankModalOpen(true)
  }

  const handleSubmitBank = async (e) => {
    e.preventDefault()
    if (!bankFormData.bank_name.trim()) {
      return setBankFormError('Bank name is required.')
    }
    if (!bankFormData.account_number.trim()) {
      return setBankFormError('Account number is required.')
    }

    try {
      setSubmittingBank(true)
      setBankFormError('')
      const payload = {
        bank_name: bankFormData.bank_name.trim(),
        account_number: bankFormData.account_number.trim(),
        account_holder_name: bankFormData.account_holder_name.trim(),
        iban: bankFormData.iban.trim(),
        branch_name: bankFormData.branch_name.trim(),
        ...(editingBank ? {} : { balance: parseFloat(bankFormData.balance || 0) }),
        currency: bankFormData.currency || 'SAR',
        status: bankFormData.status || 'Active',
        notes: bankFormData.notes.trim()
      }

      if (editingBank) {
        await api.patch(`banks/${editingBank.id}/`, payload)
        showSuccess('Bank account updated successfully')
      } else {
        await api.post('banks/', payload)
        showSuccess('New bank account added successfully')
      }

      setIsBankModalOpen(false)
      fetchBanks()
      fetchBankFlow()
    } catch (err) {
      console.error('Save bank error:', err)
      const detail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
        : (err.message || 'Failed to save bank account.')
      setBankFormError(detail)
    } finally {
      setSubmittingBank(false)
    }
  }

  const handleDeleteBank = async (id, name) => {
    const confirmed = await showConfirm({
      title: 'Delete Bank Account?',
      text: `Are you sure you want to delete "${name}"? This action cannot be undone.`,
      confirmButtonText: 'Yes, Delete Bank',
      confirmButtonColor: '#ef4444'
    })
    if (!confirmed) return

    try {
      await api.delete(`banks/${id}/`)
      if (String(bankFlowBankId) === String(id)) {
        setBankFlowBankId('all')
      }
      if (selectedAccountForStatement?.type === 'bank' && String(selectedAccountForStatement?.account?.id) === String(id)) {
        setSelectedAccountForStatement(null)
      }
      fetchBanks()
      fetchBankFlow()
      showSuccess(`Bank account "${name}" deleted`)
    } catch (err) {
      console.error('Delete bank error:', err)
      showError('Delete Failed', 'Failed to delete bank account.')
    }
  }

  // Petty Cash Account Management Handlers
  const handleOpenPettyCashAccountModal = (account = null) => {
    if (account) {
      setEditingPettyCashAccount(account)
      setPettyCashAccountFormData({
        name: account.name || '',
        holder_name: account.holder_name || '',
        linked_user: account.owner || account.linked_user ? String(account.owner || account.linked_user) : '',
        balance: account.balance !== undefined ? String(account.balance) : '0.00',
        currency: account.currency || 'SAR',
        status: account.status || 'Active',
        notes: account.notes || ''
      })
    } else {
      setEditingPettyCashAccount(null)
      setPettyCashAccountFormData({
        name: '',
        holder_name: '',
        linked_user: '',
        balance: '0.00',
        currency: 'SAR',
        status: 'Active',
        notes: ''
      })
    }
    setPettyCashAccountFormError('')
    setIsPettyCashAccountModalOpen(true)
  }

  const handleSubmitPettyCashAccount = async (e) => {
    e.preventDefault()
    if (!pettyCashAccountFormData.name.trim()) {
      return setPettyCashAccountFormError('Account name is required.')
    }

    try {
      setSubmittingPettyCashAccount(true)
      setPettyCashAccountFormError('')
      const payload = {
        name: pettyCashAccountFormData.name.trim(),
        holder_name: pettyCashAccountFormData.holder_name.trim() || pettyCashAccountFormData.name.trim(),
        owner: pettyCashAccountFormData.linked_user ? parseInt(pettyCashAccountFormData.linked_user) : null,
        linked_user: pettyCashAccountFormData.linked_user ? parseInt(pettyCashAccountFormData.linked_user) : null,
        ...(editingPettyCashAccount ? {} : { balance: parseFloat(pettyCashAccountFormData.balance || 0) }),
        currency: pettyCashAccountFormData.currency || 'SAR',
        status: pettyCashAccountFormData.status || 'Active',
        notes: pettyCashAccountFormData.notes.trim()
      }

      if (editingPettyCashAccount) {
        await api.patch(`petty-cash-accounts/${editingPettyCashAccount.id}/`, payload)
        showSuccess('Petty cash account updated successfully')
      } else {
        await api.post('petty-cash-accounts/', payload)
        showSuccess('New petty cash account created successfully')
      }

      setIsPettyCashAccountModalOpen(false)
      fetchPettyCashAccounts()
    } catch (err) {
      console.error('Save petty cash account error:', err)
      const detail = err.response?.data
        ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
        : (err.message || 'Failed to save petty cash account.')
      setPettyCashAccountFormError(detail)
    } finally {
      setSubmittingPettyCashAccount(false)
    }
  }

  const handleDeletePettyCashAccount = async (id, name) => {
    const confirmed = await showConfirm({
      title: `Delete Petty Cash Account: ${name}?`,
      text: 'Are you sure you want to delete this petty cash account? Historical entries linked to this account will remain preserved in cashbook logs.',
      confirmButtonText: 'Yes, Delete',
      confirmButtonColor: '#ef4444'
    })
    if (!confirmed) return

    try {
      await api.delete(`petty-cash-accounts/${id}/`)
      if (String(pettyCashAccountFilter) === String(id)) {
        setPettyCashAccountFilter('All')
      }
      if (selectedAccountForStatement?.type === 'petty_cash' && String(selectedAccountForStatement?.account?.id) === String(id)) {
        setSelectedAccountForStatement(null)
      }
      fetchPettyCashAccounts()
      showSuccess(`Petty cash account "${name}" deleted`)
    } catch (err) {
      console.error('Delete petty cash account error:', err)
      showError('Delete Failed', 'Failed to delete petty cash account.')
    }
  }

  // Open Transfer Modal (Petty Cash <-> Bank Account)
  const handleOpenTransferModal = (defaultDirection = 'petty_to_bank', preselectedBankId = null, preselectedPcaId = null) => {
    const now = new Date()
    const pad = (num) => String(num).padStart(2, '0')
    const curDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const curTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`

    const targetBank = preselectedBankId 
      ? banks.find(b => String(b.id) === String(preselectedBankId))
      : (banks.length > 0 ? banks[0] : null)

    const targetPca = preselectedPcaId
      ? pettyCashAccounts.find(a => String(a.id) === String(preselectedPcaId))
      : (pettyCashAccounts.length > 0 ? pettyCashAccounts[0] : null)

    const isInsideBook = (activeTab === 'book' || activeTab === 'books') && selectedBook?.id
    const defaultBookId = isInsideBook
      ? String(selectedBook.id)
      : (books[0]?.id ? String(books[0].id) : '')

    let defaultFrom = defaultDirection === 'bank_to_petty'
      ? (targetBank ? `bank_${targetBank.id}` : (targetPca ? `pca_${targetPca.id}` : ''))
      : (targetPca ? `pca_${targetPca.id}` : (targetBank ? `bank_${targetBank.id}` : ''))

    let defaultTo = defaultDirection === 'bank_to_petty'
      ? (targetPca ? `pca_${targetPca.id}` : (targetBank ? `bank_${targetBank.id}` : ''))
      : (targetBank ? `bank_${targetBank.id}` : (targetPca ? `pca_${targetPca.id}` : ''))

    if (defaultFrom && defaultTo && defaultFrom === defaultTo) {
      const otherBank = banks.find(b => `bank_${b.id}` !== defaultFrom)
      const otherPca = pettyCashAccounts.find(a => `pca_${a.id}` !== defaultFrom)
      if (defaultFrom.startsWith('pca_') && otherBank) {
        defaultTo = `bank_${otherBank.id}`
      } else if (defaultFrom.startsWith('bank_') && otherPca) {
        defaultTo = `pca_${otherPca.id}`
      } else if (otherBank) {
        defaultTo = `bank_${otherBank.id}`
      } else if (otherPca) {
        defaultTo = `pca_${otherPca.id}`
      }
    }

    setEditingTransfer(null)
    setTransferFormData({
      from_account: defaultFrom,
      to_account: defaultTo,
      amount: '',
      date: curDate,
      time: curTime,
      reference_number: '',
      notes: ''
    })
    setTransferFormError('')
    setIsTransferModalOpen(true)
  }

  // Backwards-compatible alias
  const handleOpenBankTransferModal = (preselectedBankId = null) => {
    handleOpenTransferModal('petty_to_bank', preselectedBankId)
  }

  // Open Transfer Modal in Edit Mode for an existing internal transfer leg
  const handleOpenEditTransferModal = (entry, fallbackTx = null) => {
    const cf = (entry?.custom_fields && typeof entry.custom_fields === 'object') ? entry.custom_fields : {}
    const entryAccKey = entry?.bank_account
      ? `bank_${entry.bank_account}`
      : (entry?.petty_cash_account ? `pca_${entry.petty_cash_account}` : '')
    const fromAcc = fallbackTx?.from_account || cf.from_account || (entry?.entry_type === 'out' ? entryAccKey : '')
    const toAcc = fallbackTx?.to_account || cf.to_account || (entry?.entry_type === 'in' ? entryAccKey : '')

    setEditingTransfer({ id: entry?.id || fallbackTx?.id })
    setTransferFormData({
      from_account: fromAcc,
      to_account: toAcc,
      amount: String(entry?.amount ?? fallbackTx?.debit ?? fallbackTx?.credit ?? ''),
      date: entry?.date || fallbackTx?.date || '',
      time: entry?.time || fallbackTx?.time || '12:00:00',
      reference_number: entry?.reference_number || fallbackTx?.reference_number || '',
      notes: entry?.remark || fallbackTx?.remark || ''
    })
    setTransferFormError('')
    setIsTransferModalOpen(true)
  }

  // Edit any transaction directly from Bank / Petty Cash Account Statement
  const handleEditAccountTransaction = async (tx) => {
    if (!tx?.id) return
    try {
      const res = await api.get(`cashbook-entries/${tx.id}/`)
      const fullEntry = res.data || tx
      const cf = (fullEntry.custom_fields && typeof fullEntry.custom_fields === 'object') ? fullEntry.custom_fields : {}
      const isTransfer = Boolean(
        tx.is_transfer ||
        cf.is_internal_transfer ||
        (fullEntry.category || '').toLowerCase() === 'transfer' ||
        (fullEntry.debit_type || '').toLowerCase() === 'transfer'
      )
      if (isTransfer) {
        handleOpenEditTransferModal(fullEntry, tx)
      } else {
        handleOpenEntryModal(fullEntry.entry_type || tx.entry_type || 'out', fullEntry)
      }
    } catch (err) {
      console.error('Failed to load transaction for edit:', err)
      showError('Edit Failed', err.response?.data?.detail || 'Could not load transaction details.')
    }
  }

  // Delete any transaction directly from Bank / Petty Cash Account Statement
  const handleDeleteAccountTransaction = async (tx) => {
    if (!tx?.id) return
    const isTransfer = Boolean(tx.is_transfer || (tx.category || '').toLowerCase() === 'transfer')
    const confirmed = await showConfirm({
      title: isTransfer ? 'Delete Internal Transfer?' : 'Delete Transaction?',
      text: isTransfer
        ? 'Deleting this transfer will reverse BOTH accounts and return the funds back to the source account.'
        : 'Are you sure you want to delete this transaction and reverse its balance impact on the account?',
      confirmButtonText: isTransfer ? 'Delete & Reverse Transfer' : 'Delete Transaction',
      isDangerous: true
    })
    if (!confirmed) return

    try {
      await api.delete(`cashbook-entries/${tx.id}/`)
      showSuccess(isTransfer ? 'Transfer deleted and source account balance restored.' : 'Transaction deleted and account balance updated.')
      await handleUniversalRefresh()
    } catch (err) {
      console.error('Failed to delete account transaction:', err)
      showError('Delete Failed', err.response?.data?.detail || err.response?.data?.error || 'Failed to delete transaction.')
    }
  }

  // Handle Transfer Funds Submit
  const handleSubmitTransfer = async (e) => {
    e.preventDefault()
    setTransferFormError('')

    const amt = parseFloat(transferFormData.amount)
    if (!amt || isNaN(amt) || amt <= 0) {
      return setTransferFormError('Please enter a valid amount greater than 0.')
    }
    if (!transferFormData.from_account) {
      return setTransferFormError('Please select a source account (From).')
    }
    if (!transferFormData.to_account) {
      return setTransferFormError('Please select a destination account (To).')
    }
    if (transferFormData.from_account === transferFormData.to_account) {
      return setTransferFormError('Source (From) and destination (To) accounts cannot be the same.')
    }
    if (!transferFormData.date) {
      return setTransferFormError('Please select a date.')
    }

    try {
      setSubmittingTransfer(true)
      const payload = {
        from_account: transferFormData.from_account,
        to_account: transferFormData.to_account,
        amount: amt,
        date: transferFormData.date,
        time: transferFormData.time || '12:00:00',
        reference_number: transferFormData.reference_number?.trim() || '',
        notes: transferFormData.notes?.trim() || ''
      }

      if (editingTransfer?.id) {
        await api.put(`cashbook-entries/${editingTransfer.id}/update-transfer/`, payload)
      } else {
        await api.post('cashbook-entries/transfer/', payload)
      }

      setIsTransferModalOpen(false)
      setEditingTransfer(null)
      await handleUniversalRefresh()

      showSuccess(editingTransfer ? 'Transfer updated successfully' : 'Funds transferred successfully')
    } catch (err) {
      console.error('Transfer funds error:', err)
      const data = err.response?.data
      let detail = 'Failed to transfer funds'
      if (typeof data === 'string') {
        detail = data.includes('<html') ? 'A server error occurred. Please check your inputs or try again.' : data
      } else if (data && typeof data === 'object') {
        detail = Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
      } else if (err.message) {
        detail = err.message
      }
      setTransferFormError(detail)
    } finally {
      setSubmittingTransfer(false)
    }
  }

  // Dashboard Calculations for 3 Grouped Sections
  const totalCustomerBilled = useMemo(() => {
    return customers.reduce((acc, c) => acc + (parseFloat(c.total_billed) || 0), 0)
  }, [customers])

  const totalCustomerPaid = useMemo(() => {
    return customers.reduce((acc, c) => acc + (parseFloat(c.paid_amount) || 0), 0)
  }, [customers])

  const totalCustomerOutstanding = useMemo(() => {
    return customers.reduce((acc, c) => {
      const billed = parseFloat(c.total_billed) || 0
      const paid = parseFloat(c.paid_amount) || 0
      return acc + Math.max(0, billed - paid)
    }, 0)
  }, [customers])

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers
    const q = customerSearch.toLowerCase()
    return customers.filter(c => 
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.phone && String(c.phone).includes(q)) ||
      (c.email && c.email.toLowerCase().includes(q))
    )
  }, [customers, customerSearch])

  // Matching Job Orders for the currently typed/selected customer in entry modal
  const customerJobOrders = useMemo(() => {
    if (!entryFormData.party_name?.trim()) return []
    const qName = entryFormData.party_name.trim().toLowerCase()
    const matchedCust = customers.find(c => (c.name || '').trim().toLowerCase() === qName)
    const custId = matchedCust?.id || entryFormData.customer
    const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
    return (allJobList || []).filter(j => {
      if (custId && (String(j.customer) === String(custId) || String(j.customer_id) === String(custId))) return true
      if (j.customer_name && j.customer_name.trim().toLowerCase() === qName) return true
      return false
    })
  }, [entryFormData.party_name, entryFormData.customer, customers, jobOrders, jobOrdersList])

  const customerJobOrdersDue = useMemo(() => {
    if (!customerJobOrders.length) return 0
    return customerJobOrders.reduce((sum, j) => sum + Math.max(0, parseFloat(j.balance) || 0), 0)
  }, [customerJobOrders])

  const customerInvoices = useMemo(() => {
    if (!entryFormData.party_name?.trim()) return []
    const qName = entryFormData.party_name.trim().toLowerCase()
    const matchedCust = customers.find(c => (c.name || '').trim().toLowerCase() === qName)
    const custId = matchedCust?.id || entryFormData.customer
    return (invoicesList || []).filter(inv => {
      if (inv.status === 'Cancelled' || inv.status === 'Draft') return false
      if (custId && (String(inv.customer) === String(custId) || String(inv.customer_id) === String(custId))) return true
      if (inv.customer_name && inv.customer_name.trim().toLowerCase() === qName) return true
      return false
    })
  }, [entryFormData.party_name, entryFormData.customer, customers, invoicesList])

  const customerInvoicesDue = useMemo(() => {
    return customerInvoices.reduce((sum, inv) => {
      const bal = inv.balance_due !== undefined 
        ? parseFloat(inv.balance_due) 
        : Math.max(0, (parseFloat(inv.total_amount) || 0) - (parseFloat(inv.paid_amount) || 0))
      return sum + (isNaN(bal) ? 0 : Math.max(0, bal))
    }, 0)
  }, [customerInvoices])

  const selectedCustomerJobOrder = useMemo(() => {
    if (!entryFormData.job_order) return null
    return (customerJobOrders || []).find(j => String(j.id) === String(entryFormData.job_order)) || null
  }, [customerJobOrders, entryFormData.job_order])

  const activeJobOrderDue = useMemo(() => {
    if (selectedCustomerJobOrder) {
      return Math.max(0, parseFloat(selectedCustomerJobOrder.balance) || 0)
    }
    return customerJobOrdersDue
  }, [selectedCustomerJobOrder, customerJobOrdersDue])

  const displayedCustomerInvoiceDue = useMemo(() => {
    if (customerInvoicesDue > 0) return customerInvoicesDue
    // Fallback if invoices not yet loaded: if customer pending balance exceeds job balance
    const qName = (entryFormData.party_name || '').trim().toLowerCase()
    const matchedCust = customers.find(c => (c.name || '').trim().toLowerCase() === qName)
    const custBal = parseFloat(matchedCust?.pending_balance || matchedCust?.outstanding_balance) || 0
    if (custBal > customerJobOrdersDue) {
      return custBal - customerJobOrdersDue
    }
    return 0
  }, [customerInvoicesDue, entryFormData.party_name, customers, customerJobOrdersDue])

  const customerTotalDue = useMemo(() => {
    return activeJobOrderDue + displayedCustomerInvoiceDue
  }, [activeJobOrderDue, displayedCustomerInvoiceDue])

  const displayedCustomerDue = useMemo(() => {
    return customerTotalDue
  }, [customerTotalDue])

  // Show all non-cancelled Job Orders when selecting a vendor in entry modal (Cash Out)
  const vendorJobOrders = useMemo(() => {
    if (!entryFormData.party_name?.trim() && !entryFormData.vendor) return []
    const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
    return (allJobList || []).filter(j => String(j.status || '').toLowerCase() !== 'cancelled')
  }, [entryFormData.party_name, entryFormData.vendor, jobOrders, jobOrdersList])

  const selectedVendorJobOrder = useMemo(() => {
    if (!entryFormData.job_order || entryFormData.debit_type !== 'VENDOR') return null
    const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
    return allJobList.find(j => String(j.id) === String(entryFormData.job_order)) || null
  }, [entryFormData.job_order, entryFormData.debit_type, jobOrders, jobOrdersList])

  const selectedVendor = useMemo(() => {
    if (entryFormData.debit_type !== 'VENDOR') return null
    const qName = (entryFormData.party_name || '').trim().toLowerCase()
    return vendors.find(v => 
      (entryFormData.vendor && String(v.id) === String(entryFormData.vendor)) ||
      ((v.name || '').trim().toLowerCase() === qName)
    ) || null
  }, [entryFormData.debit_type, entryFormData.vendor, entryFormData.party_name, vendors])

  const [vendorJobFinancesApi, setVendorJobFinancesApi] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (entryType !== 'out' || entryFormData.debit_type !== 'VENDOR' || !selectedVendor?.id || !selectedVendorJobOrder?.id) {
      setVendorJobFinancesApi(null)
      return
    }
    api.get(`vendors/${selectedVendor.id}/job-finances/`, { params: { job_order: selectedVendorJobOrder.id } })
      .then(res => {
        if (!cancelled && res.data) {
          setVendorJobFinancesApi({
            vendorId: String(selectedVendor.id),
            jobId: String(selectedVendorJobOrder.id),
            ...res.data
          })
        }
      })
      .catch(() => {
        if (!cancelled) setVendorJobFinancesApi(null)
      })
    return () => { cancelled = true }
  }, [entryType, entryFormData.debit_type, selectedVendor?.id, selectedVendorJobOrder?.id, isEntryModalOpen])

  const selectedVendorJobFinances = useMemo(() => {
    if (!selectedVendorJobOrder || !selectedVendor) {
      return { billed: 0, paid: 0, due: 0, overallDue: 0, unallocatedPaid: 0 }
    }
    const venId = String(selectedVendor.id)
    const venName = (selectedVendor.name || '').trim().toLowerCase()
    const jobId = String(selectedVendorJobOrder.id)
    const jobOrderNum = String(selectedVendorJobOrder.order_id || '').replace(/^#+/, '').trim().toLowerCase()

    const overallBilled = parseFloat(selectedVendor.total_billed) || 0
    const overallPaid = parseFloat(selectedVendor.paid_amount) || 0
    const overallDue = Math.max(0, overallBilled - overallPaid)

    if (
      vendorJobFinancesApi &&
      vendorJobFinancesApi.vendorId === venId &&
      vendorJobFinancesApi.jobId === jobId
    ) {
      let apiBilled = parseFloat(vendorJobFinancesApi.billed) || 0
      let apiPaid = parseFloat(vendorJobFinancesApi.paid) || 0
      if (editingEntry && String(editingEntry.job_order || '') === jobId) {
        apiPaid = Math.max(0, apiPaid - (parseFloat(editingEntry.amount) || 0))
      }
      return {
        billed: apiBilled,
        paid: apiPaid,
        due: Math.max(0, apiBilled - apiPaid),
        overallDue,
        unallocatedPaid: parseFloat(vendorJobFinancesApi.unallocated_paid) || 0
      }
    }

    // 1. Sum of all expenses/bills recorded for this vendor on this specific job order
    const expBilled = (expensesList || []).reduce((acc, exp) => {
      const expVenId = exp.vendor != null ? String(exp.vendor) : ''
      const expPayee = (exp.payee || exp.vendor_name || '').trim().toLowerCase()
      const matchVen = (expVenId && expVenId === venId) || (expPayee && expPayee === venName)
      if (!matchVen) return acc

      const expJobId = exp.job_order != null ? String(exp.job_order) : (exp.project != null ? String(exp.project) : '')
      const expJobNum = String(exp.job_order_number || '').replace(/^#+/, '').trim().toLowerCase()
      const matchJob = (expJobId && expJobId === jobId) || (jobOrderNum && expJobNum && expJobNum === jobOrderNum)
      if (!matchJob) return acc

      return acc + (parseFloat(exp.amount) || 0)
    }, 0)

    // Check if this job order is directly assigned to this vendor
    const isAssignedVendor = (
      (selectedVendorJobOrder.vendor != null && String(selectedVendorJobOrder.vendor) === venId) ||
      (selectedVendorJobOrder.vendor_id != null && String(selectedVendorJobOrder.vendor_id) === venId) ||
      ((selectedVendorJobOrder.vendor_name || '').trim().toLowerCase() === venName)
    )
    const jobContractAmount = isAssignedVendor ? (parseFloat(selectedVendorJobOrder.total_amount) || 0) : 0

    // Total billed is the agreed contract amount on the assigned job order plus any recorded bills/expenses
    const billed = jobContractAmount + expBilled

    // 2. Sum of all disbursements / payments made to this vendor on this specific job order
    const paid = (allCashEntries || []).reduce((acc, ent) => {
      if (ent.entry_type !== 'out') return acc
      if (editingEntry && String(ent.id) === String(editingEntry.id)) return acc
      const entVenId = ent.vendor != null ? String(ent.vendor) : ''
      const entParty = (ent.party_name || '').trim().toLowerCase()
      const matchVen = (entVenId && entVenId === venId) || (entParty && entParty === venName)
      if (!matchVen) return acc

      const entJobId = ent.job_order != null ? String(ent.job_order) : ''
      const matchJob = entJobId && String(entJobId) === jobId
      if (!matchJob) return acc

      return acc + (parseFloat(ent.amount) || 0)
    }, 0)

    const due = Math.max(0, billed - paid)

    return { billed, paid, due, overallDue, unallocatedPaid: 0 }
  }, [selectedVendorJobOrder, selectedVendor, expensesList, allCashEntries, editingEntry, vendorJobFinancesApi])

  // Due-amount cap for Cash In & Cash Out modals (prevents entering more than remaining due)
  const [dueLimitNotice, setDueLimitNotice] = useState('')
  const activeDueLimit = useMemo(() => {
    if (activeTab === 'book' || entryFormData.cashbook || isCashStaff) return null

    if (entryType === 'in') {
      const editInOffset = (editingEntry && editingEntry.entry_type === 'in') ? (parseFloat(editingEntry.amount) || 0) : 0
      const qName = (entryFormData.party_name || '').trim().toLowerCase()
      const matchedCust = customers.find(c =>
        (entryFormData.customer && String(c.id) === String(entryFormData.customer)) ||
        (qName && (c.name || '').trim().toLowerCase() === qName)
      )

      if (entryFormData.is_creating_rough_job) {
        const est = parseFloat(entryFormData.rough_job_estimated_amount || 0)
        if (est > 0) {
          return { max: Math.max(0, est), label: 'New Job Estimated Amount' }
        }
        return null
      }
      if (selectedCustomerJobOrder) {
        const rawBal = selectedCustomerJobOrder.due_amount != null
          ? parseFloat(selectedCustomerJobOrder.due_amount)
          : (selectedCustomerJobOrder.balance != null
              ? parseFloat(selectedCustomerJobOrder.balance)
              : Math.max(0, (parseFloat(selectedCustomerJobOrder.total_amount) || 0) - (parseFloat(selectedCustomerJobOrder.paid_amount) || 0)))
        const jobBal = Math.max(0, isNaN(rawBal) ? 0 : rawBal)
        const sameJobEdit = editingEntry && editingEntry.entry_type === 'in' && String(editingEntry.job_order || '') === String(selectedCustomerJobOrder.id)
        return { max: jobBal + (sameJobEdit ? editInOffset : 0), label: 'Job Order Due' }
      }
      if (matchedCust) {
        const sameCustEdit = editingEntry && editingEntry.entry_type === 'in' && String(editingEntry.customer || '') === String(matchedCust.id)
        return { max: Math.max(0, displayedCustomerDue) + (sameCustEdit ? editInOffset : 0), label: 'Customer Due' }
      }
      return null
    }

    // entryType === 'out'
    const editOutOffset = (editingEntry && editingEntry.entry_type === 'out') ? (parseFloat(editingEntry.amount) || 0) : 0
    const dType = entryFormData.debit_type || 'Company Expense'

    if (dType === 'VENDOR') {
      const bAmt = Math.max(0, parseFloat(entryFormData.billed_amount || 0) || 0)
      if (selectedVendorJobOrder && selectedVendor) {
        return { max: Math.max(0, selectedVendorJobFinances.due) + bAmt, label: 'Vendor Job Due' }
      }
      if (selectedVendor) {
        const overallDue = Math.max(0, (parseFloat(selectedVendor.total_billed || 0)) - (parseFloat(selectedVendor.paid_amount || 0)))
        const sameVenEdit = editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.vendor || '') === String(selectedVendor.id)
        return { max: overallDue + (sameVenEdit ? editOutOffset : 0) + bAmt, label: 'Vendor Total Due' }
      }
      if (bAmt > 0) {
        return { max: bAmt, label: 'Total Billed Amount' }
      }
      return null
    }

    if (dType === 'LABOUR') {
      if (selectedLabourWorkEntry) {
        const workDue = Math.max(0, (parseFloat(selectedLabourWorkEntry.payment_amount) || 0) - (parseFloat(selectedLabourWorkEntry.paid_amount) || 0))
        const sameLabEdit = editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.labour || '') === String(selectedLabourWorkEntry.id)
        return { max: workDue + (sameLabEdit ? editOutOffset : 0), label: 'Work Order Due' }
      }
      if (selectedLabourer) {
        return { max: Math.max(0, parseFloat(selectedLabourer.totalDue) || 0) + editOutOffset, label: 'Labour Pending Due' }
      }
      return null
    }

    if (dType === 'SALARY') {
      if (salaryVoucherLookup?.exists) {
        return { max: Math.max(0, parseFloat(salaryVoucherLookup.remaining_amount) || 0) + editOutOffset, label: 'Salary Remaining Due' }
      }
      const totSal = parseFloat(entryFormData.total_salary || 0) || 0
      if (totSal > 0) {
        return { max: totSal, label: 'Total Salary' }
      }
      return null
    }

    if (dType === 'CUSTOMER') {
      const qName = (entryFormData.party_name || '').trim().toLowerCase()
      const matchedCust = customers.find(c =>
        (entryFormData.customer && String(c.id) === String(entryFormData.customer)) ||
        (qName && (c.name || '').trim().toLowerCase() === qName)
      )
      if (matchedCust) {
        const payable = Math.max(0, parseFloat(matchedCust.remaining_payable ?? matchedCust.payable_amount) || 0)
        const sameCustOut = editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.customer || '') === String(matchedCust.id)
        return { max: payable + (sameCustOut ? editOutOffset : 0), label: 'Customer Payable Due' }
      }
      return null
    }

    return null
  }, [
    activeTab, entryFormData.cashbook, entryFormData.party_name, entryFormData.customer,
    entryFormData.is_creating_rough_job, entryFormData.rough_job_estimated_amount,
    entryFormData.debit_type, entryFormData.billed_amount, entryFormData.total_salary,
    isCashStaff, entryType, editingEntry, customers, selectedCustomerJobOrder,
    displayedCustomerDue, selectedVendorJobOrder, selectedVendor, selectedVendorJobFinances,
    selectedLabourWorkEntry, selectedLabourer, salaryVoucherLookup
  ])

  const isOverDueAmount = Boolean(
    activeDueLimit !== null &&
    (parseFloat(entryFormData.amount || 0) || 0) > activeDueLimit.max + 0.001
  )

  useEffect(() => {
    setDueLimitNotice('')
  }, [isEntryModalOpen, entryType, entryFormData.debit_type, entryFormData.customer, entryFormData.vendor, entryFormData.job_order, entryFormData.labour, entryFormData.billed_amount])

  const handlePaidAmountChange = (rawVal) => {
    if (rawVal === '' || rawVal === null || rawVal === undefined) {
      setDueLimitNotice('')
      setEntryFormData(prev => ({ ...prev, amount: '' }))
      return
    }
    const parsed = parseFloat(rawVal)
    if (!isNaN(parsed) && activeDueLimit !== null && parsed > activeDueLimit.max + 0.001) {
      const capped = Math.max(0, activeDueLimit.max).toFixed(2)
      setDueLimitNotice(`Cannot exceed ${activeDueLimit.label} (SAR ${safeFormatAmount(activeDueLimit.max)}).`)
      setEntryFormData(prev => ({ ...prev, amount: capped }))
      return
    }
    setDueLimitNotice('')
    setEntryFormData(prev => ({ ...prev, amount: rawVal }))
  }

  // 7-day duplicate vendor bill check
  const recentDuplicateBill = useMemo(() => {
    if (entryType !== 'out' || entryFormData.debit_type !== 'VENDOR' || !entryFormData.billed_amount) return null
    const bAmt = parseFloat(entryFormData.billed_amount)
    if (isNaN(bAmt) || bAmt <= 0) return null
    const targetVenId = entryFormData.vendor ? String(entryFormData.vendor) : null
    const targetParty = (entryFormData.party_name || '').trim().toLowerCase()
    const nowMs = Date.now()
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
    return (expensesList || []).find(exp => {
      if (editingEntry && exp.id === editingEntry.expense) return false
      const expVenId = exp.vendor != null ? String(exp.vendor) : ''
      const expPayee = (exp.payee || exp.vendor_name || '').trim().toLowerCase()
      const matchesVen = (targetVenId && expVenId === targetVenId) || (targetParty && expPayee === targetParty)
      if (!matchesVen) return false
      if (Math.abs((parseFloat(exp.amount) || 0) - bAmt) > 0.009) return false
      const expTime = new Date(exp.date).getTime()
      return (nowMs - expTime) >= 0 && (nowMs - expTime) <= sevenDaysMs
    })
  }, [entryType, entryFormData.debit_type, entryFormData.vendor, entryFormData.party_name, entryFormData.billed_amount, expensesList, editingEntry])

  // Show all non-cancelled Job Orders when selecting a vendor in New Expense modal
  const expenseVendorJobOrders = useMemo(() => {
    if (!expenseFormData.payee?.trim() && !expenseFormData.vendor) return []
    const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
    return (allJobList || []).filter(j => String(j.status || '').toLowerCase() !== 'cancelled')
  }, [expenseFormData.payee, expenseFormData.vendor, jobOrdersList, jobOrders])

  const filteredCustomerPayments = useMemo(() => {
    let list = customerPayments || []
    if (customerSearch.trim()) {
      const q = customerSearch.toLowerCase()
      list = list.filter(p => 
        (p.customer_name && p.customer_name.toLowerCase().includes(q)) ||
        (p.job_order_title && p.job_order_title.toLowerCase().includes(q)) ||
        (p.payment_method && p.payment_method.toLowerCase().includes(q)) ||
        (p.reference_number && p.reference_number.toLowerCase().includes(q))
      )
    }
    return list
  }, [customerPayments, customerSearch])

  const totalCashOnHand = useMemo(() => {
    return books.reduce((acc, b) => acc + (parseFloat(b.current_balance) || 0), 0)
  }, [books])

  const totalPettyCash = useMemo(() => {
    return pettyCashAccounts
      .filter(a => a.status === 'Active')
      .reduce((acc, a) => acc + (parseFloat(a.balance) || 0), 0)
  }, [pettyCashAccounts])

  const totalBankReserves = useMemo(() => {
    return parseFloat(bankFlowData?.total_bank_reserves) || 0
  }, [bankFlowData])

  const totalCombinedBalance = useMemo(() => {
    return totalBankReserves + totalPettyCash
  }, [totalBankReserves, totalPettyCash])

  // Group 2 Balances (UPDATE 2.3)
  const totalVendorBalance = useMemo(() => {
    return (vendorsReport || []).reduce((acc, v) => acc + (parseFloat(v.balance) || 0), 0)
  }, [vendorsReport])

  const totalStaffSalary = useMemo(() => {
    return (salariesList || []).reduce((acc, s) => acc + (parseFloat(s.amount) || 0), 0)
  }, [salariesList])

  const totalCompanyExpense = useMemo(() => {
    return (expensesList || []).filter(e => !isTransferExpense(e)).reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0)
  }, [expensesList, isTransferExpense])

  const totalCompanyCashIn = useMemo(() => {
    return (allCashEntries || [])
      .filter(e => e && e.entry_type === 'in' && !isBookEntry(e) && !isTransferFundEntry(e))
      .reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0)
  }, [allCashEntries])

  const totalCompanyCashOut = useMemo(() => {
    return (allCashEntries || [])
      .filter(e => e && e.entry_type === 'out' && !isBookEntry(e) && !isTransferFundEntry(e))
      .reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0)
  }, [allCashEntries])

  const pettyCashEntries = useMemo(() => {
    let list = allCashEntries.filter(e => 
      (!e.payment_mode || e.payment_mode === 'Cash' || e.payment_mode === 'Petty Cash') &&
      !isTransferFundEntry(e)
    )
    if (pettyCashAccountFilter !== 'All') {
      list = list.filter(e => String(e.petty_cash_account) === String(pettyCashAccountFilter))
    }
    if (pettyCashCategory !== 'All') {
      list = list.filter(e => e.category === pettyCashCategory)
    }
    if (pettyCashSearch.trim()) {
      const q = pettyCashSearch.toLowerCase()
      list = list.filter(e => 
        (e.remark && e.remark.toLowerCase().includes(q)) ||
        (e.party_name && e.party_name.toLowerCase().includes(q)) ||
        (e.category && e.category.toLowerCase().includes(q)) ||
        (e.petty_cash_account_name && e.petty_cash_account_name.toLowerCase().includes(q)) ||
        (e.cashbook_name && e.cashbook_name.toLowerCase().includes(q))
      )
    }
    return list
  }, [allCashEntries, pettyCashAccountFilter, pettyCashCategory, pettyCashSearch])

  const pettyCashInflow = useMemo(() => {
    return allCashEntries
      .filter(e => (!e.payment_mode || e.payment_mode === 'Cash' || e.payment_mode === 'Petty Cash') && !isTransferFundEntry(e) && e.entry_type === 'in' && (pettyCashAccountFilter === 'All' || String(e.petty_cash_account) === String(pettyCashAccountFilter)))
      .reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0)
  }, [allCashEntries, pettyCashAccountFilter])

  const pettyCashOutflow = useMemo(() => {
    return allCashEntries
      .filter(e => (!e.payment_mode || e.payment_mode === 'Cash' || e.payment_mode === 'Petty Cash') && !isTransferFundEntry(e) && e.entry_type === 'out' && (pettyCashAccountFilter === 'All' || String(e.petty_cash_account) === String(pettyCashAccountFilter)))
      .reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0)
  }, [allCashEntries, pettyCashAccountFilter])

  const handleSelectBookFromDashboard = (book) => {
    setSelectedBook(book)
    setActiveTab('ledger')
    fetchLedger(book.id)
  }

  // Render Desktop Bank Flow Dashboard (Grouped by 3 Sections)
  const renderBankFlowDashboard = () => {
    const kpiSummary = bankFlowData || {}
    const bankAccounts = kpiSummary.banks_summary || []
    const transactions = kpiSummary.transactions || []

    const totalBankReserves = parseFloat(kpiSummary.total_bank_reserves) || 0
    const totalPettyCash = pettyCashAccounts
      .filter(a => a.status === 'Active')
      .reduce((acc, a) => acc + (parseFloat(a.balance) || 0), 0)
    const totalCombinedBalance = totalBankReserves + totalPettyCash

    // Deduplicated recent expenses for cards & overview table (excluding inter-account transfers)
    const seenExpenseIds = new Set()
    const deduplicatedExpenses = expensesList.filter(item => {
      if (!item || item.id == null) return false
      if (isTransferExpense(item)) return false
      if (seenExpenseIds.has(item.id)) return false
      seenExpenseIds.add(item.id)
      return true
    })

    // Customers with outstanding balance (Credit Due)
    const creditDueCustomers = customers.filter(c => {
      const billed = parseFloat(c.total_billed) || 0
      const paid = parseFloat(c.paid_amount) || 0
      return (billed - paid) > 0.01
    })

    // Helper to identify internal transfer funds between accounts (petty cash <-> bank, etc.)
    const isTransferFundEntry = (e) => {
      if (!e) return false
      const cat = (e.category || '').toLowerCase().trim()
      const party = (e.party_name || '').toLowerCase().trim()
      const remark = (e.remark || '').toLowerCase().trim()
      const txType = (e.transaction_type || '').toLowerCase().trim()

      // Explicit Category 'Transfer'
      if (cat === 'transfer') return true

      // Inter-account transfer markers in party name or remark
      if (
        party.startsWith('internal transfer') ||
        party.startsWith('internal bank transfer') ||
        party.startsWith('internal petty cash transfer') ||
        party.includes('➔') ||
        party.includes('->')
      ) return true

      if (
        remark.includes('bank withdrawal to petty cash') ||
        remark.includes('petty cash to bank') ||
        remark.includes('internal transfer')
      ) return true

      // Dual account link: both petty cash account AND bank account set = inter-account transfer
      if (e.petty_cash_account && e.bank_account) return true

      // Bank withdrawal without customer context
      if (txType === 'bank withdrawal' && !e.customer && !e.customer_name) return true

      return false
    }

    // Normalized Received payments & inflows:
    // Strictly shows Cash In (+ Credit (Customers)) transactions made from Cashbook only.
    // Excludes internal transfer funds (between petty cash & bank and vice versa) and external non-cashbook payments.
    const seenCashInflowIds = new Set()
    const receivedPaymentsList = []

    ;(allCashEntries || []).forEach(e => {
      if (e && e.entry_type === 'in' && !isTransferFundEntry(e) && !isBookEntry(e)) {
        const idKey = e.id != null ? String(e.id) : null
        if (idKey && seenCashInflowIds.has(idKey)) return
        if (idKey) seenCashInflowIds.add(idKey)

        receivedPaymentsList.push({
          ...e,
          _source: 'cashbook',
          id: `cash-${e.id}`,
          date: e.date || e.created_at,
          time: e.time || e.custom_fields?.time || '',
          created_at: e.created_at || '',
          customer_name: e.party_name || e.customer_name || e.customer?.name || 'Customer payment',
          payment_method: e.payment_mode || 'Cash',
          reference_number: e.reference_number || (e.remark && e.remark !== 'Cash Inflow' ? e.remark : '—'),
          amount: parseFloat(e.amount) || 0
        })
      }
    })

    ;(transactions || []).forEach(t => {
      if (t && t.entry_type === 'in' && !isTransferFundEntry(t)) {
        const idKey = t.id != null ? String(t.id) : null
        if (idKey && seenCashInflowIds.has(idKey)) return
        if (idKey) seenCashInflowIds.add(idKey)

        receivedPaymentsList.push({
          ...t,
          _source: 'bank_flow',
          id: `bank-${t.id}`,
          date: t.date || t.created_at,
          time: t.time || t.custom_fields?.time || '',
          created_at: t.created_at || '',
          customer_name: t.party_name || t.bank_account_name || 'Customer payment',
          payment_method: t.payment_mode || 'Bank Transfer',
          reference_number: t.reference_number || (t.remark && t.remark !== 'Cash Inflow' ? t.remark : '—'),
          amount: parseFloat(t.amount) || 0
        })
      }
    })

    receivedPaymentsList.sort((a, b) => {
      const timeA = new Date(a.date || 0).getTime()
      const timeB = new Date(b.date || 0).getTime()
      return timeB - timeA
    })

    const totalReceivedAmount = receivedPaymentsList.reduce((acc, item) => acc + (parseFloat(item.amount) || 0), 0)

    // Real combined latest transactions (deduplicated by entry ID so bank transactions in allCashEntries are not duplicated)
    const combinedRecentTransactions = []
    const seenTxIds = new Set()
    ;(allCashEntries || []).forEach(e => {
      if (isTransferFundEntry(e) || isBookEntry(e)) return
      const idKey = e && e.id != null ? String(e.id) : null
      if (idKey && seenTxIds.has(idKey)) return
      if (idKey) seenTxIds.add(idKey)
      combinedRecentTransactions.push({
        id: `cash-${e.id}`,
        date: e.date || e.created_at,
        time: e.time || e.custom_fields?.time || '',
        created_at: e.created_at || '',
        remark: e.remark || e.category || 'Cash Entry',
        party_name: e.party_name || e.customer_name || 'General',
        entry_type: e.entry_type,
        amount: parseFloat(e.amount) || 0
      })
    })
    ;(transactions || []).forEach(t => {
      if (isTransferFundEntry(t)) return
      const idKey = t && t.id != null ? String(t.id) : null
      if (idKey && seenTxIds.has(idKey)) return
      if (idKey) seenTxIds.add(idKey)
      combinedRecentTransactions.push({
        id: `bank-${t.id}`,
        date: t.date || t.created_at,
        time: t.time || t.custom_fields?.time || '',
        created_at: t.created_at || '',
        remark: t.remark || t.category || 'Bank Transaction',
        party_name: t.party_name || t.bank_account_name || 'General',
        entry_type: t.entry_type,
        amount: parseFloat(t.amount) || 0
      })
    })
    combinedRecentTransactions.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))

    // FIGMA ACCOUNTING DASHBOARD (DESKTOP OVERVIEW - LIGHT & DARK MODES)
    const formatDateFigma = (d) => {
      if (!d) return '—'
      const dt = new Date(d)
      if (isNaN(dt.getTime())) return d
      return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    }

    const resolveTimeOnly = (timeStr, createdAt, dateStr) => {
      if (timeStr) return formatTimeDisplay(timeStr)
      if (createdAt) {
        try {
          const d = new Date(createdAt)
          if (!isNaN(d.getTime())) {
            return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
          }
        } catch (e) {}
      }
      if (dateStr && (dateStr.includes('T') || dateStr.includes(':'))) {
        try {
          const d = new Date(dateStr)
          if (!isNaN(d.getTime())) {
            return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
          }
        } catch (e) {}
      }
      return ''
    }

    return (
      <div 
        className="figma-dashboard-content"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          background: isDarkMode ? '#0d0e10' : '#f8fafc',
          color: isDarkMode ? '#ffffff' : '#0f172a',
          minHeight: '100%',
          padding: isMobileScreen ? '0.75rem 0.85rem 5rem' : '2rem 2.5rem',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ maxWidth: '1440px', width: '100%', margin: '0 auto' }}>
          
          {/* FIGMA TOP HEADER (Desktop only - mobile title is in the top header bar) */}
          {!isMobileScreen && (
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.5rem'
            }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <div style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#71767b' : '#64748b',
                  marginBottom: '4px'
                }}>
                  {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase()}
                </div>
                <h1 className="figma-header-title" style={{ margin: 0, fontSize: '1.85rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.02em' }}>
                  Overview
                </h1>
              </div>
            </div>
          )}

          {/* Mobile Only: NET BALANCE SIGNATURE HERO CARD */}
          {isMobileScreen && (
            <div
              onClick={() => setOverviewTableFilter('all')}
              className={`figma-hero-card-col ${isDarkMode ? "figma-hero-white-card" : "figma-hero-dark-card"}`}
              style={{
                background: isDarkMode ? '#ffffff' : '#0f172a',
                backgroundColor: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0c0d0e' : '#ffffff',
                border: overviewTableFilter === 'all'
                  ? (isDarkMode ? '2px solid #0f172a' : '2px solid #ffffff')
                  : 'none',
                borderRadius: '16px',
                padding: '1.05rem 1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: '100px',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.3)' : '0 4px 20px rgba(15, 23, 42, 0.18)',
                marginBottom: '0.65rem'
              }}
              title="Click to view all recent transactions"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div className="figma-card-muted" style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#55585d' : '#94a3b8' }}>
                  NET BALANCE
                </div>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#0c0d0e' : '#ffffff', margin: '0.35rem 0 0.15rem 0' }}>
                SAR {safeFormatAmount(totalCombinedBalance)}
              </div>
            </div>
          )}

          {/* KPI METRIC CARDS ROW / CAROUSEL */}
          <MobileCardCarousel
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            desktopColumns={5}
            gap={isMobileScreen ? '0.65rem' : '1rem'}
            marginBottom={isMobileScreen ? '1rem' : '1.75rem'}
          >
            {/* Desktop Only: Net Balance Hero Card */}
            {!isMobileScreen && (
              <div
                onClick={() => setOverviewTableFilter('all')}
                className={`figma-hero-card-col ${isDarkMode ? "figma-hero-white-card" : "figma-hero-dark-card"}`}
                style={{
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  backgroundColor: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0c0d0e' : '#ffffff',
                  border: overviewTableFilter === 'all'
                    ? (isDarkMode ? '2px solid #0f172a' : '2px solid #ffffff')
                    : 'none',
                  borderRadius: '16px',
                  padding: '1.25rem 1.35rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: '115px',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.3)' : '0 4px 20px rgba(15, 23, 42, 0.18)'
                }}
                title="Click to view all recent transactions"
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="figma-card-muted" style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#55585d' : '#94a3b8' }}>
                    NET BALANCE
                  </div>
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#0c0d0e' : '#ffffff', margin: '0.45rem 0 0.2rem 0' }}>
                  SAR {safeFormatAmount(totalCombinedBalance)}
                </div>
              </div>
            )}

            {/* Card 1: TOTAL RECEIVED */}
            <div 
              onClick={() => setOverviewTableFilter(overviewTableFilter === 'received' ? 'all' : 'received')}
              style={{
                background: isDarkMode ? '#141517' : '#ffffff',
                border: overviewTableFilter === 'received'
                  ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                  : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                borderRadius: '16px',
                padding: isMobileScreen ? '0.75rem 0.95rem' : '1.25rem 1.35rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: isMobileScreen ? '84px' : '115px',
                height: '100%',
                boxSizing: 'border-box',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.02)'
              }}
              title="Click to view received payments in the table"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#71767b' : '#64748b' }}>
                  TOTAL COMPANY INFLOWS
                </div>
              </div>
              <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#ffffff' : '#0f172a', margin: isMobileScreen ? '0.25rem 0 0' : '0.45rem 0 0.2rem 0' }}>
                SAR {safeFormatAmount(totalReceivedAmount)}
              </div>
            </div>

            {/* Card 2: CREDIT DUE */}
            <div 
              onClick={() => setOverviewTableFilter(overviewTableFilter === 'credit_due' ? 'all' : 'credit_due')}
              style={{
                background: isDarkMode ? '#141517' : '#ffffff',
                border: overviewTableFilter === 'credit_due'
                  ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                  : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                borderRadius: '16px',
                padding: isMobileScreen ? '0.75rem 0.95rem' : '1.25rem 1.35rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: isMobileScreen ? '84px' : '115px',
                height: '100%',
                boxSizing: 'border-box',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.02)'
              }}
              title="Click to view customers with credit due"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#71767b' : '#64748b' }}>
                  CREDIT DUE
                </div>
              </div>
              <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#ffffff' : '#0f172a', margin: isMobileScreen ? '0.25rem 0 0' : '0.45rem 0 0.2rem 0' }}>
                SAR {safeFormatAmount(totalCustomerOutstanding)}
              </div>
            </div>

            {/* Card 3: EXPENSES */}
            <div 
              onClick={() => setOverviewTableFilter(overviewTableFilter === 'expenses' ? 'all' : 'expenses')}
              style={{
                background: isDarkMode ? '#141517' : '#ffffff',
                border: overviewTableFilter === 'expenses'
                  ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                  : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                borderRadius: '16px',
                padding: isMobileScreen ? '0.75rem 0.95rem' : '1.25rem 1.35rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: isMobileScreen ? '84px' : '115px',
                height: '100%',
                boxSizing: 'border-box',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.02)'
              }}
              title="Click to view recent expenses in the table"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#71767b' : '#64748b' }}>
                  TOTAL COMPANY EXPENSES
                </div>
              </div>
              <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#ffffff' : '#0f172a', margin: isMobileScreen ? '0.25rem 0 0' : '0.45rem 0 0.2rem 0' }}>
                SAR {safeFormatAmount(totalCompanyExpense)}
              </div>
            </div>

            {/* Card 5: CUSTOMERS */}
            <div 
              onClick={() => setOverviewTableFilter(overviewTableFilter === 'customers' ? 'all' : 'customers')}
              style={{
                background: isDarkMode ? '#141517' : '#ffffff',
                border: overviewTableFilter === 'customers'
                  ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                  : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                borderRadius: '16px',
                padding: isMobileScreen ? '0.75rem 0.95rem' : '1.25rem 1.35rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: isMobileScreen ? '84px' : '115px',
                height: '100%',
                boxSizing: 'border-box',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.02)'
              }}
              title="Click to view customer accounts in the table"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase', color: isDarkMode ? '#71767b' : '#64748b' }}>
                  CUSTOMERS
                </div>
              </div>
              <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', letterSpacing: '-0.02em', color: isDarkMode ? '#ffffff' : '#0f172a', margin: isMobileScreen ? '0.25rem 0 0' : '0.45rem 0 0.2rem 0' }}>
                {(customers || []).length}
              </div>
            </div>
          </MobileCardCarousel>

          {/* OVERVIEW TABLE SECTION */}
          <div 
            style={{
              marginBottom: '1.75rem',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box'
            }}
          >
            {/* Dynamic Table filtered by Metric Cards */}
            <div style={{
              background: isDarkMode ? '#141517' : '#ffffff',
              border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
              borderRadius: '16px',
              padding: isMobileScreen ? '1.1rem 1rem' : '1.35rem 1.5rem',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.05)',
              minWidth: 0,
              maxWidth: '100%',
              overflow: 'hidden',
              boxSizing: 'border-box'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                    {overviewTableFilter === 'all' && 'Latest transactions'}
                    {overviewTableFilter === 'received' && 'Received payments & inflows'}
                    {overviewTableFilter === 'credit_due' && 'Customers with credit due'}
                    {overviewTableFilter === 'expenses' && 'Recent expenses'}
                    {overviewTableFilter === 'customers' && 'Customer accounts & dues'}
                  </h3>
                  {overviewTableFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setOverviewTableFilter('all')}
                      style={{
                        background: isDarkMode ? '#1e2023' : '#f1f5f9',
                        border: isDarkMode ? '1px solid #2a2d31' : '1px solid #e2e8f0',
                        color: isDarkMode ? '#94a3b8' : '#64748b',
                        borderRadius: '999px',
                        padding: '2px 9px',
                        fontSize: '11px',
                        fontWeight: '600',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        transition: 'all 0.15s ease'
                      }}
                      title="Reset to all transactions"
                    >
                      <span>✕</span>
                      <span>Show all</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (overviewTableFilter === 'all') {
                      const bookToUse = selectedBook || books[0]
                      if (bookToUse) {
                        setSelectedBook(bookToUse)
                        fetchLedger(bookToUse.id)
                      }
                      setActiveTab('ledger')
                    } else if (overviewTableFilter === 'received' || overviewTableFilter === 'credit_due' || overviewTableFilter === 'customers') {
                      setActiveTab('customers')
                      setSearchParams(prev => {
                        const p = new URLSearchParams(prev)
                        p.set('tab', 'customers')
                        return p
                      })
                    } else if (overviewTableFilter === 'expenses') {
                      setActiveTab('expenses')
                    }
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: isDarkMode ? '#8b9096' : '#2563eb',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  {overviewTableFilter === 'all' && 'See all →'}
                  {overviewTableFilter === 'received' && 'View all payments →'}
                  {overviewTableFilter === 'credit_due' && 'Manage customers →'}
                  {overviewTableFilter === 'expenses' && 'View all expenses →'}
                  {overviewTableFilter === 'customers' && 'View all customers →'}
                </button>
              </div>

              <div className="figma-tx-table-container" style={{ width: '100%', maxWidth: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>
                {/* 1. ALL TRANSACTIONS TABLE */}
                {overviewTableFilter === 'all' && (
                  <table style={{ width: '100%', minWidth: isMobileScreen ? '480px' : '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDarkMode ? '1px solid #1e2023' : '1px solid #f1f5f9' }}>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DATE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DESCRIPTION</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CUSTOMER / PAYEE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TYPE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>AMOUNT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combinedRecentTransactions && combinedRecentTransactions.length > 0 ? (
                        combinedRecentTransactions.slice(0, 8).map(tx => {
                          const isInflow = tx.entry_type === 'in'
                          return (
                            <tr key={tx.id || Math.random()} style={{ borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9', borderLeft: isInflow ? '4px solid #16a34a' : '4px solid #dc2626', transition: 'background 0.15s ease' }}>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem' }}>
                                <div style={{ color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                  {formatDateFigma(tx.date)}
                                </div>
                                {resolveTimeOnly(tx.time, tx.created_at, tx.date) && (
                                  <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#60646c' : '#94a3b8', marginTop: '2px' }}>
                                    {resolveTimeOnly(tx.time, tx.created_at, tx.date)}
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                                {tx.remark || 'Transaction'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                {tx.party_name || 'General'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem' }}>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  padding: '2px 7px',
                                  borderRadius: '12px',
                                  fontSize: '0.68rem',
                                  fontWeight: '800',
                                  background: isInflow ? (isDarkMode ? 'rgba(22, 163, 74, 0.18)' : '#dcfce7') : (isDarkMode ? 'rgba(220, 38, 38, 0.18)' : '#fee2e2'),
                                  color: isInflow ? (isDarkMode ? '#4ade80' : '#15803d') : (isDarkMode ? '#f87171' : '#b91c1c'),
                                  border: `1px solid ${isInflow ? (isDarkMode ? 'rgba(74, 222, 128, 0.3)' : '#bbf7d0') : (isDarkMode ? 'rgba(248, 113, 113, 0.3)' : '#fecaca')}`
                                }}>
                                  {isInflow ? '+ Cash In' : '− Cash Out (Expense)'}
                                </span>
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '800', textAlign: 'right', color: isInflow ? (isDarkMode ? '#4ade80' : '#16a34a') : (isDarkMode ? '#f87171' : '#dc2626') }}>
                                {isInflow ? '+ ' : '− '}SAR {safeFormatAmount(tx.amount)}
                              </td>
                            </tr>
                          )
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                            No recent transactions recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}

                {/* 2. RECEIVED PAYMENTS TABLE */}
                {overviewTableFilter === 'received' && (
                  <table style={{ width: '100%', minWidth: isMobileScreen ? '480px' : '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDarkMode ? '1px solid #1e2023' : '1px solid #f1f5f9' }}>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DATE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CUSTOMER / SOURCE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>METHOD</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>REFERENCE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>AMOUNT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receivedPaymentsList && receivedPaymentsList.length > 0 ? (
                        receivedPaymentsList.slice(0, 10).map((item, idx) => (
                          <tr key={item.id || idx} style={{ borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9', transition: 'background 0.15s ease' }}>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem' }}>
                              <div style={{ color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                {formatDateFigma(item.payment_date || item.date || item.created_at)}
                              </div>
                              {resolveTimeOnly(item.time, item.created_at, item.payment_date || item.date) && (
                                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#60646c' : '#94a3b8', marginTop: '2px' }}>
                                  {resolveTimeOnly(item.time, item.created_at, item.payment_date || item.date)}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                              {item.customer_name || item.party_name || item.remark || 'Customer payment'}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                              {item.payment_method || item.payment_mode || 'Bank Transfer'}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                              {item.reference_number || item.reference || '—'}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '700', textAlign: 'right', color: '#10b981' }}>
                              + SAR {safeFormatAmount(item.amount)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                            No received payments found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}

                {/* 3. CREDIT DUE TABLE */}
                {overviewTableFilter === 'credit_due' && (
                  <table style={{ width: '100%', minWidth: isMobileScreen ? '480px' : '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDarkMode ? '1px solid #1e2023' : '1px solid #f1f5f9' }}>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CUSTOMER</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>PHONE / CONTACT</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TOTAL BILLED</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>PAID AMOUNT</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>DUE BALANCE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {creditDueCustomers && creditDueCustomers.length > 0 ? (
                        creditDueCustomers.slice(0, 6).map((c, idx) => {
                          const billed = parseFloat(c.total_billed) || 0
                          const paid = parseFloat(c.paid_amount) || 0
                          const due = Math.max(0, billed - paid)
                          return (
                            <tr 
                              key={c.id || idx} 
                              style={{ borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9' }}
                            >
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                                {c.name || 'Unknown customer'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                {c.phone || c.email || '—'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                SAR {safeFormatAmount(billed)}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                SAR {safeFormatAmount(paid)}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '700', textAlign: 'right', color: '#ef4444' }}>
                                SAR {safeFormatAmount(due)}
                              </td>
                            </tr>
                          )
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                            No customers with outstanding credit dues.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}

                {/* 4. RECENT EXPENSES TABLE */}
                {overviewTableFilter === 'expenses' && (
                  <table style={{ width: '100%', minWidth: isMobileScreen ? '480px' : '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDarkMode ? '1px solid #1e2023' : '1px solid #f1f5f9' }}>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DATE</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DESCRIPTION</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CATEGORY</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>PAYEE / VENDOR</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>AMOUNT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deduplicatedExpenses && deduplicatedExpenses.length > 0 ? (
                        deduplicatedExpenses.slice(0, 6).map((exp, idx) => (
                          <tr key={exp.id || idx} style={{ borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9', transition: 'background 0.15s ease' }}>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem' }}>
                              <div style={{ color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                {formatDateFigma(exp.date)}
                              </div>
                              {resolveTimeOnly(exp.time || exp.custom_fields?.time, exp.created_at, exp.date) && (
                                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#60646c' : '#94a3b8', marginTop: '2px' }}>
                                  {resolveTimeOnly(exp.time || exp.custom_fields?.time, exp.created_at, exp.date)}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                              {exp.description || exp.category || 'Expense'}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                background: isDarkMode ? '#1e2023' : '#f1f5f9',
                                color: isDarkMode ? '#cbd5e1' : '#475569'
                              }}>
                                {exp.category || 'General'}
                              </span>
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                              {exp.custom_fields?.payee || exp.payee || exp.party_name || '—'}
                            </td>
                            <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '700', textAlign: 'right', color: isDarkMode ? '#f87171' : '#dc2626' }}>
                              - SAR {safeFormatAmount(exp.amount)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                            No recent expenses recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}

                {/* 5. ALL CUSTOMERS TABLE */}
                {overviewTableFilter === 'customers' && (
                  <table style={{ width: '100%', minWidth: isMobileScreen ? '480px' : '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: isDarkMode ? '1px solid #1e2023' : '1px solid #f1f5f9' }}>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>CUSTOMER</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>PHONE / CONTACT</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TOTAL BILLED</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>PAID AMOUNT</th>
                        <th style={{ padding: '0.55rem 0.75rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#60646c' : '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>BALANCE DUE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers && customers.length > 0 ? (
                        customers.slice(0, 6).map((c, idx) => {
                          const billed = parseFloat(c.total_billed) || 0
                          const paid = parseFloat(c.paid_amount) || 0
                          const due = Math.max(0, billed - paid)
                          return (
                            <tr 
                              key={c.id || idx}
                              style={{ borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9' }}
                            >
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                                {c.name || 'Unknown customer'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                {c.phone || c.email || '—'}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                SAR {safeFormatAmount(billed)}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.825rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                                SAR {safeFormatAmount(paid)}
                              </td>
                              <td style={{ padding: '0.85rem 0.75rem', fontSize: '0.85rem', fontWeight: '700', textAlign: 'right', color: due > 0.01 ? '#ef4444' : '#10b981' }}>
                                {due > 0.01 ? `SAR ${safeFormatAmount(due)}` : 'Settled'}
                              </td>
                            </tr>
                          )
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                            No customers found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    )

    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: isDarkMode ? '#000000' : '#f4f6fb', width: '100%' }}>
        
        {/* HERO SECTION — PURE BLACK IN DARK MODE, BLUE GRADIENT IN LIGHT MODE */}
        <div style={{
          background: isDarkMode ? '#000000' : 'linear-gradient(180deg, #0B1B44 0%, #0F2E7A 55%, #162850 100%)',
          padding: '1.75rem 2rem 3.5rem 2rem',
          color: '#ffffff',
          borderBottom: isDarkMode ? '1px solid #1c1c1c' : 'none'
        }}>
          <div style={{ maxWidth: '1440px', margin: '0 auto' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1.25rem'
            }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '1.65rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em' }}>
                  Overview
                </h1>
              </div>
            </div>

            {/* GROUP 1: Bank Balance, Petty Cash Balance, Total Customer Balance (UPDATE 2.3) */}
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: isDarkMode ? '#a1a1aa' : 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.65rem' }}>
                Group 1 — Liquid Assets & Customer Receivables
              </div>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '1rem'
              }}>
                {/* Card 1: Bank Balance */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Landmark size={22} color={isDarkMode ? '#ffffff' : '#93C5FD'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Bank Balance
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalBankReserves)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Bank reserves
                    </div>
                  </div>
                </div>

                {/* Card 2: Petty Cash Balance */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Wallet size={22} color={isDarkMode ? '#ffffff' : '#fcd34d'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Petty Cash Balance
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalPettyCash)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Cash balance
                    </div>
                  </div>
                </div>

                {/* Card 3: Total Customer Balance */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Users size={22} color={isDarkMode ? '#ffffff' : '#a78bfa'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Total Customer Balance
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalCustomerOutstanding)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Customer receivables
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* GROUP 2: Total Vendor Balance, Staff Salary, Company Expense (UPDATE 2.3) */}
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: isDarkMode ? '#a1a1aa' : 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.65rem' }}>
                Group 2 — Payables, Salaries & Operating Expenses
              </div>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '1rem'
              }}>
                {/* Card 4: Total Vendor Balance */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Building2 size={22} color={isDarkMode ? '#ffffff' : '#f87171'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Total Vendor Balance
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalVendorBalance)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Vendor payables
                    </div>
                  </div>
                </div>

                {/* Card 5: Staff Salary */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Banknote size={22} color={isDarkMode ? '#ffffff' : '#38bdf8'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Staff Salary
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalStaffSalary)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Staff salaries
                    </div>
                  </div>
                </div>

                {/* Card 6: Company Expense */}
                <div style={{
                  background: isDarkMode ? '#0d0d0d' : 'rgba(255, 255, 255, 0.08)',
                  backdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  WebkitBackdropFilter: isDarkMode ? 'none' : 'blur(10px)',
                  border: isDarkMode ? '1px solid #222222' : '1px solid rgba(255, 255, 255, 0.16)',
                  borderRadius: '24px',
                  padding: '1.25rem 1.4rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(0, 0, 0, 0.12)'
                }}>
                  <div style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1a1a1a' : 'rgba(255, 255, 255, 0.12)',
                    border: isDarkMode ? '1px solid #2c2c2c' : '1px solid rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Receipt size={22} color={isDarkMode ? '#ffffff' : '#fb923c'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: isDarkMode ? '#a1a1aa' : '#94a3b8' }}>
                      Company Expense
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em', marginTop: '2px' }}>
                      {safeFormatAmount(totalCompanyExpense)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71717a' : '#cbd5e1', marginTop: '3px' }}>
                      Business expenses
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* OVERLAPPING LARGE ROUNDED WHITE SHEET */}
        <div style={{
          background: isDarkMode ? '#000000' : '#ffffff',
          borderRadius: '28px 28px 0 0',
          marginTop: '-1.75rem',
          position: 'relative',
          zIndex: 10,
          boxShadow: isDarkMode ? '0 -8px 24px rgba(0, 0, 0, 0.7)' : '0 -8px 24px rgba(15, 23, 42, 0.04)',
          padding: '2rem 2rem 4rem 2rem',
          borderTop: isDarkMode ? '1px solid #1f1f1f' : '1px solid rgba(255, 255, 255, 0.8)',
          flex: 1
        }}>
          <div style={{ maxWidth: '1440px', margin: '0 auto' }}>

            {/* SECTION 1: ALL BANK DETAILS */}
            <div style={{ marginBottom: '1.5rem' }}>
            {/* 3 Clean Stat KPI Cards: Deposits, Withdrawals, Net Cash Flow */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '0.75rem',
              marginBottom: '1rem'
            }}>
              {/* Card 1: Total Deposits */}
              <div style={{
                background: isDarkMode ? '#0d0d0d' : '#ffffff',
                borderRadius: '24px',
                padding: '1.35rem 1.45rem',
                border: isDarkMode ? '1px solid #222222' : '1px solid #e8ecf5',
                boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 10px 30px rgba(15, 23, 42, 0.05)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      background: isDarkMode ? '#1a1a1a' : '#ecfdf5',
                      color: isDarkMode ? '#ffffff' : '#10b981',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <ArrowUpRight size={20} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#a1a1aa' : '#64748b' }}>
                      Total Deposits
                    </span>
                  </div>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: isDarkMode ? '1px solid #262626' : '1px solid #e8ecf5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isDarkMode ? '#171717' : '#ffffff',
                    color: isDarkMode ? '#71717a' : '#94a3b8'
                  }}>
                    <ChevronRight size={15} />
                  </div>
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#10b981', letterSpacing: '-0.02em' }}>
                  +{safeFormatAmount(kpiSummary.total_bank_deposits || 0)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Card 3: Total Withdrawals */}
              <div style={{
                background: isDarkMode ? '#0d0d0d' : '#ffffff',
                borderRadius: '24px',
                padding: '1.35rem 1.45rem',
                border: isDarkMode ? '1px solid #222222' : '1px solid #e8ecf5',
                boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 10px 30px rgba(15, 23, 42, 0.05)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      background: isDarkMode ? '#1a1a1a' : '#fff7ed',
                      color: isDarkMode ? '#ffffff' : '#f59e0b',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <ArrowDownRight size={20} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#a1a1aa' : '#64748b' }}>
                      Total Withdrawals
                    </span>
                  </div>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: isDarkMode ? '1px solid #262626' : '1px solid #e8ecf5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isDarkMode ? '#171717' : '#ffffff',
                    color: isDarkMode ? '#71717a' : '#94a3b8'
                  }}>
                    <ChevronRight size={15} />
                  </div>
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#f59e0b', letterSpacing: '-0.02em' }}>
                  -{safeFormatAmount(kpiSummary.total_bank_withdrawals || 0)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#fcd34d' }}>SAR</span>
                </div>
              </div>

              {/* Card 4: Net Cash Flow */}
              <div style={{
                background: isDarkMode ? '#0d0d0d' : '#ffffff',
                borderRadius: '24px',
                padding: '1.35rem 1.45rem',
                border: isDarkMode ? '1px solid #222222' : '1px solid #e8ecf5',
                boxShadow: isDarkMode ? '0 4px 20px rgba(0, 0, 0, 0.5)' : '0 10px 30px rgba(15, 23, 42, 0.05)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      background: isDarkMode ? '#1a1a1a' : '#EAF0FF',
                      color: isDarkMode ? '#ffffff' : '#1366D9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <TrendingUp size={20} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#a1a1aa' : '#64748b' }}>
                      Net Cash Flow
                    </span>
                  </div>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: isDarkMode ? '1px solid #262626' : '1px solid #e8ecf5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isDarkMode ? '#171717' : '#ffffff',
                    color: isDarkMode ? '#71717a' : '#94a3b8'
                  }}>
                    <ChevronRight size={15} />
                  </div>
                </div>
                <div style={{
                  fontSize: '1.65rem',
                  fontWeight: '800',
                  letterSpacing: '-0.02em',
                  color: isDarkMode ? '#ffffff' : ((kpiSummary.net_bank_flow || 0) >= 0 ? '#10b981' : '#dc2626')
                }}>
                  {(kpiSummary.net_bank_flow || 0) >= 0 ? '+' : ''}
                  {safeFormatAmount(kpiSummary.net_bank_flow || 0)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: isDarkMode ? '#71717a' : '#94a3b8' }}>SAR</span>
                </div>
              </div>
            </div>

            {/* Bank Flow Transactions Table Section */}
            <div style={{ marginTop: '2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#0f172a' }}>
                    Bank Flow Transactions ({transactions.length})
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                    Direct ledger inflows and outflows across all institutional accounts
                  </p>
                </div>
              </div>

              <div id="bank-flow-ledger-section" style={{
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                overflow: 'hidden',
                background: '#ffffff',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                {/* Table Filters Strip */}
                <div style={{
                  padding: '0.85rem 1rem',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.65rem',
                  background: '#ffffff'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <CashbookSelect
                      value={bankFlowDuration}
                      onChange={(val) => setBankFlowDuration(val)}
                      options={DURATION_CHOICES}
                      labelPrefix="Filter: "
                      leadingIcon={<Filter size={13} />}
                      variant="desktop-toolbar"
                      ariaLabel="Filter Duration"
                      style={{ width: 'auto', minWidth: '155px' }}
                    />

                    <CashbookSelect
                      value={bankFlowBankId}
                      onChange={(val) => setBankFlowBankId(val)}
                      options={[
                        { id: 'all', label: 'All Bank Accounts' },
                        ...bankAccounts.map(b => ({ id: b.id, label: b.bank_name }))
                      ]}
                      leadingIcon={<Landmark size={13} />}
                      variant="desktop-toolbar"
                      ariaLabel="Filter Bank Account"
                      style={{ width: 'auto', minWidth: '185px' }}
                    />

                    <CashbookSelect
                      value={bankFlowType}
                      onChange={(val) => setBankFlowType(val)}
                      options={[
                        { id: 'all', label: 'All Flow Directions' },
                        { id: 'deposit', label: 'Bank Inflows (Deposits)' },
                        { id: 'withdrawal', label: 'Bank Outflows (Withdrawals)' }
                      ]}
                      leadingIcon={<TrendingUp size={13} />}
                      variant="desktop-toolbar"
                      ariaLabel="Filter Flow Direction"
                      style={{ width: 'auto', minWidth: '175px' }}
                    />
                  </div>

                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '0 0.75rem',
                    height: '38px',
                    minWidth: '240px'
                  }}>
                    <Search size={15} color="#94a3b8" />
                    <input
                      type="text"
                      value={bankFlowSearch}
                      onChange={(e) => setBankFlowSearch(e.target.value)}
                      className="cb-desktop-search-input"
                    />
                    {bankFlowSearch && (
                      <button
                        type="button"
                        onClick={() => setBankFlowSearch('')}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: '#94a3b8' }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.725rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                        <th style={{ padding: '0.7rem 1rem' }}>Date & Time</th>
                        <th style={{ padding: '0.7rem 0.85rem' }}>Flow Type</th>
                        <th style={{ padding: '0.7rem 0.85rem' }}>Bank Account</th>
                        <th style={{ padding: '0.7rem 0.85rem' }}>Cashbook Register</th>
                        <th style={{ padding: '0.7rem 0.85rem' }}>Party / Payee</th>
                        <th style={{ padding: '0.7rem 0.85rem' }}>Category & Remark</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Amount</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bankFlowLoading ? (
                        <tr>
                          <td colSpan={8} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                            <RefreshCw size={22} style={{ margin: '0 auto 0.5rem', animation: 'spin 1s linear infinite' }} />
                            <div>Loading bank flow transactions...</div>
                          </td>
                        </tr>
                      ) : transactions.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                            <Landmark size={36} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                            <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0f172a' }}>No Bank Transactions Found</div>
                            <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0.25rem 0 0.75rem' }}>
                              {bankFlowSearch || bankFlowBankId !== 'all' || bankFlowType !== 'all' || bankFlowDuration !== 'all'
                                ? 'No transactions match the selected filters.'
                                : 'Record your first bank transfer to begin tracking liquidity.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleOpenBankTransferModal()}
                              style={{
                                background: '#1366D9',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '0.4rem 0.85rem',
                                fontSize: '0.8rem',
                                fontWeight: '700',
                                cursor: 'pointer'
                              }}
                            >
                              + Record Bank Transfer
                            </button>
                          </td>
                        </tr>
                      ) : (
                        transactions.map(tx => {
                          const isInflow = tx.entry_type === 'in'
                          return (
                            <tr
                              key={tx.id}
                              style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s ease' }}
                              onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                                <div style={{ fontWeight: '600', color: '#0f172a' }}>{formatDateDisplay(tx.date)}</div>
                                {tx.time && <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{formatTimeDisplay(tx.time)}</div>}
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem', whiteSpace: 'nowrap' }}>
                                {isInflow ? (
                                  <span style={{
                                    background: '#ecfdf5',
                                    color: '#065f46',
                                    border: '1px solid #a7f3d0',
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    fontSize: '0.72rem',
                                    fontWeight: '700',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}>
                                    <ArrowDownRight size={12} color="#10b981" /> Bank Inflow (+)
                                  </span>
                                ) : (
                                  <span style={{
                                    background: '#fffbeb',
                                    color: '#92400e',
                                    border: '1px solid #fde68a',
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    fontSize: '0.72rem',
                                    fontWeight: '700',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}>
                                    <ArrowUpRight size={12} color="#f59e0b" /> Bank Outflow (-)
                                  </span>
                                )}
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem' }}>
                                <div style={{ fontWeight: '700', color: '#1e293b' }}>
                                  {tx.bank_account_name || 'Bank Account'}
                                </div>
                                {tx.bank_account_number && (
                                  <div style={{ fontFamily: 'monospace', fontSize: '0.7rem', color: '#64748b' }}>
                                    {tx.bank_account_number}
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem', whiteSpace: 'nowrap' }}>
                                <span style={{
                                  background: '#f1f5f9',
                                  color: '#475569',
                                  fontSize: '0.72rem',
                                  fontWeight: '600',
                                  padding: '2px 7px',
                                  borderRadius: '5px'
                                }}>
                                  {tx.cashbook_name || 'Cashbook'}
                                </span>
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem', color: '#334155' }}>
                                {tx.party_name || <span style={{ color: '#cbd5e1' }}>—</span>}
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem', maxWidth: '240px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                  <span style={{
                                    fontSize: '0.68rem',
                                    fontWeight: '600',
                                    background: '#f1f5f9',
                                    color: '#64748b',
                                    padding: '1px 5px',
                                    borderRadius: '3px'
                                  }}>
                                    {tx.category || 'General'}
                                  </span>
                                  {tx.reference_number && (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      color: '#1366D9',
                                      background: '#eff6ff',
                                      padding: '1px 5px',
                                      borderRadius: '3px',
                                      fontFamily: 'monospace'
                                    }}>
                                      #{tx.reference_number}
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.775rem', color: '#1e293b', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {tx.remark || '—'}
                                </div>
                              </td>
                              <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <div style={{
                                  fontWeight: '800',
                                  fontSize: '0.9rem',
                                  color: isInflow ? '#1366D9' : '#d97706'
                                }}>
                                  {isInflow ? '+' : '-'}{safeFormatAmount(tx.amount)} <span style={{ fontSize: '0.72rem', fontWeight: '600' }}>SAR</span>
                                </div>
                              </td>
                              <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEntryModal(tx.entry_type, tx)}
                                    title="Edit Entry"
                                    style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '3px', borderRadius: '4px' }}
                                  >
                                    <Edit size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(tx.id)}
                                    title="Delete Entry"
                                    style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '3px', borderRadius: '4px' }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

        {/* ===================================================================== */}
        {/* SECTION 2: ALL CUSTOMER DETAILS TOGETHER                              */}
        {/* ===================================================================== */}
        {dashboardSection === 'customers' && (
          <div style={{ marginBottom: '2.5rem' }}>
            {/* Section Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#0f172a' }}>
                  Customer Receivables & Directory
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Customer ledger balances, outstanding receivables, and collection receipts
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Link
                  to="/customers"
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    color: '#334155',
                    borderRadius: '8px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                  }}
                >
                  <Eye size={14} /> View Directory
                </Link>
              </div>
            </div>

            {/* Customer KPI Cards */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              marginBottom: '1.75rem'
            }}>
              {/* Total Collections Received */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#ecfdf5',
                      color: '#10b981',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Receipt size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Collections Received
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#10b981', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalCustomerPaid)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Outstanding Receivables */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#fef2f2',
                      color: '#ef4444',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <AlertCircle size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Pending Receivables
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: totalCustomerOutstanding > 0 ? '#ef4444' : '#10b981', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalCustomerOutstanding)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>

              {/* Total Billed Revenue */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#eff6ff',
                      color: '#1366D9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <CreditCard size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Total Billed Revenue
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalCustomerBilled)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>

              {/* Active Clients */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#f5f3ff',
                      color: '#8b5cf6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Users size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Active Clients
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {customers.length}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#94a3b8' }}>Accounts</span>
                </div>
              </div>
            </div>

            {/* Customers Table Card */}
            <div style={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              marginBottom: '1.75rem'
            }}>
              {/* Table Toolbar */}
              <div style={{
                padding: '0.85rem 1rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.65rem',
                background: '#ffffff'
              }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: '#0f172a' }}>
                    Customer Accounts & Balances ({filteredCustomers.length})
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                    Live customer billing balances and collection status
                  </p>
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '0 0.75rem',
                  height: '36px',
                  minWidth: '240px'
                }}>
                  <Search size={15} color="#94a3b8" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    style={{ border: 'none', outline: 'none', fontSize: '0.825rem', color: '#1e293b', width: '100%' }}
                  />
                  {customerSearch && (
                    <button
                      type="button"
                      onClick={() => setCustomerSearch('')}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: '#94a3b8' }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.725rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      <th style={{ padding: '0.7rem 1rem' }}>Customer / Entity</th>
                      <th style={{ padding: '0.7rem 0.85rem' }}>Contact Info</th>
                      <th style={{ padding: '0.7rem 0.85rem', textAlign: 'right' }}>Total Billed</th>
                      <th style={{ padding: '0.7rem 0.85rem', textAlign: 'right' }}>Total Collected</th>
                      <th style={{ padding: '0.7rem 0.85rem', textAlign: 'right' }}>Pending Balance</th>
                      <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customersLoading ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                          <RefreshCw size={22} style={{ margin: '0 auto 0.5rem', animation: 'spin 1s linear infinite' }} />
                          <div>Loading customer balances...</div>
                        </td>
                      </tr>
                    ) : filteredCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                          <Users size={36} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0f172a' }}>No Customers Found</div>
                          <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0.25rem 0 0' }}>
                            {customerSearch ? 'No clients match your search criteria.' : 'Add your first customer in the Customers module.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredCustomers.slice(0, 8).map(c => {
                        const billed = parseFloat(c.total_billed) || 0
                        const paid = parseFloat(c.paid_amount) || 0
                        const balance = Math.max(0, billed - paid)
                        const isSettled = balance <= 0
                        return (
                          <tr
                            key={c.id}
                            style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s ease' }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                          >
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <div style={{ fontWeight: '700', color: '#0f172a' }}>{c.name}</div>
                              {c.company_name && (
                                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{c.company_name}</div>
                              )}
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              <div style={{ fontSize: '0.78rem', color: '#1e293b' }}>{c.phone || '—'}</div>
                              {c.email && <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{c.email}</div>}
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: '600', color: '#1e293b' }}>
                              {safeFormatAmount(billed)} SAR
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: '700', color: '#1366D9' }}>
                              {safeFormatAmount(paid)} SAR
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: '800', color: isSettled ? '#1366D9' : '#dc2626' }}>
                              {safeFormatAmount(balance)} SAR
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                              <span style={{
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                padding: '2px 8px',
                                borderRadius: '10px',
                                background: isSettled ? '#EAF0FF' : '#fef2f2',
                                color: isSettled ? '#0F52B0' : '#b91c1c'
                              }}>
                                {isSettled ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <Check size={11} /> Settled
                                  </span>
                                ) : 'Pending'}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <span style={{
                                fontSize: '0.75rem',
                                fontWeight: '600',
                                color: '#64748b',
                                padding: '4px 10px',
                                background: '#f1f5f9',
                                borderRadius: '6px'
                              }}>
                                {c.name}
                              </span>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Customer Receipts Feed Card */}
            <div style={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
            }}>
              <div style={{
                padding: '0.85rem 1rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.65rem',
                background: '#ffffff'
              }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: '#0f172a' }}>
                    Recent Customer Collection Receipts
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                    Audited client payments received and reconciled
                  </p>
                </div>
                <Link to="/officebook?tab=customers" style={{ fontSize: '0.82rem', fontWeight: '700', color: '#1366D9', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '3px' }}>
                  View All Customer Payments →
                </Link>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.725rem', fontWeight: '700', textTransform: 'uppercase' }}>
                      <th style={{ padding: '0.65rem 1rem' }}>Receipt Date</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Customer / Payee</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Linked Job / Project</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Payment Method</th>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>Collected Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomerPayments.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                          No recent customer payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredCustomerPayments.slice(0, 6).map(p => (
                        <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.7rem 1rem', color: '#64748b' }}>{formatDateDisplay(p.payment_date || p.date)}</td>
                          <td style={{ padding: '0.7rem 0.85rem', fontWeight: '700', color: '#0f172a' }}>{p.customer_name || 'Customer'}</td>
                          <td style={{ padding: '0.7rem 0.85rem', color: '#475569' }}>{p.job_order_title || 'General Account'}</td>
                          <td style={{ padding: '0.7rem 0.85rem' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: '600', background: '#f1f5f9', color: '#475569', padding: '2px 7px', borderRadius: '4px' }}>
                              {p.payment_method || 'Cash / Bank'}
                            </span>
                          </td>
                          <td style={{ padding: '0.7rem 1rem', textAlign: 'right', fontWeight: '800', color: '#1366D9' }}>
                            +{safeFormatAmount(p.amount)} SAR
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 3: ALL PETTY CASH DETAILS TOGETHER                            */}
        {/* ===================================================================== */}
        {dashboardSection === 'petty_cash' && (
          <div style={{ marginBottom: '2.5rem' }}>
            {/* Section Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#0f172a' }}>
                  Petty Cash Accounts & Custodians
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Petty cash custodians, cash-in-hand accounts, and day-to-day operational expense logs
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => handleOpenPettyCashAccountModal()}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: '#334155',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                  }}
                >
                  <Plus size={14} color="#1366D9" /> Add Account
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEntryModal('in')}
                  style={{
                    background: '#10b981',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 1px 2px rgba(16, 185, 129, 0.2)'
                  }}
                >
                  <Plus size={14} /> Credit (Customer)
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEntryModal('out')}
                  style={{
                    background: '#ef4444',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 1px 2px rgba(239, 68, 68, 0.2)'
                  }}
                >
                  <Minus size={14} /> Debit (Expense)
                </button>
              </div>
            </div>

            {/* Petty Cash KPI Cards */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              marginBottom: '1.75rem'
            }}>
              {/* Total Petty Cash Reserves */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#fff7ed',
                      color: '#d97706',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Wallet size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Total Petty Cash Reserves
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalPettyCash)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>

              {/* Petty Cash Inflow */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#ecfdf5',
                      color: '#10b981',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <ArrowUpRight size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Cash Inflows (In)
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#10b981', letterSpacing: '-0.02em' }}>
                  +{safeFormatAmount(pettyCashInflow)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Petty Cash Outflow */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#fef2f2',
                      color: '#ef4444',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <ArrowDownRight size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Cash Outflows (Out)
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#ef4444', letterSpacing: '-0.02em' }}>
                  -{safeFormatAmount(pettyCashOutflow)}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#fca5a5' }}>SAR</span>
                </div>
              </div>

              {/* Active Custodians & Accounts */}
              <div style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '1.15rem 1.25rem',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '8px',
                      background: '#eef2ff',
                      color: '#6366f1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Wallet size={17} />
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: '600', color: '#64748b' }}>
                      Active Custodians & Accounts
                    </span>
                  </div>
                  <ChevronRight size={16} color="#cbd5e1" />
                </div>
                <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {pettyCashAccounts.length}{' '}
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#94a3b8' }}>Accounts</span>
                </div>
              </div>
            </div>

            {/* Petty Cash Accounts Grid Section */}
            <div style={{ marginBottom: '1.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#0f172a' }}>
                    Petty Cash Accounts ({pettyCashAccounts.length})
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                    Select any petty cash account to inspect and filter its transactions
                  </p>
                </div>
                <span
                  onClick={() => {
                    const el = document.getElementById('petty-cash-entries-table');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  style={{
                    color: '#1366D9',
                    fontSize: '0.825rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  View All <ArrowRight size={14} />
                </span>
              </div>

              {pettyCashAccounts.length === 0 ? (
                <div style={{
                  padding: '1.5rem 1rem',
                  textAlign: 'center',
                  background: '#ffffff',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0'
                }}>
                  <Wallet size={32} color="#94a3b8" style={{ margin: '0 auto 0.4rem' }} />
                  <div style={{ fontWeight: '700', color: '#1e293b', fontSize: '0.9rem' }}>No Petty Cash Accounts Yet</div>
                  <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.25rem 0 1rem' }}>
                    Create your first petty cash custodian account to start tracking cash allocations.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleOpenPettyCashAccountModal()}
                    style={{
                      background: '#1366D9',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.5rem 1rem',
                      fontSize: '0.825rem',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    + Add Petty Cash Account
                  </button>
                </div>
              ) : (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                  gap: '1rem'
                }}>
                  {pettyCashAccounts.map(a => {
                    const isSelected = String(pettyCashAccountFilter) === String(a.id)
                    return (
                      <div
                        key={a.id}
                        onClick={() => setPettyCashAccountFilter(prev => String(prev) === String(a.id) ? 'All' : String(a.id))}
                        style={{
                          background: isSelected ? '#fffbeb' : '#ffffff',
                          borderRadius: '14px',
                          padding: '1.25rem',
                          border: isSelected ? '2px solid #d97706' : '1px solid #e2e8f0',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          position: 'relative'
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.borderColor = '#cbd5e1'
                            e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.05)'
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.borderColor = '#e2e8f0'
                            e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.02)'
                          }
                        }}
                      >
                        <div>
                          {/* Top Row: Icon + Name / Custodian + Status + Edit/Delete */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <div style={{
                                width: '38px',
                                height: '38px',
                                borderRadius: '10px',
                                background: '#fff7ed',
                                color: '#d97706',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}>
                                <Wallet size={19} />
                              </div>
                              <div>
                                <div style={{ fontWeight: '800', fontSize: '0.95rem', color: '#0f172a' }}>
                                  {a.name}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '1px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <User size={12} color="#94a3b8" />
                                  <span>{a.holder_name || 'Custodian'}</span>
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleOpenPettyCashAccountModal(a); }}
                                title="Edit Account"
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#94a3b8',
                                  cursor: 'pointer',
                                  padding: '3px',
                                  borderRadius: '4px',
                                  display: 'inline-flex',
                                  alignItems: 'center'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.color = '#1366D9'}
                                onMouseLeave={(e) => e.currentTarget.style.color = '#94a3b8'}
                              >
                                <Edit size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleDeletePettyCashAccount(a.id, a.name); }}
                                title="Delete Account"
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#94a3b8',
                                  cursor: 'pointer',
                                  padding: '3px',
                                  borderRadius: '4px',
                                  display: 'inline-flex',
                                  alignItems: 'center'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.color = '#ef4444'}
                                onMouseLeave={(e) => e.currentTarget.style.color = '#94a3b8'}
                              >
                                <Trash2 size={13} />
                              </button>
                              <span style={{
                                fontSize: '0.72rem',
                                fontWeight: '700',
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: isSelected ? '#d97706' : (a.status === 'Active' ? '#ecfdf5' : '#fee2e2'),
                                color: isSelected ? '#ffffff' : (a.status === 'Active' ? '#10b981' : '#991b1b'),
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}>
                                {a.status === 'Active' && !isSelected && <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#10b981' }}></span>}
                                {isSelected ? 'FILTERED' : a.status || 'Active'}
                              </span>
                            </div>
                          </div>

                          {a.notes && (
                            <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '0.75rem', lineHeight: '1.3' }}>
                              {a.notes}
                            </div>
                          )}
                        </div>

                        {/* Bottom Row: Balance & Filter hint */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'flex-end',
                          justifyContent: 'space-between',
                          paddingTop: '0.75rem',
                          borderTop: '1px solid #f1f5f9',
                          marginTop: '0.5rem'
                        }}>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: '2px' }}>
                              Available Balance
                            </div>
                            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: '#0f172a' }}>
                              {safeFormatAmount(a.balance)}{' '}
                              <span style={{ fontSize: '0.78rem', fontWeight: '600', color: '#94a3b8' }}>SAR</span>
                            </div>
                          </div>

                          <div style={{
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            color: isSelected ? '#d97706' : '#1366D9',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}>
                            {isSelected ? (
                              <>Selected <Check size={13} /></>
                            ) : (
                              <>Filter Log <ChevronRight size={13} /></>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Operational Petty Cash Transactions Table Card */}
            <div id="petty-cash-entries-table" style={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
            }}>
              {/* Petty Cash Filters Strip */}
              <div style={{
                padding: '0.85rem 1rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.65rem',
                background: '#ffffff'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#0f172a' }}>
                    Operational Cash Entries:
                  </span>
                  <select
                    value={pettyCashAccountFilter}
                    onChange={(e) => setPettyCashAccountFilter(e.target.value)}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0 0.85rem',
                      height: '36px',
                      fontSize: '0.825rem',
                      fontWeight: '600',
                      color: '#334155',
                      cursor: 'pointer',
                      outline: 'none'
                    }}
                  >
                    <option value="All">All Petty Cash Accounts</option>
                    {pettyCashAccounts.map(a => (
                      <option key={a.id} value={a.id}>{a.name} ({safeFormatAmount(a.balance)} SAR)</option>
                    ))}
                  </select>
                  <select
                    value={pettyCashCategory}
                    onChange={(e) => setPettyCashCategory(e.target.value)}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0 0.85rem',
                      height: '36px',
                      fontSize: '0.825rem',
                      fontWeight: '600',
                      color: '#334155',
                      cursor: 'pointer',
                      outline: 'none'
                    }}
                  >
                    {filterCategories.map(c => (
                      <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>
                    ))}
                  </select>
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '0 0.75rem',
                  height: '36px',
                  minWidth: '240px'
                }}>
                  <Search size={15} color="#94a3b8" />
                  <input
                    type="text"
                    value={pettyCashSearch}
                    onChange={(e) => setPettyCashSearch(e.target.value)}
                    style={{ border: 'none', outline: 'none', fontSize: '0.825rem', color: '#1e293b', width: '100%' }}
                  />
                  {pettyCashSearch && (
                    <button
                      type="button"
                      onClick={() => setPettyCashSearch('')}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: '#94a3b8' }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.725rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      <th style={{ padding: '0.7rem 1rem' }}>Date & Time</th>
                      <th style={{ padding: '0.7rem 0.85rem' }}>Cashbook Register</th>
                      <th style={{ padding: '0.7rem 0.85rem' }}>Remark & Payee</th>
                      <th style={{ padding: '0.7rem 0.85rem' }}>Category</th>
                      <th style={{ padding: '0.7rem 0.85rem' }}>Payment Mode</th>
                      {customColumns.map(col => (
                        <th key={col.id} style={{ padding: '0.7rem 0.85rem', whiteSpace: 'nowrap' }}>
                          {col.label}
                        </th>
                      ))}
                      <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Cash In (+)</th>
                      <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Cash Out (-)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allEntriesLoading ? (
                      <tr>
                        <td colSpan={7 + customColumns.length} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                          <RefreshCw size={22} style={{ margin: '0 auto 0.5rem', animation: 'spin 1s linear infinite' }} />
                          <div>Loading petty cash entries...</div>
                        </td>
                      </tr>
                    ) : pettyCashEntries.length === 0 ? (
                      <tr>
                        <td colSpan={7 + customColumns.length} style={{ padding: '3rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                          <Wallet size={36} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0f172a' }}>No Petty Cash Entries Found</div>
                          <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0.25rem 0 0' }}>
                            {pettyCashSearch || pettyCashCategory !== 'All'
                              ? 'No operational cash entries match the active filters.'
                              : 'Record cash inflows and outflows using the buttons above.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      pettyCashEntries.slice(0, 10).map(entry => {
                        const isIn = entry.entry_type === 'in'
                        return (
                          <tr
                            key={entry.id}
                            style={{ borderBottom: '1px solid #f1f5f9', borderLeft: isIn ? '4px solid #16a34a' : '4px solid #dc2626', transition: 'background 0.15s ease' }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                          >
                            <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                              <div style={{ fontWeight: '600', color: '#0f172a' }}>{formatDateDisplay(entry.date)}</div>
                              {entry.time && <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{formatTimeDisplay(entry.time)}</div>}
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              <span style={{
                                background: '#fef3c7',
                                color: '#92400e',
                                fontSize: '0.72rem',
                                fontWeight: '700',
                                padding: '2px 7px',
                                borderRadius: '5px'
                              }}>
                                {entry.cashbook_name || 'Cashbook'}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              <div style={{ fontWeight: '600', color: '#1e293b' }}>{entry.remark || '—'}</div>
                              <EntryPartyBadge entry={entry} isDark={isDarkMode} />
                              {entry.entry_type === 'in' && entry.approval_status && entry.approval_status !== 'approved' && (
                                <span style={{
                                  display: 'inline-block', marginTop: '3px',
                                  fontSize: '0.65rem', fontWeight: '700', padding: '2px 6px', borderRadius: '4px',
                                  background: entry.approval_status === 'pending' ? '#fef9c3' : '#fee2e2',
                                  color: entry.approval_status === 'pending' ? '#a16207' : '#dc2626',
                                  border: `1px solid ${entry.approval_status === 'pending' ? '#fde68a' : '#fca5a5'}`
                                }}>
                                  {entry.approval_status === 'pending' ? (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <Clock size={11} strokeWidth={2.5} /> Pending Approval
                                    </span>
                                  ) : (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <X size={11} strokeWidth={2.5} /> Rejected
                                    </span>
                                  )}
                                </span>
                              )}
                              {entry.entry_type === 'in' && entry.approval_status === 'approved' && (
                                <span style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px',
                                  fontSize: '0.65rem', fontWeight: '700', padding: '2px 6px', borderRadius: '4px',
                                  background: '#EAF0FF', color: '#1366D9', border: '1px solid #E5EAF3'
                                }}>
                                  <Check size={11} strokeWidth={2.5} /> Approved
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              <span style={{
                                fontSize: '0.7rem',
                                fontWeight: '600',
                                background: '#f1f5f9',
                                color: '#475569',
                                padding: '2px 6px',
                                borderRadius: '4px'
                              }}>
                                {entry.category || 'General'}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              {entry.payment_mode === 'Petty Cash' ? (
                                <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-start' }}>
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    background: '#fef3c7',
                                    color: '#92400e',
                                    border: '1px solid #fde68a',
                                    padding: '2px 7px',
                                    borderRadius: '6px',
                                    fontSize: '0.72rem',
                                    fontWeight: '700'
                                  }}>
                                    <Wallet size={11} color="#92400e" />
                                    <span>Petty Cash (By Hand)</span>
                                  </span>
                                  {(entry.petty_cash_account_name || entry.cashbook_name) && (
                                    <span style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: '600' }}>
                                      {entry.petty_cash_account_name || entry.cashbook_name}
                                    </span>
                                  )}
                                </div>
                              ) : entry.payment_mode === 'Bank Transfer' ? (
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: '#eff6ff',
                                  color: '#0F52B0',
                                  border: '1px solid #E5EAF3',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontSize: '0.72rem',
                                  fontWeight: '700'
                                }}>
                                  <Landmark size={11} color="#0F52B0" />
                                  <span>Bank Transfer</span>
                                </span>
                              ) : (
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: '#f1f5f9',
                                  color: '#475569',
                                  border: '1px solid #e2e8f0',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontSize: '0.72rem',
                                  fontWeight: '700'
                                }}>
                                  <Banknote size={11} color="#475569" />
                                  <span>Cash (General)</span>
                                </span>
                              )}
                            </td>
                            {customColumns.map(col => (
                              <td key={col.id} style={{ padding: '0.75rem 0.85rem', whiteSpace: 'nowrap' }}>
                                <span style={{ fontSize: '0.8rem', color: '#334155' }}>
                                  {entry.custom_fields?.[col.name] !== undefined && entry.custom_fields?.[col.name] !== ''
                                    ? String(entry.custom_fields[col.name])
                                    : '—'}
                                </span>
                              </td>
                            ))}
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: '800', color: '#16a34a', whiteSpace: 'nowrap' }}>
                              {isIn ? `+${safeFormatAmount(entry.amount)} SAR` : '—'}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: '800', color: '#dc2626', whiteSpace: 'nowrap' }}>
                              {!isIn ? `-${safeFormatAmount(entry.amount)} SAR` : '—'}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

          </div>
        </div>
      </div>
  )
}

  // Render Mobile Bank Flow Dashboard (Organized into Simple & Clean Views)
  const renderMobileBankFlow = () => {
    const kpiSummary = bankFlowData || {}
    const bankAccounts = kpiSummary.banks_summary || []
    const transactions = kpiSummary.transactions || []

    const totalBankReserves = parseFloat(kpiSummary.total_bank_reserves) || 0
    const totalCash = parseFloat(totalCashOnHand) || 0
    const totalCompanyLiquidity = totalBankReserves + totalCash

    // Selected bank object if filtering
    const selectedBank = bankAccounts.find(b => String(b.id) === String(bankFlowBankId))

    // Filter transactions by selected bank and search query
    const displayedTransactions = transactions.filter(tx => {
      if (bankFlowBankId !== 'all' && String(tx.bank_account_id) !== String(bankFlowBankId)) {
        return false
      }
      if (mobileBankTxSearch.trim()) {
        const q = mobileBankTxSearch.toLowerCase()
        const matchRemark = tx.remark && tx.remark.toLowerCase().includes(q)
        const matchCategory = tx.category && tx.category.toLowerCase().includes(q)
        const matchBank = tx.bank_account_name && tx.bank_account_name.toLowerCase().includes(q)
        const matchBook = tx.cashbook_name && tx.cashbook_name.toLowerCase().includes(q)
        const matchAmount = String(tx.amount).includes(q)
        return matchRemark || matchCategory || matchBank || matchBook || matchAmount
      }
      return true
    })

    return (
      <div style={{ padding: '0 0 6.5rem 0', background: 'transparent', width: '100%' }}>
        
        {/* Quick Actions Bar – Straddles Hero & White Sheet boundary with stacked depth */}
        <div className="cb-mobile-actions-straddle">
          <div className="cb-mobile-actions-main">
            <button
              type="button"
              onClick={() => handleOpenBankTransferModal()}
              className="cb-action-tile-btn"
            >
              <div className="cb-action-tile-circle">
                <ArrowLeftRight size={20} strokeWidth={2.2} />
              </div>
              <span className="cb-action-tile-label">Transfer</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenBankModal()}
              className="cb-action-tile-btn"
            >
              <div className="cb-action-tile-circle">
                <Landmark size={22} strokeWidth={1.75} />
              </div>
              <span className="cb-action-tile-label">+ Bank</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenBookModal()}
              className="cb-action-tile-btn"
            >
              <div className="cb-action-tile-circle">
                <Wallet size={22} strokeWidth={1.75} />
              </div>
              <span className="cb-action-tile-label">+ Register</span>
            </button>

            <button
              type="button"
              onClick={handleExportBankFlowCSV}
              className="cb-action-tile-btn"
            >
              <div className="cb-action-tile-circle">
                <Download size={22} strokeWidth={1.75} />
              </div>
              <span className="cb-action-tile-label">Export</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation pills: Overview | Banks | Petty Cash | Customers */}
        <div className="cb-mobile-subtab-row" style={{ marginTop: '0.85rem' }}>
          {[
            { id: 'overview', label: 'Overview', icon: Squares2X2, count: null },
            { id: 'banks', label: 'Banks', icon: Landmark, count: bankAccounts.length },
            { id: 'petty_cash', label: 'Petty Cash', icon: Wallet, count: pettyCashAccounts.length },
            { id: 'customers', label: 'Customers', icon: Users, count: customers.length },
          ].map(tab => {
            const isActive = mobileDashboardSection === tab.id
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileDashboardSection(tab.id)}
                className={"cb-mobile-subtab-chip" + (isActive ? " active" : "")}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: '700',
                    background: isActive ? 'rgba(255,255,255,0.25)' : (isDarkMode ? '#1e2024' : '#f1f5f9'),
                    color: isActive ? (isDarkMode ? '#0f172a' : '#ffffff') : (isDarkMode ? '#cbd5e1' : '#475569'),
                    padding: '1px 6px',
                    borderRadius: '999px',
                    marginLeft: '1px'
                  }}>{tab.count}</span>
                )}
              </button>
            )
          })}
        </div>

        {/* Date Filter Bar – 52px fully rounded white pill with custom dropdown */}
        <div className="cb-filter-pill-container">
          <CashbookSelect
            value={bankFlowDuration}
            onChange={(val) => setBankFlowDuration(val)}
            options={DURATION_CHOICES}
            labelPrefix="Filter: "
            leadingIcon={<Filter size={15} />}
            ariaLabel="Filter Mobile Cashbook Date"
            variant="filter-pill"
          />
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* SUB-VIEW 1: EXECUTIVE OVERVIEW                             */}
        {/* ═══════════════════════════════════════════════════════════ */}
        {mobileDashboardSection === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', padding: '16px 20px' }}>
            
            {/* Bank Accounts Section — Header directly on white sheet */}
            <div>
              <div className="cb-section-header">
                <div className="cb-section-title-wrap">
                  <div className="cb-section-icon-tile">
                    <Landmark size={16} />
                  </div>
                  <h3 className="cb-section-title">
                    Bank Accounts ({bankAccounts.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDashboardSection('banks')}
                  className="cb-section-link-pill"
                >
                  Manage Banks →
                </button>
              </div>

              {bankAccounts.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1.25rem', color: '#64708A', fontSize: '0.85rem' }}>
                  No bank accounts configured yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {bankAccounts.slice(0, 3).map(b => (
                    <div
                      key={b.id}
                      onClick={() => {
                        setBankFlowBankId(String(b.id))
                        setMobileDashboardSection('banks')
                      }}
                      className="cb-standalone-card"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                        <div className="cb-card-icon-tile-44">
                          <Landmark size={20} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0F1B3D', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {b.bank_name}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#64708A', fontFamily: 'monospace', marginTop: '2px' }}>
                            {b.account_number ? `...${b.account_number.slice(-6)}` : 'Account'}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '12px' }}>
                        <div style={{ fontWeight: '800', fontSize: '1.05rem', color: '#0F1B3D' }}>
                          {safeFormatAmount(b.balance)} <span style={{ fontSize: '0.75rem', color: '#64708A', fontWeight: '600' }}>SAR</span>
                        </div>
                        <span className="cb-view-feed-pill">View Feed →</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Petty Cash Accounts Section — Header directly on white sheet */}
            <div>
              <div className="cb-section-header">
                <div className="cb-section-title-wrap">
                  <div className="cb-section-icon-tile" style={{ background: '#FEF3C7', color: '#D97706' }}>
                    <Wallet size={16} />
                  </div>
                  <h3 className="cb-section-title">
                    Petty Cash Accounts ({pettyCashAccounts.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDashboardSection('petty_cash')}
                  className="cb-section-link-pill"
                  style={{ background: '#FEF3C7', color: '#D97706' }}
                >
                  View All ({pettyCashAccounts.length}) →
                </button>
              </div>

              {pettyCashAccounts.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1.25rem', color: '#64708A', fontSize: '0.85rem' }}>
                  No petty cash accounts configured yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {pettyCashAccounts.slice(0, 3).map(a => (
                    <div
                      key={a.id}
                      onClick={() => {
                        setPettyCashAccountFilter(String(a.id))
                        setMobileDashboardSection('petty_cash')
                      }}
                      className="cb-standalone-card"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                        <div className="cb-card-icon-tile-44" style={{ background: '#FEF3C7', color: '#D97706' }}>
                          <Wallet size={20} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0F1B3D', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {a.name}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#64708A', marginTop: '2px' }}>
                            Custodian: {a.holder_name || 'Staff'}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '12px' }}>
                        <div style={{ fontWeight: '800', fontSize: '1.05rem', color: '#0F1B3D' }}>
                          {safeFormatAmount(a.balance)} <span style={{ fontSize: '0.75rem', color: '#64708A', fontWeight: '600' }}>SAR</span>
                        </div>
                        <span className="cb-view-feed-pill" style={{ borderColor: '#D97706', color: '#D97706' }}>View Feed →</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Customer Receivables Section — Header directly on white sheet */}
            <div>
              <div className="cb-section-header">
                <div className="cb-section-title-wrap">
                  <div className="cb-section-icon-tile" style={{ background: '#ECFDF5', color: '#059669' }}>
                    <Users size={16} />
                  </div>
                  <h3 className="cb-section-title">
                    Customer Receivables
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDashboardSection('customers')}
                  className="cb-section-link-pill"
                  style={{ background: '#ECFDF5', color: '#059669' }}
                >
                  Directory ({customers.length}) →
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ background: '#ffffff', border: '1px solid #E8ECF5', borderRadius: '24px', padding: '16px', textAlign: 'center', boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#059669', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total Collected</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#047857', marginTop: '6px' }}>
                    {safeFormatAmount(totalCustomerPaid)} <span style={{ fontSize: '0.75rem', color: '#64708A' }}>SAR</span>
                  </div>
                </div>
                <div style={{ background: '#ffffff', border: '1px solid #E8ECF5', borderRadius: '24px', padding: '16px', textAlign: 'center', boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#e11d48', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Outstanding</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#e11d48', marginTop: '6px' }}>
                    {safeFormatAmount(totalCustomerOutstanding)} <span style={{ fontSize: '0.75rem', color: '#64708A' }}>SAR</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Bank Transactions Section */}
            <div>
              <div className="cb-section-header">
                <span className="cb-section-title" style={{ fontSize: '18px' }}>
                  Recent Bank Transactions
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDashboardSection('banks')}
                  className="cb-section-link-pill"
                >
                  View Feed →
                </button>
              </div>

              {transactions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1.25rem', color: '#64708A', fontSize: '0.85rem' }}>
                  No recent transactions recorded.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {transactions.slice(0, 4).map(tx => {
                    const isInflow = tx.entry_type === 'in'
                    return (
                      <div
                        key={tx.id}
                        className="cb-standalone-card"
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                          <div style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '50%',
                            background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                            color: isDarkMode ? '#ffffff' : '#0f172a',
                            border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            {isInflow ? <ArrowDownRight size={18} /> : <ArrowUpRight size={18} />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: '700', fontSize: '0.9rem', color: isDarkMode ? '#ffffff' : '#0F1B3D', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {tx.remark || tx.category || 'Bank Entry'}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#8b9096' : '#64708A', marginTop: '2px' }}>
                              {tx.bank_account_name} • {formatDateDisplay(tx.date)}
                            </div>
                          </div>
                        </div>
                        <div style={{
                          fontWeight: '800',
                          fontSize: '1rem',
                          color: isDarkMode ? '#ffffff' : '#0f172a',
                          textAlign: 'right',
                          flexShrink: 0,
                          marginLeft: '12px'
                        }}>
                          {isInflow ? '+' : '-'}{safeFormatAmount(tx.amount)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

          </div>
        )}

        {/* ========================================================= */}
        {/* SUB-VIEW 2: DEDICATED BANKS MANAGEMENT                   */}
        {/* ========================================================= */}
        {mobileDashboardSection === 'banks' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', padding: '0.85rem 1rem' }}>
            
            {/* 3 Clean Stat KPI Cards: Deposits, Withdrawals, Net Flow */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '0.5rem'
            }}>
              {/* Card 1: Total Deposits */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#ecfdf5',
                    color: '#10b981',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <ArrowDownRight size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Total Deposits
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#10b981', letterSpacing: '-0.02em' }}>
                  +{safeFormatAmount(kpiSummary.total_bank_deposits || 0)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Card 3: Total Withdrawals */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#fff1f2',
                    color: '#f43f5e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <ArrowUpRight size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Withdrawals
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#f43f5e', letterSpacing: '-0.02em' }}>
                  -{safeFormatAmount(kpiSummary.total_bank_withdrawals || 0)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#fda4af' }}>SAR</span>
                </div>
              </div>

              {/* Card 3: Net Flow */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)',
                gridColumn: 'span 2'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#e0e7ff',
                    color: '#4f46e5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Receipt size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Net Flow
                  </span>
                </div>
                <div style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  letterSpacing: '-0.02em',
                  color: (kpiSummary.net_bank_flow || 0) >= 0 ? '#10b981' : '#f43f5e'
                }}>
                  {(kpiSummary.net_bank_flow || 0) >= 0 ? '+' : ''}{safeFormatAmount(kpiSummary.net_bank_flow || 0)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>
            </div>

            {/* Actions Bar (Pill Buttons) */}
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => handleOpenBankTransferModal()}
                style={{
                  width: '100%',
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0f172a' : '#ffffff',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '0.6rem 0.8rem',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxShadow: isDarkMode ? 'none' : '0 4px 12px rgba(15, 23, 42, 0.25)'
                }}
              >
                <ArrowLeftRight size={15} /> Transfer Funds
              </button>
            </div>

            {/* Bank Accounts Vertical List */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.55rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Institutional Accounts ({bankAccounts.length})
                </span>
                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                  Tap card to filter transactions
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {bankAccounts.map(b => {
                  const isSelected = String(bankFlowBankId) === String(b.id)
                  return (
                    <div
                      key={b.id}
                      onClick={() => setBankFlowBankId(prev => String(prev) === String(b.id) ? 'all' : String(b.id))}
                      style={{
                        background: isSelected ? (isDarkMode ? '#1e2024' : '#f8fafc') : (isDarkMode ? '#131518' : '#ffffff'),
                        border: isSelected ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a') : (isDarkMode ? '1px solid #232528' : '1px solid #e8ecf5'),
                        borderRadius: '20px',
                        padding: '0.95rem 1rem',
                        cursor: 'pointer',
                        transition: 'all 0.16s ease',
                        boxShadow: isSelected ? '0 4px 14px rgba(15, 23, 42, 0.15)' : '0 2px 8px rgba(15, 23, 42, 0.03)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <div style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '50%',
                            background: isSelected ? (isDarkMode ? '#ffffff' : '#0f172a') : (isDarkMode ? '#1c1e22' : '#f1f5f9'),
                            color: isSelected ? (isDarkMode ? '#0f172a' : '#ffffff') : (isDarkMode ? '#ffffff' : '#0f172a'),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            <Landmark size={18} />
                          </div>
                          <div>
                            <div style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0f172a' }}>{b.bank_name}</div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace', marginTop: '1px' }}>
                              {b.account_number ? `Account: •••• ${b.account_number.slice(-4)}` : 'Main Account'}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleOpenBankModal(b); }}
                            title="Edit Bank"
                            style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              color: '#475569',
                              cursor: 'pointer',
                              width: '30px',
                              height: '30px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Edit size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDeleteBank(b.id, b.bank_name); }}
                            title="Delete Bank"
                            style={{
                              background: '#fff1f2',
                              border: '1px solid #fecdd3',
                              color: '#ef4444',
                              cursor: 'pointer',
                              width: '30px',
                              height: '30px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: '0.75rem', paddingTop: '0.6rem', borderTop: '1px solid #f1f5f9' }}>
                        <div>
                          <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Current Balance</span>
                          <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#0f172a' }}>
                            {safeFormatAmount(b.balance)} <span style={{ fontSize: '0.72rem', color: '#64748b' }}>SAR</span>
                          </div>
                        </div>

                        {isSelected ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: '#1366D9',
                            color: '#ffffff',
                            padding: '3px 10px',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: '700'
                          }}>
                            <Check size={11} /> Filtering
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: '#1366D9', fontWeight: '700' }}>
                            Filter Feed →
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Transactions Section Header + Filter Badge */}
            <div style={{ marginTop: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.55rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: '800', color: '#0f172a' }}>
                    Bank Transactions
                  </span>
                  <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: '600' }}>
                    ({displayedTransactions.length})
                  </span>
                </div>


              </div>

              {/* Transaction Search Input */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.48rem 0.85rem',
                marginBottom: '0.65rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <Search size={15} color="#94a3b8" />
                <input
                  type="text"
                  value={mobileBankTxSearch}
                  onChange={(e) => setMobileBankTxSearch(e.target.value)}
                  style={{
                    border: 'none',
                    outline: 'none',
                    width: '100%',
                    fontSize: '0.8rem',
                    background: 'transparent',
                    color: '#1e293b'
                  }}
                />
                {mobileBankTxSearch && (
                  <button
                    type="button"
                    onClick={() => setMobileBankTxSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Transactions List */}
              {displayedTransactions.length === 0 ? (
                <div style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  padding: '2.2rem 1rem',
                  textAlign: 'center',
                  border: '1px solid #e8ecf5',
                  color: '#94a3b8'
                }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: '700', color: '#64748b' }}>No transactions found</div>
                  <div style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                    {mobileBankTxSearch ? 'Try a different search query' : 'No transactions recorded for this account'}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  {displayedTransactions.slice(0, 15).map(tx => {
                    const isInflow = tx.entry_type === 'in'
                    return (
                      <div
                        key={tx.id}
                        style={{
                          background: '#ffffff',
                          borderRadius: '16px',
                          padding: '0.8rem',
                          border: '1px solid #e8ecf5',
                          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.02)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '700',
                            padding: '3px 8px',
                            borderRadius: '999px',
                            background: isInflow ? '#ecfdf5' : '#fffbeb',
                            color: isInflow ? '#065f46' : '#92400e',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                            {isInflow ? <ArrowDownRight size={11} /> : <ArrowUpRight size={11} />}
                            {isInflow ? 'Deposit / Inflow' : 'Withdrawal / Outflow'}
                          </span>
                          <span style={{ fontWeight: '800', fontSize: '0.92rem', color: isInflow ? '#1366D9' : '#d97706' }}>
                            {isInflow ? '+' : '-'}{safeFormatAmount(tx.amount)} SAR
                          </span>
                        </div>
                        <div style={{ fontWeight: '700', fontSize: '0.85rem', color: '#0f172a', marginTop: '6px' }}>
                          {tx.remark || tx.category || 'Bank Transaction'}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>
                          {tx.bank_account_name}
                        </div>
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: '0.5rem',
                          paddingTop: '0.45rem',
                          borderTop: '1px solid #f1f5f9',
                          fontSize: '0.7rem',
                          color: '#94a3b8'
                        }}>
                          <span>{formatDateDisplay(tx.date)}</span>
                          <span style={{ fontWeight: '600', color: '#475569' }}>{tx.cashbook_name}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

          </div>
        )}

        {/* ========================================================= */}
        {/* SUB-VIEW 3: DEDICATED PETTY CASH ACCOUNTS                */}
        {/* ========================================================= */}
        {mobileDashboardSection === 'petty_cash' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', padding: '0.85rem 1rem' }}>
            
            {/* 4 Clean Stat KPI Cards (Image 3 20px Style) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '0.5rem'
            }}>
              {/* Card 1: Total Petty Cash Reserves */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#FEF3C7',
                    color: '#d97706',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Wallet size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Total Reserves
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalPettyCash)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>

              {/* Card 2: Active Accounts */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                    color: isDarkMode ? '#ffffff' : '#0f172a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Users size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Active Accounts
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.02em' }}>
                  {pettyCashAccounts.filter(a => a.status === 'Active').length}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#94a3b8' }}>Registers</span>
                </div>
              </div>

              {/* Card 3: Total Cash In */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#ecfdf5',
                    color: '#10b981',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <TrendingUp size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Total Cash In
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#10b981', letterSpacing: '-0.02em' }}>
                  +{safeFormatAmount(pettyCashInflow || 0)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Card 4: Disbursed Out */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#fff1f2',
                    color: '#f43f5e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <ArrowUpRight size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Disbursed
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#f43f5e', letterSpacing: '-0.02em' }}>
                  -{safeFormatAmount(pettyCashOutflow || 0)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#fda4af' }}>SAR</span>
                </div>
              </div>
            </div>

            {/* Action Bar (Pill Button) */}


            {/* Petty Cash Accounts Cards List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {pettyCashAccounts.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1.8rem', color: '#94a3b8', fontSize: '0.82rem', background: '#ffffff', borderRadius: '20px', border: '1px solid #e8ecf5' }}>
                  No petty cash accounts configured yet.
                </div>
              ) : (
                pettyCashAccounts.map(a => (
                  <div
                    key={a.id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '20px',
                      padding: '0.95rem 1rem',
                      border: '1px solid #e8ecf5',
                      boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <div style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          background: '#FEF3C7',
                          color: '#d97706',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <Wallet size={16} />
                        </div>
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0f172a' }}>{a.name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>
                            Custodian: {a.holder_name || 'Staff'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenPettyCashAccountModal(a)}
                          style={{
                            background: '#f1f5f9',
                            border: 'none',
                            borderRadius: '999px',
                            padding: '4px 12px',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            color: '#334155',
                            cursor: 'pointer'
                          }}
                        >
                          Edit
                        </button>
                      </div>
                    </div>

                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginTop: '0.75rem',
                      paddingTop: '0.55rem',
                      borderTop: '1px solid #f1f5f9'
                    }}>
                      <div>
                        <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Balance</span>
                        <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#0f172a' }}>
                          {safeFormatAmount(a.balance)} <span style={{ fontSize: '0.7rem', color: '#64748b' }}>SAR</span>
                        </div>
                      </div>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        padding: '3px 10px',
                        borderRadius: '999px',
                        background: a.status === 'Active' ? '#ecfdf5' : '#fee2e2',
                        color: a.status === 'Active' ? '#10b981' : '#991b1b'
                      }}>
                        {a.status || 'Active'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

          </div>
        )}

        {/* ========================================================= */}
        {/* SUB-VIEW 4: DEDICATED CUSTOMER DIRECTORY & RECEIVABLES  */}
        {/* ========================================================= */}
        {mobileDashboardSection === 'customers' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', padding: '0.85rem 1rem' }}>
            
            {/* 4 Clean Stat KPI Cards (Image 3 20px Style) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '0.5rem'
            }}>
              {/* Card 1: Collections Received */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#ecfdf5',
                    color: '#10b981',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Receipt size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Collected
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#10b981', letterSpacing: '-0.02em' }}>
                  +{safeFormatAmount(totalCustomerPaid)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#93C5FD' }}>SAR</span>
                </div>
              </div>

              {/* Card 2: Pending Receivables */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#fff1f2',
                    color: '#f43f5e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <AlertCircle size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Receivables
                  </span>
                </div>
                <div style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  letterSpacing: '-0.02em',
                  color: totalCustomerOutstanding > 0 ? '#f43f5e' : '#10b981'
                }}>
                  {safeFormatAmount(totalCustomerOutstanding)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#fda4af' }}>SAR</span>
                </div>
              </div>

              {/* Card 3: Total Billed */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#eff6ff',
                    color: '#1366D9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <CreditCard size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Total Invoiced
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(totalCustomerBilled)}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#94a3b8' }}>SAR</span>
                </div>
              </div>

              {/* Card 4: Active Clients */}
              <div style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '0.95rem 1rem',
                border: '1px solid #e8ecf5',
                boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.45rem' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: '#e0e7ff',
                    color: '#4f46e5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Users size={15} />
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b' }}>
                    Active Clients
                  </span>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#4f46e5', letterSpacing: '-0.02em' }}>
                  {customers.length}{' '}
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#94a3b8' }}>Accounts</span>
                </div>
              </div>
            </div>

            {/* Search Input + Directory Navigation Link (Pill Controls) */}
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <div style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.48rem 0.85rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <Search size={15} color="#94a3b8" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  style={{
                    border: 'none',
                    outline: 'none',
                    width: '100%',
                    fontSize: '0.8rem',
                    background: 'transparent',
                    color: '#1e293b'
                  }}
                />
                {customerSearch && (
                  <button
                    type="button"
                    onClick={() => setCustomerSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <Link
                to="/customers"
                style={{
                  background: '#059669',
                  color: '#ffffff',
                  borderRadius: '999px',
                  padding: '0 1.1rem',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 2px 8px rgba(5, 150, 105, 0.25)'
                }}
              >
                Directory →
              </Link>
            </div>

            {/* Customer Cards List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {filteredCustomers.length === 0 ? (
                <div style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  padding: '2.2rem 1rem',
                  textAlign: 'center',
                  border: '1px solid #e8ecf5',
                  color: '#94a3b8'
                }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: '700', color: '#64748b' }}>No customers found</div>
                  <div style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                    {customerSearch ? 'Try a different search term' : 'No customer records available'}
                  </div>
                </div>
              ) : (
                filteredCustomers.slice(0, 20).map(c => {
                  const billed = parseFloat(c.total_billed) || 0
                  const paid = parseFloat(c.paid_amount) || 0
                  const balance = Math.max(0, billed - paid)
                  return (
                    <div
                      key={c.id}
                      style={{
                        background: '#ffffff',
                        borderRadius: '20px',
                        padding: '0.95rem 1rem',
                        border: '1px solid #e8ecf5',
                        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div>
                          <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0f172a' }}>{c.name}</span>
                          {c.phone && (
                            <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '1px' }}>{c.phone}</div>
                          )}
                        </div>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: '700',
                          padding: '3px 10px',
                          borderRadius: '999px',
                          background: balance <= 0 ? '#EAF0FF' : '#fef2f2',
                          color: balance <= 0 ? '#0F52B0' : '#b91c1c'
                        }}>
                          {balance <= 0 ? 'Settled' : `Pending: ${safeFormatAmount(balance)} SAR`}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.65rem', paddingTop: '0.55rem', borderTop: '1px solid #f1f5f9', fontSize: '0.72rem', color: '#64748b' }}>
                        <span>Billed: {safeFormatAmount(billed)} SAR</span>
                        <span style={{ color: '#1366D9', fontWeight: '700' }}>Paid: {safeFormatAmount(paid)} SAR</span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

          </div>
        )}

      </div>
    )
  }

  // Annual Totals across 12 months for current year
  const annualMonthTotals = useMemo(() => {
    let totalIn = 0
    let totalOut = 0
    let outBank = 0
    let outCash = 0
    let count = 0
    for (let m = 1; m <= 12; m++) {
      const k = `${monthYearView}-${String(m).padStart(2, '0')}`
      const md = monthEntries[k]
      if (md) {
        totalIn += parseFloat(md.totalIn || 0)
        totalOut += parseFloat(md.totalOut || 0)
        outBank += parseFloat(md.outBank || 0)
        outCash += parseFloat(md.outCash || 0)
        count += parseInt(md.count || 0, 10)
      }
    }
    return { totalIn, totalOut, outBank, outCash, net: totalIn - totalOut, count }
  }, [monthEntries, monthYearView])

  // Mobile Screen: Native Monthly Based Cashbook View
  const renderMobileMonthlyCashbook = () => {
    const MONTHS_TUPLES = [
      ['January', 'Jan', 1],
      ['February', 'Feb', 2],
      ['March', 'Mar', 3],
      ['April', 'Apr', 4],
      ['May', 'May', 5],
      ['June', 'Jun', 6],
      ['July', 'Jul', 7],
      ['August', 'Aug', 8],
      ['September', 'Sep', 9],
      ['October', 'Oct', 10],
      ['November', 'Nov', 11],
      ['December', 'Dec', 12]
    ]

    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#f8fafc' }}>
        {/* Year Selector & Annual Summary Card */}
        <div style={{
          margin: '0.75rem 0.85rem 0.4rem',
          background: '#ffffff',
          borderRadius: '24px',
          border: '1px solid #e8ecf5',
          padding: '1rem',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)'
        }}>
          {/* Year Row */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: '0.65rem',
            borderBottom: '1px solid #f1f5f9'
          }}>
            <button
              type="button"
              onClick={() => setMonthYearView(y => y - 1)}
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '0.825rem',
                fontWeight: '700',
                color: '#334155',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              ‹ {monthYearView - 1}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Calendar size={18} color="#0f172a" />
              <span style={{ fontWeight: '800', fontSize: '1.15rem', color: '#0f172a', letterSpacing: '-0.01em' }}>
                {monthYearView}
              </span>
              {monthEntriesLoading && (
                <RefreshCw size={14} color="#0f172a" style={{ animation: 'spin 1s linear infinite' }} />
              )}
            </div>

            <button
              type="button"
              onClick={() => setMonthYearView(y => y + 1)}
              disabled={monthYearView >= new Date().getFullYear()}
              style={{
                background: monthYearView >= new Date().getFullYear() ? '#f1f5f9' : '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '0.825rem',
                fontWeight: '700',
                color: monthYearView >= new Date().getFullYear() ? '#94a3b8' : '#334155',
                cursor: monthYearView >= new Date().getFullYear() ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              {monthYearView + 1} ›
            </button>
          </div>

          {/* Annual KPI Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.5rem',
            marginTop: '0.75rem',
            textAlign: 'center'
          }}>
            <div style={{ background: '#F4F6FB', borderRadius: '16px', padding: '0.6rem 0.35rem', border: '1px solid #E5EAF3' }}>
              <div style={{ fontSize: '0.62rem', fontWeight: '800', color: '#166534', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Total In</div>
              <div style={{ fontSize: '0.875rem', fontWeight: '800', color: '#0F52B0', marginTop: '2px' }}>
                +{safeFormatAmount(annualMonthTotals.totalIn)}
              </div>
            </div>
            <div style={{ background: '#fef2f2', borderRadius: '16px', padding: '0.6rem 0.35rem', border: '1px solid #fecaca' }}>
              <div style={{ fontSize: '0.62rem', fontWeight: '800', color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Total Out</div>
              <div style={{ fontSize: '0.875rem', fontWeight: '800', color: '#b91c1c', marginTop: '2px' }}>
                -{safeFormatAmount(annualMonthTotals.totalOut)}
              </div>
            </div>
            <div style={{ background: annualMonthTotals.net >= 0 ? '#eff6ff' : '#fff7ed', borderRadius: '16px', padding: '0.6rem 0.35rem', border: annualMonthTotals.net >= 0 ? '1px solid #E5EAF3' : '1px solid #fed7aa' }}>
              <div style={{ fontSize: '0.62rem', fontWeight: '800', color: annualMonthTotals.net >= 0 ? '#0F52B0' : '#9a3412', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Net Cash</div>
              <div style={{ fontSize: '0.875rem', fontWeight: '800', color: annualMonthTotals.net >= 0 ? '#1d4ed8' : '#c2410c', marginTop: '2px' }}>
                {annualMonthTotals.net >= 0 ? '+' : ''}{safeFormatAmount(annualMonthTotals.net)}
              </div>
            </div>
          </div>
        </div>

        {/* ── MOBILE MONTH SELECTOR: SINGLE DROPDOWN ── */}
        <div style={{ padding: '0.35rem 0.85rem 0.65rem' }}>
          <div style={{
            fontSize: '0.72rem',
            fontWeight: '700',
            color: '#64748b',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: '0.45rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <span>Select Month</span>
            <span style={{ color: '#0f172a', fontWeight: '700', fontSize: '0.7rem' }}>1-Click View</span>
          </div>

          <div style={{ position: 'relative' }}>
            <select
              value={selectedSidebarMonth}
              onChange={(e) => {
                const m = parseInt(e.target.value, 10)
                setSelectedSidebarMonth(m)
              }}
              style={{
                width: '100%',
                background: '#ffffff',
                color: '#0f172a',
                border: '1.5px solid #e2e8f0',
                borderRadius: '999px',
                padding: '0.7rem 2.4rem 0.7rem 1.1rem',
                fontSize: '0.9rem',
                fontWeight: '700',
                cursor: 'pointer',
                outline: 'none',
                appearance: 'none',
                WebkitAppearance: 'none',
                MozAppearance: 'none',
                boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease'
              }}
              onFocus={(e) => e.target.style.borderColor = '#0f172a'}
              onBlur={(e) => e.target.style.borderColor = '#e2e8f0'}
            >
              {MONTHS_TUPLES.map(([monthFull, monthShort, monthNum]) => {
                const { mData, monthBooks, hasActivity, hasBooks, net } = getBooksForMonth(monthNum, monthShort)
                const isCurrent = monthNum === (new Date().getMonth() + 1) && monthYearView === new Date().getFullYear()
                let extra = ''
                if (isCurrent) extra += ' • Current (NOW)'
                if (hasActivity) extra += ` — ${mData.count} entries (${net >= 0 ? '+' : ''}${safeFormatAmount(net)} SAR)`
                else if (hasBooks) extra += ` — ${monthBooks.length} book${monthBooks.length > 1 ? 's' : ''}`
                else extra += ' — 0.00'

                return (
                  <option
                    key={monthNum}
                    value={monthNum}
                    style={{
                      background: '#ffffff',
                      color: isCurrent ? '#0f172a' : '#0f172a',
                      fontWeight: isCurrent ? '800' : '600'
                    }}
                  >
                    {monthFull} {monthYearView}{extra}
                  </option>
                )
              })}
            </select>
            <div style={{
              position: 'absolute',
              right: '1rem',
              top: '50%',
              transform: 'translateY(-50%)',
              pointerEvents: 'none',
              color: '#64748b',
              display: 'flex',
              alignItems: 'center'
            }}>
              <ChevronDown size={18} />
            </div>
          </div>
        </div>

        {/* ── SELECTED MONTH CONTENT VIEW (MOBILE) ── */}
        <div style={{ padding: '0 0.85rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {(() => {
            const currentTuple = MONTHS_TUPLES.find(t => t[2] === selectedSidebarMonth) || MONTHS_TUPLES[0]
            const [monthFull, monthShort, monthNum] = currentTuple
            const {
              monthKey,
              mData,
              monthBooks,
              hasBooks,
              hasActivity,
              net
            } = getBooksForMonth(monthNum, monthShort)
            const isCurrentMonth = monthNum === (new Date().getMonth() + 1) && monthYearView === new Date().getFullYear()

            return (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '24px',
                  border: isCurrentMonth ? '1.5px solid #1366D9' : '1px solid #e8ecf5',
                  boxShadow: isCurrentMonth ? '0 6px 20px rgba(19, 102, 217, 0.12)' : '0 4px 16px rgba(15, 23, 42, 0.04)',
                  overflow: 'hidden'
                }}
              >
                {/* Month Card Header */}
                <div
                  style={{
                    padding: '0.95rem 1rem',
                    background: isCurrentMonth ? 'rgba(15, 23, 42, 0.03)' : '#ffffff',
                    borderBottom: '1px solid #f1f5f9'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem' }}>
                    {/* Left: Badge + Name */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: 1 }}>
                      <div style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '16px',
                        background: isCurrentMonth ? '#0f172a' : '#f1f5f9',
                        border: 'none',
                        color: isCurrentMonth ? '#ffffff' : '#0f172a',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        boxShadow: isCurrentMonth ? '0 4px 12px rgba(15, 23, 42, 0.25)' : 'none'
                      }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: '800', lineHeight: 1.1 }}>{monthShort}</span>
                        <span style={{ fontSize: '0.62rem', opacity: 0.85, lineHeight: 1 }}>{String(monthNum).padStart(2, '0')}</span>
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontWeight: '800', fontSize: '1rem', color: isCurrentMonth ? '#0f172a' : '#0f172a' }}>
                            {monthFull} {monthYearView}
                          </span>
                          {isCurrentMonth && (
                            <span style={{
                              fontSize: '0.58rem',
                              fontWeight: '800',
                              background: '#0f172a',
                              color: '#ffffff',
                              borderRadius: '999px',
                              padding: '2px 8px',
                              letterSpacing: '0.04em'
                            }}>
                              CURRENT
                            </span>
                          )}
                        </div>
                        {isCurrentMonth && (
                          <div style={{ fontSize: '0.68rem', color: '#0f172a', fontWeight: '700', marginTop: '2px' }}>
                            Combined: {safeFormatAmount(totalBankReserves + totalPettyCash)} SAR
                            <span style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: '500', marginLeft: '4px' }}>(Bank + Petty Cash)</span>
                          </div>
                        )}
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                          {hasActivity ? (
                            <span>{mData.count} entr{mData.count > 1 ? 'ies' : 'y'} · {monthBooks.length} book{monthBooks.length > 1 ? 's' : ''}</span>
                          ) : hasBooks ? (
                            <span style={{ color: '#1366D9', fontWeight: '700' }}>
                              {monthBooks.length} book{monthBooks.length > 1 ? 's' : ''} linked (0 entries)
                            </span>
                          ) : (
                            <span>No transactions</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Net */}
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{
                        fontWeight: '800',
                        fontSize: '1rem',
                        color: hasActivity ? (net >= 0 ? '#1366D9' : '#dc2626') : '#94a3b8'
                      }}>
                        {hasActivity ? `${net >= 0 ? '+' : ''}${safeFormatAmount(net)}` : '0.00'}
                      </div>
                      <div style={{ fontSize: '0.62rem', color: '#94a3b8', fontWeight: '600' }}>SAR Net</div>
                    </div>
                  </div>

                  {/* 3-Col Inflow, Outflow, Entries Mini Stats */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '6px',
                    marginTop: '0.75rem',
                    paddingTop: '0.65rem',
                    borderTop: '1px solid #f1f5f9',
                    textAlign: 'center'
                  }}>
                    <div style={{ background: '#F4F6FB', borderRadius: '12px', padding: '6px 4px' }}>
                      <div style={{ fontSize: '0.6rem', fontWeight: '700', color: '#166534', textTransform: 'uppercase' }}>Inflow</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#0F52B0', marginTop: '1px' }}>
                        +{safeFormatAmount(mData.totalIn || 0)}
                      </div>
                    </div>
                    <div style={{ background: '#fef2f2', borderRadius: '12px', padding: '6px 4px' }}>
                      <div style={{ fontSize: '0.6rem', fontWeight: '700', color: '#991b1b', textTransform: 'uppercase' }}>Outflow</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#b91c1c', marginTop: '1px' }}>
                        -{safeFormatAmount(mData.totalOut || 0)}
                      </div>
                      {(mData.totalOut || 0) > 0 && (
                        <div style={{ fontSize: '0.58rem', color: '#7f1d1d', marginTop: '2px', lineHeight: 1.2 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                            <Landmark size={10} color="#1d4ed8" />
                            <span>{safeFormatAmount(mData.outBank || 0)}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px', marginTop: '1px' }}>
                            <Wallet size={10} color="#b45309" />
                            <span>{safeFormatAmount(mData.outCash || 0)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '6px 4px' }}>
                      <div style={{ fontSize: '0.6rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Entries</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#334155', marginTop: '1px' }}>
                        {mData.count || 0}
                      </div>
                    </div>
                  </div>

                  {/* Add Book Action for this Month */}
                  <button
                    type="button"
                    onClick={() => handleOpenBookModal(null, monthShort, monthYearView)}
                    style={{
                      width: '100%',
                      marginTop: '0.75rem',
                      background: '#1366D9',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0.65rem 0.75rem',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      boxShadow: '0 4px 14px rgba(19, 102, 217, 0.28)'
                    }}
                  >
                    <Plus size={15} /> Add Book for {monthFull}
                  </button>
                </div>

                {/* Books in this Month */}
                <div style={{ background: '#fafbfc', padding: '0.85rem' }}>
                  {hasBooks ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{
                        fontSize: '0.68rem',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        color: '#64748b',
                        letterSpacing: '0.04em',
                        marginBottom: '2px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}>
                        <span>Books in {monthFull} ({monthBooks.length})</span>
                      </div>

                      {monthBooks.map(book => {
                        const fullBook = books.find(b => String(b.id) === String(book.id)) || book
                        const bookNet = book.totalIn - book.totalOut
                        const hasEntries = book.count > 0

                        return (
                          <div
                            key={book.id}
                            onClick={() => {
                              setSelectedBook(fullBook)
                              setDuration(`month-${monthKey}`)
                              handleSelectBookMobile(fullBook)
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: '#ffffff',
                              border: '1px solid #e8ecf5',
                              borderRadius: '16px',
                              padding: '0.65rem 0.85rem',
                              cursor: 'pointer',
                              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                              transition: 'all 0.12s ease'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                              <div style={{
                                width: '34px',
                                height: '34px',
                                borderRadius: '50%',
                                background: '#f1f5f9',
                                color: '#0f172a',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}>
                                <BookOpen size={16} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <span style={{ fontWeight: '700', fontSize: '0.85rem', color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {book.name}
                                  </span>
                                  {!hasEntries && (
                                    <span style={{ fontSize: '0.62rem', background: '#f1f5f9', color: '#0f172a', padding: '2px 7px', borderRadius: '999px', fontWeight: '700' }}>
                                      Linked
                                    </span>
                                  )}
                                </div>
                                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1px', fontSize: '0.68rem', fontWeight: '700' }}>
                                  {hasEntries ? (
                                    <>
                                      <span style={{ color: '#0f172a' }}>↑ {safeFormatAmount(book.totalIn)}</span>
                                      <span style={{ color: '#dc2626' }} title={`Bank: ${safeFormatAmount(book.outBank || 0)} SAR · Cash: ${safeFormatAmount(book.outCash || 0)} SAR`}>
                                        ↓ {safeFormatAmount(book.totalOut)}
                                        {(book.totalOut || 0) > 0 && (
                                          <span style={{ fontSize: '0.6rem', color: '#991b1b', marginLeft: '3px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                            (<Landmark size={9} color="#0f172a" />{safeFormatAmount(book.outBank || 0)} <Wallet size={9} color="#d97706" />{safeFormatAmount(book.outCash || 0)})
                                          </span>
                                        )}
                                      </span>
                                      <span style={{ color: '#0f172a' }}>
                                        Net {bookNet >= 0 ? '+' : ''}{safeFormatAmount(bookNet)}
                                      </span>
                                    </>
                                  ) : (
                                    <span style={{ color: '#94a3b8', fontWeight: '500' }}>
                                      Balance: {safeFormatAmount(book.current_balance || 0)} SAR
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleOpenMonthQuickEntry(monthNum, 'in', book.id)
                                }}
                                title={`Add entry to ${book.name}`}
                                style={{
                                  background: '#f1f5f9',
                                  border: 'none',
                                  color: '#0f172a',
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  fontSize: '0.68rem',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }}
                              >
                                <Plus size={11} /> Entry
                              </button>
                              <span style={{
                                fontSize: '0.68rem',
                                color: hasEntries ? '#475569' : '#94a3b8',
                                background: hasEntries ? '#f1f5f9' : '#f8fafc',
                                borderRadius: '999px',
                                padding: '2px 8px',
                                fontWeight: '700',
                                border: hasEntries ? 'none' : '1px solid #e2e8f0'
                              }}>
                                {hasEntries ? `${book.count} ${book.count === 1 ? 'entry' : 'entries'}` : '0'}
                              </span>
                              <ChevronRight size={16} color="#94a3b8" />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '1rem 0.5rem' }}>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '0.65rem' }}>
                        No books or transactions recorded in {monthFull} {monthYearView}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenBookModal(null, monthShort, monthYearView)}
                          style={{
                            background: '#1366D9',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '999px',
                            padding: '0.55rem 1.25rem',
                            fontSize: '0.78rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            boxShadow: '0 4px 14px rgba(19, 102, 217, 0.25)'
                          }}
                        >
                          <Plus size={13} strokeWidth={2.5} />
                          New Book
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })()}
        </div>
      </div>
    )
  }

  // =========================================================================
  // RENDER BANK AND PETTY CASH ACCOUNTS & INDIVIDUAL STATEMENTS SECTION
  // DESIGN LANGUAGE: Exactly aligned with Cashbook Ledger (tab=ledger)
  // =========================================================================
  const renderBankAndPettyCashAccountsSection = () => {
    const totalBankBalance = banks.reduce((acc, b) => acc + (parseFloat(b.balance) || 0), 0)
    const totalPettyCashBalance = pettyCashAccounts
      .filter(a => a.status === 'Active')
      .reduce((acc, a) => acc + (parseFloat(a.balance) || 0), 0)
    const totalLiquidReserves = totalBankBalance + totalPettyCashBalance

    const isBanksTab = accountsFilterTab === 'banks'
    const activeAccObj = selectedAccountForStatement?.account || (isBanksTab ? banks[0] : pettyCashAccounts[0]) || {}
    const isBankType = (selectedAccountForStatement?.type || (isBanksTab ? 'bank' : 'petty_cash')) === 'bank'
    const activeAccName = activeAccObj.bank_name || activeAccObj.name || (isBankType ? 'Selected Bank' : 'Selected Petty Cash')

    const summary = statementData?.summary || {
      opening_balance: parseFloat(activeAccObj.balance) || 0,
      total_credits: 0,
      total_debits: 0,
      net_change: 0,
      closing_balance: parseFloat(activeAccObj.balance) || 0,
      transactions_count: 0,
      filtered_count: 0
    }
    const transactionsList = statementData?.transactions || []

    return (
      <div style={{
        padding: isMobileScreen ? '0.65rem 0.75rem 5rem' : '1.25rem 1.75rem',
        maxWidth: '1440px',
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box'
      }}>
        {/* ── 1. UNIFIED COMMAND HEADER ── */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: isMobileScreen ? 'nowrap' : 'wrap',
          gap: isMobileScreen ? '0.5rem' : '1rem',
          marginBottom: isMobileScreen ? '0.65rem' : '1.25rem'
        }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 style={{
              margin: 0,
              fontSize: isMobileScreen ? '1.15rem' : '1.35rem',
              fontWeight: '800',
              color: isDarkMode ? '#ffffff' : '#0f172a',
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}>
              Accounts
            </h1>
          </div>

          {/* Action Buttons in Command Bar (Desktop only, mobile has it in floating plus button) */}
          {!isMobileScreen && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => handleOpenTransferModal('petty_to_bank')}
                style={{
                  background: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.85rem',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? '0 2px 8px rgba(37, 99, 235, 0.3)' : '0 2px 8px rgba(37, 99, 235, 0.2)',
                  transition: 'all 0.15s ease'
                }}
                title="Transfer funds between Petty Cash and Bank Accounts"
              >
                <ArrowLeftRight size={16} strokeWidth={2.4} />
                <span>Transfer Funds</span>
              </button>
            </div>
          )}
        </div>

        {/* ── 2. CONSOLIDATED TOOLBAR (CATEGORY TOGGLE & ACCOUNT DROPDOWN SELECTOR) ── */}
        <div style={{
          background: isDarkMode ? '#111214' : '#ffffff',
          border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
          borderRadius: isMobileScreen ? '10px' : '12px',
          padding: isMobileScreen ? '0.5rem 0.65rem' : '0.75rem 1rem',
          marginBottom: isMobileScreen ? '0.65rem' : '1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: isMobileScreen ? 'wrap' : 'nowrap',
          gap: '0.65rem',
          boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)'
        }}>
          {/* Segmented Filter Buttons (Banks / Petty Cash) */}
          <div style={{
            display: 'inline-flex',
            background: isDarkMode ? '#1a1c1e' : '#f1f5f9',
            padding: '2px',
            borderRadius: '8px',
            gap: '2px',
            flexShrink: 0
          }}>
            {[
              { id: 'banks', label: `Banks (${banks.length})` },
              { id: 'petty_cash', label: `Petty Cash (${pettyCashAccounts.length})` }
            ].map(tab => {
              const isSelected = accountsFilterTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAccountsFilterTab(tab.id)
                    if (tab.id === 'banks' && banks.length > 0) {
                      setSelectedAccountForStatement({ type: 'bank', account: banks[0] })
                    } else if (tab.id === 'petty_cash' && pettyCashAccounts.length > 0) {
                      setSelectedAccountForStatement({ type: 'petty_cash', account: pettyCashAccounts[0] })
                    }
                  }}
                  style={{
                    padding: '0.38rem 0.75rem',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '0.74rem',
                    fontWeight: isSelected ? '700' : '600',
                    background: isSelected ? (isDarkMode ? '#282a2e' : '#ffffff') : 'transparent',
                    color: isSelected ? (isDarkMode ? '#ffffff' : '#0f172a') : (isDarkMode ? '#a1a1aa' : '#64748b'),
                    boxShadow: isSelected ? (isDarkMode ? '0 1px 2px rgba(0,0,0,0.4)' : '0 1px 2px rgba(0,0,0,0.06)') : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Account Dropdown Selector (Replaces Cards Row) */}
          <div ref={accountDropdownRef} style={{ position: 'relative', flex: isMobileScreen ? '1 1 100%' : 'none', minWidth: isMobileScreen ? '100%' : '340px' }}>
            <button
              type="button"
              onClick={() => setIsAccountDropdownOpen(prev => !prev)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.45rem 0.85rem',
                borderRadius: '8px',
                border: isAccountDropdownOpen
                  ? (isDarkMode ? '1px solid #ffffff' : '1px solid #0f172a')
                  : (isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1'),
                background: isDarkMode ? '#16181b' : '#f8fafc',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                fontSize: '0.825rem',
                fontWeight: '700',
                cursor: 'pointer',
                boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease'
              }}
            >
              {/* Account icon + name */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, overflow: 'hidden' }}>
                <div style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  background: isDarkMode ? '#24272c' : '#e2e8f0',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {isBankType ? <LucideLandmark size={14} strokeWidth={2.2} /> : <LucideWallet size={14} strokeWidth={2.2} />}
                </div>
                <div style={{
                  fontWeight: '800',
                  fontSize: '0.825rem',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}>
                  {activeAccName}
                </div>
              </div>

              <LucideChevronDown
                size={14}
                strokeWidth={2.2}
                style={{
                  transform: isAccountDropdownOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.18s ease',
                  color: isDarkMode ? '#94a3b8' : '#64748b',
                  flexShrink: 0
                }}
              />
            </button>

            {/* Dropdown Menu Popup */}
            {isAccountDropdownOpen && (
              <div style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                right: 0,
                width: isMobileScreen ? '100%' : '360px',
                minWidth: '280px',
                background: isDarkMode ? '#141517' : '#ffffff',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                borderRadius: '10px',
                boxShadow: isDarkMode ? '0 12px 35px rgba(0, 0, 0, 0.7)' : '0 10px 25px rgba(15, 23, 42, 0.12)',
                padding: '6px',
                zIndex: 1000,
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                maxHeight: '340px',
                overflowY: 'auto'
              }}>
                <div style={{
                  padding: '4px 8px 6px',
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  color: isDarkMode ? '#71767b' : '#94a3b8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  borderBottom: isDarkMode ? '1px solid #202327' : '1px solid #f1f5f9',
                  marginBottom: '2px'
                }}>
                  Select {isBanksTab ? 'Bank Account' : 'Petty Cash Custody'}
                </div>

                {(isBanksTab ? banks : pettyCashAccounts).map(item => {
                  const isItemSelected = selectedAccountForStatement?.type === (isBanksTab ? 'bank' : 'petty_cash') && String(selectedAccountForStatement?.account?.id) === String(item.id)
                  const itemName = isBanksTab ? item.bank_name : item.name
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        setSelectedAccountForStatement({ type: isBanksTab ? 'bank' : 'petty_cash', account: item })
                        setIsAccountDropdownOpen(false)
                      }}
                      className="cb-hover-invert"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.65rem',
                        padding: '0.5rem 0.65rem',
                        borderRadius: '7px',
                        border: 'none',
                        background: isItemSelected
                          ? (isDarkMode ? '#22252a' : '#f1f5f9')
                          : 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'background 0.12s ease',
                        width: '100%',
                        boxSizing: 'border-box'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, flex: 1 }}>
                        <div style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          background: isItemSelected
                            ? (isDarkMode ? '#ffffff' : '#0f172a')
                            : (isDarkMode ? '#1e2024' : '#f1f5f9'),
                          color: isItemSelected
                            ? (isDarkMode ? '#0f172a' : '#ffffff')
                            : (isDarkMode ? '#ffffff' : '#0f172a'),
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          {isBanksTab ? <LucideLandmark size={14} /> : <LucideWallet size={14} />}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{
                            fontSize: '0.8rem',
                            fontWeight: isItemSelected ? '800' : '600',
                            color: isDarkMode ? '#ffffff' : '#0f172a',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}>
                            {itemName}
                          </div>
                          <div style={{ fontSize: '0.68rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                            {safeFormatAmount(item.balance)} SAR
                          </div>
                        </div>
                      </div>

                      {isItemSelected && (
                        <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                          <Check size={14} strokeWidth={2.8} color={isDarkMode ? '#ffffff' : '#0f172a'} style={{ marginLeft: '2px' }} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── 3. EXECUTIVE KPI DECK FOR SELECTED ACCOUNT / MOBILE CAROUSEL ── */}
        <MobileCardCarousel
          isMobile={isMobileScreen}
          isDarkMode={isDarkMode}
          desktopColumns={4}
          gap={isMobileScreen ? '0.65rem' : '1rem'}
          marginBottom={isMobileScreen ? '1rem' : '1.25rem'}
        >
          {/* Card 1: Opening Balance */}
          <div style={{
            background: isDarkMode ? '#111214' : '#ffffff',
            border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
            borderRadius: isMobileScreen ? '14px' : '12px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            gap: isMobileScreen ? '0.2rem' : '0.35rem',
            boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                OPENING BALANCE
              </span>
              <div style={{
                width: isMobileScreen ? '30px' : '36px',
                height: isMobileScreen ? '30px' : '36px',
                borderRadius: '8px',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Coins size={isMobileScreen ? 15 : 18} strokeWidth={2.2} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.02em' }}>
              {safeFormatAmount(summary.opening_balance)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
            </div>
          </div>

          {/* Card 2: Cash In / Credits */}
          <div
            onClick={() => {
              const nextFlow = statementFlowFilter === 'in' ? 'all' : 'in'
              setStatementFlowFilter(nextFlow)
              fetchAccountStatement(selectedAccountForStatement, { flow: nextFlow })
            }}
            title="Click to filter by Inflows (+)"
            style={{
              background: isDarkMode ? '#111214' : '#ffffff',
              border: statementFlowFilter === 'in'
                ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
              borderRadius: isMobileScreen ? '14px' : '12px',
              padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: isMobileScreen ? '84px' : 'auto',
              height: '100%',
              boxSizing: 'border-box',
              gap: isMobileScreen ? '0.2rem' : '0.35rem',
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              boxShadow: statementFlowFilter === 'in'
                ? (isDarkMode ? '0 4px 20px rgba(255,255,255,0.1)' : '0 4px 14px rgba(15,23,42,0.12)')
                : (isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)')
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                TOTAL CASH IN
              </span>
              <div style={{
                width: isMobileScreen ? '30px' : '36px',
                height: isMobileScreen ? '30px' : '36px',
                borderRadius: '8px',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <LucideArrowUpRight size={isMobileScreen ? 15 : 18} strokeWidth={2.4} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', color: '#16a34a', letterSpacing: '-0.02em' }}>
              +{safeFormatAmount(summary.total_credits)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
            </div>
          </div>

          {/* Card 3: Cash Out / Debits */}
          <div
            onClick={() => {
              const nextFlow = statementFlowFilter === 'out' ? 'all' : 'out'
              setStatementFlowFilter(nextFlow)
              fetchAccountStatement(selectedAccountForStatement, { flow: nextFlow })
            }}
            title="Click to filter by Outflows (−)"
            style={{
              background: isDarkMode ? '#111214' : '#ffffff',
              border: statementFlowFilter === 'out'
                ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
              borderRadius: isMobileScreen ? '14px' : '12px',
              padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: isMobileScreen ? '84px' : 'auto',
              height: '100%',
              boxSizing: 'border-box',
              gap: isMobileScreen ? '0.2rem' : '0.35rem',
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              boxShadow: statementFlowFilter === 'out'
                ? (isDarkMode ? '0 4px 20px rgba(255,255,255,0.1)' : '0 4px 14px rgba(15,23,42,0.12)')
                : (isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)')
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                TOTAL CASH OUT
              </span>
              <div style={{
                width: isMobileScreen ? '30px' : '36px',
                height: isMobileScreen ? '30px' : '36px',
                borderRadius: '8px',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <LucideArrowDownRight size={isMobileScreen ? 15 : 18} strokeWidth={2.4} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', color: '#dc2626', letterSpacing: '-0.02em' }}>
              -{safeFormatAmount(summary.total_debits)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
            </div>
          </div>

          {/* Card 4: Closing / Net Balance */}
          <div style={{
            background: isDarkMode ? '#111214' : '#ffffff',
            border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
            borderRadius: isMobileScreen ? '14px' : '12px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            gap: isMobileScreen ? '0.2rem' : '0.35rem',
            boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                CLOSING BALANCE
              </span>
              <div style={{
                width: isMobileScreen ? '30px' : '36px',
                height: isMobileScreen ? '30px' : '36px',
                borderRadius: '8px',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <LucideTrendingUp size={isMobileScreen ? 15 : 18} strokeWidth={2.4} />
              </div>
            </div>
            <div style={{
              fontSize: isMobileScreen ? '1.2rem' : '1.5rem',
              fontWeight: '800',
              color: isDarkMode ? '#ffffff' : '#0f172a',
              letterSpacing: '-0.02em'
            }}>
              {safeFormatAmount(summary.closing_balance)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
            </div>
          </div>
        </MobileCardCarousel>

        {/* ── 4. STATEMENT TOOLBAR (SEARCH & PERIOD FILTER MENU) ── */}
        <div style={{
          background: isDarkMode ? '#111214' : '#ffffff',
          border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
          borderRadius: isMobileScreen ? '10px' : '12px',
          padding: isMobileScreen ? '0.5rem 0.65rem' : '0.65rem 0.95rem',
          marginBottom: isMobileScreen ? '0.65rem' : '1.25rem',
          boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)'
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
            width: '100%'
          }}>
            {/* Search input with search icon & clear X */}
            <div style={{ position: 'relative', flex: 1, minWidth: isMobileScreen ? '100%' : '240px', maxWidth: isMobileScreen ? 'none' : '360px' }}>
              <LucideSearch size={isMobileScreen ? 14 : 15} strokeWidth={2.2} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: isDarkMode ? '#71767b' : '#94a3b8', pointerEvents: 'none' }} />
              <input
                type="text"
                value={statementSearchQuery}
                onChange={(e) => {
                  setStatementSearchQuery(e.target.value)
                  fetchAccountStatement(selectedAccountForStatement, { search: e.target.value })
                }}
                style={{
                  width: '100%',
                  height: '38px',
                  padding: isMobileScreen ? '0 1.8rem 0 1.95rem' : '0 2rem 0 2.1rem',
                  borderRadius: '10px',
                  border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                  background: isDarkMode ? '#16181b' : '#f8fafc',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  fontSize: isMobileScreen ? '0.8rem' : '0.825rem',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              {statementSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setStatementSearchQuery('')
                    fetchAccountStatement(selectedAccountForStatement, { search: '' })
                  }}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: isDarkMode ? '#71767b' : '#94a3b8',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Period Filter Menu Dropdown */}
            <div style={{ width: isMobileScreen ? '100%' : 'auto', minWidth: '175px' }}>
              <CashbookSelect
                value={statementDateRangePreset}
                onChange={(val) => handleStatementPresetChange(val)}
                options={[
                  { id: 'all', label: 'All Time' },
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: 'month', label: 'This Month' },
                  { id: '30d', label: 'Last 30 Days' },
                  { id: 'year', label: 'This Year' }
                ]}
                labelPrefix="Period: "
                leadingIcon={<Calendar size={13} />}
                variant="desktop-toolbar"
                ariaLabel="Filter Statement Period"
                isDark={isDarkMode}
                style={{ width: isMobileScreen ? '100%' : 'auto', minWidth: '175px' }}
              />
            </div>
          </div>
        </div>

        {/* ── 5. STATEMENT TRANSACTIONS TABLE CARD (LEDGER STYLE) ── */}
        <div style={{
          background: isDarkMode ? '#111214' : '#ffffff',
          border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
          borderRadius: isMobileScreen ? '10px' : '12px',
          overflow: 'hidden',
          boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
          marginBottom: isMobileScreen ? '4.5rem' : '3rem'
        }}>
          {/* Table Card Header Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: isMobileScreen ? '0.65rem 0.85rem' : '0.85rem 1.25rem',
            background: isDarkMode ? '#16181b' : '#f8fafc',
            borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: isMobileScreen ? '0.72rem' : '0.75rem', fontWeight: '700', color: isDarkMode ? '#cbd5e1' : '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {activeAccName} STATEMENT TRANSACTIONS
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportStatementCSV}
                className="cb-hover-invert"
                style={{
                  background: isDarkMode ? '#141517' : '#ffffff',
                  border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.74rem',
                  fontWeight: '600',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                <LucideDownload size={13} strokeWidth={2.2} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr style={{
                  background: isDarkMode ? '#131417' : '#f8fafc',
                  borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'
                }}>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#71767b' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>DATE & TIME</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#71767b' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>REF # / VOUCHER</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#71767b' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>DESCRIPTION</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#71767b' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>PARTY / BENEFICIARY</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#71767b' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>CATEGORY</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>MONEY OUT</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>MONEY IN</th>
                  <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: isDarkMode ? '#cbd5e1' : '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>RUNNING BALANCE</th>
                </tr>
              </thead>
              <tbody>
                {statementLoading ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '3rem', textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: isDarkMode ? '#8b9096' : '#64748b', fontSize: '0.85rem' }}>
                        <RefreshCw size={15} style={{ animation: 'spin 1s linear infinite' }} />
                        <span>Calculating running balances and statement ledger...</span>
                      </div>
                    </td>
                  </tr>
                ) : transactionsList.length > 0 ? (
                  transactionsList.map((tx, idx) => {
                    return (
                      <tr
                        key={tx.id || idx}
                        style={{
                          borderBottom: isDarkMode ? '1px solid #1c1e22' : '1px solid #f1f5f9',
                          background: isDarkMode ? (idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)') : (idx % 2 === 0 ? 'transparent' : '#fafbfe'),
                          transition: 'background 0.15s ease'
                        }}
                      >
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                          <div style={{ fontWeight: '600' }}>{formatDateDisplay(tx.date)}</div>
                          {tx.time && (
                            <div style={{ fontSize: '0.7rem', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                              {formatTimeDisplay(tx.time)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.75rem', fontFamily: 'monospace', color: isDarkMode ? '#9ca3af' : '#64748b' }}>
                          {tx.reference_number || `TX-${tx.id}`}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.825rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                          {tx.remark || 'Transaction'}
                          {tx.cashbook_name && (
                            <div style={{ fontSize: '0.7rem', color: isDarkMode ? '#71767b' : '#94a3b8', fontWeight: '400' }}>
                              Via: {tx.cashbook_name}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                          {tx.party_name || '—'}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.75rem' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '2px 7px',
                            borderRadius: '5px',
                            background: isDarkMode ? '#1e2024' : '#f1f5f9',
                            border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                            color: isDarkMode ? '#cbd5e1' : '#475569',
                            fontWeight: '600'
                          }}>
                            {tx.category || 'General'}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.debit > 0 ? '#dc2626' : (isDarkMode ? '#4b5563' : '#cbd5e1') }}>
                          {tx.debit > 0 ? `-${safeFormatAmount(tx.debit)} SAR` : '—'}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.credit > 0 ? '#16a34a' : (isDarkMode ? '#4b5563' : '#cbd5e1') }}>
                          {tx.credit > 0 ? `+${safeFormatAmount(tx.credit)} SAR` : '—'}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', fontWeight: '800', textAlign: 'right', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                          {safeFormatAmount(tx.running_balance)} <span style={{ fontSize: '0.72rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={8} style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
                      <div style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '10px',
                        background: isDarkMode ? '#1e2024' : '#f1f5f9',
                        border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                        color: isDarkMode ? '#71767b' : '#94a3b8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 0.75rem'
                      }}>
                        <LucideFileSpreadsheet size={20} strokeWidth={2.2} />
                      </div>
                      <div style={{ fontSize: '0.9rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                        No statement transactions recorded for {activeAccName}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: isDarkMode ? '#71767b' : '#64748b', marginTop: '3px' }}>
                        No inflows or outflows match the selected date period and filters for this account.
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )
  }



  // =========================================================
  // RENDER EXPENSES SECTION (COMPACT & USER-FRIENDLY WITH MODAL)
  // =========================================================
  // =========================================================
  // EXISTING EXPENSE MODAL FORM (APPEARS ON CLICKING "ADD EXPENSE")
  // =========================================================
  const renderExpenseModal = () => {
    if (!isExpenseModalOpen || typeof document === "undefined") return null

    const activeExpenseType = expenseFormData.type || "Project"
    const activeGroupCategories = Array.from(new Set([
      ...(EXPENSE_CATEGORY_GROUPS[activeExpenseType] || EXPENSE_CATEGORY_GROUPS.Other),
      ...expenseCustomCategories,
      expenseFormData.category
    ].filter(Boolean)))

    const expPills = ["Project", "Salary", "Company", "Venture", "Other"]

    return (
      <Modal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        className="cred-modal-shell"
        maxWidth="760px"
        title={
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.2rem', letterSpacing: '-0.02em', color: isDarkMode ? '#FFFFFF' : 'var(--text, #111111)' }}>
              {'New Expense'}
            </div>
            <div style={{ fontSize: '0.8rem', color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)', fontWeight: 400, marginTop: '2px' }}>
              Record a project or company cost.
            </div>
          </div>
        }
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', width: '100%' }}>
            <button
              type="button"
              className="cred-modal-cancel-btn"
              onClick={() => setIsExpenseModalOpen(false)}
              disabled={expenseSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="expense-modal-form"
              className="cred-modal-submit-btn"
              disabled={expenseSubmitting}
            >
              {expenseSubmitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        }
      >
        <form id="expense-modal-form" onSubmit={handleSaveExpense}>
          {/* Type Pills */}
          <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '1rem', overflowX: 'auto', paddingBottom: '2px', scrollbarWidth: 'none' }}>
            {expPills.map(pill => {
              const isSelected = (expenseFormData.type || 'Project').toLowerCase() === pill.toLowerCase()
              return (
                <button
                  key={pill}
                  type="button"
                  onClick={() => {
                    const groupCats = EXPENSE_CATEGORY_GROUPS[pill] || ['Other']
                    setExpenseFormData(prev => ({ ...prev, type: pill, category: groupCats[0] }))
                  }}
                  style={{
                    padding: '0.42rem 1rem',
                    borderRadius: '9999px',
                    border: isSelected
                      ? (isDarkMode ? '1.5px solid #FFFFFF' : '1.5px solid #0A0A0A')
                      : (isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'),
                    background: isSelected
                      ? (isDarkMode ? '#FFFFFF' : '#0A0A0A')
                      : (isDarkMode ? 'rgba(255, 255, 255, 0.04)' : 'transparent'),
                    color: isSelected
                      ? (isDarkMode ? '#0A0A0A' : '#FFFFFF')
                      : (isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)'),
                    fontSize: '0.82rem',
                    fontWeight: isSelected ? '700' : '500',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {pill}
                </button>
              )
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px 20px' }}>
            {/* Category */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="cred-form-label" style={{ marginBottom: 0, color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>
                  Category <span className="cred-required-dot" />
                </label>
                {!isAddingExpenseCategory && (
                  <button type="button" onClick={() => { setIsAddingExpenseCategory(true); setNewExpenseCategoryInput('') }}
                    style={{ background: 'none', border: 'none', color: isDarkMode ? '#60A5FA' : 'var(--accent, #0066FF)', fontSize: '0.78rem', fontWeight: '600', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Plus size={13} strokeWidth={2.5} /> Add Category
                  </button>
                )}
              </div>
              {isAddingExpenseCategory ? (
                <div style={{ background: isDarkMode ? '#181A1F' : 'var(--fill-ghost-hover, #F4F4F4)', border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)', borderRadius: '12px', padding: '0.65rem 0.75rem' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '600', color: isDarkMode ? '#FFFFFF' : 'var(--text, #111)', marginBottom: '0.35rem' }}>Add New Category</div>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="cred-input"
                      value={newExpenseCategoryInput}
                      onChange={(e) => setNewExpenseCategoryInput(e.target.value)}
                      autoFocus
                      style={{ flex: 1, minWidth: 0, height: '36px', background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111', border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)' }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); handleAddCustomExpenseCategory() }
                        else if (e.key === 'Escape') { setIsAddingExpenseCategory(false); setNewExpenseCategoryInput('') }
                      }}
                    />
                    <button type="button" onClick={handleAddCustomExpenseCategory} disabled={!newExpenseCategoryInput.trim()}
                      className="cred-modal-submit-btn" style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem' }}>Save</button>
                    <button type="button" onClick={() => { setIsAddingExpenseCategory(false); setNewExpenseCategoryInput('') }}
                      className="cred-modal-cancel-btn" style={{ height: '36px', padding: '0 0.6rem', fontSize: '0.8rem' }}>✕</button>
                  </div>
                </div>
              ) : (
                <select className="cred-select"
                  value={expenseFormData.category}
                  onChange={(e) => {
                    if (e.target.value === '__add_new_cat__') { setIsAddingExpenseCategory(true); setNewExpenseCategoryInput('') }
                    else setExpenseFormData(prev => ({ ...prev, category: e.target.value }))
                  }}
                  style={{
                    height: '40px',
                    borderRadius: '12px',
                    background: isDarkMode ? '#141517' : '#FFFFFF',
                    color: isDarkMode ? '#FFFFFF' : '#111111',
                    border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                  }}
                >
                  {activeGroupCategories.map(cat => <option key={cat} value={cat} style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>{cat}</option>)}
                  <option value="__add_new_cat__" style={{ fontWeight: '700', background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#60A5FA' : '#0066FF' }}>+ Add New Category...</option>
                </select>
              )}
            </div>

            {/* Date */}
            <div>
              <label className="cred-form-label" style={{ color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Date <span className="cred-required-dot" /></label>
              <input type="date" className="cred-input"
                value={expenseFormData.date}
                onChange={(e) => setExpenseFormData(prev => ({ ...prev, date: e.target.value }))}
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  background: isDarkMode ? '#141517' : '#FFFFFF',
                  color: isDarkMode ? '#FFFFFF' : '#111111',
                  border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)',
                  colorScheme: isDarkMode ? 'dark' : 'light'
                }}
              />
            </div>

            {/* Vendor / Payee */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="cred-form-label" style={{ marginBottom: 0, color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Vendor / Payee</label>
                {expenseFormData.vendor && (
                  <button type="button" onClick={() => setExpenseFormData(prev => ({ ...prev, vendor: '', payee: '' }))}
                    style={{ background: 'none', border: 'none', color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)', fontSize: '11px', cursor: 'pointer', padding: 0 }}>
                    ✕ Clear
                  </button>
                )}
              </div>
              <VendorCombobox
                value={expenseFormData.payee}
                onChange={(name) => {
                  const qName = (name || '').trim().toLowerCase()
                  const matchedVen = vendors.find(v => (v.name || '').trim().toLowerCase() === qName)
                  const vId = matchedVen ? String(matchedVen.id) : ''
                  const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
                  const matchingJobs = allJobList.filter(j => {
                    if (vId && (String(j.vendor) === vId || String(j.vendor_id) === vId)) return true
                    if (j.vendor_name && j.vendor_name.trim().toLowerCase() === (matchedVen?.name || qName)) return true
                    return false
                  })
                  setExpenseFormData(prev => ({
                    ...prev,
                    payee: name,
                    vendor: matchedVen ? matchedVen.id : '',
                    project: matchingJobs.length === 1 ? String(matchingJobs[0].id) : (matchingJobs.some(j => String(j.id) === String(prev.project)) ? prev.project : '')
                  }))
                }}
                onSelectVendor={(v) => {
                  if (v) {
                    const vId = String(v.id)
                    const allJobList = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
                    const matchingJobs = allJobList.filter(j => {
                      if (String(j.vendor) === vId || String(j.vendor_id) === vId) return true
                      if (j.vendor_name && j.vendor_name.trim().toLowerCase() === (v.name || '').trim().toLowerCase()) return true
                      return false
                    })
                    setExpenseFormData(prev => ({
                      ...prev,
                      payee: v.name,
                      vendor: v.id,
                      project: matchingJobs.length === 1 ? String(matchingJobs[0].id) : (matchingJobs.some(j => String(j.id) === String(prev.project)) ? prev.project : '')
                    }))
                  }
                }}
                vendors={vendors}
                isDarkMode={isDarkMode}
                compact={true}
                showPayable={false}
              />
            </div>

            {/* Project / Job Order */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="cred-form-label" style={{ marginBottom: 0, color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Project / Job Order</label>
                {expenseFormData.project && (
                  <button type="button" onClick={() => setExpenseFormData(prev => ({ ...prev, project: '' }))}
                    style={{ background: 'none', border: 'none', color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)', fontSize: '11px', cursor: 'pointer', padding: 0 }}>
                    ✕ Clear link
                  </button>
                )}
              </div>
              <CashbookSelect
                value={expenseFormData.project || ''}
                onChange={(val) => setExpenseFormData(prev => ({ ...prev, project: val }))}
                options={
                  (expenseFormData.vendor || expenseFormData.payee?.trim()) ? [
                    { id: '', label: expenseVendorJobOrders.length > 0 ? '-- Select Project / Job Order --' : '-- No Job Orders Available --' },
                    ...expenseVendorJobOrders.map(job => {
                      const orderNum = String(job.order_id || job.id || '').replace(/^#+/, '')
                      return { id: String(job.id), label: `#${orderNum} — ${job.title || 'Job #' + job.id}${job.customer_name ? ` (Client: ${job.customer_name})` : ''}` }
                    })
                  ] : [
                    { id: '', label: 'Select project (optional)' },
                    ...(jobOrdersList.length > 0 ? jobOrdersList : jobOrders).map(job => {
                      const orderNum = String(job.order_id || job.id || '').replace(/^#+/, '')
                      return { id: String(job.id), label: `#${orderNum} — ${job.title || 'Job #' + job.id}${job.customer_name ? ` (Client: ${job.customer_name})` : ''}` }
                    })
                  ]
                }
                variant="modal-field"
                isDark={isDarkMode}
                clearable={true}
              />
              {(() => {
                const currentJobId = expenseFormData.project
                if (!currentJobId) return null
                const allJobs = jobOrdersList.length > 0 ? jobOrdersList : jobOrders
                const selectedJob = allJobs.find(j => String(j.id) === String(currentJobId))
                if (!selectedJob) return null
                const totalAmt = parseFloat(selectedJob.total_amount) || 0
                const vendorCosts = parseFloat(selectedJob.vendor_labor_costs || 0)
                const purchaseCosts = parseFloat(selectedJob.purchase_expenses || 0)
                const directCosts = vendorCosts + purchaseCosts
                return (
                  <div style={{ fontSize: '0.71rem', color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)', marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Total: <strong style={{ color: isDarkMode ? '#FFFFFF' : 'var(--text, #111)' }}>SAR {safeFormatAmount(totalAmt)}</strong> • Direct Costs: <strong style={{ color: isDarkMode ? '#FFFFFF' : 'var(--text, #111)' }}>SAR {safeFormatAmount(directCosts)}</strong>
                    {selectedJob.status && <span> • {selectedJob.status}</span>}
                  </div>
                )
              })()}
            </div>

            {/* Invoice / receipt */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="cred-form-label" style={{ marginBottom: 0, color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Invoice / receipt</label>
                <button type="button" onClick={() => setIsManualInvoiceInput(prev => !prev)}
                  style={{ background: 'none', border: 'none', color: isDarkMode ? '#60A5FA' : 'var(--accent, #0066FF)', fontSize: '0.78rem', fontWeight: '600', cursor: 'pointer', padding: 0 }}>
                  {isManualInvoiceInput ? 'Choose from list' : '+ Enter manual'}
                </button>
              </div>
              {isManualInvoiceInput ? (
                <input type="text" className="cred-input"
                  value={expenseFormData.invoice_number}
                  onChange={(e) => setExpenseFormData(prev => ({ ...prev, invoice_number: e.target.value }))}
                  placeholder="e.g. INV-2026-001"
                  autoFocus
                  style={{
                    height: '40px',
                    borderRadius: '12px',
                    background: isDarkMode ? '#141517' : '#FFFFFF',
                    color: isDarkMode ? '#FFFFFF' : '#111111',
                    border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                  }}
                />
              ) : (
                <CashbookSelect
                  value={expenseFormData.invoice_number || ''}
                  onChange={(val) => {
                    if (val === '__enter_manual__') { setIsManualInvoiceInput(true) }
                    else {
                      const invObj = invoicesList.find(i => String(i.invoice_number) === String(val))
                      setExpenseFormData(prev => ({
                        ...prev,
                        invoice_number: val,
                        ...(invObj?.job_order && !prev.project ? { project: String(invObj.job_order) } : {}),
                        ...(invObj?.customer_name && !prev.payee ? { payee: invObj.customer_name } : {})
                      }))
                    }
                  }}
                  options={[
                    { id: '', label: 'Select invoice (optional)' },
                    ...invoicesList.map(inv => {
                      const clientPart = inv.customer_name || inv.customer?.name || ''
                      const totalPart = inv.total_amount ? ` (${safeFormatAmount(inv.total_amount)} SAR)` : ''
                      return { id: inv.invoice_number, label: `${inv.invoice_number}${clientPart ? ` - ${clientPart}` : ''}${totalPart}` }
                    }),
                    { id: '__enter_manual__', label: '+ Enter manual / custom invoice #' }
                  ]}
                  variant="modal-field"
                  isDark={isDarkMode}
                  clearable={true}
                />
              )}
            </div>

            {/* Description */}
            <div>
              <label className="cred-form-label" style={{ color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Description</label>
              <input type="text" className="cred-input" placeholder="Optional brief description"
                value={expenseFormData.description}
                onChange={(e) => setExpenseFormData(prev => ({ ...prev, description: e.target.value }))}
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  background: isDarkMode ? '#141517' : '#FFFFFF',
                  color: isDarkMode ? '#FFFFFF' : '#111111',
                  border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                }}
              />
            </div>

            {/* Payment method */}
            <div style={{
              gridColumn: (expenseFormData.payment_method === 'Petty Cash' || expenseFormData.payment_method === 'Bank Transfer') ? '1' : '1 / -1'
            }}>
              <label className="cred-form-label" style={{ color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Payment method</label>
              <select className="cred-select"
                value={expenseFormData.payment_method}
                onChange={(e) => {
                  const mode = e.target.value
                  setExpenseFormData(prev => ({
                    ...prev,
                    payment_method: mode,
                    ...(mode === 'Bank Transfer' ? {
                      bank_account: prev.bank_account || (banks.length > 0 ? banks[0].id : ''),
                      bank_account_name: prev.bank_account_name || (banks.length > 0 ? banks[0].bank_name : '')
                    } : { bank_account: '', bank_account_name: '' }),
                    ...(mode === 'Petty Cash' ? {
                      petty_cash_account: prev.petty_cash_account || (pettyCashAccounts.length > 0 ? pettyCashAccounts[0].id : ''),
                      petty_cash_account_name: prev.petty_cash_account_name || (pettyCashAccounts.length > 0 ? pettyCashAccounts[0].name : '')
                    } : { petty_cash_account: '', petty_cash_account_name: '' })
                  }))
                }}
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  background: isDarkMode ? '#141517' : '#FFFFFF',
                  color: isDarkMode ? '#FFFFFF' : '#111111',
                  border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                }}
              >
                {PAYMENT_MODES.filter(m => m !== 'All').map(m => (
                  <option key={m} value={m} style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>{m}</option>
                ))}
              </select>
            </div>

            {/* Bank account (conditional) */}
            {expenseFormData.payment_method === 'Bank Transfer' && (
              <div>
                <label className="cred-form-label" style={{ color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Select Bank <span className="cred-required-dot" /></label>
                {banks.length === 0 ? (
                  <div style={{ fontSize: '0.78rem', color: '#ef4444', padding: '0.45rem 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={15} /><span>No active banks found in Banks module.</span>
                  </div>
                ) : (
                  <select className="cred-select" required
                    value={expenseFormData.bank_account || ''}
                    onChange={(e) => {
                      const selectedId = e.target.value
                      const bObj = banks.find(b => String(b.id) === String(selectedId))
                      setExpenseFormData(prev => ({ ...prev, bank_account: selectedId, bank_account_name: bObj?.bank_name || '' }))
                    }}
                    style={{
                      height: '40px',
                      borderRadius: '12px',
                      background: isDarkMode ? '#141517' : '#FFFFFF',
                      color: isDarkMode ? '#FFFFFF' : '#111111',
                      border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                    }}
                  >
                    <option value="" style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>-- Select Bank Account --</option>
                    {banks.map(b => (
                      <option key={b.id} value={b.id} style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>
                        {b.bank_name} {b.account_number ? `(${b.account_number})` : ''} - Balance: {safeFormatAmount(b.current_balance ?? b.balance ?? 0)} SAR
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Petty Cash account (conditional) */}
            {expenseFormData.payment_method === 'Petty Cash' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label className="cred-form-label" style={{ marginBottom: 0, color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Petty Cash <span className="cred-required-dot" /></label>
                  {!isAddingPettyCashAccount && (
                    <button type="button" onClick={() => { setIsAddingPettyCashAccount(true); setNewPettyCashAccountName(''); setNewPettyCashAccountHolder('') }}
                      style={{ background: 'none', border: 'none', color: isDarkMode ? '#60A5FA' : 'var(--accent, #0066FF)', fontSize: '0.76rem', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', padding: 0 }}>
                      <Plus size={12} strokeWidth={2.5} /> Add
                    </button>
                  )}
                </div>
                {isAddingPettyCashAccount ? (
                  <div style={{ background: isDarkMode ? '#181A1F' : 'var(--fill-ghost-hover, #F4F4F4)', border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)', borderRadius: '12px', padding: '0.65rem 0.75rem' }}>
                    <div style={{ fontSize: '0.74rem', fontWeight: '600', color: isDarkMode ? '#FFFFFF' : 'var(--text, #111)', marginBottom: '0.35rem' }}>Add Dedicated Petty Cash Account</div>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input type="text" className="cred-input"
                        value={newPettyCashAccountName}
                        onChange={(e) => setNewPettyCashAccountName(e.target.value)}
                        placeholder="Account name (e.g. Nizam PC)"
                        style={{ flex: 1, minWidth: '130px', height: '36px', background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111', border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)' }}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); handleCreatePettyCashAccountInline() }
                          else if (e.key === 'Escape') { setIsAddingPettyCashAccount(false); setNewPettyCashAccountName(''); setNewPettyCashAccountHolder('') }
                        }} />
                      <button type="button" onClick={handleCreatePettyCashAccountInline} disabled={savingPettyCashAccount || !newPettyCashAccountName.trim()}
                        className="cred-modal-submit-btn" style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem' }}>
                        {savingPettyCashAccount ? 'Saving...' : 'Save'}
                      </button>
                      <button type="button" onClick={() => { setIsAddingPettyCashAccount(false); setNewPettyCashAccountName(''); setNewPettyCashAccountHolder('') }}
                        className="cred-modal-cancel-btn" style={{ height: '36px', padding: '0 0.6rem', fontSize: '0.8rem' }}>✕</button>
                    </div>
                  </div>
                ) : (
                  <select className="cred-select" required
                    value={expenseFormData.petty_cash_account || selectedPettyCashAccountId || ''}
                    onChange={(e) => {
                      if (e.target.value === '__add_new__') { setIsAddingPettyCashAccount(true); setNewPettyCashAccountName(''); setNewPettyCashAccountHolder('') }
                      else {
                        const pId = e.target.value
                        const pObj = pettyCashAccounts.find(p => String(p.id) === String(pId))
                        setSelectedPettyCashAccountId(pId)
                        setExpenseFormData(prev => ({ ...prev, petty_cash_account: pId, petty_cash_account_name: pObj?.name || '' }))
                      }
                    }}
                    style={{
                      height: '40px',
                      borderRadius: '12px',
                      background: isDarkMode ? '#141517' : '#FFFFFF',
                      color: isDarkMode ? '#FFFFFF' : '#111111',
                      border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                    }}
                  >
                    <option value="" style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>-- Select Petty Cash Account / Person --</option>
                    {userPettyCashAccounts.map(a => (
                      <option key={a.id} value={a.id} style={{ background: isDarkMode ? '#141517' : '#FFFFFF', color: isDarkMode ? '#FFFFFF' : '#111111' }}>
                        {a.name} ({safeFormatAmount(a.balance || 0)} SAR)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Amount */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="cred-form-label" style={{ color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)' }}>Amount <span className="cred-required-dot" /></label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.85rem', fontWeight: '700', color: isDarkMode ? '#9CA3AF' : 'var(--text-muted, #8C8C8C)', pointerEvents: 'none' }}>SAR</span>
                <input type="text" required className="cred-input"
                  value={expenseFormData.amount}
                  onChange={(e) => setExpenseFormData(prev => ({ ...prev, amount: e.target.value }))}
                  placeholder="0.00"
                  style={{
                    paddingLeft: '3.1rem',
                    fontWeight: '700',
                    fontSize: '1rem',
                    height: '42px',
                    borderRadius: '12px',
                    background: isDarkMode ? '#141517' : '#FFFFFF',
                    color: isDarkMode ? '#FFFFFF' : '#111111',
                    border: isDarkMode ? '1px solid #282B32' : '1px solid var(--border, #E4E4E4)'
                  }} />
              </div>
            </div>
          </div>
        </form>
      </Modal>
    )
  }

  const renderExpensesSection = () => {
    // Strictly deduplicate expenses by ID first, excluding inter-account transfers
    const seenExpenseIds = new Set()
    const deduplicatedExpenses = expensesList.filter(item => {
      if (!item || item.id == null) return false
      if (isTransferExpense(item)) return false
      if (seenExpenseIds.has(item.id)) return false
      seenExpenseIds.add(item.id)
      return true
    })

    // Computed summary statistics using deduplicated expenses
    const totalExpensesAmount = deduplicatedExpenses.reduce((acc, curr) => acc + (parseFloat(curr.amount) || 0), 0)
    
    const projectExpenses = deduplicatedExpenses.filter(e => {
      const t = (e.type || '').toLowerCase()
      const c = (e.category || '').toLowerCase()
      // If type is explicitly salary, company, or venture, or category belongs to those, do not double-count in project
      if (['salary', 'company', 'venture'].includes(t)) return false
      const nonProjectCats = [
        ...(EXPENSE_CATEGORY_GROUPS.Salary || []),
        ...(EXPENSE_CATEGORY_GROUPS.Company || []),
        ...(EXPENSE_CATEGORY_GROUPS.Venture || [])
      ].map(x => x.toLowerCase())
      if (nonProjectCats.includes(c)) return false

      const pCats = (EXPENSE_CATEGORY_GROUPS.Project || []).map(x => x.toLowerCase())
      return t === 'project' || pCats.includes(c) || Boolean(e.job_order)
    })
    const projectExpensesAmount = projectExpenses.reduce((acc, curr) => acc + (parseFloat(curr.amount) || 0), 0)

    const salaryCompanyExpenses = deduplicatedExpenses.filter(e => {
      const t = (e.type || '').toLowerCase()
      const c = (e.category || '').toLowerCase()
      const scCats = [
        ...(EXPENSE_CATEGORY_GROUPS.Salary || []),
        ...(EXPENSE_CATEGORY_GROUPS.Company || [])
      ].map(x => x.toLowerCase())
      return ['salary', 'company'].includes(t) || scCats.includes(c)
    })
    const salaryCompanyExpensesAmount = salaryCompanyExpenses.reduce((acc, curr) => acc + (parseFloat(curr.amount) || 0), 0)

    const now = new Date()
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const thisMonthExpenses = deduplicatedExpenses.filter(e => (e.date || '').startsWith(currentMonthPrefix))
    const thisMonthExpensesAmount = thisMonthExpenses.reduce((acc, curr) => acc + (parseFloat(curr.amount) || 0), 0)

    // Filtered expenses list for table (matches category, type, and comprehensive search)
    const filteredExpenses = deduplicatedExpenses.filter(item => {
      if (expensesTypeFilter !== 'All') {
        const filterLower = expensesTypeFilter.toLowerCase()
        const itemType = (item.type || '').toLowerCase()
        const itemCat = (item.category || '').toLowerCase()
        const groupCats = (EXPENSE_CATEGORY_GROUPS[expensesTypeFilter] || []).map(c => c.toLowerCase())

        const matchesType = itemType === filterLower || (filterLower === 'company' && itemType === 'operational')
        const matchesCat = itemCat === filterLower || groupCats.includes(itemCat)
        const matchesProject = expensesTypeFilter === 'Project' && Boolean(item.job_order) && !['salary', 'company', 'venture'].includes(itemType)

        if (!matchesType && !matchesCat && !matchesProject) return false
      }
      if (expensesSearch.trim()) {
        const q = expensesSearch.toLowerCase().trim()
        const desc = (item.description || '').toLowerCase()
        const cat = (item.category || '').toLowerCase()
        const type = (item.type || '').toLowerCase()
        const payee = (item.custom_fields?.payee || item.vendor_name || item.vendor?.name || item.payee || '').toLowerCase()
        const inv = (item.custom_fields?.invoice_number || item.reference_number || '').toLowerCase()
        const notes = (item.notes || '').toLowerCase()
        const jobT = (item.job_order_title || (typeof item.job_order === 'object' ? item.job_order?.title : '') || '').toLowerCase()
        const jobN = (item.job_order_number || item.job_order_id || '').toLowerCase()
        const creator = (item.created_by_name || '').toLowerCase()
        return desc.includes(q) || cat.includes(q) || type.includes(q) || payee.includes(q) || inv.includes(q) || notes.includes(q) || jobT.includes(q) || jobN.includes(q) || creator.includes(q)
      }
      return true
    })

    // Helper to resolve time from entry fields or created_at timestamp
    const getExpenseTime = (item) => {
      if (item.time) return formatTimeDisplay(item.time)
      if (item.custom_fields?.time) return formatTimeDisplay(item.custom_fields.time)
      if (item.created_at) {
        try {
          const d = new Date(item.created_at)
          if (!isNaN(d.getTime())) {
            return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
          }
        } catch (e) {}
      }
      return ''
    }

    const getTypeBadgeStyle = (t) => {
      const typeLower = (t || '').toLowerCase()
      if (typeLower === 'project') return { bg: isDarkMode ? 'rgba(37, 99, 235, 0.2)' : '#eff6ff', text: isDarkMode ? '#93c5fd' : '#1d4ed8', border: isDarkMode ? '#1e3a8a' : '#bfdbfe' }
      if (typeLower === 'salary') return { bg: isDarkMode ? 'rgba(147, 51, 234, 0.2)' : '#faf5ff', text: isDarkMode ? '#d8b4fe' : '#7e22ce', border: isDarkMode ? '#581c87' : '#e9d5ff' }
      if (typeLower === 'venture') return { bg: isDarkMode ? 'rgba(217, 119, 6, 0.2)' : '#fffbeb', text: isDarkMode ? '#fcd34d' : '#b45309', border: isDarkMode ? '#78350f' : '#fde68a' }
      return { bg: isDarkMode ? '#1e2229' : '#f1f5f9', text: isDarkMode ? '#cbd5e1' : '#475569', border: isDarkMode ? '#2d3139' : '#e2e8f0' }
    }

    // Helper to sort recent entries first (newest date & time / created_at first, then ID descending)
    const sortedExpenses = [...filteredExpenses].sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : (a.date ? new Date(a.date).getTime() : 0)
      const timeB = b.created_at ? new Date(b.created_at).getTime() : (b.date ? new Date(b.date).getTime() : 0)
      if (timeB !== timeA) return timeB - timeA
      return (b.id || 0) - (a.id || 0)
    })

    const expPills = ['Project', 'Salary', 'Company', 'Venture', 'Other']

    const cardBg = isDarkMode ? '#121417' : '#ffffff'
    const borderColor = isDarkMode ? '#232528' : '#e2e8f0'
    const textPrimary = isDarkMode ? '#ffffff' : '#000000'
    const textMuted = isDarkMode ? '#8b9096' : '#64748b'
    const inputBg = isDarkMode ? '#17191d' : '#ffffff'
    const inputBorder = isDarkMode ? '#282b32' : '#e2e8f0'

    const fieldLabelStyle = {
      display: 'block',
      fontSize: '0.88rem',
      fontWeight: '700',
      color: textPrimary,
      marginBottom: '0.45rem',
      letterSpacing: '-0.01em'
    }

    const inputControlStyle = {
      width: '100%',
      height: '46px',
      padding: '0 0.95rem',
      borderRadius: '12px',
      border: `1px solid ${inputBorder}`,
      background: inputBg,
      color: textPrimary,
      fontSize: '0.92rem',
      fontFamily: 'inherit',
      outline: 'none',
      boxSizing: 'border-box',
      transition: 'border-color 0.15s ease, box-shadow 0.15s ease'
    }

    const selectArrowBg = 'url("data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2212%22%20height%3D%2212%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-width%3D%222.5%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E")'

    const activeExpenseType = expenseFormData.type || 'Project'
    const activeGroupCategories = Array.from(new Set([
      ...(EXPENSE_CATEGORY_GROUPS[activeExpenseType] || EXPENSE_CATEGORY_GROUPS.Other),
      ...expenseCustomCategories,
      expenseFormData.category
    ].filter(Boolean)))

    return (
      <div style={{
        padding: isMobileScreen ? '0.75rem 0.75rem 5rem' : '1.25rem 2rem 3rem',
        maxWidth: '1440px',
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box',
        overflowY: 'auto'
      }}>
        {/* ========================================================= */}
        {/* COMPACT COMMAND HEADER WITH PROMINENT "+ ADD EXPENSE"     */}
        {/* ========================================================= */}
        <div style={{
          display: 'flex',
          flexDirection: isMobileScreen ? 'column' : 'row',
          alignItems: isMobileScreen ? 'flex-start' : 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.25rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h2 style={{
                fontSize: isMobileScreen ? '1.35rem' : '1.55rem',
                fontWeight: '800',
                color: textPrimary,
                margin: 0,
                letterSpacing: '-0.02em'
              }}>
                Expenses
              </h2>
            </div>
          </div>

          {/* Action Button: + Add Expense */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', width: isMobileScreen ? '100%' : 'auto' }}>
            <button
              type="button"
              id="btn-open-expense-modal"
              onClick={() => setIsExpenseModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '12px',
                padding: '0.65rem 1.25rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                boxShadow: isDarkMode ? '0 2px 12px rgba(255,255,255,0.1)' : '0 2px 10px rgba(15,23,42,0.15)',
                transition: 'all 0.15s ease',
                width: isMobileScreen ? '100%' : 'auto'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-1px)' }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)' }}
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Add Expense</span>
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* COMPACT KPI METRIC CARDS / MOBILE CAROUSEL                 */}
        {/* ========================================================= */}
        <MobileCardCarousel
          isMobile={isMobileScreen}
          isDarkMode={isDarkMode}
          desktopColumns={4}
          gap={isMobileScreen ? '0.65rem' : '1rem'}
          marginBottom={isMobileScreen ? '1rem' : '1.25rem'}
        >
          {/* Card 1: Total Expenses */}
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.15rem 1.25rem',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Total Expenses
              </span>
              <div style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: isDarkMode ? '#1a1c20' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: textPrimary
              }}>
                <LucideReceipt size={15} strokeWidth={2.2} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#f87171' : '#dc2626', letterSpacing: '-0.02em' }}>
              SAR {safeFormatAmount(totalExpensesAmount)}
            </div>
          </div>

          {/* Card 2: Project Costs */}
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.15rem 1.25rem',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Project Costs
              </span>
              <div style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: isDarkMode ? '#1a1c20' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: textPrimary
              }}>
                <Briefcase size={15} strokeWidth={2.2} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em' }}>
              SAR {safeFormatAmount(projectExpensesAmount)}
            </div>
          </div>

          {/* Card 3: Salary & Overheads */}
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.15rem 1.25rem',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Salary & Overheads
              </span>
              <div style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: isDarkMode ? '#1a1c20' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: textPrimary
              }}>
                <LucideUsers size={15} strokeWidth={2.2} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em' }}>
              SAR {safeFormatAmount(salaryCompanyExpensesAmount)}
            </div>
          </div>

          {/* Card 4: This Month */}
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            padding: isMobileScreen ? '0.75rem 0.95rem' : '1.15rem 1.25rem',
            minHeight: isMobileScreen ? '84px' : 'auto',
            height: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                This Month
              </span>
              <div style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: isDarkMode ? '#1a1c20' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: textPrimary
              }}>
                <Calendar size={15} strokeWidth={2.2} />
              </div>
            </div>
            <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em' }}>
              SAR {safeFormatAmount(thisMonthExpensesAmount)}
            </div>
          </div>
        </MobileCardCarousel>

        {/* ========================================================= */}
        {/* FILTER PILLS & SEARCH BAR ROW                             */}
        {/* ========================================================= */}
        {(() => {
          const allExpPills = ['All', 'Project', 'Salary', 'Company', 'Venture', 'Other']
          const getPillCount = (pill) => {
            if (pill === 'All') return deduplicatedExpenses.length
            const filterLower = pill.toLowerCase()
            return deduplicatedExpenses.filter(item => {
              const itemType = (item.type || '').toLowerCase()
              const itemCat = (item.category || '').toLowerCase()
              const groupCats = (EXPENSE_CATEGORY_GROUPS[pill] || []).map(c => c.toLowerCase())
              const matchesType = itemType === filterLower || (filterLower === 'company' && itemType === 'operational')
              const matchesCat = itemCat === filterLower || groupCats.includes(itemCat)
              const matchesProject = pill === 'Project' && Boolean(item.job_order) && !['salary', 'company', 'venture'].includes(itemType)
              return matchesType || matchesCat || matchesProject
            }).length
          }

          return (
            <div style={{
              display: 'flex',
              flexDirection: isMobileScreen ? 'column' : 'row',
              alignItems: isMobileScreen ? 'stretch' : 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              marginBottom: '1rem'
            }}>
              {/* Filter Pills / Mobile Dropdown */}
              {isMobileScreen ? (
                <div style={{ width: '100%' }}>
                  <CashbookSelect
                    value={expensesTypeFilter}
                    onChange={(val) => setExpensesTypeFilter(val)}
                    options={allExpPills.map(tab => ({
                      id: tab,
                      label: `${tab} (${getPillCount(tab)})`
                    }))}
                    variant="desktop-toolbar"
                    style={{ width: '100%' }}
                    isDark={isDarkMode}
                  />
                </div>
              ) : (
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  background: isDarkMode ? '#141517' : '#f1f5f9',
                  border: `1px solid ${borderColor}`,
                  padding: '3px',
                  borderRadius: '999px',
                  gap: '2px',
                  overflowX: 'auto'
                }}>
                  {allExpPills.map(tab => {
                    const active = expensesTypeFilter === tab
                    const count = getPillCount(tab)
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setExpensesTypeFilter(tab)}
                        style={{
                          background: active ? (isDarkMode ? '#ffffff' : '#0f172a') : 'transparent',
                          color: active ? (isDarkMode ? '#0c0d0e' : '#ffffff') : textMuted,
                          border: 'none',
                          borderRadius: '999px',
                          padding: '5px 14px',
                          fontSize: '0.78rem',
                          fontWeight: active ? '700' : '600',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          whiteSpace: 'nowrap',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px'
                        }}
                      >
                        <span>{tab}</span>
                        <span style={{
                          fontSize: '0.7rem',
                          padding: '1px 5px',
                          borderRadius: '999px',
                          background: active 
                            ? (isDarkMode ? '#232528' : 'rgba(255, 255, 255, 0.25)')
                            : (isDarkMode ? '#1c1e21' : '#e2e8f0'),
                          color: active ? '#ffffff' : textMuted,
                          fontWeight: '700'
                        }}>
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Search Bar */}
              <div style={{
                position: 'relative',
                width: isMobileScreen ? '100%' : '320px'
              }}>
                <Search size={15} style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: textMuted
                }} />
                <input
                  type="text"
                  value={expensesSearch}
                  onChange={(e) => setExpensesSearch(e.target.value)}
                  placeholder="Search expenses..."
                  style={{
                    width: '100%',
                    height: '38px',
                    padding: '0 2rem 0 2.35rem',
                    borderRadius: '10px',
                    border: `1px solid ${inputBorder}`,
                    background: inputBg,
                    color: textPrimary,
                    fontSize: '0.825rem',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
                {expensesSearch && (
                  <button
                    type="button"
                    onClick={() => setExpensesSearch('')}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: textMuted,
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          )
        })()}

          {/* Expenses Table / List */}
          {expensesLoading ? (
            <div style={{
              background: cardBg,
              border: `1px solid ${borderColor}`,
              borderRadius: '16px',
              padding: '2.5rem',
              textAlign: 'center',
              color: textMuted
            }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
              <div style={{ fontSize: '0.875rem', fontWeight: '600' }}>Loading expenses...</div>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div style={{
              background: cardBg,
              border: `1px solid ${borderColor}`,
              borderRadius: '16px',
              padding: '3.5rem 1.5rem',
              textAlign: 'center'
            }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: isDarkMode ? '#1a1c20' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
                color: textMuted
              }}>
                <LucideReceipt size={22} />
              </div>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: textPrimary, margin: '0 0 0.35rem' }}>
                No expenses found
              </h3>
              <p style={{ fontSize: '0.825rem', color: textMuted, margin: '0 0 1.25rem' }}>
                {expensesSearch || expensesTypeFilter !== 'All' 
                  ? 'No expenses matched your filter criteria.'
                  : 'Get started by recording your first expense entry'}
              </p>
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(true)}
                style={{
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0f172a' : '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.65rem 1.25rem',
                  fontSize: '0.85rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  boxShadow: isDarkMode ? '0 2px 12px rgba(255,255,255,0.1)' : '0 2px 10px rgba(15,23,42,0.15)'
                }}
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>Add Expense</span>
              </button>
            </div>
          ) : (
            <div style={{
              background: cardBg,
              border: `1px solid ${borderColor}`,
              borderRadius: '16px',
              overflow: 'hidden',
              boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)'
            }}>
              {isMobileScreen ? (
                /* Mobile Responsive Cards (Recent First) */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', padding: '0.75rem' }}>
                  {sortedExpenses.map((item) => {
                    const job = jobOrdersList.find(j => j.id === item.job_order)
                    const jobTitle = job?.title || item.job_order_title || (typeof item.job_order === 'object' ? item.job_order?.title : '')
                    const jobId = job?.order_id || item.job_order_number || item.job_order_id || ''
                    const payMethod = item.payment_method || item.payment_mode || item.custom_fields?.payment_method || 'Cash'
                    const channelAccount = item.custom_fields?.bank_account_name || item.bank_account_name || item.custom_fields?.petty_cash_account_name || item.petty_cash_account_name || ''
                    const payeeName = item.custom_fields?.payee || item.vendor_name || item.vendor?.name || item.payee || ''
                    const invoiceNum = item.custom_fields?.invoice_number || item.reference_number || ''
                    const isRecurring = item.custom_fields?.recurring && item.custom_fields.recurring !== 'No'
                    const expenseTime = getExpenseTime(item)
                    const displayType = item.type || (item.job_order ? 'Project' : 'Operational')
                    const displayCategory = item.category || 'General'
                    const typeStyle = getTypeBadgeStyle(displayType)
                    const cleanDescription = (item.description && item.description.trim() !== '0') 
                      ? item.description.trim() 
                      : (displayCategory !== 'General' ? `${displayCategory} Expense` : 'Operational Expense')

                    return (
                      <div
                        key={item.id}
                        style={{
                          background: isDarkMode ? '#131518' : '#f8fafc',
                          border: `1px solid ${borderColor}`,
                          borderRadius: '12px',
                          padding: '0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.55rem'
                        }}
                      >
                        {/* Header: Date + Time & Amount */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontWeight: '700', color: textPrimary, fontSize: '0.82rem' }}>
                              {formatDateDisplay(item.date)}
                            </span>
                            {expenseTime && (
                              <span style={{
                                fontSize: '0.7rem',
                                color: textMuted,
                                fontWeight: '600',
                                background: isDarkMode ? '#1e2229' : '#ffffff',
                                border: `1px solid ${borderColor}`,
                                padding: '1px 6px',
                                borderRadius: '5px'
                              }}>
                                {expenseTime}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.98rem', fontWeight: '800', color: isDarkMode ? '#f87171' : '#dc2626' }}>
                            - SAR {safeFormatAmount(item.amount)}
                          </span>
                        </div>

                        {/* Badges: Type & Category */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '700',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: typeStyle.bg,
                            color: typeStyle.text,
                            border: `1px solid ${typeStyle.border}`
                          }}>
                            {displayType}
                          </span>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '600',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: isDarkMode ? '#1e2229' : '#ffffff',
                            border: `1px solid ${borderColor}`,
                            color: textMuted
                          }}>
                            {displayCategory}
                          </span>
                          {invoiceNum && (
                            <span style={{ fontSize: '0.68rem', fontWeight: '600', color: textMuted }}>
                              #{invoiceNum}
                            </span>
                          )}
                        </div>

                        {/* Description & Note */}
                        <div>
                          <div style={{ fontSize: '0.825rem', fontWeight: '600', color: textPrimary }}>
                            {cleanDescription}
                          </div>
                          {item.notes && item.notes.trim() && (
                            <div style={{ fontSize: '0.72rem', color: textMuted, marginTop: '2px' }}>
                              Note: {item.notes}
                            </div>
                          )}
                          {isRecurring && (
                            <div style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: '600', marginTop: '2px' }}>
                              ↻ Recurring: {item.custom_fields.recurring}
                            </div>
                          )}
                        </div>

                        {/* Footer: Channel, Payee, Project, Delete */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingTop: '0.4rem',
                          borderTop: `1px solid ${isDarkMode ? '#22262d' : '#e2e8f0'}`,
                          fontSize: '0.72rem',
                          color: textMuted
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                            <span>{payMethod}{channelAccount ? ` • ${channelAccount}` : ''}</span>
                            {payeeName && <span>• Payee: <strong style={{ color: textPrimary }}>{payeeName}</strong></span>}
                            {jobTitle && <span>• Job: <strong style={{ color: isDarkMode ? '#93c5fd' : '#2563eb' }}>{jobId ? `[${jobId}] ` : ''}{jobTitle}</strong></span>}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(item.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: textMuted,
                              cursor: 'pointer',
                              padding: '2px'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                /* Desktop Table View (Recent First) */
                <div style={{ overflowX: 'auto', width: '100%', WebkitOverflowScrolling: 'touch' }}>
                  <table style={{
                    width: '100%',
                    minWidth: '940px',
                    borderCollapse: 'collapse',
                    textAlign: 'left',
                    fontSize: '0.825rem'
                  }}>
                    <thead>
                      <tr style={{
                        background: isDarkMode ? '#141517' : '#f8fafc',
                        borderBottom: `1px solid ${borderColor}`
                      }}>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>DATE & TIME</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>TYPE & CATEGORY</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em' }}>DESCRIPTION & PARTICULARS</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>PAYEE / VENDOR</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em' }}>PROJECT / JOB ORDER</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>PAYMENT CHANNEL</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right', whiteSpace: 'nowrap' }}>AMOUNT</th>
                        <th style={{ padding: '0.75rem 0.75rem', textAlign: 'center', width: '50px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedExpenses.map((item, idx) => {
                        const job = jobOrdersList.find(j => j.id === item.job_order)
                        const jobTitle = job?.title || item.job_order_title || (typeof item.job_order === 'object' ? item.job_order?.title : '')
                        const jobId = job?.order_id || item.job_order_number || item.job_order_id || ''
                        const payMethod = item.payment_method || item.payment_mode || item.custom_fields?.payment_method || 'Cash'
                        const channelAccount = item.custom_fields?.bank_account_name || item.bank_account_name || item.custom_fields?.petty_cash_account_name || item.petty_cash_account_name || ''
                        const payeeName = item.custom_fields?.payee || item.vendor_name || item.vendor?.name || item.payee || ''
                        const invoiceNum = item.custom_fields?.invoice_number || item.reference_number || ''
                        const isRecurring = item.custom_fields?.recurring && item.custom_fields.recurring !== 'No'
                        const expenseTime = getExpenseTime(item)
                        const displayType = item.type || (item.job_order ? 'Project' : 'Operational')
                        const displayCategory = item.category || 'General'
                        const typeStyle = getTypeBadgeStyle(displayType)
                        const cleanDescription = (item.description && item.description.trim() !== '0') 
                          ? item.description.trim() 
                          : (displayCategory !== 'General' ? `${displayCategory} Expense` : 'Operational Expense')

                        return (
                          <tr
                            key={item.id}
                            style={{
                              borderBottom: idx === sortedExpenses.length - 1 ? 'none' : `1px solid ${isDarkMode ? '#22262d' : '#f1f5f9'}`,
                              transition: 'background 0.15s ease'
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = isDarkMode ? '#1d2025' : '#f8fafc' }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                          >
                            {/* Date & Time */}
                            <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontWeight: '700', color: textPrimary, fontSize: '0.82rem' }}>
                                  {formatDateDisplay(item.date)}
                                </span>
                                {expenseTime && (
                                  <span style={{
                                    fontSize: '0.7rem',
                                    color: textMuted,
                                    fontWeight: '600',
                                    background: isDarkMode ? '#1e2229' : '#f1f5f9',
                                    border: `1px solid ${borderColor}`,
                                    padding: '1px 6px',
                                    borderRadius: '5px'
                                  }}>
                                    {expenseTime}
                                  </span>
                                )}
                              </div>
                              {invoiceNum ? (
                                <div style={{ fontSize: '0.72rem', color: textMuted, fontWeight: '600', marginTop: '3px' }}>
                                  Invoice: #{invoiceNum}
                                </div>
                              ) : item.reference_number ? (
                                <div style={{ fontSize: '0.72rem', color: textMuted, fontWeight: '600', marginTop: '3px' }}>
                                  Ref: #{item.reference_number}
                                </div>
                              ) : null}
                            </td>

                            {/* Type & Category */}
                            <td style={{ padding: '0.75rem 0.85rem' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                <span style={{
                                  fontSize: '0.7rem',
                                  fontWeight: '700',
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: typeStyle.bg,
                                  color: typeStyle.text,
                                  border: `1px solid ${typeStyle.border}`,
                                  whiteSpace: 'nowrap'
                                }}>
                                  {displayType}
                                </span>
                                <span style={{
                                  fontSize: '0.7rem',
                                  fontWeight: '600',
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: isDarkMode ? '#1e2229' : '#f8fafc',
                                  border: `1px solid ${borderColor}`,
                                  color: isDarkMode ? '#9ca3af' : '#475569',
                                  whiteSpace: 'nowrap'
                                }}>
                                  {displayCategory}
                                </span>
                              </div>
                            </td>

                            {/* Description & Particulars */}
                            <td style={{ padding: '0.75rem 0.85rem', maxWidth: '250px' }}>
                              <div style={{
                                fontWeight: '600',
                                color: textPrimary,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }} title={cleanDescription}>
                                {cleanDescription}
                              </div>
                              {item.notes && item.notes.trim() && (
                                <div style={{
                                  fontSize: '0.71rem',
                                  color: textMuted,
                                  marginTop: '2px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }} title={item.notes}>
                                  Note: {item.notes}
                                </div>
                              )}
                              {isRecurring && (
                                <div style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: '600', marginTop: '2px' }}>
                                  ↻ Recurring: {item.custom_fields.recurring}
                                </div>
                              )}
                              {item.created_by_name && (
                                <div style={{ fontSize: '0.68rem', color: isDarkMode ? '#555a62' : '#94a3b8', marginTop: '1px' }}>
                                  Logged by: {item.created_by_name}
                                </div>
                              )}
                            </td>

                            {/* Payee / Vendor */}
                            <td style={{ padding: '0.75rem 0.85rem', whiteSpace: 'nowrap' }}>
                              {payeeName ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <span style={{ fontWeight: '600', color: textPrimary }}>{payeeName}</span>
                                  {item.vendor && (
                                    <span style={{
                                      fontSize: '0.64rem',
                                      fontWeight: '700',
                                      padding: '1px 5px',
                                      borderRadius: '4px',
                                      background: isDarkMode ? '#1f242d' : '#f1f5f9',
                                      color: isDarkMode ? '#94a3b8' : '#64748b'
                                    }}>
                                      Vendor
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span style={{ color: textMuted }}>—</span>
                              )}
                            </td>

                            {/* Project / Job Order */}
                            <td style={{ padding: '0.75rem 0.85rem', maxWidth: '220px' }}>
                              {jobTitle ? (
                                <div style={{
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  color: isDarkMode ? '#93c5fd' : '#2563eb',
                                  fontWeight: '600',
                                  fontSize: '0.78rem'
                                }} title={`${jobId ? `[${jobId}] ` : ''}${jobTitle}`}>
                                  {jobId ? <span style={{ opacity: 0.85, fontWeight: '700', marginRight: '4px' }}>[{jobId}]</span> : null}
                                  {jobTitle}
                                </div>
                              ) : (
                                <span style={{ color: textMuted }}>—</span>
                              )}
                            </td>

                            {/* Payment Channel */}
                            <td style={{ padding: '0.75rem 0.85rem', whiteSpace: 'nowrap' }}>
                              <span style={{
                                fontSize: '0.74rem',
                                fontWeight: '600',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                background: isDarkMode ? '#1e2229' : '#f1f5f9',
                                color: isDarkMode ? '#cbd5e1' : '#334155',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                border: `1px solid ${borderColor}`
                              }}>
                                {payMethod}
                                {channelAccount && (
                                  <span style={{ opacity: 0.85, fontSize: '0.7rem', fontWeight: '500' }}>• {channelAccount}</span>
                                )}
                              </span>
                            </td>

                            {/* Amount */}
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <span style={{
                                fontSize: '0.96rem',
                                fontWeight: '800',
                                color: isDarkMode ? '#f87171' : '#dc2626',
                                letterSpacing: '-0.01em'
                              }}>
                                - SAR {safeFormatAmount(item.amount)}
                              </span>
                            </td>

                            {/* Action */}
                            <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(item.id)}
                                title="Delete expense"
                                style={{
                                  width: '30px',
                                  height: '30px',
                                  borderRadius: '8px',
                                  border: `1px solid ${borderColor}`,
                                  background: isDarkMode ? '#1e2025' : '#ffffff',
                                  color: isDarkMode ? '#9ca3af' : '#64748b',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.color = '#ef4444'
                                  e.currentTarget.style.borderColor = '#fca5a5'
                                  e.currentTarget.style.background = isDarkMode ? '#2d1515' : '#fef2f2'
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.color = isDarkMode ? '#9ca3af' : '#64748b'
                                  e.currentTarget.style.borderColor = borderColor
                                  e.currentTarget.style.background = isDarkMode ? '#1e2025' : '#ffffff'
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        {/* ========================================================= */}
        {/* EXPENSE MODAL FORM (APPEARS ON CLICKING "ADD EXPENSE")    */}
        {/* ========================================================= */}
        {renderExpenseModal()}
      </div>
    )
  }

  // =========================================================
  // VENDORS MODULE SECTION (DESIGNED LIKE CUSTOMERS & EXPENSES)
  // =========================================================
  // =========================================================
  // EXISTING VENDOR MODAL FORM (ADD / EDIT)
  // =========================================================
  const renderVendorModal = () => {
    if (!isVendorModalOpen || typeof document === 'undefined') return null

    const cardBg = isDarkMode ? '#121417' : '#ffffff'
    const borderColor = isDarkMode ? '#232528' : '#e2e8f0'
    const textPrimary = isDarkMode ? '#ffffff' : '#0f172a'
    const textMuted = isDarkMode ? '#8b9096' : '#64748b'
    const inputBg = isDarkMode ? '#17191d' : '#f8fafc'
    const inputBorder = isDarkMode ? '#282b32' : '#cbd5e1'

    const fieldLabelStyle = {
      display: 'flex',
      alignItems: 'center',
      fontSize: '12px',
      fontWeight: '500',
      color: 'var(--text-muted, #8C8C8C)',
      marginBottom: '6px',
      letterSpacing: '-0.01em'
    }

    const inputControlStyle = {
      width: '100%',
      height: '46px',
      padding: '0 0.95rem',
      borderRadius: '12px',
      border: `1px solid ${inputBorder}`,
      background: inputBg,
      color: textPrimary,
      fontSize: '0.92rem',
      fontFamily: 'inherit',
      outline: 'none',
      boxSizing: 'border-box',
      transition: 'border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease'
    }

    return createPortal(
          <div
            className="modal-overlay cb-modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            style={{
              position: 'fixed',
              inset: 0,
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: '100%',
              height: '100%',
              background: isDarkMode ? 'rgba(0, 0, 0, 0.75)' : 'rgba(11, 27, 68, 0.50)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 99999,
              display: 'flex',
              alignItems: isMobileScreen ? 'flex-end' : 'center',
              justifyContent: 'center',
              padding: isMobileScreen ? 0 : '1.5rem',
              boxSizing: 'border-box',
              animation: 'mobileBackdropFade 0.2s ease'
            }}
          >
            <div
              className="modal-container cb-expense-modal-sheet"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: cardBg,
                colorScheme: isDarkMode ? 'dark' : 'light',
                border: '1px solid var(--border, #E4E4E4)',
                borderTop: isMobileScreen ? (isDarkMode ? '1px solid #282a2e' : '1px solid #E8ECF5') : undefined,
                borderRadius: '24px',
                padding: isMobileScreen 
                  ? '0.75rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom, 16px)) 1.25rem' 
                  : '2rem',
                boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)',
                maxWidth: isMobileScreen ? '100%' : '520px',
                width: '100%',
                maxHeight: isMobileScreen ? '90vh' : 'min(90vh, 720px)',
                overflowX: 'hidden',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                position: 'relative',
                margin: isMobileScreen ? 0 : 'auto',
                boxSizing: 'border-box',
                animation: isMobileScreen ? 'mobileSheetSlideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1)' : 'modalScale 0.22s var(--ease-out)'
              }}
            >
              {/* Close Button Top Right */}
              <button
                type="button"
                onClick={() => setIsVendorModalOpen(false)}
                style={{
                  position: 'absolute',
                  top: isMobileScreen ? '1rem' : '1.5rem',
                  right: isMobileScreen ? '1rem' : '1.5rem',
                  background: isDarkMode ? '#1e2025' : '#f1f5f9',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: textMuted,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  zIndex: 10
                }}
              >
                <X size={16} />
              </button>

              <div style={{ marginBottom: '1.25rem' }}>
                <h3 style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  color: textPrimary,
                  margin: '0 0 0.25rem',
                  letterSpacing: '-0.02em'
                }}>
                  {editingVendor ? 'Edit Vendor' : 'Add New Vendor'}
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: textMuted }}>
                  Record supplier contact details and track payable accounts
                </p>
              </div>

              {vendorFormError && (
                <div style={{
                  background: isDarkMode ? 'rgba(239,68,68,0.15)' : '#fee2e2',
                  border: '1px solid #ef4444',
                  borderRadius: '10px',
                  padding: '0.65rem 0.85rem',
                  color: '#ef4444',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  marginBottom: '1rem'
                }}>
                  {vendorFormError}
                </div>
              )}

              <form onSubmit={handleSubmitVendor} autoComplete="off">
                {/* Vendor Contact Name */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Vendor Contact Name *</label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={vendorFormData.name}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, name: e.target.value }))}
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                    autoFocus
                  />
                </div>

                {/* Company Name */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Company / Supplier Name</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={vendorFormData.company}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, company: e.target.value }))}
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Phone */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Phone Number</label>
                  <input
                    type="tel"
                    autoComplete="off"
                    value={vendorFormData.phone}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, phone: e.target.value }))}
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Email */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Email Address</label>
                  <input
                    type="email"
                    autoComplete="off"
                    value={vendorFormData.email}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, email: e.target.value }))}
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Due Amount / Opening Balance */}
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                    <label style={{ ...fieldLabelStyle, marginBottom: 0 }}>
                      Due Amount (SAR)
                    </label>
                    <span style={{ fontSize: '0.72rem', color: textMuted, fontWeight: '600' }}>
                      {editingVendor ? 'Payable balance' : 'Initial opening payable'}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    autoComplete="off"
                    value={vendorFormData.opening_balance}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, opening_balance: e.target.value }))}
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.72rem', color: textMuted }}>
                    {editingVendor
                      ? 'Adjust opening payable due balance owed to this supplier.'
                      : 'Initial outstanding payable amount owed to this supplier before disbursements.'}
                  </p>
                </div>

                {/* Salesman */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Salesman</label>
                  <select
                    value={customerFormData.salesperson || ''}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, salesperson: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  >
                    <option value="">-- Select Salesman (Optional) --</option>
                    {salesmen
                      .filter(s => s.is_active !== false || String(s.id) === String(customerFormData.salesperson))
                      .map(s => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}{s.phone ? ` (${s.phone})` : ''}{s.is_active === false ? ' [Inactive]' : ''}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Address */}
                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={fieldLabelStyle}>Address / Location</label>
                  <textarea
                    rows={3}
                    autoComplete="off"
                    value={vendorFormData.address}
                    onChange={(e) => setVendorFormData(prev => ({ ...prev, address: e.target.value }))}
                    style={{
                      ...inputControlStyle,
                      height: 'auto',
                      minHeight: '85px',
                      padding: '0.75rem 0.95rem',
                      resize: 'vertical'
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={vendorSubmitting}
                  className="cred-modal-submit-btn"
                  style={{
                    width: '100%',
                    height: '42px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem'
                  }}
                >
                  {vendorSubmitting ? (
                    <>
                      <RefreshCw size={18} className="animate-spin" />
                      <span>Saving vendor...</span>
                    </>
                  ) : (
                    <span>{editingVendor ? 'Update Vendor' : 'Save Vendor'}</span>
                  )}
                </button>
              </form>
            </div>
          </div>,
          document.body
    )
  }

  // =========================================================
  // RENDER VENDORS SECTION (DEDICATED CASHBOOK MODULE)
  // =========================================================
  const renderVendorsSection = () => {
    return (
      <CredVendorsView
        isMobile={isMobileScreen}
        vendors={vendors}
        vendorSummary={vendorSummary}
        isLoading={vendorsLoading}
        isDarkMode={isDarkMode}
        onAddVendor={() => handleOpenVendorModal()}
        onEditVendor={(v) => handleOpenVendorModal(v)}
        onDeleteVendor={handleDeleteVendor}
        onNavigate={(tab, params) => navigateToTab(tab, params)}
      />
    )
  }

  // =========================================================
  // =========================================================
  // EXISTING CUSTOMER MODAL FORM (ADD / EDIT)
  // =========================================================
  const renderCustomerModal = () => {
    if (!isCustomerModalOpen || typeof document === 'undefined') return null

    const cardBg = isDarkMode ? '#121417' : '#ffffff'
    const borderColor = isDarkMode ? '#232528' : '#e2e8f0'
    const textPrimary = isDarkMode ? '#ffffff' : '#0f172a'
    const textMuted = isDarkMode ? '#8b9096' : '#64748b'
    const inputBg = isDarkMode ? '#17191d' : '#f8fafc'
    const inputBorder = isDarkMode ? '#282b32' : '#cbd5e1'

    const fieldLabelStyle = {
      display: 'flex',
      alignItems: 'center',
      fontSize: '12px',
      fontWeight: '500',
      color: 'var(--text-muted, #8C8C8C)',
      marginBottom: '6px',
      letterSpacing: '-0.01em'
    }

    const inputControlStyle = {
      width: '100%',
      height: '46px',
      padding: '0 0.95rem',
      borderRadius: '12px',
      border: `1px solid ${inputBorder}`,
      background: inputBg,
      color: textPrimary,
      fontSize: '0.92rem',
      fontFamily: 'inherit',
      outline: 'none',
      boxSizing: 'border-box',
      transition: 'border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease'
    }

    return createPortal(
          <div
            className="modal-overlay cb-modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            style={{
              position: 'fixed',
              inset: 0,
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: '100%',
              height: '100%',
              background: isDarkMode ? 'rgba(0, 0, 0, 0.75)' : 'rgba(11, 27, 68, 0.50)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 99999,
              display: 'flex',
              alignItems: isMobileScreen ? 'flex-end' : 'center',
              justifyContent: 'center',
              padding: isMobileScreen ? 0 : '1.5rem',
              boxSizing: 'border-box',
              animation: 'mobileBackdropFade 0.2s ease'
            }}
          >
            <div
              className="modal-container cb-expense-modal-sheet"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: cardBg,
                colorScheme: isDarkMode ? 'dark' : 'light',
                border: '1px solid var(--border, #E4E4E4)',
                borderTop: isMobileScreen ? (isDarkMode ? '1px solid #282a2e' : '1px solid #E8ECF5') : undefined,
                borderRadius: '24px',
                padding: isMobileScreen 
                  ? '0.75rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom, 16px)) 1.25rem' 
                  : '2rem',
                boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)',
                maxWidth: isMobileScreen ? '100%' : '520px',
                width: '100%',
                maxHeight: isMobileScreen ? '90vh' : 'min(90vh, 720px)',
                overflowX: 'hidden',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                position: 'relative',
                margin: isMobileScreen ? 0 : 'auto',
                boxSizing: 'border-box',
                animation: isMobileScreen ? 'mobileSheetSlideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1)' : 'modalScale 0.22s var(--ease-out)'
              }}
            >
              {/* Close Button Top Right */}
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                style={{
                  position: 'absolute',
                  top: isMobileScreen ? '1rem' : '1.5rem',
                  right: isMobileScreen ? '1rem' : '1.5rem',
                  background: isDarkMode ? '#1e2025' : '#f1f5f9',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: textMuted,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  zIndex: 10
                }}
              >
                <X size={16} />
              </button>

              <div style={{ marginBottom: '1.25rem' }}>
                <h3 style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  color: textPrimary,
                  margin: '0 0 0.25rem',
                  letterSpacing: '-0.02em'
                }}>
                  {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: textMuted }}>
                  Record client contact details and track account ledger
                </p>
              </div>

              {customerFormError && (
                <div style={{
                  background: isDarkMode ? 'rgba(239,68,68,0.15)' : '#fee2e2',
                  border: '1px solid #ef4444',
                  borderRadius: '10px',
                  padding: '0.65rem 0.85rem',
                  color: '#ef4444',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  marginBottom: '1rem'
                }}>
                  {customerFormError}
                </div>
              )}

              <form onSubmit={handleSubmitCustomer} autoComplete="off">
                {/* Name */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Customer Name *</label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={customerFormData.name}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                    autoFocus
                  />
                </div>

                {/* Company Name */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Company Name</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={customerFormData.company_name || ''}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, company_name: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Phone */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Phone Number</label>
                  <input
                    type="tel"
                    autoComplete="off"
                    value={customerFormData.phone}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, phone: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Email */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Email Address</label>
                  <input
                    type="email"
                    autoComplete="off"
                    value={customerFormData.email}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, email: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Salesman */}
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Salesman</label>
                  <select
                    value={customerFormData.salesperson || ''}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, salesperson: e.target.value }))}
                    className="cb-customer-modal-input"
                    style={inputControlStyle}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  >
                    <option value="">-- Select Salesman (Optional) --</option>
                    {salesmen
                      .filter(s => s.is_active !== false || String(s.id) === String(customerFormData.salesperson))
                      .map(s => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}{s.phone ? ` (${s.phone})` : ''}{s.is_active === false ? ' [Inactive]' : ''}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Address */}
                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={fieldLabelStyle}>Address / Notes</label>
                  <textarea
                    rows={3}
                    autoComplete="off"
                    value={customerFormData.address}
                    onChange={(e) => setCustomerFormData(prev => ({ ...prev, address: e.target.value }))}
                    className="cb-customer-modal-textarea"
                    style={{
                      ...inputControlStyle,
                      height: 'auto',
                      minHeight: '85px',
                      padding: '0.75rem 0.95rem',
                      resize: 'vertical'
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#1a1d22' : '#ffffff'
                      e.currentTarget.style.borderColor = isDarkMode ? '#3b82f6' : '#2563eb'
                      e.currentTarget.style.boxShadow = isDarkMode ? '0 0 0 3px rgba(59, 130, 246, 0.25)' : '0 0 0 3px rgba(37, 99, 235, 0.15)'
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.background = isDarkMode ? '#17191d' : '#f8fafc'
                      e.currentTarget.style.borderColor = isDarkMode ? '#282b32' : '#cbd5e1'
                      e.currentTarget.style.boxShadow = 'none'
                    }}
                  />
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={customerSubmitting}
                  className="cred-modal-submit-btn"
                  style={{
                    width: '100%',
                    height: '42px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem'
                  }}
                >
                  {customerSubmitting ? (
                    <>
                      <RefreshCw size={18} className="animate-spin" />
                      <span>Saving customer...</span>
                    </>
                  ) : (
                    <span>{editingCustomer ? 'Update Customer' : 'Save Customer'}</span>
                  )}
                </button>
              </form>
            </div>
          </div>,
          document.body
    )
  }

  // =========================================================
  // RENDER CUSTOMERS SECTION (DEDICATED CASHBOOK MODULE)
  // =========================================================
  const renderCustomersSection = () => {
    return (
      <CredCustomersView
        isMobile={isMobileScreen}
        customers={customers}
        isLoading={customersLoading}
        isDarkMode={isDarkMode}
        onAddCustomer={() => handleOpenCustomerModal()}
        onEditCustomer={(c) => handleOpenCustomerModal(c)}
        onDeleteCustomer={handleDeleteCustomer}
        onNavigate={(tab, params) => navigateToTab(tab, params)}
      />
    )
  }

  // =========================================================
  // SALESMAN MODAL FORM (ADD / EDIT)
  // =========================================================
  const renderSalesmanModal = () => {
    if (!isSalesmanModalOpen || typeof document === 'undefined') return null

    const cardBg = isDarkMode ? '#121417' : '#ffffff'
    const borderColor = isDarkMode ? '#232528' : '#e2e8f0'
    const textPrimary = isDarkMode ? '#ffffff' : '#0f172a'
    const textMuted = isDarkMode ? '#8b9096' : '#64748b'
    const inputBg = isDarkMode ? '#17191d' : '#f8fafc'
    const inputBorder = isDarkMode ? '#282b32' : '#cbd5e1'

    const fieldLabelStyle = {
      display: 'flex',
      alignItems: 'center',
      fontSize: '12px',
      fontWeight: '500',
      color: 'var(--text-muted, #8C8C8C)',
      marginBottom: '6px',
      letterSpacing: '-0.01em'
    }

    const inputControlStyle = {
      width: '100%',
      height: '46px',
      padding: '0 0.95rem',
      borderRadius: '12px',
      border: `1px solid ${inputBorder}`,
      background: inputBg,
      color: textPrimary,
      fontSize: '0.92rem',
      fontFamily: 'inherit',
      outline: 'none',
      boxSizing: 'border-box',
      transition: 'border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease'
    }

    return createPortal(
      <div
        className="modal-overlay cb-modal-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        style={{
          position: 'fixed',
          inset: 0,
          background: isDarkMode ? 'rgba(0, 0, 0, 0.75)' : 'rgba(11, 27, 68, 0.50)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: isMobileScreen ? 'flex-end' : 'center',
          justifyContent: 'center',
          padding: isMobileScreen ? 0 : '1.5rem',
          boxSizing: 'border-box'
        }}
      >
        <div
          className="modal-container cb-expense-modal-sheet"
          onClick={(e) => e.stopPropagation()}
          style={{
            background: cardBg,
            border: '1px solid var(--border, #E4E4E4)',
            borderRadius: '24px',
            padding: isMobileScreen ? '1rem 1.25rem 2rem' : '2rem',
            boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)',
            maxWidth: isMobileScreen ? '100%' : '500px',
            width: '100%',
            position: 'relative',
            boxSizing: 'border-box'
          }}
        >
          {/* Close Button Top Right */}
          <button
            type="button"
            onClick={() => setIsSalesmanModalOpen(false)}
            style={{
              position: 'absolute',
              top: '1.25rem',
              right: '1.25rem',
              background: isDarkMode ? '#1e2025' : '#f1f5f9',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: textMuted,
              cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>

          <div style={{ marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: '800', color: textPrimary, margin: '0 0 0.25rem' }}>
              {editingSalesman ? 'Edit Salesman' : 'Add New Salesman'}
            </h3>
            <p style={{ margin: 0, fontSize: '0.8rem', color: textMuted }}>
              {editingSalesman ? 'Update sales representative contact details and commission' : 'Add a new sales representative to track deals and commissions'}
            </p>
          </div>

          {salesmanFormError && (
            <div style={{
              background: isDarkMode ? 'rgba(239, 68, 68, 0.12)' : '#fef2f2',
              border: '1px solid #fecaca',
              color: '#dc2626',
              borderRadius: '10px',
              padding: '0.65rem 0.85rem',
              fontSize: '0.825rem',
              marginBottom: '1rem'
            }}>
              {salesmanFormError}
            </div>
          )}

          <form onSubmit={handleSubmitSalesman}>
            {/* Salesman Name */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={fieldLabelStyle}>
                Salesman Full Name <span style={{ color: '#ef4444', marginLeft: '3px' }}>*</span>
              </label>
              <input
                type="text"
                autoComplete="off"
                placeholder="e.g. Rahul Dravid"
                value={salesmanFormData.name}
                onChange={(e) => setSalesmanFormData(prev => ({ ...prev, name: e.target.value }))}
                style={inputControlStyle}
                autoFocus
              />
            </div>

            {/* Phone Number */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={fieldLabelStyle}>Phone Number</label>
              <input
                type="tel"
                autoComplete="off"
                placeholder="e.g. +966 50 123 4567"
                value={salesmanFormData.phone}
                onChange={(e) => setSalesmanFormData(prev => ({ ...prev, phone: e.target.value }))}
                style={inputControlStyle}
              />
            </div>

            {/* Email Address */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={fieldLabelStyle}>Email Address</label>
              <input
                type="email"
                autoComplete="off"
                placeholder="e.g. sales@arabseason.net"
                value={salesmanFormData.email}
                onChange={(e) => setSalesmanFormData(prev => ({ ...prev, email: e.target.value }))}
                style={inputControlStyle}
              />
            </div>

            {/* Commission Rate (%) */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={fieldLabelStyle}>Commission Rate (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                placeholder="e.g. 5.00"
                value={salesmanFormData.commission_rate}
                onChange={(e) => setSalesmanFormData(prev => ({ ...prev, commission_rate: e.target.value }))}
                style={inputControlStyle}
              />
            </div>

            {/* Active Status Checkbox */}
            <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                id="salesman-is-active"
                checked={salesmanFormData.is_active}
                onChange={(e) => setSalesmanFormData(prev => ({ ...prev, is_active: e.target.checked }))}
                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#16a34a' }}
              />
              <label htmlFor="salesman-is-active" style={{ fontSize: '13px', fontWeight: 600, color: textPrimary, cursor: 'pointer' }}>
                Active Sales Representative
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={salesmanSubmitting}
              style={{
                width: '100%',
                height: '46px',
                borderRadius: '12px',
                border: 'none',
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                fontWeight: 700,
                fontSize: '0.92rem',
                cursor: salesmanSubmitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              {salesmanSubmitting ? (
                <>
                  <RefreshCw size={16} className="animate-spin" />
                  <span>Saving salesman...</span>
                </>
              ) : (
                <span>{editingSalesman ? 'Update Salesman' : 'Save Salesman'}</span>
              )}
            </button>
          </form>
        </div>
      </div>,
      document.body
    )
  }

  const getActiveDestination = () => {
    if (activeTab === 'ledger' || activeTab === 'home' || activeTab === 'cash_ledger') return 'HOME'
    if (activeTab === 'books' || activeTab === 'book') return 'BOOKS'
    if (activeTab === 'bank_dashboard') return 'OVERVIEW'
    if (['more', 'customers', 'vendors', 'salesmen', 'labour', 'job_orders', 'assigned_job_orders', 'enquiries', 'planning', 'bank_accounts', 'expenses', 'recycle_bin', 'customer_chart', 'vendor_price_chart', 'vendor_chart', 'labour_chart'].includes(activeTab)) return 'MORE'
    return 'HOME'
  }

  const navigateToTab = (tabName, extraParams = {}) => {
    setActiveTab(tabName)
    setSearchParams(prev => {
      const p = new URLSearchParams(prev)
      p.set('tab', tabName)
      Object.entries(extraParams).forEach(([k, v]) => {
        if (v === null || v === undefined) {
          p.delete(k)
        } else {
          p.set(k, v)
        }
      })
      return p
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSelectDestination = (dest, extraParams = {}) => {
    if (dest === 'HOME' || dest === 'ledger' || dest === 'home') {
      setSelectedBook(null)
      navigateToTab('ledger', { book: null, bookId: null })
    } else if (dest === 'BOOKS' || dest === 'books') {
      if (extraParams && (extraParams.book || extraParams.bookId)) {
        const targetBookId = extraParams.book || extraParams.bookId
        const found = books.find(b => String(b.id) === String(targetBookId))
        if (found) setSelectedBook(found)
        navigateToTab('books', { book: targetBookId, bookId: null })
      } else {
        setSelectedBook(null)
        navigateToTab('books', { book: null, bookId: null })
      }
    } else if (dest === 'OVERVIEW' || dest === 'bank_dashboard') {
      navigateToTab('bank_dashboard')
    } else if (dest === 'MORE' || dest === 'more') {
      if (!isMobileScreen) {
        navigateToTab('ledger')
      } else {
        navigateToTab('more')
      }
    } else {
      navigateToTab(dest, extraParams)
    }
  }

  const credTopBarProps = {
    currentUser: currentUser || user,
    filterLabel: duration === 'all' ? "all time ledger" : duration === 'today' ? "today's ledger" : "this month's ledger",
    onFilterClick: () => {
      const idx = DURATION_CHOICES.findIndex(d => d.id === duration)
      const nextChoice = DURATION_CHOICES[(idx + 1) % DURATION_CHOICES.length]
      setDuration(nextChoice.id)
      // notifications/filter info
    },
    onSearchClick: () => setActiveTab('more'),
    onLogout,
    isDarkMode,
    onToggleTheme: handleToggleDarkMode,
    unreadCount: 0
  }

  if (!hasAccess) {
    return <Navigate to="/accounting" replace />
  }

  return (
    <div 
      className={`cashbook-real-container theme-cashbook-pill ${isDarkMode ? 'cashbook-dark' : 'cashbook-light'}`} 
      data-theme-scope="cashbook-pill"
      data-theme={isDarkMode ? 'dark' : 'light'}
      style={{
        width: '100%',
        minHeight: 'calc(100vh - 50px)',
        background: 'var(--bg, #FFFFFF)',
        margin: 0,
        padding: 0,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        flex: 1
      }}
    >
      {/* ========================================================= */}
      {/* CRED DESIGN SYSTEM APP SHELL (DESKTOP & MOBILE RESTYLE)   */}
      {/* ========================================================= */}
      <AppShell
        currentUser={user}
        isMobile={isMobileScreen}
        activeDestination={getActiveDestination()}
        activeTab={activeTab}
        onSelectDestination={handleSelectDestination}
        onNavigate={(tab, extraParams) => handleSelectDestination(tab, extraParams)}
        onQuickAdd={() => setMobileActionMenuOpen(true)}
        onOpenCashIn={() => handleOpenEntryModal('in')}
        onOpenCashOut={() => handleOpenEntryModal('out')}
        onOpenTransfer={() => handleOpenTransferModal()}
        onRefresh={() => handleUniversalRefresh()}
        isRefreshing={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
        isDarkMode={isDarkMode}
        onToggleTheme={handleToggleDarkMode}
        onOpenMembers={() => setIsMembersModalOpen(true)}
        onOpenRecycleBin={() => navigateToTab('recycle_bin')}
        onOpenMyHistory={() => navigateToTab('my_history')}
        recycleBinCount={cashbookRecycleCount}
        topBarProps={credTopBarProps}
        counts={{
          expenses: expensesList.length,
          customers: customers.length,
          vendors: vendors.length,
          labour: pendingLabourers.length,
          salesmen: salesmen.length,
          jobOrders: jobOrdersList.length,
          accounts: banks.length + pettyCashAccounts.length,
          recycleBin: cashbookRecycleCount
        }}
        booksCount={books.length}
        books={books}
        selectedBook={selectedBook}
        selectedBookId={searchParams.get('book') || selectedBook?.id}
        onCreateBook={() => handleOpenBookModal()}
        moreBadge={null}
        breadcrumb={
          (activeTab === 'books' || activeTab === 'book') && searchParams.get('book') ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                id="cred-topstrip-book-back-btn"
                onClick={() => {
                  setSelectedBook(null)
                  navigateToTab('books', { book: null, bookId: null })
                }}
                title="back to books"
                aria-label="back to books"
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  border: '1px solid var(--border, #E4E4E4)',
                  background: 'var(--bg-panel, #FFFFFF)',
                  color: 'var(--text, #0A0A0A)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'border-color 0.15s, background-color 0.15s'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--text, #0A0A0A)' }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border, #E4E4E4)' }}
              >
                <ArrowLeft size={16} strokeWidth={2} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-muted, #8C8C8C)' }}>
                <Library size={14} strokeWidth={1.8} style={{ color: 'var(--text-muted, #8C8C8C)', flexShrink: 0 }} />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBook(null)
                    navigateToTab('books', { book: null, bookId: null })
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'var(--text-muted, #8C8C8C)',
                    fontWeight: 500,
                    transition: 'color 0.15s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text, #0A0A0A)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted, #8C8C8C)' }}
                >
                  books
                </button>
                <span style={{ opacity: 0.5 }}>/</span>
                <span style={{ fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>
                  {selectedBook?.name || (books.find(b => String(b.id) === String(searchParams.get('book')))?.name) || 'book'}
                </span>
              </div>
            </div>
          ) : null
        }
      >
        {activeTab === 'ledger' || activeTab === 'home' ? (
          <CredHomeView
            isMobile={isMobileScreen}
            kpi={credHomeKpi}
            transactions={credHomeKpi.filteredTransactions}
            banks={isCashStaff ? [] : banks}
            accounts={isCashStaff ? userPettyCashAccounts : [...banks, ...userPettyCashAccounts]}
            pettyCashAccounts={userPettyCashAccounts}
            duration={duration}
            onDurationChange={(d) => setDuration(d)}
            searchQuery={searchQuery}
            onSearchChange={(q) => setSearchQuery(q)}
            onExport={() => handleExportCSV()}
            isDarkMode={isDarkMode}
            onToggleTheme={handleToggleDarkMode}
            onOpenEntry={(e) => {
              setEditingEntry(e)
              handleOpenEntryModal(e.entry_type || 'in', e)
            }}
            onOpenCashIn={() => handleOpenEntryModal('in')}
            onOpenCashOut={() => handleOpenEntryModal('out')}
            onOpenTransfer={() => handleOpenTransferModal()}
            onRefresh={() => handleUniversalRefresh()}
            isRefreshing={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
            onOpenMembers={() => setIsMembersModalOpen(true)}
            onOpenRecycleBin={() => navigateToTab('recycle_bin')}
            recycleBinCount={cashbookRecycleCount}
            selectedScope={selectedPettyCashAccountId || '__all__'}
            onScopeChange={(id) => setSelectedPettyCashAccountId(id)}
            isLoading={allEntriesLoading}
            isCashStaff={isCashStaff}
            onPrintVoucher={(entry) => setPreviewVoucherData(buildEntryVoucherPayload(entry))}
            onOpenMyHistory={() => navigateToTab('my_history')}
          />
        ) : activeTab === 'books' || activeTab === 'book' ? (
          <CredBooksView
            isMobile={isMobileScreen}
            books={books}
            selectedBook={selectedBook}
            bookEntries={entries}
            allEntries={allCashEntries}
            onSelectBook={(b) => {
              setSelectedBook(b)
              if (b) {
                navigateToTab('books', { book: b.id, bookId: null })
                fetchLedger(b.id)
              } else {
                navigateToTab('books', { book: null, bookId: null })
              }
            }}
            onCreateBook={() => handleOpenBookModal()}
            onEditBook={(b) => handleOpenBookModal(b)}
            onOpenMembers={(b) => {
              if (b) setSelectedBook(b)
              setIsMembersModalOpen(true)
            }}
            onExportStatement={(b) => {
              if (b) setSelectedBook(b)
              handleExportCSV()
            }}
            onNewEntry={(b, type = 'in') => {
              if (b) setSelectedBook(b)
              handleOpenBookEntryModal(type)
            }}
            onOpenEntry={(e) => {
              handleOpenBookEntryModal(e.entry_type || 'in', e)
            }}
            onViewEntries={(b) => {
              setSelectedBook(b)
              navigateToTab('cash_ledger', { book: b?.id, bookId: null })
            }}
            onOpenCashIn={(b) => {
              if (b) setSelectedBook(b)
              handleOpenBookEntryModal('in')
            }}
            onOpenCashOut={(b) => {
              if (b) setSelectedBook(b)
              handleOpenBookEntryModal('out')
            }}
            onOpenTransfer={() => handleOpenTransferModal()}
            onRefresh={() => handleUniversalRefresh()}
            isRefreshing={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
            isDarkMode={isDarkMode}
            onToggleTheme={handleToggleDarkMode}
            onOpenRecycleBin={() => navigateToTab('recycle_bin')}
            recycleBinCount={cashbookRecycleCount}
            pettyCashAccounts={pettyCashAccounts}
            selectedScope={selectedPettyCashAccountId || '__all__'}
            onScopeChange={(id) => setSelectedPettyCashAccountId(id)}
            isLoading={loading}
          />
        ) : activeTab === 'bank_dashboard' ? (
            <CredOverviewView
            isMobile={isMobileScreen}
            netBalance={safeFormatAmount(totalCombinedBalance || bankFlowData?.total_bank_reserves || '0.00')}
            statement={{
              title: "Arab Season Treasury Position",
              subline: "real-time verified liquidity statement",
              dateRange: "current fiscal period",
              amount: safeFormatAmount(totalCombinedBalance || '0.00')
            }}
            kpis={{
              totalInflows: safeFormatAmount(bankFlowData?.total_company_inflows || bankFlowData?.total_bank_deposits || totalCompanyCashIn || '0.00'),
              creditDue: safeFormatAmount(customerSummary?.pending_balance || '0.00'),
              totalExpenses: safeFormatAmount(bankFlowData?.total_company_outflows || bankFlowData?.total_bank_withdrawals || totalCompanyCashOut || '0.00'),
              customersCount: customers.length,
              customersBalance: safeFormatAmount(customerSummary?.pending_balance || '0.00')
            }}
            latestTransactions={(bankFlowData?.transactions && bankFlowData.transactions.length > 0) ? bankFlowData.transactions : ((allCashEntries || []).filter(e => !isTransferFundEntry(e) && !isBookEntry(e)))}
            customers={customers}
            vendors={vendors}
            salesmen={salesmen}
            labourers={pendingLabourers}
            expensesList={expensesList}
            reportsAllEntries={reportsAllEntries}
            reportsEditedEntries={reportsEditedEntries}
            onOpenReportsAll={() => navigate('/reports?tab=all')}
            initialDrawer={searchParams.get('view')}
            onDrawerChange={(v) => {
              setSearchParams(prev => {
                const p = new URLSearchParams(prev)
                if (v) p.set('view', v)
                else p.delete('view')
                return p
              }, { replace: true })
            }}
            onNavigate={(tab, extraParams) => navigateToTab(tab, extraParams)}
            onNavigateSection={(sec, extraParams) => navigateToTab(sec, extraParams)}
            onViewAllTransactions={() => navigateToTab('ledger')}
            isLoading={allEntriesLoading || bankFlowLoading || customersLoading}
            onKpiClick={(type) => {
              if (type === 'customers') navigateToTab('customers')
              else if (type === 'expenses') navigateToTab('expenses')
              else navigateToTab(isMobileScreen ? 'ledger' : 'cash_ledger')
            }}
            onExport={() => handleExportCSV()}
            onOpenCashIn={() => handleOpenEntryModal('in')}
            onOpenCashOut={() => handleOpenEntryModal('out')}
            onOpenTransfer={() => handleOpenTransferModal()}
            onRefresh={() => handleUniversalRefresh()}
            isRefreshing={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
            isDarkMode={isDarkMode}
            onToggleTheme={handleToggleDarkMode}
            onOpenMembers={() => setIsMembersModalOpen(true)}
            onOpenRecycleBin={() => navigateToTab('recycle_bin')}
            recycleBinCount={cashbookRecycleCount}
            pettyCashAccounts={pettyCashAccounts}
            selectedScope={selectedPettyCashAccountId || '__all__'}
            onScopeChange={(id) => setSelectedPettyCashAccountId(id)}
            onPrintVoucher={(entry) => setPreviewVoucherData(buildEntryVoucherPayload(entry))}
          />
        ) : activeTab === 'more' ? (
          <CredMoreView
            isMobile={isMobileScreen}
            counts={{
              expenses: expensesList.length,
              customers: customers.length,
              vendors: vendors.length,
              labour: pendingLabourers.length,
              salesmen: salesmen.length,
              jobOrders: jobOrdersList.length,
              accounts: banks.length + pettyCashAccounts.length,
              recycleBin: cashbookRecycleCount
            }}
            onNavigateTab={(tabId) => navigateToTab(tabId)}
            onSearch={(term) => {
              setSearchQuery(term)
              navigateToTab('cash_ledger')
            }}
          />
        ) : activeTab === 'cash_ledger' ? (
          <CredCashLedgerView
            isMobile={isMobileScreen}
            entries={(filteredEntries && filteredEntries.length > 0 ? filteredEntries : (selectedBook ? entries : (allCashEntries || []).filter(e => !isBookEntry(e)))).filter(e => !isTransferFundEntry(e))}
            onBack={() => navigateToTab('ledger')}
            onOpenEntry={(e) => {
              setEditingEntry(e)
              handleOpenEntryModal(e.entry_type || 'in', e)
            }}
            onExportCSV={() => handleExportCSV()}
            activeFilter={typeFilter}
            activeCategory={categoryFilter}
            activeMode={modeFilter}
            onFilterChange={(kind) => {
              if (kind === 'filter') {
                setTypeFilter(prev => prev === 'all' ? 'in' : prev === 'in' ? 'out' : 'all')
              } else if (kind === 'category') {
                const idx = CATEGORIES.indexOf(categoryFilter)
                setCategoryFilter(CATEGORIES[(idx + 1) % CATEGORIES.length])
              } else if (kind === 'mode') {
                const idx = PAYMENT_MODES.indexOf(modeFilter)
                setModeFilter(PAYMENT_MODES[(idx + 1) % PAYMENT_MODES.length])
              }
            }}
          />
        ) : activeTab === 'customers' ? (
          <CredCustomersView
            isMobile={isMobileScreen}
            customers={customers}
            isLoading={customersLoading}
            isDarkMode={isDarkMode}
            onAddCustomer={() => handleOpenCustomerModal()}
            onEditCustomer={(c) => handleOpenCustomerModal(c)}
            onDeleteCustomer={handleDeleteCustomer}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'vendors' ? (
          <CredVendorsView
            isMobile={isMobileScreen}
            vendors={vendors}
            vendorSummary={vendorSummary}
            isLoading={vendorsLoading}
            isDarkMode={isDarkMode}
            onAddVendor={() => handleOpenVendorModal()}
            onEditVendor={(v) => handleOpenVendorModal(v)}
            onDeleteVendor={handleDeleteVendor}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'salesmen' ? (
          <CredSalesmenView
            isMobile={isMobileScreen}
            salesmen={salesmen}
            salesmenSummary={salesmenSummary}
            isLoading={salesmenLoading}
            isDarkMode={isDarkMode}
            onAddSalesman={() => handleOpenSalesmanModal()}
            onEditSalesman={(s) => handleOpenSalesmanModal(s)}
            onDeleteSalesman={handleDeleteSalesman}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'expenses' ? (
          <CredExpensesView
            isMobile={isMobileScreen}
            expenses={expensesList}
            expenseSummary={expenseSummary}
            jobOrders={jobOrdersList}
            isLoading={expensesLoading}
            isDarkMode={isDarkMode}
            onAddExpense={() => handleOpenEntryModal('out')}
            onDeleteExpense={handleDeleteExpense}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'bank_accounts' ? (
          <CredAccountsView
            isCashStaff={isCashStaff}
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
            banks={isCashStaff ? [] : banks}
            pettyCashAccounts={pettyCashAccounts}
            accountsFilterTab={isCashStaff && accountsFilterTab === 'banks' ? 'all' : (accountsFilterTab === 'salaries' ? 'banks' : accountsFilterTab)}
            onAccountsFilterTabChange={(tab) => {
              const nextTab = (isCashStaff && tab === 'banks') ? 'all' : (tab === 'salaries' ? 'banks' : tab)
              setAccountsFilterTab(nextTab)
            }}
            selectedAccountForStatement={selectedAccountForStatement}
            onSelectAccount={(acc) => {
              setSelectedAccountForStatement(acc)
              fetchAccountStatement(acc)
            }}
            statementData={statementData}
            statementLoading={statementLoading}
            statementFlowFilter={statementFlowFilter}
            onFlowFilterChange={(flow) => {
              setStatementFlowFilter(flow)
              fetchAccountStatement(selectedAccountForStatement, { flow })
            }}
            statementChannelFilter={statementChannelFilter}
            onChannelFilterChange={(channel) => {
              setStatementChannelFilter(channel)
              fetchAccountStatement(selectedAccountForStatement, { channel })
            }}
            statementSearchQuery={statementSearchQuery}
            onSearchChange={(query) => {
              setStatementSearchQuery(query)
              fetchAccountStatement(selectedAccountForStatement, { search: query })
            }}
            statementDateRangePreset={statementDateRangePreset}
            onPresetChange={(preset) => handleStatementPresetChange(preset)}
            onOpenTransfer={() => handleOpenTransferModal('petty_to_bank')}
            onAddBank={() => handleOpenBankModal()}
            onEditBank={(b) => handleOpenBankModal(b)}
            onDeleteBank={(id, name) => handleDeleteBank(id, name)}
            onAddPettyCash={() => handleOpenPettyCashAccountModal()}
            onEditPettyCash={(p) => handleOpenPettyCashAccountModal(p)}
            onDeletePettyCash={(id, name) => handleDeletePettyCashAccount(id, name)}
            onEditTransaction={handleEditAccountTransaction}
            onDeleteTransaction={handleDeleteAccountTransaction}
            onExportStatementCSV={handleExportStatementCSV}
            formatDateDisplay={formatDateDisplay}
            formatTimeDisplay={formatTimeDisplay}
            safeFormatAmount={safeFormatAmount}
          />
        ) : activeTab === 'labour' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '0 0 60px' }}>
            <CashbookLabour 
              isDarkMode={isDarkMode} 
              isMobileScreen={isMobileScreen} 
              initialLabourList={labourList}
              onRefreshLabour={fetchLabourList}
              onBack={() => setActiveTab('more')}
              onNavigate={(tab, params) => navigateToTab(tab, params)}
            />
          </div>
        ) : activeTab === 'enquiries' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '0 0 60px', width: '100%', boxSizing: 'border-box' }}>
            <Enquiries currentUser={currentUser || user} />
          </div>
        ) : activeTab === 'planning' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '0 0 60px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontWeight: 600, letterSpacing: '-0.02em', fontSize: '24px', margin: 0, color: 'var(--text, #0A0A0A)' }}>
                  Project Planning
                </h2>
              </div>
              <button
                type="button"
                onClick={() => officePlanningRef.current?.openCreateModal?.()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  height: '38px',
                  padding: '0 16px',
                  borderRadius: '999px',
                  border: 'none',
                  background: 'var(--text, #0A0A0A)',
                  color: 'var(--bg, #FFFFFF)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={15} strokeWidth={2.2} />
                <span>Create Project Plan</span>
              </button>
            </div>
            <ProjectPlanning ref={officePlanningRef} jobOrders={jobOrdersList} onRefreshJobs={fetchJobOrdersList} />
          </div>
        ) : activeTab === 'job_orders' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '0 0 60px', width: '100%', boxSizing: 'border-box' }}>
            <CashbookJobOrders
              isDarkMode={isDarkMode}
              isMobileScreen={isMobileScreen}
              currentUser={currentUser || user}
              customers={customers}
              vendors={vendors}
              banks={banks}
              pettyCashAccounts={pettyCashAccounts}
              books={books}
              initialJobOrders={jobOrdersList}
              onRefreshJobOrders={handleRefreshJobOrders}
              onBack={() => setActiveTab('more')}
              onNavigate={(tab, params) => navigateToTab(tab, params)}
            />
          </div>
        ) : activeTab === 'assigned_job_orders' ? (
          <CredAssignedJobOrdersView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            currentUser={currentUser || user}
            onBack={() => navigateToTab(isMobileScreen ? 'more' : 'job_orders')}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'customer_chart' ? (
          <CredCustomerChartView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            onBack={() => navigateToTab(isMobileScreen ? 'more' : 'customers')}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'vendor_price_chart' || activeTab === 'vendor_chart' ? (
          <CredVendorPriceChartView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            onBack={() => navigateToTab(isMobileScreen ? 'more' : 'vendors')}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'labour_chart' ? (
          <CredLabourChartView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            onBack={() => navigateToTab(isMobileScreen ? 'more' : 'labour')}
            onNavigate={(tab, params) => navigateToTab(tab, params)}
          />
        ) : activeTab === 'my_history' ? (
          <CredMyHistoryView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            currentUser={user}
            onBack={() => navigateToTab('ledger')}
          />
        ) : activeTab === 'recycle_bin' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '0 0 60px' }}>
            <RecycleBin 
              embedded={true} 
              cashbookOnly={true}
              module="cashbook" 
              isDarkMode={isDarkMode} 
              isMobile={isMobileScreen}
              onBack={() => setActiveTab('more')}
            />
          </div>
        ) : (
          <CredHomeView
            isMobile={isMobileScreen}
            kpi={credHomeKpi}
            transactions={credHomeKpi.filteredTransactions}
            banks={isCashStaff ? [] : banks}
            accounts={isCashStaff ? userPettyCashAccounts : [...banks, ...userPettyCashAccounts]}
            pettyCashAccounts={userPettyCashAccounts}
            duration={duration}
            onDurationChange={(d) => setDuration(d)}
            searchQuery={searchQuery}
            onSearchChange={(q) => setSearchQuery(q)}
            onExport={() => handleExportCSV()}
            isDarkMode={isDarkMode}
            onToggleTheme={handleToggleDarkMode}
            onOpenEntry={(e) => {
              setEditingEntry(e)
              handleOpenEntryModal(e.entry_type || 'in', e)
            }}
            onOpenCashIn={() => handleOpenEntryModal('in')}
            onOpenCashOut={() => handleOpenEntryModal('out')}
            onOpenTransfer={() => handleOpenTransferModal()}
            onRefresh={() => handleUniversalRefresh()}
            isRefreshing={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
            onOpenMembers={() => setIsMembersModalOpen(true)}
            onOpenRecycleBin={() => navigateToTab('recycle_bin')}
            recycleBinCount={cashbookRecycleCount}
            selectedScope={selectedPettyCashAccountId || '__all__'}
            onScopeChange={(id) => setSelectedPettyCashAccountId(id)}
            isLoading={allEntriesLoading}
            isCashStaff={isCashStaff}
            onPrintVoucher={(entry) => setPreviewVoucherData(buildEntryVoucherPayload(entry))}
            onOpenMyHistory={() => navigateToTab('my_history')}
          />
        )}
      </AppShell>
      {/* EXPENSE MODAL */}
      {renderExpenseModal()}
      {/* CUSTOMER MODAL */}
      {renderCustomerModal()}
      {/* VENDOR MODAL */}
      {renderVendorModal()}
      {/* SALESMAN MODAL */}
      {renderSalesmanModal()}

      {/* QUICK ACTION SLIDE-UP SHEET (MOBILE & DESKTOP) */}
      {mobileActionMenuOpen && (
        <>
          <div
            onClick={() => setMobileActionMenuOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.5)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 10050
            }}
          />
          <div
            style={{
              position: 'fixed',
              bottom: isMobileScreen ? 0 : '40px',
              left: isMobileScreen ? 0 : '50%',
              right: isMobileScreen ? 0 : 'auto',
              transform: isMobileScreen ? 'none' : 'translateX(-50%)',
              width: isMobileScreen ? '100%' : 'calc(100% - 32px)',
              maxWidth: isMobileScreen ? '100%' : '380px',
              background: isDarkMode ? '#121417' : '#FFFFFF',
              border: isDarkMode ? '1px solid #232528' : '1px solid #EAEAEA',
              borderRadius: isMobileScreen ? '24px 24px 0 0' : '24px',
              boxShadow: isDarkMode ? '0 -8px 40px rgba(0, 0, 0, 0.8)' : '0 -8px 32px rgba(0, 0, 0, 0.12)',
              padding: isMobileScreen ? '12px 18px calc(24px + env(safe-area-inset-bottom, 16px))' : '16px 18px',
              zIndex: 10060,
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              animation: isMobileScreen 
                ? 'credMobileSheetSlideUp 300ms cubic-bezier(0.32, 0.72, 0, 1)' 
                : 'credDesktopSheetSlideUp 200ms cubic-bezier(0.16, 1, 0.3, 1)',
              boxSizing: 'border-box'
            }}
          >
            {/* Grab handle for mobile */}
            {isMobileScreen && (
              <div style={{
                width: '36px',
                height: '4px',
                borderRadius: '2px',
                background: isDarkMode ? '#282B32' : '#E2E8F0',
                margin: '0 auto 8px',
                flexShrink: 0
              }} />
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #F1F5F9' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)' }}>
                RECORD TRANSACTION
              </span>
              <button
                type="button"
                onClick={() => setMobileActionMenuOpen(false)}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: isDarkMode ? '#1E2024' : '#F1F5F9',
                  border: 'none',
                  color: 'var(--text-muted, #8C8C8C)',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background-color 0.15s ease'
                }}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Option 1: Credit (Cash In) - Admins only */}
            {!isCashStaff && (
              <button
                type="button"
                onClick={() => {
                  setMobileActionMenuOpen(false)
                  handleOpenEntryModal('in')
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '16px',
                  background: isDarkMode ? '#181A1D' : '#F8FAFC',
                  border: isDarkMode ? '1px solid #26292E' : '1px solid #EDEDED',
                  color: 'var(--text, #0A0A0A)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background-color 0.15s ease, transform 0.1s ease',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#22252A' : '#F1F5F9'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#181A1D' : '#F8FAFC'}
              >
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  background: isDarkMode ? 'rgba(220, 38, 38, 0.18)' : '#DCFCE7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#16A34A',
                  flexShrink: 0
                }}>
                  <ArrowDownLeft size={18} strokeWidth={2.4} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.01em' }}>Credit (Cash In)</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Record customer payment or capital deposit</div>
                </div>
                <LucideChevronRight size={16} color="var(--text-muted, #8C8C8C)" style={{ flexShrink: 0 }} />
              </button>
            )}

            {/* Option 2: Debit (Expense / Cash Out) */}
            <button
              type="button"
              onClick={() => {
                setMobileActionMenuOpen(false)
                handleOpenEntryModal('out')
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 14px',
                borderRadius: '16px',
                background: isDarkMode ? '#181A1D' : '#F8FAFC',
                border: isDarkMode ? '1px solid #26292E' : '1px solid #EDEDED',
                color: 'var(--text, #0A0A0A)',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 0.15s ease, transform 0.1s ease',
                width: '100%',
                boxSizing: 'border-box'
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#22252A' : '#F1F5F9'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#181A1D' : '#F8FAFC'}
            >
              <div style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: isDarkMode ? 'rgba(220, 38, 38, 0.18)' : '#FEE2E2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#DC2626',
                flexShrink: 0
              }}>
                {isCashStaff ? <Plus size={18} strokeWidth={2.4} /> : <ArrowUpRight size={18} strokeWidth={2.4} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.01em' }}>
                  {isCashStaff ? 'Add Expense' : 'Debit (Cash Out)'}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isCashStaff ? 'Record company expense paid from your petty cash' : 'Record operational expense or payment'}
                </div>
              </div>
              <LucideChevronRight size={16} color="var(--text-muted, #8C8C8C)" style={{ flexShrink: 0 }} />
            </button>

            {/* Option 3: Transfer Funds - Admins only */}
            {!isCashStaff && (
              <button
                type="button"
                onClick={() => {
                  setMobileActionMenuOpen(false)
                  handleOpenTransferModal()
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '16px',
                  background: isDarkMode ? '#181A1D' : '#F8FAFC',
                  border: isDarkMode ? '1px solid #26292E' : '1px solid #EDEDED',
                  color: 'var(--text, #0A0A0A)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background-color 0.15s ease, transform 0.1s ease',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#22252A' : '#F1F5F9'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? '#181A1D' : '#F8FAFC'}
              >
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  background: isDarkMode ? 'rgba(99, 102, 241, 0.18)' : '#EEF2FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#6366F1',
                  flexShrink: 0
                }}>
                  <ArrowLeftRight size={18} strokeWidth={2.4} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.01em' }}>Transfer Funds</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Move money between Petty Cash & Banks</div>
                </div>
                <LucideChevronRight size={16} color="var(--text-muted, #8C8C8C)" style={{ flexShrink: 0 }} />
              </button>
            )}
          </div>
        </>
      )}

      {/* Legacy view container disabled for CRED design system */}
      {false && (
        <>
        <div className="cashbook-desktop-view">
        {/* ========================================================= */}
        {/* 1. LEFT SIDEBAR: DARK CASHBOOK DRAWER                      */}
        {/* ========================================================= */}
        <div className={`cashbook-sidebar ${mobileSidebarOpen ? 'mobile-open' : ''}`} style={{
          width: '260px',
          minWidth: '260px',
          background: isDarkMode ? '#090a0b' : '#ffffff',
          color: isDarkMode ? '#ffffff' : '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          borderRight: isDarkMode ? '1px solid #1c1e21' : '1px solid #e2e8f0',
          height: '100%',
          overflow: 'hidden',
          zIndex: 2000
        }}>
          {/* Mobile Drawer Header */}
          {isMobileScreen && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.95rem)',
              paddingBottom: '0.75rem',
              paddingLeft: '1.15rem',
              paddingRight: '1rem',
              borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #f1f5f9',
              background: isDarkMode ? '#090a0b' : '#ffffff',
              flexShrink: 0
            }}>
              <span style={{ fontSize: '0.9rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.01em' }}>
                {mobileSidebarMode === 'books' ? `Available Books (${books.length})` : ''}
              </span>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close Menu"
                style={{
                  background: isDarkMode ? '#1e2024' : '#f1f5f9',
                  border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                  color: isDarkMode ? '#cbd5e1' : '#64748b',
                  cursor: 'pointer',
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease'
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Create New Book Button - only in books mode on mobile, or always on desktop */}
          {(!isMobileScreen || mobileSidebarMode === 'books') && (
            <div style={{ padding: '1rem 1rem 0.75rem' }}>
              <button
                type="button"
                id="btn-create-book"
                onClick={() => {
                  if (isMobileScreen) setMobileSidebarOpen(false)
                  handleOpenBookModal()
                }}
                style={{
                  width: '100%',
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0c0d0e' : '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.65rem 1rem',
                  fontWeight: '700',
                  fontSize: '0.825rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? '0 2px 10px rgba(0,0,0,0.2)' : '0 2px 10px rgba(15,23,42,0.12)',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-1px)' }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)' }}
              >
                <Plus size={16} strokeWidth={2.5} />
                <span>Create New Book</span>
              </button>
            </div>
          )}

          {/* 3. Primary Navigation Menu - only in menu mode on mobile, or always on desktop */}
          {(!isMobileScreen || mobileSidebarMode === 'menu') && (
            <div style={{ padding: '0 0.85rem 0.65rem' }}>
            <div style={{
              fontSize: '0.66rem',
              fontWeight: '700',
              color: isDarkMode ? '#60646c' : '#94a3b8',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              padding: '0.25rem 0.65rem',
              marginBottom: '3px'
            }}>
              Menu
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
              {/* Cash Ledger Tab - on mobile this is available in the bottom navbar */}
              {!isMobileScreen && (
                <button
                  type="button"
                  id="btn-sidebar-ledger"
                  className="cb-hover-invert sidebar-nav-item"
                  onClick={() => {
                    setSelectedBook(null)
                    setActiveTab('ledger')
                    setMobileSidebarOpen(false)
                    setSearchParams(prev => {
                      const p = new URLSearchParams(prev)
                      p.set('tab', 'ledger')
                      p.delete('book')
                      p.delete('bookId')
                      return p
                    })
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.58rem 0.75rem',
                    borderRadius: '10px',
                    border: 'none',
                    fontWeight: activeTab === 'ledger' ? '700' : '600',
                    fontSize: '0.825rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    background: activeTab === 'ledger'
                      ? (isDarkMode ? '#1e2024' : '#0f172a')
                      : 'transparent',
                    color: activeTab === 'ledger'
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#475569'),
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <BookMarked size={16} strokeWidth={2.2} />
                    <span>Cash Ledger</span>
                  </div>
                </button>
              )}

              {/* Dashboard Tab - on mobile this is available in the bottom navbar as Overview */}
              {!isMobileScreen && (
                <button
                  type="button"
                  id="btn-sidebar-dashboard"
                  className="cb-hover-invert sidebar-nav-item"
                  onClick={() => {
                    setActiveTab('bank_dashboard')
                    setMobileSidebarOpen(false)
                    setSearchParams(prev => {
                      const p = new URLSearchParams(prev)
                      p.set('tab', 'bank_dashboard')
                      return p
                    })
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    padding: '0.58rem 0.75rem',
                    borderRadius: '10px',
                    border: 'none',
                    fontWeight: activeTab === 'bank_dashboard' ? '700' : '600',
                    fontSize: '0.825rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    background: activeTab === 'bank_dashboard' 
                      ? (isDarkMode ? '#1e2024' : '#0f172a')
                      : 'transparent',
                    color: activeTab === 'bank_dashboard'
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#475569'),
                    transition: 'all 0.15s ease'
                  }}
                >
                  <LayoutDashboard size={16} strokeWidth={2.2} />
                  <span>Dashboard</span>
                </button>
              )}

              {/* Expenses Tab */}
              <button
                type="button"
                id="btn-sidebar-expenses"
                className="cb-hover-invert sidebar-nav-item"
                onClick={() => {
                  setActiveTab('expenses')
                  setMobileSidebarOpen(false)
                  setSearchParams(prev => {
                    const p = new URLSearchParams(prev)
                    p.set('tab', 'expenses')
                    return p
                  })
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'expenses' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'expenses'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'expenses'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <LucideReceipt size={16} strokeWidth={2.2} />
                  <span>Expenses</span>
                </div>
                {expensesList.length > 0 && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'expenses' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'expenses' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {expensesList.length}
                  </span>
                )}
              </button>

              {/* Customers Tab */}
              <button
                type="button"
                id="btn-sidebar-customers"
                className="cb-hover-invert sidebar-nav-item"
                onClick={() => {
                  setActiveTab('customers')
                  setMobileSidebarOpen(false)
                  setSearchParams(prev => {
                    const p = new URLSearchParams(prev)
                    p.set('tab', 'customers')
                    return p
                  })
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'customers' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'customers'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'customers'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <LucideUsers size={16} strokeWidth={2.2} />
                  <span>Customers</span>
                </div>
                {customers.length > 0 && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'customers' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'customers' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {customers.length}
                  </span>
                )}
              </button>

              {/* Vendors */}
              <button
                type="button"
                id="sidebar-nav-vendors"
                onClick={() => {
                  setSelectedBook(null)
                  setActiveTab('vendors')
                  setSelectedAccountForStatement(null)
                  setMobileSidebarOpen(false)
                  fetchVendorsList()
                  setSearchParams(p => {
                    const next = new URLSearchParams(p)
                    next.delete('book')
                    next.delete('bookId')
                    next.set('tab', 'vendors')
                    return next
                  })
                }}
                className={`sidebar-nav-item ${activeTab !== 'vendors' ? 'cb-hover-invert' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'vendors' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'vendors'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'vendors'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <LucideBuilding2 size={16} strokeWidth={2.2} />
                  <span>Vendors</span>
                </div>
                {vendors.length > 0 && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'vendors' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'vendors' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {vendors.length}
                  </span>
                )}
              </button>

              {/* Labour */}
              <button
                type="button"
                id="sidebar-nav-labour"
                onClick={() => {
                  setSelectedBook(null)
                  setActiveTab('labour')
                  setSelectedAccountForStatement(null)
                  setMobileSidebarOpen(false)
                  setSearchParams(p => {
                    const next = new URLSearchParams(p)
                    next.delete('book')
                    next.delete('bookId')
                    next.set('tab', 'labour')
                    return next
                  })
                }}
                className={`sidebar-nav-item ${activeTab !== 'labour' ? 'cb-hover-invert' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'labour' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'labour'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'labour'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <HardHat size={16} strokeWidth={2.2} />
                  <span>Labour</span>
                </div>
              </button>

              {/* Salesmen */}
              <button
                type="button"
                id="sidebar-nav-salesmen"
                onClick={() => {
                  setSelectedBook(null)
                  setActiveTab('salesmen')
                  setSelectedAccountForStatement(null)
                  setMobileSidebarOpen(false)
                  fetchSalesmenList()
                  fetchSalesmenSummary()
                  setSearchParams(p => {
                    const next = new URLSearchParams(p)
                    next.delete('book')
                    next.delete('bookId')
                    next.set('tab', 'salesmen')
                    return next
                  })
                }}
                className={`sidebar-nav-item ${activeTab !== 'salesmen' ? 'cb-hover-invert' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'salesmen' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'salesmen'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'salesmen'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <LucideUserCheck size={16} strokeWidth={2.2} />
                  <span>Salesmen</span>
                </div>
                {salesmen.length > 0 && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'salesmen' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'salesmen' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {salesmen.length}
                  </span>
                )}
              </button>

              {/* Job Orders */}
              <button
                type="button"
                id="sidebar-nav-job-orders"
                onClick={() => {
                  setSelectedBook(null)
                  setActiveTab('job_orders')
                  setSelectedAccountForStatement(null)
                  setMobileSidebarOpen(false)
                  fetchJobOrdersList()
                  setSearchParams(p => {
                    const next = new URLSearchParams(p)
                    next.delete('book')
                    next.delete('bookId')
                    next.set('tab', 'job_orders')
                    return next
                  })
                }}
                className={`sidebar-nav-item ${activeTab !== 'job_orders' ? 'cb-hover-invert' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'job_orders' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'job_orders'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'job_orders'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <Briefcase size={16} strokeWidth={2.2} />
                  <span>Job Orders</span>
                </div>
                {(jobOrdersList.length > 0 || jobOrders.length > 0) && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'job_orders' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'job_orders' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {jobOrdersList.length || jobOrders.length}
                  </span>
                )}
              </button>

              {/* Bank and Petty Cash Accounts */}
              <button
                type="button"
                onClick={() => {
                  setSelectedBook(null)
                  setActiveTab('bank_accounts')
                  setSelectedAccountForStatement(null)
                  setMobileSidebarOpen(false)
                  setSearchParams(p => {
                    const next = new URLSearchParams(p)
                    next.delete('book')
                    next.delete('bookId')
                    next.set('tab', 'bank_accounts')
                    return next
                  })
                }}
                className={`sidebar-nav-item ${activeTab !== 'bank_accounts' ? 'cb-hover-invert' : ''}`}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.58rem 0.75rem',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: activeTab === 'bank_accounts' ? '700' : '600',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: activeTab === 'bank_accounts'
                    ? (isDarkMode ? '#1e2024' : '#0f172a')
                    : 'transparent',
                  color: activeTab === 'bank_accounts'
                    ? '#ffffff'
                    : (isDarkMode ? '#8b9096' : '#475569'),
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <LucideLandmark size={16} strokeWidth={2.2} />
                  <span>Accounts</span>
                </div>
                {(banks.length > 0 || pettyCashAccounts.length > 0) && (
                  <span className="cb-sidebar-badge" style={{
                    fontSize: '0.68rem',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: activeTab === 'bank_accounts' 
                      ? (isDarkMode ? '#282a2e' : 'rgba(255, 255, 255, 0.2)')
                      : (isDarkMode ? '#1a1c20' : '#f1f5f9'),
                    color: activeTab === 'bank_accounts' 
                      ? '#ffffff'
                      : (isDarkMode ? '#8b9096' : '#64748b'),
                    fontWeight: '700',
                    transition: 'all 0.15s ease'
                  }}>
                    {isCashStaff ? pettyCashAccounts.length : (banks.length + pettyCashAccounts.length)}
                  </span>
                )}
              </button>
            </div>
          </div>
          )}

          {/* 4. Your Books Shelf (Scrollable) - only in books mode on mobile, or always on desktop */}
          {(!isMobileScreen || mobileSidebarMode === 'books') && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 0.85rem 0.5rem' }}>
              <div style={{
                fontSize: '0.66rem',
                fontWeight: '700',
                color: isDarkMode ? '#60646c' : '#94a3b8',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                padding: '0.35rem 0.65rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <span>Your Books ({books.length})</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {books.length === 0 ? (
                  <div style={{
                    padding: '1.5rem 0.5rem',
                    textAlign: 'center',
                    fontSize: '0.8rem',
                    color: isDarkMode ? '#71767b' : '#94a3b8'
                  }}>
                    No cashbooks available. Create one to begin.
                  </div>
                ) : (
                  books.map((b) => {
                    const isSelected = selectedBook?.id === b.id && activeTab === 'book'

                    return (
                      <div
                        key={b.id}
                        id={`sidebar-book-${b.id}`}
                        className="cb-hover-invert sidebar-book-item"
                        onClick={() => {
                          setSelectedBook(b)
                          setActiveTab('book')
                          setMobileSidebarOpen(false)
                          setSearchParams(prev => {
                            const p = new URLSearchParams(prev)
                            p.set('tab', 'book')
                            p.set('book', b.id)
                            return p
                          })
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.48rem 0.65rem',
                          borderRadius: '9px',
                          cursor: 'pointer',
                          background: isSelected 
                            ? (isDarkMode ? '#1e2024' : '#0f172a') 
                            : 'transparent',
                          color: isSelected 
                            ? '#ffffff'
                            : (isDarkMode ? '#cbd5e1' : '#334155'),
                          border: isSelected 
                            ? (isDarkMode ? '1px solid #282a2e' : '1px solid #0f172a') 
                            : '1px solid transparent',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                          <div 
                            className="cb-book-icon-box"
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '7px',
                              background: isSelected 
                                ? '#ffffff'
                                : (isDarkMode ? '#16181b' : '#f1f5f9'),
                              border: isSelected
                                ? '1px solid #ffffff'
                                : (isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0'),
                              color: isSelected 
                                ? '#0f172a' 
                                : (isDarkMode ? '#cbd5e1' : '#475569'),
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}
                          >
                            <BookMarked 
                              size={13} 
                              strokeWidth={2.4} 
                              style={{ 
                                color: isSelected ? '#0f172a' : (isDarkMode ? '#cbd5e1' : '#475569'),
                                stroke: isSelected ? '#0f172a' : 'currentColor'
                              }} 
                            />
                          </div>
                          <span style={{ 
                            fontSize: '0.8rem', 
                            fontWeight: isSelected ? '700' : '500', 
                            color: isSelected ? '#ffffff' : (isDarkMode ? '#cbd5e1' : '#334155'),
                            whiteSpace: 'nowrap', 
                            overflow: 'hidden', 
                            textOverflow: 'ellipsis' 
                          }}>
                            {b.name}
                          </span>
                        </div>
                        <LucideChevronRight 
                          size={12} 
                          strokeWidth={2.2} 
                          style={{ 
                            color: isSelected ? '#ffffff' : (isDarkMode ? '#71767b' : '#94a3b8'),
                            opacity: isSelected ? 1 : 0.5 
                          }} 
                        />
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* MOBILE SIDEBAR DRAWER BACKDROP */}
        {mobileSidebarOpen && (
          <div
            className="cashbook-sidebar-backdrop"
            onClick={() => setMobileSidebarOpen(false)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.65)',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              zIndex: 1999
            }}
          />
        )}

      {/* ========================================================= */}
      {/* 2. RIGHT MAIN VIEW: REAL CASHBOOK WORKSPACE                */}
      {/* ========================================================= */}
      <div className="cashbook-main-workspace" style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        background: isDarkMode ? '#090a0b' : '#f8fafc',
        position: 'relative'
      }}>
        {/* Sleek Workspace Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isMobileScreen ? '0.65rem 0.85rem' : '0.85rem 1.75rem',
          background: isDarkMode ? '#090a0b' : '#ffffff',
          borderBottom: isDarkMode ? '1px solid #1c1e21' : '1px solid #e2e8f0',
          position: 'sticky',
          top: 0,
          zIndex: 25,
          flexWrap: 'wrap',
          gap: '0.65rem'
        }}>
          {/* LEFT: Context Icon Box + Breadcrumb / Mobile Overview Title */}
          {activeTab === 'bank_dashboard' && isMobileScreen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{
                fontSize: '10px',
                fontWeight: '700',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: isDarkMode ? '#71767b' : '#64748b',
                lineHeight: 1
              }}>
                {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()}
              </div>
              <h1 style={{
                margin: 0,
                fontSize: '1.35rem',
                fontWeight: '800',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                letterSpacing: '-0.02em',
                lineHeight: 1.15
              }}>
                Overview
              </h1>
            </div>
          ) : !['bank_dashboard', 'expenses', 'customers', 'vendors', 'labour', 'job_orders', 'ledger'].includes(activeTab) ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.04)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                flexShrink: 0
              }}>
                {activeTab === 'bank_accounts' ? (
                  <Landmark size={18} strokeWidth={2.2} />
                ) : activeTab === 'my_history' ? (
                  <History size={18} strokeWidth={2.2} />
                ) : activeTab === 'recycle_bin' ? (
                  <Trash2 size={18} strokeWidth={2.2} style={{ color: '#ef4444' }} />
                ) : (
                  <BookMarked size={18} strokeWidth={2.2} />
                )}
              </div>

              <div>
                <div style={{
                  fontSize: '0.92rem',
                  fontWeight: '700',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  lineHeight: 1.2
                }}>
                  {activeTab === 'bank_accounts' ? (
                    selectedAccountForStatement ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span 
                          style={{ cursor: 'pointer', color: isDarkMode ? '#8b9096' : '#64748b', transition: 'color 0.15s ease' }}
                          onClick={() => setSelectedAccountForStatement(null)}
                        >
                          Accounts
                        </span>
                        <span style={{ color: isDarkMode ? '#3f3f46' : '#cbd5e1' }}>/</span>
                        <span>{selectedAccountForStatement.account?.bank_name || selectedAccountForStatement.account?.name}</span>
                      </div>
                    ) : (
                      <span>Accounts</span>
                    )
                  ) : activeTab === 'my_history' ? (
                    <span>My History</span>
                  ) : activeTab === 'recycle_bin' ? (
                    <span>Recycle Bin</span>
                  ) : (
                    <>
                      <span style={{ color: isDarkMode ? '#71767b' : '#94a3b8', fontWeight: '500' }}>Cashbook</span>
                      <span style={{ color: isDarkMode ? '#3f3f46' : '#cbd5e1' }}>/</span>
                      <span>{selectedBook ? selectedBook.name : 'Cashbook'}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div />
          )}

          {/* RIGHT: Month & Year Selector Dropdown */}
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '0.45rem',
            width: isMobileScreen ? ((activeTab === 'book' || selectedBook) ? '100%' : 'auto') : 'auto',
            justifyContent: isMobileScreen 
              ? ((activeTab === 'book' || selectedBook) ? 'space-between' : 'flex-end') 
              : 'flex-start'
          }}>
            {/* Compact Date Pill — shown only in Books */}
            {(activeTab === 'book' || selectedBook) && (
              <div ref={monthDropdownRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  id="btn-nav-month-select"
                  onClick={() => setIsMonthDropdownOpen(prev => !prev)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: '36px',
                    boxSizing: 'border-box',
                    padding: '0 10px',
                    borderRadius: '10px',
                    border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                    background: isMonthDropdownOpen
                      ? (isDarkMode ? '#1e2024' : '#f1f5f9')
                      : (isDarkMode ? '#141517' : '#ffffff'),
                    color: isDarkMode ? '#ffffff' : '#0f172a',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.04)',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <span style={{ letterSpacing: '-0.01em' }}>
                    {MONTHS_LIST.find(([, m]) => m === selectedSidebarMonth)?.[0] || 'Oct'} {monthYearView}
                  </span>
                  <LucideChevronDown
                    size={12}
                    strokeWidth={2.5}
                    style={{
                      transition: 'transform 0.15s ease',
                      transform: isMonthDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      opacity: 0.7
                    }}
                  />
                </button>

                {isMonthDropdownOpen && (
                  <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: isMobileScreen ? 0 : 'auto',
                    right: isMobileScreen ? 'auto' : 0,
                    width: '220px',
                    maxWidth: 'calc(100vw - 24px)',
                    background: isDarkMode ? '#141517' : '#ffffff',
                    border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                    borderRadius: '14px',
                    boxShadow: isDarkMode ? '0 12px 32px rgba(0,0,0,0.75)' : '0 8px 24px rgba(15,23,42,0.12)',
                    padding: '10px',
                    zIndex: 200
                  }}>
                    {/* Year stepper row */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '8px',
                      padding: '0 2px'
                    }}>
                      <button
                        type="button"
                        onClick={() => setMonthYearView(y => y - 1)}
                        style={{
                          background: isDarkMode ? '#1e2024' : '#f1f5f9',
                          border: 'none',
                          color: isDarkMode ? '#a1a1aa' : '#64748b',
                          width: '28px', height: '28px',
                          borderRadius: '8px',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        title="Previous Year"
                      >
                        <ChevronLeft size={13} strokeWidth={2.5} />
                      </button>
                      <span style={{
                        fontSize: '0.85rem',
                        fontWeight: '800',
                        color: isDarkMode ? '#ffffff' : '#0f172a',
                        letterSpacing: '-0.02em'
                      }}>
                        {monthYearView}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMonthYearView(y => y + 1)}
                        disabled={monthYearView >= new Date().getFullYear()}
                        style={{
                          background: isDarkMode ? '#1e2024' : '#f1f5f9',
                          border: 'none',
                          color: monthYearView >= new Date().getFullYear()
                            ? (isDarkMode ? '#3f3f46' : '#cbd5e1')
                            : (isDarkMode ? '#a1a1aa' : '#64748b'),
                          width: '28px', height: '28px',
                          borderRadius: '8px',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          cursor: monthYearView >= new Date().getFullYear() ? 'not-allowed' : 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        title="Next Year"
                      >
                        <LucideChevronRight size={13} strokeWidth={2.5} />
                      </button>
                    </div>

                    {/* 3×4 month grid */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: '4px'
                    }}>
                      {MONTHS_LIST.map(([mShort, mNum]) => {
                        const isSelected = selectedSidebarMonth === mNum
                        return (
                          <button
                            key={mNum}
                            type="button"
                            onClick={() => {
                              setSelectedSidebarMonth(mNum)
                              const mKey = `${monthYearView}-${String(mNum).padStart(2, '0')}`
                              if (selectedBook) setDuration(`month-${mKey}`)
                              setIsMonthDropdownOpen(false)
                            }}
                            style={{
                              padding: '6px 4px',
                              borderRadius: '8px',
                              border: isSelected
                                ? (isDarkMode ? '1px solid #3f3f46' : '1px solid #cbd5e1')
                                : '1px solid transparent',
                              cursor: 'pointer',
                              fontSize: '0.75rem',
                              fontWeight: isSelected ? '700' : '500',
                              background: isSelected
                                ? (isDarkMode ? '#232528' : '#0f172a')
                                : 'transparent',
                              color: isSelected
                                ? (isDarkMode ? '#ffffff' : '#ffffff')
                                : (isDarkMode ? '#94a3b8' : '#475569'),
                              transition: 'all 0.12s ease',
                              textAlign: 'center'
                            }}
                          >
                            {mShort}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Utility Bar: Refresh, Dark Mode, Settings Menu */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <button
                type="button"
                id="btn-nav-refresh"
                className="cb-hover-invert header-action-btn"
                onClick={handleUniversalRefresh}
                disabled={isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading}
                title="Universal Refresh (Refresh All Data & Statements)"
                style={{
                  background: isDarkMode ? '#141517' : '#ffffff',
                  border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                  color: isDarkMode ? '#ffffff' : '#475569',
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: (isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading) ? 'wait' : 'pointer',
                  boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.04)',
                  transition: 'all 0.15s ease'
                }}
              >
                <RefreshCw size={14} style={{ animation: (isUniversalRefreshing || bankFlowLoading || customersLoading || statementLoading || expensesLoading || vendorsLoading || allEntriesLoading) ? 'spin 1s linear infinite' : 'none' }} />
              </button>

              <button
                type="button"
                id="btn-nav-dark-mode"
                className="cb-hover-invert header-action-btn"
                onClick={handleToggleDarkMode}
                title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                style={{
                  background: isDarkMode ? '#141517' : '#ffffff',
                  border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                  color: isDarkMode ? '#ffffff' : '#475569',
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.04)',
                  transition: 'all 0.15s ease'
                }}
              >
                {isDarkMode ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              <div style={{ position: 'relative' }} ref={settingsMenuRef}>
                <button
                  type="button"
                  id="btn-nav-settings"
                  className="cb-hover-invert header-action-btn"
                  onClick={() => setIsSettingsMenuOpen(prev => !prev)}
                  title="Settings & Export Menu"
                  style={{
                    background: isSettingsMenuOpen ? (isDarkMode ? '#232528' : '#e2e8f0') : (isDarkMode ? '#141517' : '#ffffff'),
                    border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                    color: isDarkMode ? '#ffffff' : '#475569',
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    boxSizing: 'border-box',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.04)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <LucideSettings size={16} strokeWidth={2.2} />
                </button>

                {/* Settings Popup Menu (pops downwards from top header) */}
                {isSettingsMenuOpen && (
                  <div style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 8px)',
                    background: isDarkMode ? '#141517' : '#ffffff',
                    border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    boxShadow: isDarkMode ? '0 10px 30px rgba(0, 0, 0, 0.7)' : '0 10px 25px rgba(15, 23, 42, 0.12)',
                    padding: '5px',
                    minWidth: '190px',
                    zIndex: 100,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px'
                  }}>
                    {activeTab === 'bank_dashboard' && (
                      <>
                        <button
                          type="button"
                          className="cb-hover-invert dropdown-menu-item"
                          onClick={() => {
                            setIsSettingsMenuOpen(false)
                            handleExportBankFlowPDF()
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: isDarkMode ? '#ffffff' : '#1e293b',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%',
                            transition: 'all 0.12s ease'
                          }}
                        >
                          <Download size={14} />
                          <span>Export PDF</span>
                        </button>

                        <button
                          type="button"
                          className="cb-hover-invert dropdown-menu-item"
                          onClick={() => {
                            setIsSettingsMenuOpen(false)
                            handleExportBankFlowCSV()
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: isDarkMode ? '#ffffff' : '#1e293b',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%',
                            transition: 'all 0.12s ease'
                          }}
                        >
                          <FileSpreadsheet size={14} />
                          <span>Export CSV</span>
                        </button>
                        <div style={{ height: '1px', background: isDarkMode ? '#232528' : '#e2e8f0', margin: '3px 0' }} />
                      </>
                    )}

                    {/* Mobile: Edit, Members, Export PDF, and Export CSV under gear icon dropdown */}
                    {isMobileScreen && !['bank_dashboard', 'bank_accounts', 'expenses', 'customers', 'vendors', 'labour', 'job_orders', 'recycle_bin'].includes(activeTab) && (
                      <>
                        {selectedBook && (
                          <button
                            type="button"
                            className="cb-hover-invert dropdown-menu-item"
                            onClick={() => {
                              setIsSettingsMenuOpen(false)
                              handleOpenBookModal(selectedBook)
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.65rem',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '8px',
                              border: 'none',
                              background: 'transparent',
                              color: isDarkMode ? '#ffffff' : '#1e293b',
                              fontSize: '0.8rem',
                              fontWeight: '600',
                              cursor: 'pointer',
                              textAlign: 'left',
                              width: '100%',
                              transition: 'all 0.12s ease'
                            }}
                          >
                            <Pencil size={14} />
                            <span>Edit Book</span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="cb-hover-invert dropdown-menu-item"
                          onClick={() => {
                            setIsSettingsMenuOpen(false)
                            setIsMembersModalOpen(true)
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: isDarkMode ? '#ffffff' : '#1e293b',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%',
                            transition: 'all 0.12s ease'
                          }}
                        >
                          <Users size={14} />
                          <span>Members</span>
                        </button>

                        <button
                          type="button"
                          className="cb-hover-invert dropdown-menu-item"
                          onClick={() => {
                            setIsSettingsMenuOpen(false)
                            handleExportCashbookPDF()
                          }}
                          disabled={cashbookPdfLoading}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: isDarkMode ? '#ffffff' : '#1e293b',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%',
                            transition: 'all 0.12s ease'
                          }}
                        >
                          <Download size={14} />
                          <span>{cashbookPdfLoading ? 'Generating...' : 'Export PDF'}</span>
                        </button>

                        <button
                          type="button"
                          className="cb-hover-invert dropdown-menu-item"
                          onClick={() => {
                            setIsSettingsMenuOpen(false)
                            handleExportCSV()
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: isDarkMode ? '#ffffff' : '#1e293b',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%',
                            transition: 'all 0.12s ease'
                          }}
                        >
                          <FileSpreadsheet size={14} />
                          <span>Export CSV</span>
                        </button>
                        <div style={{ height: '1px', background: isDarkMode ? '#232528' : '#e2e8f0', margin: '3px 0' }} />
                      </>
                    )}

                    {(!isMobileScreen || ['bank_dashboard', 'bank_accounts', 'expenses', 'customers', 'vendors', 'labour', 'job_orders', 'recycle_bin'].includes(activeTab)) && (
                      <button
                        type="button"
                        className="cb-hover-invert dropdown-menu-item"
                        onClick={() => { setIsSettingsMenuOpen(false); setIsMembersModalOpen(true); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.65rem',
                          padding: '0.5rem 0.75rem',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'transparent',
                          color: isDarkMode ? '#ffffff' : '#1e293b',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'all 0.12s ease'
                        }}
                      >
                        <Users size={14} />
                        <span>Members & Permissions</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="cb-hover-invert dropdown-menu-item"
                      onClick={() => {
                        setIsSettingsMenuOpen(false)
                        setActiveTab('recycle_bin')
                        setSearchParams(prev => {
                          const p = new URLSearchParams(prev)
                          p.set('tab', 'recycle_bin')
                          return p
                        })
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'transparent',
                        color: isDarkMode ? '#ffffff' : '#1e293b',
                        fontSize: '0.8rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                        transition: 'all 0.12s ease'
                      }}
                    >
                      <Trash2 size={14} style={{ color: '#ef4444' }} />
                      <span>Recycle Bin</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div key={activeTab} className="cb-tab-pane">
        {activeTab === 'bank_dashboard' ? (
          renderBankFlowDashboard()
        ) : activeTab === 'bank_accounts' ? (
          renderBankAndPettyCashAccountsSection()
        ) : activeTab === 'expenses' ? (
          renderExpensesSection()
        ) : activeTab === 'customers' ? (
          renderCustomersSection()
        ) : activeTab === 'vendors' ? (
          renderVendorsSection()
        ) : activeTab === 'labour' ? (
          <CashbookLabour 
            isDarkMode={isDarkMode} 
            isMobileScreen={isMobileScreen}
            initialLabourList={labourList}
            onRefreshLabour={fetchLabourList}
          />
        ) : activeTab === 'enquiries' ? (
          <Enquiries currentUser={currentUser || user} />
        ) : activeTab === 'planning' ? (
          <div style={{ padding: '0 0 20px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '1rem' }}>
              <h2 style={{ fontWeight: 600, letterSpacing: '-0.02em', fontSize: '22px', margin: 0, color: 'var(--text, #0A0A0A)' }}>
                Project Planning
              </h2>
              <button
                type="button"
                onClick={() => officePlanningRef.current?.openCreateModal?.()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  height: '36px',
                  padding: '0 14px',
                  borderRadius: '999px',
                  border: 'none',
                  background: 'var(--text, #0A0A0A)',
                  color: 'var(--bg, #FFFFFF)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={14} strokeWidth={2.2} />
                <span>Create Project Plan</span>
              </button>
            </div>
            <ProjectPlanning ref={officePlanningRef} jobOrders={jobOrdersList} onRefreshJobs={fetchJobOrdersList} />
          </div>
        ) : activeTab === 'job_orders' ? (
          <CashbookJobOrders 
            isDarkMode={isDarkMode} 
            isMobileScreen={isMobileScreen} 
            currentUser={currentUser || user}
            customers={customers}
            vendors={vendors}
            banks={banks}
            pettyCashAccounts={pettyCashAccounts}
            books={books}
            initialJobOrders={jobOrdersList}
            onRefreshJobOrders={handleRefreshJobOrders}
            onReceivePayment={(job) => {
              const cust = customers.find(c => String(c.id) === String(job.customer || job.customer_id))
              const total = parseFloat(job.total_amount) || 0
              const paid = parseFloat(job.paid_amount) || 0
              const bal = parseFloat(job.due_amount != null ? job.due_amount : job.balance) || Math.max(0, total - paid)
              
              setEntryType('in')
              setEditingEntry(null)
              setEntryFormData(prev => ({
                ...prev,
                party_name: cust?.name || job.customer_name || '',
                customer: cust?.id || job.customer || job.customer_id || '',
                vendor: '',
                job_order: String(job.id),
                job_order_title: job.title || '',
                amount: bal > 0 ? String(bal) : '',
                remark: `Job ${String(job.order_id || job.id).trim().startsWith('JOB') ? String(job.order_id || job.id).trim() : `#${String(job.order_id || job.id).replace(/^#+/, '')}`} - ${job.title}`,
                category: 'Sales',
                payment_mode: 'Petty Cash',
                is_creating_rough_job: false
              }))
              setIsEntryModalOpen(true)
            }}
          />
        ) : activeTab === 'my_history' ? (
          <CredMyHistoryView
            isMobile={isMobileScreen}
            isDarkMode={isDarkMode}
            currentUser={user}
            onBack={() => navigateToTab('ledger')}
          />
        ) : activeTab === 'recycle_bin' ? (
          <div style={{ padding: isMobileScreen ? '0 0 80px' : '1.25rem 1.75rem', maxWidth: '1440px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
            <RecycleBin 
              embedded={true} 
              cashbookOnly={true}
              module="cashbook" 
              isDarkMode={isDarkMode} 
              isMobile={isMobileScreen}
              onBack={() => setActiveTab('more')}
            />
          </div>
        ) : activeTab === 'ledger' ? (
          <div style={{ padding: isMobileScreen ? '0.75rem 0.75rem 5rem' : '1.25rem 2rem 3rem', maxWidth: '1440px', width: '100%', margin: '0 auto', boxSizing: 'border-box', overflowY: 'auto' }}>
            <PersonalCashLedger
              isDarkMode={isDarkMode}
              isMobileScreen={isMobileScreen}
              currentUser={currentUser || user}
              pettyCashAccounts={pettyCashAccounts}
              onOpenEntryModal={handleOpenEntryModal}
              onDeleteEntry={handleDeleteEntry}
              onRefreshAll={handleUniversalRefresh}
            />
          </div>
        ) : (selectedBook || curBook) ? (
          <div style={{ padding: isMobileScreen ? '0.65rem 0.75rem 5rem' : '1.25rem 1.75rem', maxWidth: '1440px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
            {/* ── 1. UNIFIED COMMAND HEADER ── */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: isMobileScreen ? 'nowrap' : 'wrap',
              gap: isMobileScreen ? '0.5rem' : '1rem',
              marginBottom: isMobileScreen ? '0.65rem' : '1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'nowrap' }}>
                    <h1 style={{
                      margin: 0,
                      fontSize: isMobileScreen ? '1.15rem' : '1.35rem',
                      fontWeight: '800',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      letterSpacing: '-0.02em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}>
                      {curBook.name}
                    </h1>
                    {!isMobileScreen && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenBookModal(curBook)}
                          style={{
                            background: isDarkMode ? '#1e2024' : '#f8fafc',
                            border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                            color: isDarkMode ? '#cbd5e1' : '#64748b',
                            cursor: 'pointer',
                            padding: '2px 7px',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                            boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                            flexShrink: 0,
                            transition: 'all 0.15s ease'
                          }}
                          title="Edit Book"
                        >
                          <Pencil size={11} strokeWidth={2.2} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsMembersModalOpen(true)}
                          style={{
                            background: isDarkMode ? '#1e2024' : '#f8fafc',
                            border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                            color: isDarkMode ? '#cbd5e1' : '#64748b',
                            cursor: 'pointer',
                            padding: '2px 7px',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                            boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                            flexShrink: 0,
                            transition: 'all 0.15s ease'
                          }}
                          title="Book Members"
                        >
                          <Users size={12} strokeWidth={2.2} />
                          <span>Members</span>
                        </button>
                      </>
                    )}
                  </div>
                  {!isMobileScreen && curBook.description && (
                    <div style={{ fontSize: '0.78rem', color: isDarkMode ? '#94a3b8' : '#64748b', marginTop: '2px' }}>
                      <span>{curBook.description}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Export Button (Desktop only; on mobile it is under the gear icon dropdown) */}
              {!isMobileScreen && (
                <div style={{ position: 'relative', flexShrink: 0 }} ref={exportMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsExportMenuOpen(prev => !prev)}
                    className="cb-hover-invert"
                    style={{
                      background: isDarkMode ? '#141517' : '#ffffff',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                      borderRadius: '8px',
                      padding: '0.55rem 0.9rem',
                      fontSize: '0.82rem',
                      fontWeight: '600',
                      color: isDarkMode ? '#cbd5e1' : '#475569',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      cursor: 'pointer',
                      boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <LucideDownload size={14} strokeWidth={2.2} />
                    <span>Export</span>
                    <LucideChevronDown size={13} strokeWidth={2.2} style={{ transform: isExportMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
                  </button>

                  {isExportMenuOpen && (
                    <div style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      right: 0,
                      width: '175px',
                      background: isDarkMode ? '#141517' : '#ffffff',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                      borderRadius: '10px',
                      boxShadow: isDarkMode ? '0 10px 30px rgba(0, 0, 0, 0.7)' : '0 10px 25px rgba(15, 23, 42, 0.12)',
                      padding: '4px',
                      zIndex: 100,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px'
                    }}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false)
                          handleExportCashbookPDF()
                        }}
                        disabled={cashbookPdfLoading}
                        className="cb-hover-invert dropdown-menu-item"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.5rem 0.65rem',
                          borderRadius: '6px',
                          border: 'none',
                          background: 'transparent',
                          color: isDarkMode ? '#ffffff' : '#0f172a',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'all 0.12s ease'
                        }}
                      >
                        <LucideDownload size={13} strokeWidth={2.2} />
                        <span>{cashbookPdfLoading ? 'Generating...' : 'Export PDF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false)
                          handleExportCSV()
                        }}
                        className="cb-hover-invert dropdown-menu-item"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.5rem 0.65rem',
                          borderRadius: '6px',
                          border: 'none',
                          background: 'transparent',
                          color: isDarkMode ? '#ffffff' : '#0f172a',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'all 0.12s ease'
                        }}
                      >
                        <LucideFileSpreadsheet size={13} strokeWidth={2.2} />
                        <span>Export CSV</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Desktop-only action buttons in command bar */}
              {!isMobileScreen && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  {(isAdmin || fundingSources.some(a => a.owner === user?.id)) && pendingAllowances.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsPendingApprovalsModalOpen(true)}
                      style={{
                        background: '#fef3c7',
                        color: '#92400e',
                        border: '1px solid #fcd34d',
                        borderRadius: '8px',
                        padding: '0.55rem 1rem',
                        fontSize: '0.85rem',
                        fontWeight: '700',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        cursor: 'pointer',
                        boxShadow: '0 2px 6px rgba(245, 158, 11, 0.15)'
                      }}
                      title="Review pending staff allowance requests"
                    >
                      <AlertCircle size={16} />
                      <span>Pending Allowances ({pendingAllowances.length})</span>
                    </button>
                  )}

                  <div style={{ width: '1px', height: '24px', background: isDarkMode ? '#27272a' : '#cbd5e1', margin: '0 2px' }} />
                  <button
                    type="button"
                    onClick={() => handleOpenBookEntryModal('in')}
                    style={{
                      background: isDarkMode ? '#ffffff' : '#0f172a',
                      color: isDarkMode ? '#0f172a' : '#ffffff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0 1.25rem',
                      height: '38px',
                      fontSize: '0.85rem',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      cursor: 'pointer',
                      boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(15, 23, 42, 0.15)',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = '0.9'}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                  >
                    <Plus size={15} strokeWidth={2.8} /> + Cash In
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenBookEntryModal('out')}
                    style={{
                      background: isDarkMode ? '#1e2024' : '#ffffff',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      border: isDarkMode ? '1px solid #33363d' : '1px solid #0f172a',
                      borderRadius: '10px',
                      padding: '0 1.25rem',
                      height: '38px',
                      fontSize: '0.85rem',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      cursor: 'pointer',
                      boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0, 0, 0, 0.05)',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = '0.85'}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                  >
                    <Minus size={15} strokeWidth={2.8} /> — Cash Out
                  </button>
                </div>
              )}
            </div>

            {/* ── 2. EXECUTIVE 3-CARD KPI DECK / MOBILE CAROUSEL ── */}
            <MobileCardCarousel
              isMobile={isMobileScreen}
              isDarkMode={isDarkMode}
              desktopColumns={3}
              gap={isMobileScreen ? '0.65rem' : '1rem'}
              marginBottom={isMobileScreen ? '1rem' : '1.25rem'}
            >
              {/* Card 1: Cash In */}
              <div
                onClick={() => {
                  setTypeFilter(typeFilter === 'in' ? 'all' : 'in')
                  setModeFilter('All')
                  setOutflowChannelFilter('all')
                }}
                title="Click to filter table by Cash In transactions"
                style={{
                  background: isDarkMode ? '#111214' : '#ffffff',
                  border: typeFilter === 'in'
                    ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                    : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                  borderRadius: isMobileScreen ? '14px' : '12px',
                  padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: isMobileScreen ? '84px' : 'auto',
                  height: '100%',
                  boxSizing: 'border-box',
                  gap: isMobileScreen ? '0.2rem' : '0.35rem',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: typeFilter === 'in'
                    ? (isDarkMode ? '0 4px 20px rgba(255,255,255,0.1)' : '0 4px 14px rgba(15,23,42,0.12)')
                    : (isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)')
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    TOTAL CASH IN
                  </span>
                  {isMobileScreen ? (
                    <LucideArrowUpRight size={15} strokeWidth={2.4} color={isDarkMode ? '#cbd5e1' : '#475569'} />
                  ) : (
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: isDarkMode ? '#16181b' : '#f8fafc',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                      boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <LucideArrowUpRight size={18} strokeWidth={2.4} />
                    </div>
                  )}
                </div>
                <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(bookSummary.totalIn)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
                </div>
              </div>

              {/* Card 2: Cash Out */}
              <div
                onClick={() => {
                  setTypeFilter(typeFilter === 'out' ? 'all' : 'out')
                  setModeFilter('All')
                  setOutflowChannelFilter('all')
                }}
                title="Click to filter table by Cash Out transactions"
                style={{
                  background: isDarkMode ? '#111214' : '#ffffff',
                  border: (typeFilter === 'out' && outflowChannelFilter === 'all')
                    ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                    : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                  borderRadius: isMobileScreen ? '14px' : '12px',
                  padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: isMobileScreen ? '84px' : 'auto',
                  height: '100%',
                  boxSizing: 'border-box',
                  gap: isMobileScreen ? '0.2rem' : '0.35rem',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: (typeFilter === 'out' && outflowChannelFilter === 'all')
                    ? (isDarkMode ? '0 4px 20px rgba(255,255,255,0.1)' : '0 4px 14px rgba(15,23,42,0.12)')
                    : (isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)')
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    TOTAL CASH OUT
                  </span>
                  {isMobileScreen ? (
                    <LucideArrowDownRight size={15} strokeWidth={2.4} color={isDarkMode ? '#cbd5e1' : '#475569'} />
                  ) : (
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: isDarkMode ? '#16181b' : '#f8fafc',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                      boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <LucideArrowDownRight size={18} strokeWidth={2.4} />
                    </div>
                  )}
                </div>
                <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.5rem', fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', letterSpacing: '-0.02em' }}>
                  {safeFormatAmount(bookSummary.totalOut)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
                </div>
                {isMobileScreen ? (
                  <div style={{ fontSize: '0.65rem', color: isDarkMode ? '#94a3b8' : '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    Bank: {safeFormatAmount(bookSummary.outBank)} · Hand: {safeFormatAmount(bookSummary.outCash)}
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.15rem', fontSize: '0.7rem', flexWrap: 'wrap' }}>
                    <span
                      onClick={(e) => {
                        e.stopPropagation()
                        setTypeFilter('out')
                        setModeFilter('All')
                        setOutflowChannelFilter(outflowChannelFilter === 'bank' ? 'all' : 'bank')
                      }}
                      style={{
                        background: outflowChannelFilter === 'bank' ? '#1366D9' : (isDarkMode ? '#16181b' : '#f1f5f9'),
                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                        color: outflowChannelFilter === 'bank' ? '#ffffff' : (isDarkMode ? '#cbd5e1' : '#475569'),
                        padding: '2px 7px',
                        borderRadius: '5px',
                        fontWeight: '600',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="Filter by Bank outflow"
                    >
                      <LucideLandmark size={11} strokeWidth={2.2} /> Bank: {safeFormatAmount(bookSummary.outBank)}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation()
                        setTypeFilter('out')
                        setModeFilter('All')
                        setOutflowChannelFilter(outflowChannelFilter === 'cash' ? 'all' : 'cash')
                      }}
                      style={{
                        background: outflowChannelFilter === 'cash' ? '#d97706' : (isDarkMode ? '#16181b' : '#f1f5f9'),
                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                        color: outflowChannelFilter === 'cash' ? '#ffffff' : (isDarkMode ? '#cbd5e1' : '#475569'),
                        padding: '2px 7px',
                        borderRadius: '5px',
                        fontWeight: '600',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="Filter by Cash in hand outflow"
                    >
                      <LucideWallet size={11} strokeWidth={2.2} /> In Hand: {safeFormatAmount(bookSummary.outCash)}
                    </span>
                  </div>
                )}
              </div>

              {/* Card 3: Net Balance */}
              <div
                onClick={() => {
                  setTypeFilter('all')
                  setModeFilter('All')
                  setOutflowChannelFilter('all')
                }}
                title="Click to show all transactions"
                style={{
                  background: isDarkMode ? '#111214' : '#ffffff',
                  border: (typeFilter === 'all' && modeFilter === 'All' && outflowChannelFilter === 'all')
                    ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                    : (isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0'),
                  borderRadius: isMobileScreen ? '14px' : '12px',
                  padding: isMobileScreen ? '0.75rem 0.95rem' : '1.1rem 1.35rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: isMobileScreen ? '84px' : 'auto',
                  height: '100%',
                  boxSizing: 'border-box',
                  gap: isMobileScreen ? '0.2rem' : '0.35rem',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: (typeFilter === 'all' && modeFilter === 'All' && outflowChannelFilter === 'all')
                    ? (isDarkMode ? '0 4px 20px rgba(255,255,255,0.1)' : '0 4px 14px rgba(15,23,42,0.12)')
                    : (isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.03)')
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.72rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    NET PERIOD BALANCE
                  </span>
                  {isMobileScreen ? (
                    <LucideTrendingUp size={15} strokeWidth={2.4} color={isDarkMode ? '#cbd5e1' : '#475569'} />
                  ) : (
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: isDarkMode ? '#16181b' : '#f8fafc',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                      boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.03)',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <LucideTrendingUp size={18} strokeWidth={2.4} />
                    </div>
                  )}
                </div>
                <div style={{
                  fontSize: isMobileScreen ? '1.2rem' : '1.5rem',
                  fontWeight: '800',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  letterSpacing: '-0.02em'
                }}>
                  {safeFormatAmount(bookSummary.netBal)} <span style={{ fontSize: isMobileScreen ? '0.68rem' : '0.75rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>SAR</span>
                </div>
              </div>
            </MobileCardCarousel>

            {/* ── 3. CONSOLIDATED TOOLBAR (Search, Filters & Channel Toggle) ── */}
            <div style={{
              background: isDarkMode ? '#111214' : '#ffffff',
              border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
              borderRadius: isMobileScreen ? '10px' : '12px',
              padding: isMobileScreen ? '0.5rem 0.65rem' : '0.75rem 1rem',
              marginBottom: isMobileScreen ? '0.65rem' : '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: isMobileScreen ? '0.45rem' : '0.75rem',
              boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)'
            }}>
              {(() => {
                const activeFiltersCount = (
                  (duration !== 'all' ? 1 : 0) +
                  (typeFilter !== 'all' ? 1 : 0) +
                  (modeFilter !== 'All' ? 1 : 0) +
                  (categoryFilter !== 'All' ? 1 : 0) +
                  (outflowChannelFilter !== 'all' ? 1 : 0)
                )

                const renderChips = () => (
                  <>
                    {/* Dismissible Active Filter Chips */}
                    {outflowChannelFilter !== 'all' && (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: isDarkMode ? '#232528' : '#f1f5f9',
                        color: isDarkMode ? '#cbd5e1' : '#475569',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        <span>{outflowChannelFilter === 'bank' ? 'Bank Outgoing' : 'Cash Outgoing'}</span>
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setOutflowChannelFilter('all')} />
                      </span>
                    )}

                    {duration !== 'all' && (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: isDarkMode ? '#232528' : '#f1f5f9',
                        color: isDarkMode ? '#cbd5e1' : '#475569',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        <span>{DURATION_CHOICES.find(d => d.id === duration)?.label || duration}</span>
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setDuration('all')} />
                      </span>
                    )}

                    {typeFilter !== 'all' && (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: isDarkMode ? '#232528' : '#f1f5f9',
                        color: isDarkMode ? '#ffffff' : '#0f172a',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        border: isDarkMode ? '1px solid #334155' : '1px solid #cbd5e1',
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        <span>{typeFilter === 'in' ? 'Cash In' : 'Cash Out'}</span>
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setTypeFilter('all')} />
                      </span>
                    )}

                    {modeFilter !== 'All' && (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: isDarkMode ? '#232528' : '#f1f5f9',
                        color: isDarkMode ? '#cbd5e1' : '#475569',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        <span>{modeFilter}</span>
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setModeFilter('All')} />
                      </span>
                    )}

                    {categoryFilter !== 'All' && (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: isDarkMode ? '#232528' : '#f1f5f9',
                        color: isDarkMode ? '#cbd5e1' : '#475569',
                        fontSize: '0.72rem',
                        fontWeight: '600',
                        border: isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0',
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        <span>{categoryFilter}</span>
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setCategoryFilter('All')} />
                      </span>
                    )}

                    {/* Reset All shortcut */}
                    {(activeFiltersCount > 0 || searchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDuration('all')
                          setTypeFilter('all')
                          setModeFilter('All')
                          setCategoryFilter('All')
                          setOutflowChannelFilter('all')
                          setSearchQuery('')
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: isDarkMode ? '#cbd5e1' : '#475569',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          padding: '3px 6px',
                          textDecoration: 'underline',
                          whiteSpace: 'nowrap',
                          flexShrink: 0
                        }}
                      >
                        Clear all
                      </button>
                    )}
                  </>
                )

                return (
                  <>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: isMobileScreen ? 'nowrap' : 'wrap',
                      gap: '0.45rem',
                      width: '100%'
                    }}>
                      {/* Search Input */}
                      <div style={{ position: 'relative', flex: 1, minWidth: 0, maxWidth: isMobileScreen ? 'none' : '360px' }}>
                        <LucideSearch size={isMobileScreen ? 14 : 15} strokeWidth={2.2} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: isDarkMode ? '#71767b' : '#94a3b8', pointerEvents: 'none' }} />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          style={{
                            width: '100%',
                            padding: isMobileScreen ? '0.42rem 1.8rem 0.42rem 1.95rem' : '0.5rem 2rem 0.5rem 2.1rem',
                            borderRadius: '8px',
                            border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                            background: isDarkMode ? '#16181b' : '#f8fafc',
                            color: isDarkMode ? '#ffffff' : '#0f172a',
                            fontSize: isMobileScreen ? '0.8rem' : '0.825rem',
                            outline: 'none',
                            boxSizing: 'border-box',
                            transition: 'border 0.15s ease'
                          }}
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            style={{
                              position: 'absolute',
                              right: '8px',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              background: 'transparent',
                              border: 'none',
                              color: isDarkMode ? '#71767b' : '#94a3b8',
                              cursor: 'pointer',
                              padding: '2px',
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {/* Filter Button & Desktop Chips */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                        <div style={{ position: 'relative' }} ref={filterMenuRef}>
                          <button
                            type="button"
                            onClick={() => setIsFilterMenuOpen(prev => !prev)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              padding: isMobileScreen ? '0.42rem 0.75rem' : '0.45rem 0.85rem',
                              borderRadius: '8px',
                              border: isDarkMode
                                ? (activeFiltersCount > 0 ? '1px solid #ffffff' : '1px solid #282a2e')
                                : (activeFiltersCount > 0 ? '1px solid #0f172a' : '1px solid #cbd5e1'),
                              background: isDarkMode
                                ? (activeFiltersCount > 0 ? '#ffffff' : '#16181b')
                                : (activeFiltersCount > 0 ? '#0f172a' : '#ffffff'),
                              color: isDarkMode
                                ? (activeFiltersCount > 0 ? '#0f172a' : '#cbd5e1')
                                : (activeFiltersCount > 0 ? '#ffffff' : '#1e293b'),
                              fontSize: isMobileScreen ? '0.78rem' : '0.82rem',
                              fontWeight: '600',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <LucideFilter size={isMobileScreen ? 13 : 14} strokeWidth={2.2} />
                            <span>Filters</span>
                            {activeFiltersCount > 0 && (
                              <span style={{
                                background: isDarkMode ? '#0f172a' : '#ffffff',
                                color: isDarkMode ? '#ffffff' : '#0f172a',
                                borderRadius: '999px',
                                padding: '1px 5px',
                                fontSize: '0.65rem',
                                fontWeight: '700',
                                lineHeight: 1.2
                              }}>
                                {activeFiltersCount}
                              </span>
                            )}
                            <LucideChevronDown size={isMobileScreen ? 11 : 13} strokeWidth={2.2} style={{ transform: isFilterMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
                          </button>

                          {/* Filter Dropdown Popover / Mobile Bottom Sheet */}
                          {isFilterMenuOpen && (
                            <>
                              {isMobileScreen && (
                                <div
                                  onClick={() => setIsFilterMenuOpen(false)}
                                  style={{
                                    position: 'fixed',
                                    inset: 0,
                                    background: 'rgba(0, 0, 0, 0.65)',
                                    backdropFilter: 'blur(3px)',
                                    WebkitBackdropFilter: 'blur(3px)',
                                    zIndex: 1200
                                  }}
                                />
                              )}
                              <div style={{
                                position: isMobileScreen ? 'fixed' : 'absolute',
                                top: isMobileScreen ? 'auto' : 'calc(100% + 8px)',
                                bottom: isMobileScreen ? 0 : 'auto',
                                left: isMobileScreen ? 0 : 'auto',
                                right: 0,
                                width: isMobileScreen ? '100%' : '320px',
                                maxWidth: isMobileScreen ? '100%' : '320px',
                                maxHeight: isMobileScreen ? '85vh' : 'auto',
                                overflowY: isMobileScreen ? 'auto' : 'visible',
                                background: isDarkMode ? '#141517' : '#ffffff',
                                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                                borderRadius: isMobileScreen ? '20px 20px 0 0' : '12px',
                                boxShadow: isDarkMode ? '0 10px 40px rgba(0, 0, 0, 0.85)' : '0 10px 30px rgba(15, 23, 42, 0.16)',
                                padding: isMobileScreen ? '1.25rem 1.1rem max(1.5rem, env(safe-area-inset-bottom)) 1.1rem' : '1rem',
                                zIndex: 1201,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.85rem',
                                boxSizing: 'border-box'
                              }}>
                                {/* Header */}
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #f1f5f9', paddingBottom: '0.65rem' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                                    <Filter size={15} color="#2563eb" />
                                    <span>Filter Transactions</span>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                    {activeFiltersCount > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDuration('all')
                                          setTypeFilter('all')
                                          setModeFilter('All')
                                          setCategoryFilter('All')
                                          setOutflowChannelFilter('all')
                                        }}
                                        style={{
                                          background: 'transparent',
                                          border: 'none',
                                          color: isDarkMode ? '#60a5fa' : '#2563eb',
                                          fontSize: '0.75rem',
                                          fontWeight: '600',
                                          cursor: 'pointer',
                                          padding: 0
                                        }}
                                      >
                                        Reset All
                                      </button>
                                    )}
                                    {isMobileScreen && (
                                      <button
                                        type="button"
                                        onClick={() => setIsFilterMenuOpen(false)}
                                        style={{
                                          background: isDarkMode ? '#232528' : '#f1f5f9',
                                          border: 'none',
                                          borderRadius: '50%',
                                          width: '26px',
                                          height: '26px',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          color: isDarkMode ? '#cbd5e1' : '#64748b',
                                          cursor: 'pointer'
                                        }}
                                      >
                                        <X size={15} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Payment Channel */}
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                    Payment Channel
                                  </label>
                                  <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(3, 1fr)',
                                    background: isDarkMode ? '#1a1c1e' : '#f1f5f9',
                                    padding: '2px',
                                    borderRadius: '8px',
                                    gap: '2px'
                                  }}>
                                    <button
                                      type="button"
                                      onClick={() => setOutflowChannelFilter('all')}
                                      style={{
                                        padding: '0.35rem 0.25rem',
                                        borderRadius: '6px',
                                        border: 'none',
                                        fontSize: '0.72rem',
                                        fontWeight: outflowChannelFilter === 'all' ? '700' : '600',
                                        background: outflowChannelFilter === 'all' ? (isDarkMode ? '#282a2e' : '#ffffff') : 'transparent',
                                        color: outflowChannelFilter === 'all' ? (isDarkMode ? '#ffffff' : '#0f172a') : (isDarkMode ? '#a1a1aa' : '#64748b'),
                                        boxShadow: outflowChannelFilter === 'all' ? (isDarkMode ? '0 1px 2px rgba(0,0,0,0.4)' : '0 1px 2px rgba(0,0,0,0.06)') : 'none',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      All
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setOutflowChannelFilter('bank')}
                                      style={{
                                        padding: '0.35rem 0.25rem',
                                        borderRadius: '6px',
                                        border: 'none',
                                        fontSize: '0.72rem',
                                        fontWeight: outflowChannelFilter === 'bank' ? '700' : '600',
                                        background: outflowChannelFilter === 'bank' ? '#1366D9' : 'transparent',
                                        color: outflowChannelFilter === 'bank' ? '#ffffff' : (isDarkMode ? '#94a3b8' : '#475569'),
                                        boxShadow: outflowChannelFilter === 'bank' ? '0 1px 3px rgba(37,99,235,0.25)' : 'none',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      Bank
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setOutflowChannelFilter('cash')}
                                      style={{
                                        padding: '0.35rem 0.25rem',
                                        borderRadius: '6px',
                                        border: 'none',
                                        fontSize: '0.72rem',
                                        fontWeight: outflowChannelFilter === 'cash' ? '700' : '600',
                                        background: outflowChannelFilter === 'cash' ? '#d97706' : 'transparent',
                                        color: outflowChannelFilter === 'cash' ? '#ffffff' : (isDarkMode ? '#94a3b8' : '#475569'),
                                        boxShadow: outflowChannelFilter === 'cash' ? '0 1px 3px rgba(217,119,6,0.25)' : 'none',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      Cash Hand
                                    </button>
                                  </div>
                                </div>

                                {/* Duration */}
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                    Duration
                                  </label>
                                  <div style={{ position: 'relative' }}>
                                    <select
                                      value={duration}
                                      onChange={(e) => setDuration(e.target.value)}
                                      style={{
                                        width: '100%',
                                        appearance: 'none',
                                        padding: '0.45rem 2rem 0.45rem 0.75rem',
                                        borderRadius: '8px',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                                        background: isDarkMode ? '#1a1c1e' : '#f8fafc',
                                        fontSize: '0.8rem',
                                        fontWeight: '500',
                                        color: isDarkMode ? '#ffffff' : '#0f172a',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      {DURATION_CHOICES.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
                                    </select>
                                    <ChevronDown size={13} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: isDarkMode ? '#71767b' : '#94a3b8' }} />
                                  </div>
                                </div>

                                {/* Transaction Type */}
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                    Transaction Type
                                  </label>
                                  <div style={{ position: 'relative' }}>
                                    <select
                                      value={typeFilter}
                                      onChange={(e) => setTypeFilter(e.target.value)}
                                      style={{
                                        width: '100%',
                                        appearance: 'none',
                                        padding: '0.45rem 2rem 0.45rem 0.75rem',
                                        borderRadius: '8px',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                                        background: isDarkMode ? '#1a1c1e' : '#f8fafc',
                                        fontSize: '0.8rem',
                                        fontWeight: '500',
                                        color: isDarkMode ? '#ffffff' : '#0f172a',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      <option value="all">All Types</option>
                                      <option value="in">Cash In Only</option>
                                      <option value="out">Cash Out Only</option>
                                    </select>
                                    <ChevronDown size={13} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: isDarkMode ? '#71767b' : '#94a3b8' }} />
                                  </div>
                                </div>

                                {/* Payment Mode */}
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                    Payment Mode
                                  </label>
                                  <div style={{ position: 'relative' }}>
                                    <select
                                      value={modeFilter}
                                      onChange={(e) => setModeFilter(e.target.value)}
                                      style={{
                                        width: '100%',
                                        appearance: 'none',
                                        padding: '0.45rem 2rem 0.45rem 0.75rem',
                                        borderRadius: '8px',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                                        background: isDarkMode ? '#1a1c1e' : '#f8fafc',
                                        fontSize: '0.8rem',
                                        fontWeight: '500',
                                        color: isDarkMode ? '#ffffff' : '#0f172a',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      {PAYMENT_MODES.map(m => <option key={m} value={m}>{m === 'All' ? 'All Payment Modes' : m}</option>)}
                                    </select>
                                    <ChevronDown size={13} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: isDarkMode ? '#71767b' : '#94a3b8' }} />
                                  </div>
                                </div>

                                {/* Category */}
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '700', color: isDarkMode ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                    Category
                                  </label>
                                  <div style={{ position: 'relative' }}>
                                    <select
                                      value={categoryFilter}
                                      onChange={(e) => setCategoryFilter(e.target.value)}
                                      style={{
                                        width: '100%',
                                        appearance: 'none',
                                        padding: '0.45rem 2rem 0.45rem 0.75rem',
                                        borderRadius: '8px',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                                        background: isDarkMode ? '#1a1c1e' : '#f8fafc',
                                        fontSize: '0.8rem',
                                        fontWeight: '500',
                                        color: isDarkMode ? '#ffffff' : '#0f172a',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      {filterCategories.map(c => <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>)}
                                    </select>
                                    <ChevronDown size={13} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: isDarkMode ? '#71767b' : '#94a3b8' }} />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setIsFilterMenuOpen(false)}
                                  style={{
                                    width: '100%',
                                    padding: '0.6rem',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: isDarkMode ? '#ffffff' : '#0f172a',
                                    color: isDarkMode ? '#0f172a' : '#ffffff',
                                    fontWeight: '700',
                                    fontSize: '0.85rem',
                                    cursor: 'pointer',
                                    marginTop: '0.35rem'
                                  }}
                                >
                                  Apply Filters
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {/* On desktop, show chips inline with the filters button */}
                        {!isMobileScreen && renderChips()}
                      </div>
                    </div>

                    {/* On mobile, show active filter chips in a separate clean horizontal scrolling row */}
                    {isMobileScreen && (activeFiltersCount > 0 || searchQuery) && (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        overflowX: 'auto',
                        width: '100%',
                        paddingTop: '2px',
                        paddingBottom: '2px',
                        WebkitOverflowScrolling: 'touch'
                      }}>
                        {renderChips()}
                      </div>
                    )}
                  </>
                )
              })()}
            </div>

            {/* ── 4. TRANSACTIONS VIEW (Responsive Table / Mobile Card List) ── */}
            <div style={{
              background: isDarkMode ? '#111214' : '#ffffff',
              border: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
              borderRadius: isMobileScreen ? '10px' : '12px',
              overflow: 'hidden',
              boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
              marginBottom: isMobileScreen ? '4.5rem' : '3rem'
            }}>
              {/* Table Card Header Bar */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: isMobileScreen ? '0.65rem 0.85rem' : '0.85rem 1.25rem',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0',
                flexWrap: 'wrap',
                gap: '0.35rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: isMobileScreen ? '0.72rem' : '0.75rem', fontWeight: '700', color: isDarkMode ? '#cbd5e1' : '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {typeFilter === 'in'
                      ? 'Cash In Transactions'
                      : typeFilter === 'out'
                      ? (outflowChannelFilter === 'bank' ? 'Bank Cash Out Transactions' : outflowChannelFilter === 'cash' ? 'In Hand Cash Out Transactions' : 'Cash Out Transactions')
                      : modeFilter === 'Bank Transfer'
                      ? 'Bank & Treasury Transactions'
                      : 'All Transactions'}
                  </span>
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: '700',
                    padding: '1px 6px',
                    borderRadius: '999px',
                    background: isDarkMode ? '#232528' : '#e2e8f0',
                    color: isDarkMode ? '#cbd5e1' : '#475569'
                  }}>
                    {filteredEntries.length}
                  </span>
                  {(typeFilter !== 'all' || modeFilter !== 'All' || outflowChannelFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setTypeFilter('all')
                        setModeFilter('All')
                        setOutflowChannelFilter('all')
                      }}
                      style={{
                        background: isDarkMode ? '#1e2023' : '#f1f5f9',
                        border: isDarkMode ? '1px solid #2a2d31' : '1px solid #e2e8f0',
                        color: isDarkMode ? '#94a3b8' : '#64748b',
                        borderRadius: '999px',
                        padding: '2px 9px',
                        fontSize: '11px',
                        fontWeight: '600',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        transition: 'all 0.15s ease'
                      }}
                      title="Reset to all transactions"
                    >
                      <span>✕</span>
                      <span>Show all</span>
                    </button>
                  )}
                </div>

                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                  {filteredEntries.length} of {entries.length} items
                </div>
              </div>

              {/* On Mobile: Native Transaction Cards List */}
              {isMobileScreen ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.55rem' }}>
                  {entriesLoading ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#71767b' : '#94a3b8', fontSize: '0.82rem' }}>
                      Loading ledger entries...
                    </div>
                  ) : filteredEntries.length === 0 ? (
                    <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: isDarkMode ? '#71767b' : '#94a3b8', fontSize: '0.82rem' }}>
                      No transactions recorded in this period. Tap <strong style={{ color: isDarkMode ? '#ffffff' : '#0f172a' }}>+</strong> below to add an entry.
                    </div>
                  ) : (
                    filteredEntries.map(entry => {
                      const isIn = entry.entry_type === 'in'
                      return (
                        <div
                          key={entry.id}
                          style={{
                            background: isDarkMode ? '#16181b' : '#ffffff',
                            border: isDarkMode ? '1px solid #232528' : '1px solid #eef2f6',
                            borderLeft: isIn ? '4px solid #16a34a' : '4px solid #dc2626',
                            borderRadius: '8px',
                            padding: '0.65rem 0.75rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.35rem',
                            boxShadow: isDarkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.02)'
                          }}
                        >
                          {/* Row 1: Direction badge + Date + Amount */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '6px',
                                background: isIn 
                                  ? (isDarkMode ? 'rgba(22, 163, 74, 0.2)' : '#dcfce7')
                                  : (isDarkMode ? 'rgba(220, 38, 38, 0.2)' : '#fee2e2'),
                                color: isIn 
                                  ? (isDarkMode ? '#4ade80' : '#15803d')
                                  : (isDarkMode ? '#f87171' : '#b91c1c'),
                                border: isIn 
                                  ? (isDarkMode ? '1px solid rgba(74, 222, 128, 0.3)' : '1px solid #bbf7d0')
                                  : (isDarkMode ? '1px solid rgba(248, 113, 113, 0.3)' : '1px solid #fecaca'),
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}>
                                {isIn ? <LucideArrowUpRight size={13} strokeWidth={2.8} /> : <LucideArrowDownRight size={13} strokeWidth={2.8} />}
                              </span>
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                fontSize: '0.68rem',
                                fontWeight: '800',
                                background: isIn 
                                  ? (isDarkMode ? 'rgba(22, 163, 74, 0.15)' : '#dcfce7')
                                  : (isDarkMode ? 'rgba(220, 38, 38, 0.15)' : '#fee2e2'),
                                color: isIn 
                                  ? (isDarkMode ? '#4ade80' : '#15803d')
                                  : (isDarkMode ? '#f87171' : '#b91c1c')
                              }}>
                                {isIn ? 'Cash In' : 'Cash Out'}
                              </span>
                              <span style={{ fontSize: '0.74rem', color: isDarkMode ? '#94a3b8' : '#64748b', fontWeight: '500' }}>
                                {formatDateTimeDisplay(entry.date, entry.time)}
                              </span>
                            </div>

                            <div style={{
                              fontSize: '0.92rem',
                              fontWeight: '800',
                              color: isIn 
                                ? (isDarkMode ? '#4ade80' : '#16a34a')
                                : (isDarkMode ? '#f87171' : '#dc2626'),
                              letterSpacing: '-0.01em'
                            }}>
                              {isIn ? '+' : '−'} {safeFormatAmount(entry.amount)} <span style={{ fontSize: '0.65rem', fontWeight: '600' }}>SAR</span>
                            </div>
                          </div>

                          {/* Row 2: Remark / Party */}
                          <div style={{ fontSize: '0.85rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a', lineHeight: 1.3 }}>
                            {entry.remark || 'Transaction'}
                            <div style={{ marginTop: '2px' }}>
                              <EntryPartyBadge entry={entry} isDark={isDarkMode} />
                            </div>
                          </div>

                          {/* Row 3: Meta tags + Balance + Actions */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.35rem',
                            borderTop: isDarkMode ? '1px solid #202226' : '1px solid #f1f5f9',
                            paddingTop: '0.35rem',
                            marginTop: '0.15rem'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <span style={{
                                fontSize: '0.67rem',
                                fontWeight: '600',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: isDarkMode ? '#222428' : '#f1f5f9',
                                color: isDarkMode ? '#cbd5e1' : '#475569'
                              }}>
                                {entry.category || 'General'}
                              </span>
                              <span style={{
                                fontSize: '0.67rem',
                                fontWeight: '600',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: isDarkMode ? '#1e2024' : '#f8fafc',
                                border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                                color: isDarkMode ? '#94a3b8' : '#64748b'
                              }}>
                                {entry.payment_mode || 'Cash'}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                              <span style={{ fontSize: '0.72rem', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                                Bal: <strong style={{ color: isDarkMode ? '#e2e8f0' : '#1e293b' }}>{safeFormatAmount(entry.running_balance)}</strong>
                              </span>
                              <div style={{ display: 'flex', gap: '2px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenBookEntryModal(entry.entry_type, entry)}
                                  style={{ background: 'transparent', border: 'none', color: isDarkMode ? '#a1a1aa' : '#64748b', cursor: 'pointer', padding: '3px' }}
                                  title="Edit Entry"
                                >
                                  <Edit size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  style={{ background: 'transparent', border: 'none', color: isDarkMode ? '#a1a1aa' : '#64748b', cursor: 'pointer', padding: '3px' }}
                                  title="Delete Entry"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              ) : (
                /* Desktop Table View */
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: isDarkMode ? '#18191c' : '#f8fafc', borderBottom: isDarkMode ? '1px solid #222428' : '1px solid #e2e8f0' }}>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>Date & Time</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>Remark</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>Category</th>
                        <th style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b' }}>Mode</th>
                        {customColumns.map(col => (
                          <th key={col.id} style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b', whiteSpace: 'nowrap' }}>
                            {col.label}
                          </th>
                        ))}
                        <th style={{ padding: '0.75rem 1rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b', textAlign: 'center' }}>Image</th>
                        <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b', textAlign: 'right' }}>Amount</th>
                        <th style={{ padding: '0.75rem 1.25rem', fontSize: '0.775rem', fontWeight: '600', color: isDarkMode ? '#94a3b8' : '#64748b', textAlign: 'right' }}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entriesLoading ? (
                        <tr>
                          <td colSpan={7 + customColumns.length} style={{ padding: '2rem', textAlign: 'center', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                            Loading ledger entries...
                          </td>
                        </tr>
                      ) : filteredEntries.length === 0 ? (
                        <tr>
                          <td colSpan={7 + customColumns.length} style={{ padding: '3rem', textAlign: 'center', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                            No transactions recorded in this period. Click <strong style={{ color: isDarkMode ? '#ffffff' : '#0f172a' }}>+ Credit (Customer)</strong> or <strong style={{ color: isDarkMode ? '#ffffff' : '#0f172a' }}>- Debit (Expense)</strong> above.
                          </td>
                        </tr>
                      ) : (
                        filteredEntries.map(entry => {
                          const isIn = entry.entry_type === 'in'
                          return (
                            <tr 
                              key={entry.id}
                              className="cashbook-table-row"
                              style={{ borderBottom: isDarkMode ? '1px solid #1a1c1e' : '1px solid #f1f5f9', borderLeft: isIn ? '4px solid #16a34a' : '4px solid #dc2626', transition: 'background 0.1s ease' }}
                            >
                              <td style={{ padding: '0.85rem 1rem', color: isDarkMode ? '#cbd5e1' : '#0f172a' }}>
                                {formatDateTimeDisplay(entry.date, entry.time)}
                              </td>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                                  <span style={{ fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a', fontSize: '0.9rem' }}>
                                    {entry.remark || '—'}
                                  </span>
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    padding: '2px 7px',
                                    borderRadius: '12px',
                                    fontSize: '0.68rem',
                                    fontWeight: '800',
                                    background: isIn ? (isDarkMode ? 'rgba(22, 163, 74, 0.18)' : '#dcfce7') : (isDarkMode ? 'rgba(220, 38, 38, 0.18)' : '#fee2e2'),
                                    color: isIn ? (isDarkMode ? '#4ade80' : '#15803d') : (isDarkMode ? '#f87171' : '#b91c1c'),
                                    border: `1px solid ${isIn ? (isDarkMode ? 'rgba(74, 222, 128, 0.3)' : '#bbf7d0') : (isDarkMode ? 'rgba(248, 113, 113, 0.3)' : '#fecaca')}`
                                  }}>
                                    {isIn ? <><Plus size={10} strokeWidth={3} /> Cash In</> : <><Minus size={10} strokeWidth={3} /> Cash Out</>}
                                  </span>
                                </div>
                                <EntryPartyBadge entry={entry} isDark={isDarkMode} />
                              </td>
                              <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                                {entry.category || 'General'}
                              </td>
                              <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: isDarkMode ? '#cbd5e1' : '#475569' }}>
                                {!isIn && (
                                  <div style={{ marginBottom: '5px' }}>
                                    {isBankEntry(entry) ? (
                                      <span style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        background: isDarkMode ? '#191b1f' : '#f1f5f9',
                                        color: isDarkMode ? '#cbd5e1' : '#475569',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                                        padding: '2px 7px',
                                        borderRadius: '5px',
                                        fontSize: '0.67rem',
                                        fontWeight: '700',
                                        letterSpacing: '0.02em'
                                      }}>
                                        <LucideLandmark size={11} strokeWidth={2.2} />
                                        <span>BANK OUTFLOW</span>
                                      </span>
                                    ) : (
                                      <span style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        background: isDarkMode ? '#191b1f' : '#f1f5f9',
                                        color: isDarkMode ? '#cbd5e1' : '#475569',
                                        border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                                        padding: '2px 7px',
                                        borderRadius: '5px',
                                        fontSize: '0.67rem',
                                        fontWeight: '700',
                                        letterSpacing: '0.02em'
                                      }}>
                                        <LucideWallet size={11} strokeWidth={2.2} />
                                        <span>CASH IN HAND</span>
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div style={{
                                  fontWeight: '600',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: isDarkMode ? '#191b1f' : '#f8fafc',
                                  border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                                  color: isDarkMode ? '#e2e8f0' : '#334155',
                                  fontSize: '0.8rem'
                                }}>
                                  {entry.payment_mode === 'Self Account' ? (
                                    <><LucideUser size={12} strokeWidth={2.2} /> <span>Self Account</span></>
                                  ) : entry.payment_mode === 'Petty Cash' ? (
                                    <><LucideWallet size={12} strokeWidth={2.2} /> <span>Petty Cash (By Hand)</span></>
                                  ) : entry.payment_mode === 'Bank Transfer' ? (
                                    <><LucideLandmark size={12} strokeWidth={2.2} /> <span>Bank Transfer</span></>
                                  ) : entry.payment_mode === 'Card' ? (
                                    <><LucideCreditCard size={12} strokeWidth={2.2} /> <span>Card</span></>
                                  ) : entry.payment_mode === 'Cheque' ? (
                                    <><LucideReceipt size={12} strokeWidth={2.2} /> <span>Cheque</span></>
                                  ) : (
                                    <><LucideBanknote size={12} strokeWidth={2.2} /> <span>Cash (General)</span></>
                                  )}
                                </div>
                                {(entry.payment_mode === 'Petty Cash' || isCashInHandEntry(entry)) && (entry.petty_cash_account_name || entry.cashbook_name) && (
                                  <div style={{ fontSize: '0.73rem', color: isDarkMode ? '#a1a1aa' : '#64748b', marginTop: '2px' }}>
                                    <span>{entry.petty_cash_account_name || entry.cashbook_name}</span>
                                  </div>
                                )}
                                {(entry.payment_mode === 'Bank Transfer' || isBankEntry(entry)) && entry.bank_account_name && (
                                  <div style={{ fontSize: '0.73rem', color: isDarkMode ? '#a1a1aa' : '#64748b', marginTop: '2px' }}>
                                    <span>{entry.bank_account_name}</span>
                                  </div>
                                )}
                              </td>
                              {customColumns.map(col => (
                                <td key={col.id} style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: isDarkMode ? '#cbd5e1' : '#334155', whiteSpace: 'nowrap' }}>
                                  {entry.custom_fields?.[col.name] !== undefined && entry.custom_fields?.[col.name] !== ''
                                    ? String(entry.custom_fields[col.name])
                                    : '—'}
                                </td>
                              ))}
                              <td style={{ padding: '0.85rem 1rem', textAlign: 'center', color: isDarkMode ? '#71767b' : '#94a3b8' }}>
                                {entry.reference_number ? (
                                  <span title={`Ref: ${entry.reference_number}`} style={{ cursor: 'pointer' }}><ImageIcon size={16} /></span>
                                ) : '—'}
                              </td>
                              <td style={{ 
                                padding: '0.85rem 1.25rem', 
                                textAlign: 'right', 
                                fontWeight: '800', 
                                fontSize: '0.95rem',
                                color: isIn 
                                  ? (isDarkMode ? '#4ade80' : '#16a34a') 
                                  : (isDarkMode ? '#f87171' : '#dc2626')
                              }}>
                                {isIn ? '+' : '−'} {safeFormatAmount(entry.amount)}
                              </td>
                              <td style={{ padding: '0.85rem 1.25rem', textAlign: 'right' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem' }}>
                                  <span style={{ fontWeight: '800', color: isDarkMode ? '#ffffff' : '#0f172a', fontSize: '0.95rem' }}>
                                    {safeFormatAmount(entry.running_balance)}
                                  </span>
                                  <div className="row-hover-actions" style={{ display: 'flex', gap: '0.25rem' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenBookEntryModal(entry.entry_type, entry)}
                                      style={{ background: 'transparent', border: 'none', color: isDarkMode ? '#a1a1aa' : '#64748b', cursor: 'pointer', padding: '2px' }}
                                      title="Edit Entry"
                                    >
                                      <Edit size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEntry(entry.id)}
                                      style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                                      title="Delete Entry"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ padding: '4rem 1rem', textAlign: 'center', color: isDarkMode ? '#94a3b8' : '#64748b' }}>
            <CashbookIcon size={48} color={isDarkMode ? '#475569' : '#94a3b8'} />
            <h3 style={{ marginTop: '1rem', color: isDarkMode ? '#f8fafc' : '#0f172a', fontWeight: '700' }}>No Cash Book Selected</h3>
            <p style={{ maxWidth: '420px', margin: '0.5rem auto 1.25rem' }}>Select a book from the left sidebar or create your own cash book to begin recording transactions.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenBookModal()}
              style={{
                borderRadius: '8px',
                padding: '0.65rem 1.25rem',
                fontSize: '0.85rem',
                fontWeight: '700'
              }}
            >
              + Create New Book
            </button>
          </div>
        )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* NATIVE MOBILE BOTTOM NAVIGATION BAR (iOS / Android App)   */}
      {/* ========================================================= */}
      {isMobileScreen && (
        <nav
          className="cb-native-mobile-bottom-nav"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: '62px',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            background: isDarkMode ? 'rgba(13, 14, 16, 0.94)' : 'rgba(255, 255, 255, 0.96)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderTop: isDarkMode ? '1px solid #1c1e21' : '1px solid #e2e8f0',
            boxShadow: isDarkMode ? '0 -4px 24px rgba(0, 0, 0, 0.6)' : '0 -4px 20px rgba(0, 0, 0, 0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-around',
            zIndex: 950,
            userSelect: 'none'
          }}
        >
          {/* 1. Overview Tab */}
          <button
            type="button"
            id="mobile-nav-overview"
            onClick={() => {
              setActiveTab('bank_dashboard')
              setSearchParams(prev => {
                const p = new URLSearchParams(prev)
                p.set('tab', 'bank_dashboard')
                return p
              })
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '6px 0',
              color: activeTab === 'bank_dashboard'
                ? (isDarkMode ? '#ffffff' : '#0f172a')
                : (isDarkMode ? '#60646c' : '#94a3b8'),
              transition: 'all 0.15s ease'
            }}
          >
            <LayoutDashboard size={20} strokeWidth={activeTab === 'bank_dashboard' ? 2.5 : 1.8} />
            <span style={{
              fontSize: '0.68rem',
              fontWeight: activeTab === 'bank_dashboard' ? '700' : '500',
              letterSpacing: '-0.01em'
            }}>
              Overview
            </span>
          </button>

          {/* 2. Ledger Tab */}
          <button
            type="button"
            id="mobile-nav-ledger"
            onClick={() => {
              setSelectedBook(null)
              setActiveTab('ledger')
              setSearchParams(prev => {
                const p = new URLSearchParams(prev)
                p.set('tab', 'ledger')
                p.delete('book')
                p.delete('bookId')
                return p
              })
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '6px 0',
              color: activeTab === 'ledger'
                ? (isDarkMode ? '#ffffff' : '#0f172a')
                : (isDarkMode ? '#60646c' : '#94a3b8'),
              transition: 'all 0.15s ease'
            }}
          >
            <BookMarked size={20} strokeWidth={activeTab === 'ledger' ? 2.5 : 1.8} />
            <span style={{
              fontSize: '0.68rem',
              fontWeight: activeTab === 'ledger' ? '700' : '500',
              letterSpacing: '-0.01em'
            }}>
              Ledger
            </span>
          </button>

          {/* 3. CENTER FLOATING ACTION BUTTON */}
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <button
              type="button"
              id="mobile-nav-quick-add"
              onClick={() => {
                if (activeTab === 'bank_accounts') {
                  handleOpenTransferModal()
                } else {
                  setMobileActionMenuOpen(prev => !prev)
                }
              }}
              aria-label={mobileActionMenuOpen ? 'Close transaction menu' : 'Quick add transaction'}
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0c0d0e' : '#ffffff',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: isDarkMode ? '0 4px 14px rgba(255, 255, 255, 0.18)' : '0 4px 14px rgba(15, 23, 42, 0.25)',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                transform: mobileActionMenuOpen ? 'rotate(45deg)' : 'scale(1)'
              }}
              title={mobileActionMenuOpen ? "Close" : "Record Transaction"}
            >
              <Plus size={22} strokeWidth={2.8} />
            </button>
          </div>

          {/* 4. Books Drawer Tab */}
          <button
            type="button"
            id="mobile-nav-books"
            onClick={() => {
              if (mobileSidebarOpen && mobileSidebarMode === 'books') {
                setMobileSidebarOpen(false)
              } else {
                setMobileSidebarMode('books')
                setMobileSidebarOpen(true)
              }
            }}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '6px 0',
              color: (mobileSidebarOpen && mobileSidebarMode === 'books')
                ? (isDarkMode ? '#ffffff' : '#0f172a')
                : (isDarkMode ? '#60646c' : '#94a3b8'),
              transition: 'all 0.15s ease'
            }}
          >
            <BookOpen size={20} strokeWidth={(mobileSidebarOpen && mobileSidebarMode === 'books') ? 2.5 : 1.8} />
            <span style={{
              fontSize: '0.68rem',
              fontWeight: (mobileSidebarOpen && mobileSidebarMode === 'books') ? '700' : '500',
              letterSpacing: '-0.01em'
            }}>
              Books
            </span>
          </button>

          {/* 5. More Menus Tab */}
          <button
            type="button"
            id="mobile-nav-more"
            onClick={() => {
              if (mobileSidebarOpen && mobileSidebarMode === 'menu') {
                setMobileSidebarOpen(false)
              } else {
                setMobileSidebarMode('menu')
                setMobileSidebarOpen(true)
              }
            }}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '6px 0',
              color: ((mobileSidebarOpen && mobileSidebarMode === 'menu') || ['expenses', 'customers', 'vendors', 'labour', 'job_orders', 'bank_accounts'].includes(activeTab))
                ? (isDarkMode ? '#ffffff' : '#0f172a')
                : (isDarkMode ? '#60646c' : '#94a3b8'),
              transition: 'all 0.15s ease'
            }}
          >
            <LucideMenu size={20} strokeWidth={((mobileSidebarOpen && mobileSidebarMode === 'menu') || ['expenses', 'customers', 'vendors', 'labour', 'job_orders', 'bank_accounts'].includes(activeTab)) ? 2.5 : 1.8} />
            <span style={{
              fontSize: '0.68rem',
              fontWeight: ((mobileSidebarOpen && mobileSidebarMode === 'menu') || ['expenses', 'customers', 'vendors', 'labour', 'job_orders', 'bank_accounts'].includes(activeTab)) ? '700' : '500',
              letterSpacing: '-0.01em'
            }}>
              More
            </span>
          </button>
        </nav>
      )}

      {/* MOBILE QUICK ACTION POPUP & BACKDROP */}
      {isMobileScreen && mobileActionMenuOpen && (
        <>
          {/* Dimmed backdrop */}
          <div
            onClick={() => setMobileActionMenuOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.5)',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              zIndex: 920
            }}
          />

          {/* Quick Action Sheet */}
          <div
            style={{
              position: 'fixed',
              bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'calc(100% - 32px)',
              maxWidth: '360px',
              background: isDarkMode ? '#141517' : '#ffffff',
              border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
              borderRadius: '20px',
              boxShadow: isDarkMode
                ? '0 16px 40px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.06)'
                : '0 16px 40px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(0, 0, 0, 0.04)',
              padding: '0.85rem',
              zIndex: 930,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              boxSizing: 'border-box'
            }}
          >
            {/* Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.2rem 0.35rem 0.45rem',
              borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #f1f5f9'
            }}>
              <span style={{
                fontSize: '0.75rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: isDarkMode ? '#888d96' : '#64748b'
              }}>
                Record Transaction
              </span>
              <button
                type="button"
                onClick={() => setMobileActionMenuOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: isDarkMode ? '#888d96' : '#94a3b8',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Option 1: Cash In */}
            <button
              type="button"
              onClick={() => {
                setMobileActionMenuOpen(false)
                handleOpenBookEntryModal('in')
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '12px',
                background: isDarkMode ? '#1a1d21' : '#f8fafc',
                border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: isDarkMode ? '#133527' : '#ecfdf5',
                border: isDarkMode ? '1px solid #059669' : '1px solid #a7f3d0',
                color: '#10b981',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Plus size={18} strokeWidth={2.8} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.88rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                  + Cash In
                </div>
                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#8a9099' : '#64748b' }}>
                  Record money received / cash inflow
                </div>
              </div>
              <LucideChevronRight size={16} color={isDarkMode ? '#60646c' : '#94a3b8'} />
            </button>

            {/* Option 2: Debit (Expense) */}
            <button
              type="button"
              onClick={() => {
                setMobileActionMenuOpen(false)
                handleOpenBookEntryModal('out')
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '12px',
                background: isDarkMode ? '#1a1d21' : '#f8fafc',
                border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: isDarkMode ? '#3b1c1c' : '#fef2f2',
                border: isDarkMode ? '1px solid #dc2626' : '1px solid #fecaca',
                color: '#ef4444',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Minus size={18} strokeWidth={2.8} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.88rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                  — Cash Out
                </div>
                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#8a9099' : '#64748b' }}>
                  Record money paid out / expense
                </div>
              </div>
              <LucideChevronRight size={16} color={isDarkMode ? '#60646c' : '#94a3b8'} />
            </button>

            {/* Option 3: Transfer Funds */}
            <button
              type="button"
              onClick={() => {
                setMobileActionMenuOpen(false)
                handleOpenTransferModal()
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '12px',
                background: isDarkMode ? '#1a1d21' : '#f8fafc',
                border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: isDarkMode ? '#24272d' : '#f1f5f9',
                border: isDarkMode ? '1px solid #333842' : '1px solid #e2e8f0',
                color: '#3b82f6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <ArrowLeftRight size={18} strokeWidth={2.4} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.88rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>
                  Transfer Funds
                </div>
                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#8a9099' : '#64748b' }}>
                  Move money between Petty Cash & Bank Accounts
                </div>
              </div>
              <LucideChevronRight size={16} color={isDarkMode ? '#60646c' : '#94a3b8'} />
            </button>
          </div>
        </>
      )}
      </div>

      {/* ========================================================= */}
      {/* MOBILE VIEW (≤768px): NATIVE MOBILE CASHBOOK APP FLOW       */}
      {/* ========================================================= */}
      <div className="cashbook-mobile-view">
        {mobileView === 'books' ? (
          /* ══════════════════════════════════════════════════════════ */
          /* SCREEN 1: MOBILE CASHBOOK SHELL — GRADIENT HERO DESIGN   */
          /* ══════════════════════════════════════════════════════════ */
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, position: 'relative', background: 'transparent' }}>

            {/* ══════════════════════════════════════════════════════
                FULL-BLEED GRADIENT HERO
                Contains: title bar, tab switcher (hidden on mobile
                via CSS class), and balance block (Dashboard only)
            ════════════════════════════════════════════════════════ */}
            <div className="cb-mobile-hero" style={{
              paddingBottom: mobileBankFlowTab === 'bank_flow' ? '104px' : '40px'
            }}>

              {/* ── Title bar ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.1rem', paddingTop: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.02em' }}>
                  {mobileBankFlowTab === 'monthly'
                    ? 'Monthly Cashbook'
                    : mobileBankFlowTab === 'books'
                      ? 'Your Books'
                      : 'Cashbook Dashboard'}
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {mobileBankFlowTab === 'monthly' ? (
                    <button type="button" onClick={() => fetchMonthEntries(monthYearView)} aria-label="Refresh Monthly"
                      style={{ background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', width: '40px', height: '40px', borderRadius: '50%', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <RefreshCw size={16} className={monthEntriesLoading ? 'animate-spin' : ''} />
                    </button>
                  ) : mobileBankFlowTab === 'bank_flow' ? (
                    <>
                      <button type="button" onClick={handleUniversalRefresh} aria-label="Refresh Dashboard" disabled={isUniversalRefreshing || bankFlowLoading || customersLoading}
                        style={{ background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', width: '40px', height: '40px', borderRadius: '50%', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <RefreshCw size={16} className={(isUniversalRefreshing || bankFlowLoading || customersLoading) ? 'animate-spin' : ''} />
                      </button>
                      <button type="button" onClick={handleExportBankFlowCSV} aria-label="Export CSV"
                        style={{ background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', width: '40px', height: '40px', borderRadius: '50%', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Download size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setMobileSortDesc(prev => !prev)} aria-label="Sort Books"
                        style={{ background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', width: '40px', height: '40px', borderRadius: '50%', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <SlidersHorizontal size={16} />
                      </button>
                      <button type="button" onClick={() => setMobileBookSearchOpen(prev => !prev)} aria-label="Search Books"
                        style={{ background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', width: '40px', height: '40px', borderRadius: '50%', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Search size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* ── 3 Main Tab Pills: hidden on mobile (bottom bar handles it),
                  shown on tablet/desktop ── */}
              <div className="cb-mobile-top-tab-pills" style={{ display: 'flex', gap: '0.4rem', marginBottom: mobileBankFlowTab === 'bank_flow' ? '1.35rem' : '0', overflowX: 'auto' }}>
                {[
                  { id: 'bank_flow', icon: Landmark, label: 'Dashboard' },
                  { id: 'monthly',   icon: Calendar, label: `Monthly (${monthYearView})` },
                  { id: 'books',     icon: BookOpen,  label: `Books (${books.length})` },
                ].map(tab => {
                  const Icon = tab.icon
                  const isAct = mobileBankFlowTab === tab.id
                  return (
                    <button key={tab.id} type="button" onClick={() => setMobileBankFlowTab(tab.id)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                        padding: '0.44rem 1rem', borderRadius: '999px',
                        border: '1px solid ' + (isAct ? 'transparent' : 'rgba(255,255,255,0.22)'),
                        fontWeight: '700', fontSize: '0.79rem', cursor: 'pointer',
                        whiteSpace: 'nowrap', transition: 'all 0.15s ease',
                        background: isAct ? '#ffffff' : 'rgba(255,255,255,0.12)',
                        color: isAct ? '#0f172a' : '#ffffff',
                        boxShadow: isAct ? '0 4px 12px rgba(0, 0, 0, 0.25)' : 'none'
                      }}
                    >
                      <Icon size={13} />
                      <span>{tab.label}</span>
                    </button>
                  )
                })}
              </div>

              {/* ── BALANCE BLOCK: Only on Dashboard tab, directly on gradient ── */}
              {mobileBankFlowTab === 'bank_flow' && (() => {
                const _kpi = bankFlowData || {}
                const _bReserves = parseFloat(_kpi.total_bank_reserves) || 0
                const _pCash = parseFloat(totalCashOnHand) || 0
                const _combined = _bReserves + _pCash
                const _deposits = _kpi.total_bank_deposits || 0
                const _withdrawals = _kpi.total_bank_withdrawals || 0
                const _netFlow = _kpi.net_bank_flow || 0
                return (
                  <>
                    {/* Label + Treasury badge */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                      <span style={{ fontSize: '0.73rem', fontWeight: '600', color: 'rgba(255,255,255,0.62)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Total Combined Balance
                      </span>
                      <span style={{ fontSize: '0.68rem', fontWeight: '700', padding: '3px 10px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.22)', flexShrink: 0, marginLeft: '8px' }}>
                        Treasury
                      </span>
                    </div>
                    {/* Big number (44px bold with muted SAR suffix per A8) */}
                    <div style={{ fontSize: '44px', fontWeight: '800', color: '#ffffff', letterSpacing: '-0.03em', lineHeight: 1.1, marginBottom: '0.2rem' }}>
                      {safeFormatAmount(_combined)}
                      <span style={{ fontSize: '1.05rem', fontWeight: '700', color: 'rgba(255,255,255,0.6)', marginLeft: '6px' }}>SAR</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.52)', marginBottom: '1rem' }}>
                      Bank Balance + Petty Cash Balance
                    </div>
                    {/* Glass chips: Bank Reserves | Petty Cash */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem', marginBottom: '1rem' }}>
                      <button type="button" onClick={() => setMobileDashboardSection('banks')}
                        style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '18px', padding: '0.72rem 0.85rem', textAlign: 'left', cursor: 'pointer', color: '#ffffff' }}>
                        <div style={{ fontSize: '0.67rem', color: 'rgba(255,255,255,0.7)', display: 'flex', alignItems: 'center', gap: '5px', fontWeight: '600', marginBottom: '5px' }}>
                          <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Landmark size={11} color="#ffffff" />
                          </div>
                          Bank Reserves
                        </div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#ffffff' }}>
                          {safeFormatAmount(_bReserves)} <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.55)', fontWeight: '600' }}>SAR</span>
                        </div>
                      </button>
                      <button type="button" onClick={() => setMobileDashboardSection('petty_cash')}
                        style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '18px', padding: '0.72rem 0.85rem', textAlign: 'left', cursor: 'pointer', color: '#ffffff' }}>
                        <div style={{ fontSize: '0.67rem', color: 'rgba(255,255,255,0.7)', display: 'flex', alignItems: 'center', gap: '5px', fontWeight: '600', marginBottom: '5px' }}>
                          <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Wallet size={11} color="#ffffff" />
                          </div>
                          Petty Cash
                        </div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#ffffff' }}>
                          {safeFormatAmount(_pCash)} <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.55)', fontWeight: '600' }}>SAR</span>
                        </div>
                      </button>
                    </div>
                    {/* Hairline divider + 3-col flow stats */}
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: '0.85rem', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '0.35rem' }}>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.58)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>Deposits</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: '800', color: '#ffffff', marginTop: '3px' }}>+{safeFormatAmount(_deposits)}</div>
                      </div>
                      <div style={{ textAlign: 'center', borderLeft: '1px solid rgba(255,255,255,0.12)', borderRight: '1px solid rgba(255,255,255,0.12)' }}>
                        <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.58)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>Withdraw</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: '800', color: 'rgba(255,255,255,0.85)', marginTop: '3px' }}>-{safeFormatAmount(_withdrawals)}</div>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.58)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>Net Flow</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: '800', color: '#ffffff', marginTop: '3px' }}>
                          {_netFlow >= 0 ? '+' : ''}{safeFormatAmount(_netFlow)}
                        </div>
                      </div>
                    </div>
                  </>
                )
              })()}

            </div>
            {/* ════════ END GRADIENT HERO ════════ */}

            {/* ══════════════════════════════════════════════════════
                WHITE SHEET — overlaps hero by 32px, rounded top
            ════════════════════════════════════════════════════════ */}
            <div className="cb-mobile-white-sheet" style={{
              flex: 1,
              paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)',
            }}>

            {mobileBankFlowTab === 'bank_flow' ? (
              renderMobileBankFlow()
            ) : mobileBankFlowTab === 'monthly' ? (
              renderMobileMonthlyCashbook()
            ) : (
              <>
                {/* Optional Collapsible Search Bar */}
                {/* Optional Collapsible Search Bar */}
                {mobileBookSearchOpen && (
                  <div style={{ padding: '0.75rem 1rem', background: '#ffffff', borderBottom: '1px solid #f1f5f9' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      background: '#f8fafc',
                      border: '1.5px solid #e2e8f0',
                      borderRadius: '999px',
                      padding: '0.55rem 1rem'
                    }}>
                      <Search size={16} color="#1366D9" />
                      <input
                        type="text"
                        value={mobileBookSearch}
                        onChange={(e) => setMobileBookSearch(e.target.value)}
                        autoFocus
                        style={{
                          border: 'none',
                          background: 'transparent',
                          outline: 'none',
                          width: '100%',
                          fontSize: '0.85rem',
                          color: '#1e293b'
                        }}
                      />
                      {mobileBookSearch && (
                        <button
                          type="button"
                          onClick={() => setMobileBookSearch('')}
                          style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Books List Feed */}
                <div style={{ flex: 1, background: '#f8fafc', padding: '0.85rem 1rem calc(5.5rem + env(safe-area-inset-bottom, 0px))' }}>
                  {loading ? (
                    <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#64748b' }}>
                      Loading your books...
                    </div>
                  ) : filteredBooksForMobile.length === 0 ? (
                    <div style={{
                      padding: '3rem 1.5rem',
                      textAlign: 'center',
                      background: '#ffffff',
                      borderRadius: '20px',
                      border: '1px solid #e8ecf5',
                      boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
                      color: '#64748b'
                    }}>
                      <div style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                        color: isDarkMode ? '#ffffff' : '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 0.75rem'
                      }}>
                        <BookOpen size={28} />
                      </div>
                      <div style={{ fontWeight: '700', fontSize: '1rem', color: isDarkMode ? '#ffffff' : '#0f172a' }}>No Books Found</div>
                      <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                        {mobileBookSearch ? 'Try a different search term.' : 'Tap the + button below to create your first book.'}
                      </p>
                    </div>
                  ) : (
                    filteredBooksForMobile.map(book => {
                      const isSelected = selectedBook?.id === book.id
                      const netBal = parseFloat(book.net_balance !== undefined ? book.net_balance : (book.opening_balance || 0))
                      const isNetPositive = netBal >= 0

                      return (
                        <div
                          key={book.id}
                          onClick={() => handleSelectBookMobile(book)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '1rem 1.15rem',
                            marginBottom: '0.65rem',
                            borderRadius: '20px',
                            border: isSelected ? (isDarkMode ? '1.5px solid #ffffff' : '1.5px solid #0f172a') : (isDarkMode ? '1px solid #232528' : '1px solid #e8ecf5'),
                            background: isDarkMode ? '#131518' : '#ffffff',
                            cursor: 'pointer',
                            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.03)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {/* Left: Circular Icon Tile + Title + Updated Time */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0, flex: 1 }}>
                            <div style={{
                              width: '42px',
                              height: '42px',
                              background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                              color: isDarkMode ? '#ffffff' : '#0f172a',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}>
                              <CashbookIcon size={20} />
                            </div>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{
                                fontWeight: '700',
                                fontSize: '0.95rem',
                                color: '#0f172a',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis'
                              }}>
                                {book.name}
                              </div>
                              <div style={{
                                fontSize: '0.725rem',
                                color: '#94a3b8',
                                marginTop: '2px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem'
                              }}>
                                <span>{formatTimeAgo(book.updated_at || book.created_at)}</span>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                  · <Users size={11} /> {book.entries_count || 0}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Right: Net Balance + 3-dots Menu */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
                            <div style={{
                              fontWeight: '800',
                              fontSize: '1.025rem',
                              color: isNetPositive ? '#1366D9' : '#dc2626',
                              textAlign: 'right'
                            }}>
                              {safeFormatAmount(netBal)}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedBookForAction(book)
                                setMobileBookActionOpen(true)
                              }}
                              style={{
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '50%',
                                width: '32px',
                                height: '32px',
                                color: '#64748b',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              <MoreVertical size={16} />
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </>
            )}
            </div>

            {/* 96px white-to-transparent fade behind the dock */}
            <div className="cb-mobile-dock-fade" />

            {/* Floating Dock Row: Pill nav + detached 64px circular "+" button side by side */}
            <div className="cb-mobile-dock-row">
              <nav className="cb-dock-pill-nav" aria-label="Mobile Navigation">
                <button
                  type="button"
                  className={"cb-dock-item" + (mobileBankFlowTab === 'bank_flow' ? ' active' : '')}
                  onClick={() => setMobileBankFlowTab('bank_flow')}
                  aria-label="Cashbook Dashboard"
                >
                  <Landmark size={20} strokeWidth={1.8} />
                  {mobileBankFlowTab === 'bank_flow' && <span>Dashboard</span>}
                </button>

                <button
                  type="button"
                  className={"cb-dock-item" + (mobileBankFlowTab === 'monthly' ? ' active' : '')}
                  onClick={() => setMobileBankFlowTab('monthly')}
                  aria-label="Monthly Cashbook"
                  style={{ position: 'relative' }}
                >
                  <Calendar size={20} strokeWidth={1.8} />
                  {mobileBankFlowTab === 'monthly' ? (
                    <span>Monthly</span>
                  ) : (
                    <span className="cb-dock-badge">{(String(monthYearView) || '2026').split('-')[0]}</span>
                  )}
                </button>

                <button
                  type="button"
                  className={"cb-dock-item" + (mobileBankFlowTab === 'books' ? ' active' : '')}
                  onClick={() => setMobileBankFlowTab('books')}
                  aria-label="Your Books"
                  style={{ position: 'relative' }}
                >
                  <BookOpen size={20} strokeWidth={1.8} />
                  {mobileBankFlowTab === 'books' ? (
                    <span>Books</span>
                  ) : (
                    books.length > 0 && <span className="cb-dock-badge">{books.length}</span>
                  )}
                </button>
              </nav>

              <button
                type="button"
                className="cb-dock-plus-btn"
                onClick={() => handleOpenBookModal()}
                aria-label="Create New Book"
                title="Create New Book"
              >
                <Plus size={26} strokeWidth={2.2} />
              </button>
            </div>
          </div>
        ) : (
          /* ======================================================= */
          /* SCREEN 2: BOOK DETAIL / TRANSACTIONS VIEW (MATCHES IMAGE 3) */
          /* ======================================================= */
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, position: 'relative', minHeight: '100%', background: '#f8fafc' }}>
            {/* Sticky Top Header */}
            <div style={{
              position: 'sticky',
              top: 0,
              background: isDarkMode ? '#090a0b' : '#0f172a',
              zIndex: 30,
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '0.65rem 0.85rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => navigateToMobileView('books')}
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    padding: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '50%',
                    width: '34px',
                    height: '34px',
                    color: '#ffffff'
                  }}
                  aria-label="Back to Books"
                >
                  <ArrowLeft size={18} />
                </button>
                <div 
                  onClick={() => handleOpenBookModal(selectedBook)}
                  style={{ cursor: 'pointer', flex: 1, minWidth: 0 }}
                >
                  <div style={{ fontWeight: '800', fontSize: '1.05rem', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {selectedBook?.name || 'Cash Book'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '1px' }}>
                    Tap here for Book settings
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button
                  type="button"
                  onClick={() => setIsMembersModalOpen(true)}
                  title="Members"
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <UserPlus size={17} />
                </button>
                <button
                  type="button"
                  onClick={handleExportCashbookPDF}
                  disabled={cashbookPdfLoading}
                  title="Export Official PDF"
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Download size={17} />
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  title="Export CSV Report"
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <FileSpreadsheet size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBookForAction(selectedBook)
                    setMobileBookActionOpen(true)
                  }}
                  title="Options"
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <MoreVertical size={17} />
                </button>
              </div>
            </div>

            {/* Search Bar (Pill Input) */}
            <div style={{ padding: '0.65rem 0.85rem 0.4rem', background: '#ffffff' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.48rem 0.95rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <Search size={17} color={isDarkMode ? '#ffffff' : '#0f172a'} style={{ flexShrink: 0 }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    width: '100%',
                    fontSize: '0.85rem',
                    color: '#1e293b'
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Horizontal Filter Chips (Pill Controls) */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              overflowX: 'auto',
              padding: '0.35rem 0.85rem 0.75rem',
              background: '#ffffff',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none'
            }}>
              <div style={{
                padding: '0.45rem 0.65rem',
                border: isDarkMode ? '1.5px solid #232528' : '1.5px solid #e2e8f0',
                borderRadius: '999px',
                color: isDarkMode ? '#ffffff' : '#0f172a',
                background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0
              }}>
                <SlidersHorizontal size={14} />
              </div>

              {/* Duration Chip */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  style={{
                    appearance: 'none',
                    padding: '0.45rem 1.6rem 0.45rem 0.85rem',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: duration !== 'all' ? '#0f172a' : '#334155'
                  }}
                >
                  <option value="all">Select Date</option>
                  {typeof duration === 'string' && duration.startsWith('month-') && (
                    <option value={duration}>
                      Month: {(() => {
                        try {
                          const [y, m] = duration.replace('month-', '').split('-')
                          const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1)
                          return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                        } catch (e) {
                          return duration.replace('month-', '')
                        }
                      })()}
                    </option>
                  )}
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="this_week">This Week</option>
                  <option value="this_month">This Month</option>
                </select>
                <ChevronDown size={13} style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748b' }} />
              </div>

              {/* Entry Type Chip */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  style={{
                    appearance: 'none',
                    padding: '0.45rem 1.6rem 0.45rem 0.85rem',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: typeFilter !== 'all' ? '#1366D9' : '#334155'
                  }}
                >
                  <option value="all">Entry Type</option>
                  <option value="in">Cash In (+)</option>
                  <option value="out">Cash Out (−)</option>
                </select>
                <ChevronDown size={13} style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748b' }} />
              </div>

              {/* Payment Mode Chip */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  style={{
                    appearance: 'none',
                    padding: '0.45rem 1.6rem 0.45rem 0.85rem',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: modeFilter !== 'All' ? '#1366D9' : '#334155'
                  }}
                >
                  <option value="All">Payment Mode</option>
                  {PAYMENT_MODES.filter(m => m !== 'All').map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <ChevronDown size={13} style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748b' }} />
              </div>

              {/* Category Chip */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  style={{
                    appearance: 'none',
                    padding: '0.45rem 1.6rem 0.45rem 0.85rem',
                    borderRadius: '999px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: categoryFilter !== 'All' ? '#1366D9' : '#334155'
                  }}
                >
                  <option value="All">Category</option>
                  {allCategories.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <ChevronDown size={13} style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748b' }} />
              </div>
            </div>

            {/* Summary Card (Image 3 24px Card Style) */}
            <div style={{
              margin: '0.75rem 0.85rem',
              background: '#ffffff',
              borderRadius: '24px',
              border: '1px solid #e8ecf5',
              padding: '1.15rem 1.25rem',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.04)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: '800', color: '#0f172a' }}>Net Balance</span>
                <span style={{ fontSize: '1.35rem', fontWeight: '800', color: '#0f172a' }}>{safeFormatAmount(bookSummary.netBal)} <span style={{ fontSize: '0.8rem', color: '#64748b' }}>SAR</span></span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: '600', color: '#475569' }}>Total In (+)</span>
                <span style={{ fontSize: '0.95rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}>{safeFormatAmount(bookSummary.totalIn)} SAR</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: '600', color: '#475569' }}>Total Out (−)</span>
                <span style={{ fontSize: '0.95rem', fontWeight: '700', color: '#dc2626' }}>{safeFormatAmount(bookSummary.totalOut)} SAR</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleExportCashbookPDF}
                  disabled={cashbookPdfLoading}
                  style={{
                    background: isDarkMode ? '#ffffff' : '#0f172a',
                    border: 'none',
                    borderRadius: '999px',
                    color: isDarkMode ? '#0f172a' : '#ffffff',
                    fontWeight: '700',
                    fontSize: '0.8rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    cursor: 'pointer',
                    padding: '8px 0',
                    boxShadow: '0 2px 8px rgba(13, 17, 23, 0.25)'
                  }}
                >
                  <Download size={14} />
                  <span>{cashbookPdfLoading ? 'Exporting...' : 'PDF Report'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  style={{
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    borderRadius: '999px',
                    color: '#334155',
                    fontWeight: '700',
                    fontSize: '0.8rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    cursor: 'pointer',
                    padding: '8px 0'
                  }}
                >
                  <FileSpreadsheet size={14} />
                  <span>CSV Report</span>
                </button>
              </div>
            </div>

            {/* Date-Grouped Entries Feed */}
            <div style={{ padding: '0 0.85rem 95px' }}>
              <div style={{ textAlign: 'center', fontSize: '0.75rem', color: '#94a3b8', margin: '0.75rem 0 1rem' }}>
                Showing {filteredEntries.length} {filteredEntries.length === 1 ? 'entry' : 'entries'}
              </div>

              {entriesLoading ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  Loading entries...
                </div>
              ) : filteredEntries.length === 0 ? (
                <div style={{
                  textAlign: 'center',
                  padding: '2rem 1.25rem',
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: '1px solid #e8ecf5',
                  boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
                  color: '#64748b'
                }}>
                  <div style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '50%',
                    background: isDarkMode ? '#1c1e22' : '#f1f5f9',
                    color: isDarkMode ? '#ffffff' : '#0f172a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 0.75rem'
                  }}>
                    <BookOpen size={28} />
                  </div>
                  <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#0f172a' }}>No entries found</div>
                  <div style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>Tap + Credit (Customer) or − Debit (Expense) below to add an entry.</div>
                </div>
              ) : (
                groupedMobileEntries.map(group => (
                  <div key={group.date} style={{ marginBottom: '1.25rem' }}>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: '600', marginBottom: '0.5rem', paddingLeft: '0.25rem' }}>
                      {group.header}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      {group.items.map(entry => {
                        const isIn = entry.entry_type === 'in'
                        return (
                          <div
                            key={entry.id}
                            style={{
                              background: '#ffffff',
                              borderRadius: '20px',
                              padding: '0.95rem 1.1rem',
                              border: '1px solid #e8ecf5',
                              boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)'
                            }}
                          >
                            {/* Row 1: Badges + Amount */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <span style={{
                                  background: '#f3e8ff',
                                  color: '#7e22ce',
                                  fontSize: '0.72rem',
                                  fontWeight: '700',
                                  padding: '3px 10px',
                                  borderRadius: '999px'
                                }}>
                                  {entry.category || 'General'}
                                </span>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: entry.payment_mode === 'Self Account' ? '#f3e8ff' : entry.payment_mode === 'Petty Cash' ? '#fef3c7' : '#e0f2fe',
                                  color: entry.payment_mode === 'Self Account' ? '#7e22ce' : entry.payment_mode === 'Petty Cash' ? '#92400e' : '#0369a1',
                                  fontSize: '0.72rem',
                                  fontWeight: '700',
                                  padding: '3px 10px',
                                  borderRadius: '999px'
                                }}>
                                  {entry.payment_mode === 'Self Account' ? (
                                    <><User size={11} color="#7e22ce" /> <span>Self Account</span></>
                                  ) : entry.payment_mode === 'Petty Cash' ? (
                                    <><Wallet size={11} color="#92400e" /> <span>Petty Cash (By Hand)</span></>
                                  ) : entry.payment_mode === 'Bank Transfer' ? (
                                    <><Landmark size={11} color="#0369a1" /> <span>Bank Transfer</span></>
                                  ) : (
                                    <><Banknote size={11} color="#0369a1" /> <span>Cash (General)</span></>
                                  )}
                                </span>
                                {entry.payment_mode === 'Petty Cash' && (entry.petty_cash_account_name || entry.cashbook_name) && (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    background: '#fffbeb',
                                    color: '#b45309',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    padding: '3px 10px',
                                    borderRadius: '999px',
                                    border: '1px solid #fde68a'
                                  }}>
                                    <Wallet size={11} color="#b45309" />
                                    <span>{entry.petty_cash_account_name || entry.cashbook_name}</span>
                                  </span>
                                )}
                                {entry.payment_mode === 'Bank Transfer' && entry.bank_account_name && (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    background: '#eff6ff',
                                    color: '#1d4ed8',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    padding: '3px 10px',
                                    borderRadius: '999px',
                                    border: '1px solid #E5EAF3'
                                  }}>
                                    <Landmark size={11} color="#1d4ed8" />
                                    <span>{entry.bank_account_name}</span>
                                  </span>
                                )}
                              </div>
                              <div style={{
                                fontSize: '1.1rem',
                                fontWeight: '800',
                                color: isIn ? (isDarkMode ? '#ffffff' : '#0f172a') : '#dc2626'
                              }}>
                                {isIn ? '+' : '−'}{safeFormatAmount(entry.amount)}
                              </div>
                            </div>

                            {/* Row 2: Remark + Running Balance */}
                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                              <div style={{ fontSize: '0.9rem', fontWeight: '600', color: isDarkMode ? '#ffffff' : '#0f172a', flex: 1, paddingRight: '0.5rem' }}>
                                {entry.remark || '—'}
                                {entry.party_name && (
                                  <span style={{ fontSize: '0.75rem', color: isDarkMode ? '#cbd5e1' : '#475569', marginLeft: '0.4rem', fontWeight: '500', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <User size={11} />
                                    <span>{entry.party_name}</span>
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '500', flexShrink: 0 }}>
                                Balance: {safeFormatAmount(entry.running_balance)}
                              </div>
                            </div>

                            {/* Row 3: Footer - Time + Actions */}
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              borderTop: '1px solid #f8fafc',
                              paddingTop: '0.4rem',
                              fontSize: '0.72rem'
                            }}>
                              <span style={{ color: '#9333ea', fontWeight: '600' }}>
                                Entry by You {entry.time ? `at ${formatTimeDisplay(entry.time)}` : ''}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenBookEntryModal(entry.entry_type, entry)}
                                  style={{
                                    background: '#f8fafc',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '50%',
                                    width: '28px',
                                    height: '28px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#64748b',
                                    cursor: 'pointer'
                                  }}
                                  title="Edit"
                                >
                                  <Edit size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  style={{
                                    background: '#fef2f2',
                                    border: '1px solid #fecaca',
                                    borderRadius: '50%',
                                    width: '28px',
                                    height: '28px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#ef4444',
                                    cursor: 'pointer'
                                  }}
                                  title="Delete"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Pinned Dual Bottom Action Bar */}
            <div className="mobile-cashbook-bottom-bar" style={{
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              background: '#ffffff',
              borderTop: '1px solid #e8ecf5',
              padding: '0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom, 12px))',
              display: 'flex',
              gap: '0.75rem',
              zIndex: 40,
              boxShadow: '0 -4px 20px rgba(15, 23, 42, 0.08)'
            }}>
              <button
                type="button"
                onClick={() => handleOpenBookEntryModal('in')}
                style={{
                  flex: 1,
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0f172a' : '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.75rem 1rem',
                  fontWeight: '700',
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(15, 23, 42, 0.15)',
                  transition: 'all 0.15s ease'
                }}
              >
                <Plus size={16} strokeWidth={2.8} />
                <span>+ Cash In</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenBookEntryModal('out')}
                style={{
                  flex: 1,
                  background: isDarkMode ? '#1e2024' : '#ffffff',
                  color: isDarkMode ? '#ffffff' : '#0f172a',
                  border: isDarkMode ? '1px solid #33363d' : '1px solid #0f172a',
                  borderRadius: '10px',
                  padding: '0.75rem 1rem',
                  fontWeight: '700',
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(0, 0, 0, 0.05)',
                  transition: 'all 0.15s ease'
                }}
              >
                <Minus size={16} strokeWidth={2.8} />
                <span>— Cash Out</span>
              </button>
            </div>
          </div>
        )}
      </div>
        </>
      )}

      {/* ========================================================= */}
      {/* MODAL: MOBILE BOOK ACTIONS / OPTIONS                      */}
      {/* ========================================================= */}
      <Modal 
        className="cred-modal-shell"
        isOpen={mobileBookActionOpen} 
        onClose={() => { setMobileBookActionOpen(false); setSelectedBookForAction(null); }}
        title={selectedBookForAction?.name || selectedBook?.name || 'Book Options'}
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.5rem 0' }}>
          <button
            type="button"
            onClick={() => {
              const b = selectedBookForAction || selectedBook
              setMobileBookActionOpen(false)
              if (b) {
                handleSelectBookMobile(b)
              }
            }}
            className="btn btn-primary"
            style={{ 
              width: '100%', 
              justifyContent: 'flex-start', 
              gap: '0.65rem', 
              padding: '0.75rem 1rem',
              background: isDarkMode ? '#ffffff' : '#0f172a',
              color: isDarkMode ? '#0f172a' : '#ffffff',
              border: 'none',
              borderRadius: '8px',
              fontWeight: '700',
              boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(15, 23, 42, 0.15)'
            }}
          >
            <BookOpen size={16} />
            <span>Open Cash Book</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const b = selectedBookForAction || selectedBook
              setMobileBookActionOpen(false)
              handleOpenBookModal(b)
            }}
            className="btn"
            style={{ width: '100%', justifyContent: 'flex-start', gap: '0.65rem', padding: '0.75rem 1rem' }}
          >
            <Edit size={16} />
            <span>Edit Book Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileBookActionOpen(false)
              setIsBulkModalOpen(true)
            }}
            className="btn"
            style={{ width: '100%', justifyContent: 'flex-start', gap: '0.65rem', padding: '0.75rem 1rem' }}
          >
            <Plus size={16} />
            <span>Add Bulk Entries</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const b = selectedBookForAction || selectedBook
              setMobileBookActionOpen(false)
              if (b?.id) {
                handleDeleteBook(b.id)
                if (mobileView === 'detail') {
                  navigateToMobileView('books')
                }
              }
            }}
            className="btn"
            style={{ width: '100%', justifyContent: 'flex-start', gap: '0.65rem', padding: '0.75rem 1rem', color: '#ef4444', borderColor: '#fee2e2' }}
          >
            <Trash2 size={16} />
            <span>Delete Book</span>
          </button>
        </div>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL: PERSONAL BOOK ENTRY (CASH IN / CASH OUT)          */}
      {/* ========================================================= */}
      <BookEntryModal
        isOpen={isBookEntryModalOpen}
        onClose={() => {
          setIsBookEntryModalOpen(false)
          setEditingBookEntry(null)
        }}
        onSuccess={() => {
          setIsBookEntryModalOpen(false)
          setEditingBookEntry(null)
          const targetId = curBook?.id || selectedBook?.id
          if (targetId) {
            fetchLedger(targetId)
            fetchBooks(targetId)
          }
          fetchPettyCashAccounts()
          fetchBanks()
        }}
        onDelete={async (id) => {
          setIsBookEntryModalOpen(false)
          setEditingBookEntry(null)
          await handleDeleteEntry(id)
        }}
        book={curBook || selectedBook}
        initialType={bookEntryType}
        editingEntry={editingBookEntry}
        pettyCashAccounts={pettyCashAccounts}
        banks={banks}
        isDarkMode={isDarkMode}
        isMobileScreen={isMobileScreen}
      />

      {/* VOUCHER / INDIVIDUAL STATEMENT PDF PREVIEW MODAL */}
      <VoucherPreviewModal
        isOpen={Boolean(previewVoucherData)}
        onClose={() => setPreviewVoucherData(null)}
        voucherData={previewVoucherData}
        isDarkMode={isDarkMode}
      />

      {/* ========================================================= */}
      {/* MODAL 1: RECORD CASH IN / CASH OUT                         */}
      {/* ========================================================= */}
      <CashbookEntryModal
        isOpen={isEntryModalOpen}
        onClose={() => { setIsEntryModalOpen(false); setIsAddingLabourer(false); }}
        isCashStaff={isCashStaff}
        isAdmin={isAdmin}
        isMobileScreen={isMobileScreen}
        isDarkMode={isDarkMode}
        editingEntry={editingEntry}
        submittingEntry={submittingEntry}
        entryError={entryError}
        setEntryError={setEntryError}
        entryType={entryType}
        setEntryType={setEntryType}
        entryFormData={entryFormData}
        setEntryFormData={setEntryFormData}
        handleSubmitEntry={handleSubmitEntry}
        handlePaidAmountChange={handlePaidAmountChange}
        handleDeleteEntry={handleDeleteEntry}
        customers={customers}
        setCustomers={setCustomers}
        vendors={vendors}
        setVendors={setVendors}
        jobOrders={jobOrders}
        jobOrdersList={jobOrdersList}
        invoicesList={invoicesList}
        customerJobOrders={customerJobOrders}
        selectedCustomerJobOrder={selectedCustomerJobOrder}
        displayedCustomerDue={displayedCustomerDue}
        displayedCustomerInvoiceDue={displayedCustomerInvoiceDue}
        activeJobOrderDue={activeJobOrderDue}
        vendorJobOrders={vendorJobOrders}
        selectedVendor={selectedVendor}
        selectedVendorJobOrder={selectedVendorJobOrder}
        selectedVendorJobFinances={selectedVendorJobFinances}
        recentDuplicateBill={recentDuplicateBill}
        labourLoading={labourLoading}
        pendingLabourers={pendingLabourers}
        selectedLabourer={selectedLabourer}
        selectedLabourWorkEntry={selectedLabourWorkEntry}
        isAddingLabourer={isAddingLabourer}
        setIsAddingLabourer={setIsAddingLabourer}
        newLabourerName={newLabourerName}
        setNewLabourerName={setNewLabourerName}
        newLabourerPhone={newLabourerPhone}
        setNewLabourerPhone={setNewLabourerPhone}
        savingLabourer={savingLabourer}
        handleCreateLabourerInline={handleCreateLabourerInline}
        handleSelectLabourer={handleSelectLabourer}
        handleSelectLabourWorkEntry={handleSelectLabourWorkEntry}
        staffUsers={staffUsers}
        staffUsersLoading={staffUsersLoading}
        fetchStaffUsers={fetchStaffUsers}
        fetchLabourList={fetchLabourList}
        getSalaryMonthOptions={getSalaryMonthOptions}
        getCurrentMonthDisplay={getCurrentMonthDisplay}
        salaryVoucherLookup={salaryVoucherLookup}
        salaryLookupLoading={salaryLookupLoading}
        salaryTotalConfirmed={salaryTotalConfirmed}
        setSalaryTotalConfirmed={setSalaryTotalConfirmed}
        allCategories={allCategories}
        isAddingCategory={isAddingCategory}
        setIsAddingCategory={setIsAddingCategory}
        newCategoryInput={newCategoryInput}
        setNewCategoryInput={setNewCategoryInput}
        handleSaveCategory={handleSaveCategory}
        roughJobFileInputRef={roughJobFileInputRef}
        handleRoughJobAttachmentChange={handleRoughJobAttachmentChange}
        PAYMENT_MODES={PAYMENT_MODES}
        banks={banks}
        pettyCashAccounts={pettyCashAccounts}
        userPettyCashAccounts={userPettyCashAccounts}
        staffPrimaryAccount={staffPrimaryAccount}
        user={user}
        selectedPettyCashAccountId={selectedPettyCashAccountId}
        setSelectedPettyCashAccountId={setSelectedPettyCashAccountId}
        isAddingPettyCashAccount={isAddingPettyCashAccount}
        setIsAddingPettyCashAccount={setIsAddingPettyCashAccount}
        newPettyCashAccountName={newPettyCashAccountName}
        setNewPettyCashAccountName={setNewPettyCashAccountName}
        newPettyCashAccountHolder={newPettyCashAccountHolder}
        setNewPettyCashAccountHolder={setNewPettyCashAccountHolder}
        savingPettyCashAccount={savingPettyCashAccount}
        handleCreatePettyCashAccountInline={handleCreatePettyCashAccountInline}
        findUserPettyCashAccount={findUserPettyCashAccount}
        selectedCashoutAccount={selectedCashoutAccount}
        currentCashoutAvailableBalance={currentCashoutAvailableBalance}
        isInsufficientCashoutBalance={isInsufficientCashoutBalance}
        activeDueLimit={activeDueLimit}
        isOverDueAmount={isOverDueAmount}
        dueLimitNotice={dueLimitNotice}
        safeFormatAmount={safeFormatAmount}
      />
      {/* ========================================================= */}
      {/* MODAL 2: CREATE / EDIT BOOK                                */}
      {/* ========================================================= */}
      <Modal 
        className="cred-modal-shell"
        isOpen={isBookModalOpen} 
        onClose={() => setIsBookModalOpen(false)}
        title={editingBook ? `Edit Book: ${editingBook.name}` : 'Create New Book'}
        maxWidth="580px"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <form onSubmit={handleSubmitBook}>
          {bookError && <div className="error-message" style={{ marginBottom: '1rem' }}>{bookError}</div>}

          <div className="form-grid cb-book-form-grid">
            <div className="form-group col-span-2">
              <label className="cred-form-label">Book Name <span className="cred-required-dot" /></label>
              <input 
                type="text" 
                className="cred-input" 
                value={bookFormData.name} 
                onChange={(e) => setBookFormData({...bookFormData, name: e.target.value})}
                autoFocus
                required
              />
            </div>

            <div className={`form-group ${isMobileScreen ? 'col-span-2' : ''}`}>
              <label className="cred-form-label" style={{ whiteSpace: isMobileScreen ? 'normal' : 'nowrap' }}>Initial Opening Cash Balance (SAR)</label>
              <input 
                type="number" 
                step="0.01" 
                className="cred-input" 
                value={bookFormData.opening_balance} 
                onChange={(e) => setBookFormData({...bookFormData, opening_balance: e.target.value})}
              />
            </div>

            <div className={`form-group ${isMobileScreen ? 'col-span-2' : ''}`}>
              <label className="cred-form-label">Linked Year</label>
              <CashbookSelect
                value={bookFormData.linked_year || new Date().getFullYear()}
                onChange={(val) => setBookFormData({ ...bookFormData, linked_year: parseInt(val, 10) })}
                options={Array.from({ length: 9 }, (_, i) => {
                  const yr = new Date().getFullYear() - 3 + i
                  return {
                    id: yr,
                    label: `${yr}${yr === new Date().getFullYear() ? ' (Current Year)' : ''}`
                  }
                })}
                leadingIcon={<Calendar size={15} />}
                variant="form-field"
                ariaLabel="Linked Year"
                isDark={isDarkMode}
              />
            </div>

            {/* Linked Month(s) - Multiple Month Selection */}
            <div 
              className="form-group col-span-2 cb-modal-months-card"
              style={{
                background: isDarkMode ? '#0d0e10' : '#F6F8FD',
                border: isDarkMode ? '1px solid #232528' : '1px solid #E3E8F4',
                padding: isMobileScreen ? '10px 12px' : '14px 16px',
                borderRadius: '16px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label style={{ margin: 0, fontWeight: '700', fontSize: '0.85rem', color: isDarkMode ? '#f1f5f9' : '#1e293b' }}>
                  Linked Month(s) for <strong style={{ color: isDarkMode ? '#ffffff' : '#0f172a' }}>{bookFormData.linked_year || new Date().getFullYear()}</strong> <span style={{ fontSize: '0.75rem', fontWeight: '500', color: isDarkMode ? '#8b9096' : '#64748b' }}>(Select applicable months)</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const all12 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
                      setBookFormData(d => ({ ...d, linked_months: all12 }))
                    }}
                    style={{ fontSize: '0.75rem', color: isDarkMode ? '#ffffff' : '#0f172a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: '2px 4px' }}
                  >
                    Select All
                  </button>
                  <span style={{ color: isDarkMode ? '#33373e' : '#cbd5e1' }}>|</span>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][new Date().getMonth()]
                      setBookFormData(d => ({ ...d, linked_months: [cur] }))
                    }}
                    style={{ fontSize: '0.75rem', color: isDarkMode ? '#ffffff' : '#0f172a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: '2px 4px' }}
                  >
                    Current Month
                  </button>
                  <span style={{ color: isDarkMode ? '#33373e' : '#cbd5e1' }}>|</span>
                  <button
                    type="button"
                    onClick={() => setBookFormData(d => ({ ...d, linked_months: [] }))}
                    style={{ fontSize: '0.75rem', color: isDarkMode ? '#8b9096' : '#64748b', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: '2px 4px' }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* 12 Months Grid */}
              <div className="cb-months-grid">
                {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((name) => {
                  const isSelected = (bookFormData.linked_months || []).includes(name)
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`cb-month-pill-btn ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => {
                        const current = bookFormData.linked_months || []
                        const next = current.includes(name)
                          ? current.filter(m => m !== name)
                          : [...current, name]
                        setBookFormData({ ...bookFormData, linked_months: next })
                      }}
                      style={{
                        background: isSelected 
                          ? (isDarkMode ? '#ffffff' : '#0f172a') 
                          : (isDarkMode ? '#141517' : '#f8fafc'),
                        border: isSelected 
                          ? (isDarkMode ? '1.5px solid #ffffff' : '1.5px solid #0f172a') 
                          : (isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0'),
                        color: isSelected 
                          ? (isDarkMode ? '#0f172a' : '#ffffff') 
                          : (isDarkMode ? '#cbd5e1' : '#475569'),
                        borderRadius: '8px',
                        padding: '0.45rem 0.6rem',
                        fontWeight: '700',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {isSelected && <Check size={12} strokeWidth={3} />}
                      {name}
                    </button>
                  )
                })}
              </div>

              {/* Selection Summary Pill */}
              <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>
                {(bookFormData.linked_months || []).length === 12 ? (
                  <span style={{ color: isDarkMode ? '#ffffff' : '#0f172a', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Check size={14} color={isDarkMode ? '#ffffff' : '#0f172a'} />
                    <span>Linked to all 12 months ({bookFormData.linked_year || new Date().getFullYear()})</span>
                  </span>
                ) : (bookFormData.linked_months || []).length > 0 ? (
                  <span>
                    Linked to <strong style={{ color: isDarkMode ? '#ffffff' : '#0f172a' }}>{(bookFormData.linked_months || []).length} month{(bookFormData.linked_months || []).length > 1 ? 's' : ''}:</strong> {(bookFormData.linked_months || []).join(', ')} ({bookFormData.linked_year || new Date().getFullYear()})
                  </span>
                ) : (
                  <span style={{ color: isDarkMode ? '#60646c' : '#94a3b8' }}>
                    No specific months linked for {bookFormData.linked_year || new Date().getFullYear()} (General / Ongoing book)
                  </span>
                )}
              </div>
            </div>

            <div className="form-group col-span-2">
              <label className="cred-form-label">Description (Optional)</label>
              <textarea 
                className="cred-textarea" 
                rows="2"
                value={bookFormData.description} 
                onChange={(e) => setBookFormData({...bookFormData, description: e.target.value})}
              />
            </div>

            <div 
              className="col-span-2 cb-book-modal-actions" 
              style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center', 
                marginTop: isMobileScreen ? '0.75rem' : '1rem', 
                borderTop: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0', 
                paddingTop: '0.85rem',
                paddingBottom: isMobileScreen ? '1.25rem' : '0',
                position: isMobileScreen ? 'sticky' : 'static',
                bottom: 0,
                background: isMobileScreen ? (isDarkMode ? '#141517' : '#ffffff') : 'transparent',
                zIndex: 10
              }}
            >
              {editingBook ? (
                <button 
                  type="button" 
                  className="btn" 
                  style={{ 
                    color: '#ef4444', 
                    background: isDarkMode ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.05)', 
                    border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid #fecaca',
                    borderRadius: '10px',
                    padding: '0.45rem 0.9rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleDeleteBook(editingBook.id)}
                >
                  <Trash2 size={14} /> Delete Book
                </button>
              ) : <div />}

              <div style={{ display: 'flex', gap: '0.75rem', marginLeft: 'auto' }}>
                <button 
                  type="button" 
                  className="cred-modal-cancel-btn" 
                  onClick={() => setIsBookModalOpen(false)}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="cred-modal-submit-btn" 
                  disabled={submittingBook}
                >
                  {submittingBook ? 'Saving...' : (editingBook ? 'Update Book' : 'Create Book')}
                </button>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 3: BULK ENTRIES                                      */}
      {/* ========================================================= */}
      <Modal 
        className="cred-modal-shell"
        isOpen={isBulkModalOpen} 
        onClose={() => setIsBulkModalOpen(false)}
        title={`Add Bulk Entries to ${selectedBook?.name}`}
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <div style={{ padding: '0.5rem 0' }}>
          <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1rem' }}>
            Quickly add multiple cash transactions at once to this book.
          </p>
          {bulkEntries.map((item, idx) => (
            <div 
              key={idx} 
              className="cb-bulk-entry-row" 
              style={{ 
                display: 'flex', 
                flexWrap: isMobileScreen ? 'wrap' : 'nowrap',
                gap: '0.5rem', 
                marginBottom: isMobileScreen ? '0.75rem' : '0.65rem', 
                alignItems: 'center',
                background: isMobileScreen ? (isDarkMode ? '#191b1f' : '#f8fafc') : 'transparent',
                padding: isMobileScreen ? '8px 10px' : '0',
                borderRadius: isMobileScreen ? '12px' : '0',
                border: isMobileScreen ? (isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0') : 'none'
              }}
            >
              <select
                className="cred-select"
                value={item.entry_type}
                onChange={(e) => {
                  const copy = [...bulkEntries]
                  copy[idx].entry_type = e.target.value
                  setBulkEntries(copy)
                }}
                style={{ 
                  width: isMobileScreen ? 'auto' : '140px', 
                  flex: isMobileScreen ? '1 1 calc(50% - 24px)' : '0 0 140px' 
                }}
              >
                <option value="in">Cash In (+)</option>
                <option value="out">Cash Out (-)</option>
              </select>
              <input
                type="number"
                className="cred-input"
                placeholder="Amount"
                value={item.amount}
                onChange={(e) => {
                  const copy = [...bulkEntries]
                  copy[idx].amount = e.target.value
                  setBulkEntries(copy)
                }}
                style={{ 
                  width: isMobileScreen ? 'auto' : '120px', 
                  flex: isMobileScreen ? '1 1 calc(50% - 24px)' : '0 0 120px' 
                }}
              />
              <input
                type="text"
                className="cred-input"
                placeholder="Description / Remark"
                value={item.remark}
                onChange={(e) => {
                  const copy = [...bulkEntries]
                  copy[idx].remark = e.target.value
                  setBulkEntries(copy)
                }}
                style={{ 
                  flex: isMobileScreen ? '1 1 100%' : 1, 
                  minWidth: isMobileScreen ? '100%' : '140px',
                  width: isMobileScreen ? '100%' : 'auto' 
                }}
              />
              {bulkEntries.length > 1 && (
                <button
                  type="button"
                  onClick={() => setBulkEntries(bulkEntries.filter((_, i) => i !== idx))}
                  className="btn-icon"
                  style={{ width: '32px', height: '32px', flexShrink: 0, color: '#ef4444' }}
                  title="Remove row"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={() => setBulkEntries([...bulkEntries, { amount: '', entry_type: 'out', remark: '', category: 'General', payment_mode: 'Petty Cash' }])}
            style={{ background: 'transparent', border: 'none', color: isDarkMode ? '#ffffff' : '#0f172a', fontWeight: '700', fontSize: '0.8rem', cursor: 'pointer', padding: '0.4rem 0' }}
          >
            + Add Another Row
          </button>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
            <button type="button" className="cred-modal-cancel-btn" onClick={() => setIsBulkModalOpen(false)}>Cancel</button>
            <button
              type="button"
              className="cred-modal-submit-btn"
              onClick={async () => {
                try {
                  for (const b of bulkEntries) {
                    if (b.amount && parseFloat(b.amount) > 0) {
                      await api.post('cashbook-entries/', {
                        cashbook: selectedBook.id,
                        entry_type: b.entry_type,
                        amount: parseFloat(b.amount),
                        date: new Date().toISOString().split('T')[0],
                        remark: b.remark || (b.entry_type === 'in' ? 'Cash In' : 'Cash Out'),
                        category: b.category || 'General',
                        payment_mode: b.payment_mode || 'Cash'
                      })
                    }
                  }
                  setIsBulkModalOpen(false)
                  fetchLedger(selectedBook.id)
                  fetchBooks(selectedBook.id)
                } catch (e) {
                  showError('Bulk Save Failed', 'Failed to save bulk entries')
                }
              }}
            >
              Save All Entries
            </button>
          </div>
        </div>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 4: MEMBERS INFO                                      */}
      {/* ========================================================= */}
      <Modal 
        className="cred-modal-shell"
        isOpen={isMembersModalOpen} 
        onClose={() => setIsMembersModalOpen(false)}
        title={`Members with Access to ${selectedBook?.name}`}
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <div style={{ padding: '0.5rem 0' }}>
          <p style={{ fontSize: '0.85rem', color: isDarkMode ? '#8b9096' : '#64748b', marginBottom: '1rem' }}>
            Staff members who can view and record entries in this book:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.65rem', background: isDarkMode ? '#191b1f' : '#f8fafc', borderRadius: '8px', border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: isDarkMode ? '#ffffff' : '#0f172a', color: isDarkMode ? '#0f172a' : '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700' }}>
                A
              </div>
              <div>
                <div style={{ fontWeight: '700', fontSize: '0.85rem', color: isDarkMode ? '#ffffff' : '#0f172a' }}>Admin / Owner</div>
                <div style={{ fontSize: '0.75rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>Full Management Access</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.65rem', background: isDarkMode ? '#191b1f' : '#f8fafc', borderRadius: '8px', border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: isDarkMode ? '#232528' : '#334155', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700' }}>
                N
              </div>
              <div>
                <div style={{ fontWeight: '700', fontSize: '0.85rem', color: isDarkMode ? '#ffffff' : '#0f172a' }}>Nizam & Cash Operators</div>
                <div style={{ fontSize: '0.75rem', color: isDarkMode ? '#8b9096' : '#64748b' }}>Daily Cash Recording Access</div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button 
              type="button" 
              className="cred-modal-submit-btn" 
              onClick={() => setIsMembersModalOpen(false)}
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 5: MONTH QUICK ENTRY                                 */}
      {/* ========================================================= */}
      <Modal
        className="cred-modal-shell"
        isOpen={isMonthQuickEntryOpen}
        onClose={() => setIsMonthQuickEntryOpen(false)}
        title="Quick Entry — Monthly View"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <form onSubmit={handleSubmitMonthQuickEntry}>
          {/* Entry Type Toggle */}
          <div style={{
            display: 'flex',
            background: '#f1f5f9',
            borderRadius: '10px',
            padding: '3px',
            gap: '3px',
            marginBottom: '1.25rem'
          }}>
            <button
              type="button"
              onClick={() => setMonthQuickEntryData(d => ({ ...d, entryType: 'in' }))}
              style={{
                flex: 1,
                padding: '0.55rem 1rem',
                borderRadius: '8px',
                border: 'none',
                fontWeight: '700',
                fontSize: '0.875rem',
                cursor: 'pointer',
                background: monthQuickEntryData.entryType === 'in'
                  ? (isDarkMode ? '#ffffff' : '#0f172a')
                  : 'transparent',
                color: monthQuickEntryData.entryType === 'in' 
                  ? (isDarkMode ? '#0f172a' : '#ffffff') 
                  : (isDarkMode ? '#cbd5e1' : '#64748b'),
                boxShadow: monthQuickEntryData.entryType === 'in' ? '0 2px 8px rgba(15, 23, 42, 0.15)' : 'none',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <ArrowDownRight size={16} />
              Cash In
            </button>
            <button
              type="button"
              onClick={() => setMonthQuickEntryData(d => ({ ...d, entryType: 'out' }))}
              style={{
                flex: 1,
                padding: '0.55rem 1rem',
                borderRadius: '8px',
                border: 'none',
                fontWeight: '700',
                fontSize: '0.875rem',
                cursor: 'pointer',
                background: monthQuickEntryData.entryType === 'out'
                  ? (isDarkMode ? '#ffffff' : '#0f172a')
                  : 'transparent',
                color: monthQuickEntryData.entryType === 'out' 
                  ? (isDarkMode ? '#0f172a' : '#ffffff') 
                  : (isDarkMode ? '#cbd5e1' : '#64748b'),
                boxShadow: monthQuickEntryData.entryType === 'out' ? '0 2px 8px rgba(15, 23, 42, 0.15)' : 'none',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              <ArrowUpRight size={16} />
              Cash Out
            </button>
          </div>

          {monthQuickEntryError && (
            <div style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              padding: '0.65rem 0.9rem',
              color: '#dc2626',
              fontSize: '0.83rem',
              fontWeight: '600',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              <AlertCircle size={15} /> {monthQuickEntryError}
            </div>
          )}

          <div className="form-grid">
            {/* Amount */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Amount (SAR) *
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontWeight: '700',
                  fontSize: '0.9rem',
                  color: isDarkMode ? '#71767b' : '#94a3b8'
                }}>SAR</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="cred-input"
                  value={monthQuickEntryData.amount}
                  onChange={e => setMonthQuickEntryData(d => ({ ...d, amount: e.target.value }))}
                  style={{ paddingLeft: '3.25rem', fontSize: '1.1rem', fontWeight: '700', color: isDarkMode ? '#ffffff' : '#0f172a' }}
                  autoFocus
                  required
                />
              </div>
            </div>

            {/* Description */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Description / Remark
              </label>
              <input
                type="text"
                className="cred-input"
                value={monthQuickEntryData.remark}
                onChange={e => setMonthQuickEntryData(d => ({ ...d, remark: e.target.value }))}
              />
            </div>

            {/* Payment Mode */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Payment Mode
              </label>
              <select
                className="cred-select"
                value={monthQuickEntryData.payment_mode}
                onChange={e => setMonthQuickEntryData(d => ({ ...d, payment_mode: e.target.value }))}
              >
                {PAYMENT_MODES.filter(m => m !== 'All').map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            {/* Category */}
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <label className="cred-form-label" style={{ margin: 0 }}>
                  Category
                </label>
                {!isAddingMonthCategory && (
                  <button
                    type="button"
                    onClick={() => setIsAddingMonthCategory(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px'
                    }}
                  >
                    <Plus size={12} strokeWidth={2.5} /> Add Category
                  </button>
                )}
              </div>
              {!isAddingMonthCategory ? (
                <select
                  className="cred-select"
                  value={monthQuickEntryData.category}
                  onChange={e => {
                    if (e.target.value === '__add_new__') {
                      setIsAddingMonthCategory(true)
                    } else {
                      setMonthQuickEntryData(d => ({ ...d, category: e.target.value }))
                    }
                  }}
                  style={{ width: '100%' }}
                >
                  {allCategories.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                  <option value="__add_new__" style={{ color: isDarkMode ? '#ffffff' : '#0f172a', fontWeight: '700' }}>
                    + Add New Category...
                  </option>
                </select>
              ) : (
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="cred-input"
                    value={newMonthCategoryInput}
                    onChange={(e) => setNewMonthCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleSaveCategory(newMonthCategoryInput, 'month')
                      } else if (e.key === 'Escape') {
                        setIsAddingMonthCategory(false)
                        setNewMonthCategoryInput('')
                      }
                    }}
                    autoFocus
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveCategory(newMonthCategoryInput, 'month')}
                    disabled={!newMonthCategoryInput.trim()}
                    style={{
                      background: isDarkMode ? '#ffffff' : '#0f172a',
                      color: isDarkMode ? '#0f172a' : '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '0.45rem 0.8rem',
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      cursor: newMonthCategoryInput.trim() ? 'pointer' : 'not-allowed',
                      opacity: newMonthCategoryInput.trim() ? 1 : 0.6
                    }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingMonthCategory(false)
                      setNewMonthCategoryInput('')
                    }}
                    style={{
                      background: isDarkMode ? '#1e2024' : '#f1f5f9',
                      color: isDarkMode ? '#cbd5e1' : '#475569',
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '0.45rem 0.7rem',
                      fontSize: '0.78rem',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Month Multi-Select */}
            <div className="form-group col-span-2">
              <label style={{ fontWeight: '700', fontSize: '0.8rem', color: isDarkMode ? '#cbd5e1' : '#374151', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Select Month(s) — {monthYearView}</span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setMonthQuickEntryData(d => ({ ...d, selectedMonths: [1,2,3,4,5,6,7,8,9,10,11,12] }))}
                    style={{ fontSize: '0.7rem', color: isDarkMode ? '#ffffff' : '#0f172a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: 0 }}
                  >All</button>
                  <button
                    type="button"
                    onClick={() => setMonthQuickEntryData(d => ({ ...d, selectedMonths: [] }))}
                    style={{ fontSize: '0.7rem', color: isDarkMode ? '#8b9096' : '#64748b', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: 0 }}
                  >Clear</button>
                </div>
              </label>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '0.4rem'
              }}>
                {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((name, idx) => {
                  const mNum = idx + 1
                  const isSelected = monthQuickEntryData.selectedMonths.includes(mNum)
                  return (
                    <button
                      key={mNum}
                      type="button"
                      onClick={() => {
                        setMonthQuickEntryData(d => ({
                          ...d,
                          selectedMonths: isSelected
                            ? d.selectedMonths.filter(m => m !== mNum)
                            : [...d.selectedMonths, mNum].sort((a,b) => a-b)
                        }))
                      }}
                      style={{
                        padding: '0.4rem 0.3rem',
                        borderRadius: '7px',
                        border: isSelected
                          ? (isDarkMode ? '2px solid #ffffff' : '2px solid #0f172a')
                          : (isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0'),
                        background: isSelected
                          ? (isDarkMode ? '#ffffff' : '#0f172a')
                          : (isDarkMode ? '#141517' : '#f8fafc'),
                        color: isSelected
                          ? (isDarkMode ? '#0f172a' : '#ffffff')
                          : (isDarkMode ? '#cbd5e1' : '#64748b'),
                        fontWeight: '700',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        position: 'relative'
                      }}
                    >
                      {name}
                      {isSelected && (
                        <span style={{
                          position: 'absolute',
                          top: '-5px',
                          right: '-5px',
                          width: '14px',
                          height: '14px',
                          borderRadius: '50%',
                          background: isDarkMode ? '#0f172a' : '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: isDarkMode ? '1px solid #ffffff' : '1px solid #0f172a'
                        }}>
                          <Check size={8} color={isDarkMode ? '#ffffff' : '#0f172a'} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              {monthQuickEntryData.selectedMonths.length > 0 && (
                <div style={{
                  marginTop: '0.6rem',
                  fontSize: '0.78rem',
                  color: isDarkMode ? '#8b9096' : '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}>
                  <Calendar size={13} color={isDarkMode ? '#cbd5e1' : '#94a3b8'} />
                  {monthQuickEntryData.selectedMonths.length === 1
                    ? 'Entry will be posted to 1 month'
                    : `${monthQuickEntryData.selectedMonths.length} entries will be created — one per selected month`}
                </div>
              )}
            </div>

            {/* Cashbook Selector */}
            <div className="form-group col-span-2">
              <label style={{ fontWeight: '700', fontSize: '0.8rem', color: isDarkMode ? '#cbd5e1' : '#374151', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <BookOpen size={14} color={isDarkMode ? '#ffffff' : '#0f172a'} />
                Post To Cashbook *
              </label>
              {books.length === 0 ? (
                <div style={{
                  background: isDarkMode ? '#1e2024' : '#f8fafc',
                  border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.8rem',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <AlertCircle size={14} color={isDarkMode ? '#cbd5e1' : '#64748b'} />
                  No cashbooks found.{' '}
                  <button
                    type="button"
                    onClick={() => { setIsMonthQuickEntryOpen(false); handleOpenBookModal() }}
                    style={{ color: isDarkMode ? '#ffffff' : '#0f172a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700', padding: 0, fontSize: '0.8rem' }}
                  >
                    Create one first →
                  </button>
                </div>
              ) : (
                <select
                  className="cred-select"
                  value={monthQuickEntryData.cashbookId ?? ''}
                  onChange={e => setMonthQuickEntryData(d => ({ ...d, cashbookId: parseInt(e.target.value, 10) || e.target.value }))}
                  required
                >
                  <option value="">— Select a cashbook —</option>
                  {books.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              )}
              {monthQuickEntryData.cashbookId && (
                <div style={{ fontSize: '0.72rem', color: isDarkMode ? '#8b9096' : '#64748b', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Check size={11} color={isDarkMode ? '#ffffff' : '#0f172a'} />
                  Entries will be recorded in "{books.find(b => String(b.id) === String(monthQuickEntryData.cashbookId))?.name || '—'}"
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="col-span-2" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0' }}>
              <button type="button" className="cred-modal-cancel-btn" onClick={() => setIsMonthQuickEntryOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="cred-modal-submit-btn"
                disabled={monthQuickEntrySubmitting || monthQuickEntryData.selectedMonths.length === 0}
              >
                {monthQuickEntrySubmitting ? (
                  <><RefreshCw size={15} style={{ animation: 'spin 1s linear infinite' }} /> Saving...</>
                ) : (
                  <><Plus size={15} strokeWidth={2.4} /> Add {monthQuickEntryData.selectedMonths.length || ''} Entr{monthQuickEntryData.selectedMonths.length === 1 ? 'y' : 'ies'}</>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 6: INSTITUTIONAL BANK ACCOUNT (ADD / EDIT)            */}
      {/* ========================================================= */}
      <Modal
        className="cred-modal-shell"
        isOpen={isBankModalOpen}
        onClose={() => setIsBankModalOpen(false)}
        title={editingBank ? `Edit Bank Account: ${editingBank.bank_name}` : 'Add Institutional Bank Account'}
        maxWidth="640px"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <form onSubmit={handleSubmitBank}>
          {bankFormError && (
            <div className="error-message" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={16} />
              <span>{bankFormError}</span>
            </div>
          )}

          <div className="form-grid">
            {/* Bank Name with Popular Banks shortcuts */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Bank Name *
              </label>
              <BankNameCombobox
                value={bankFormData.bank_name || ''}
                onChange={(v) => setBankFormData({ ...bankFormData, bank_name: v })}
                options={POPULAR_BANKS}
                isDarkMode={isDarkMode}
                required
              />
            </div>

            {/* Account Number */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Account Number *
              </label>
              <input
                type="text"
                className="cred-input"
                value={bankFormData.account_number}
                onChange={(e) => setBankFormData({ ...bankFormData, account_number: e.target.value })}
                required
                style={{ width: '100%', fontFamily: 'monospace' }}
              />
            </div>

            {/* Account Holder Name */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Account Holder Name
              </label>
              <input
                type="text"
                className="cred-input"
                value={bankFormData.account_holder_name}
                onChange={(e) => setBankFormData({ ...bankFormData, account_holder_name: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            {/* IBAN */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                IBAN
              </label>
              <input
                type="text"
                className="cred-input"
                value={bankFormData.iban}
                onChange={(e) => setBankFormData({ ...bankFormData, iban: e.target.value })}
                style={{ width: '100%', fontFamily: 'monospace' }}
              />
            </div>

            {/* Branch Name */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Branch Name
              </label>
              <input
                type="text"
                className="cred-input"
                value={bankFormData.branch_name}
                onChange={(e) => setBankFormData({ ...bankFormData, branch_name: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            {/* Opening / Live Balance */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                {editingBank ? 'Current Balance (SAR)' : 'Opening Balance (SAR)'}
              </label>
              <input
                type="number"
                step="0.01"
                className="cred-input"
                disabled={Boolean(editingBank)}
                value={bankFormData.balance}
                onChange={(e) => setBankFormData({ ...bankFormData, balance: e.target.value })}
                style={{
                  width: '100%',
                  fontWeight: '700',
                  ...(editingBank ? { opacity: 0.7, cursor: 'not-allowed', backgroundColor: 'var(--fill-ghost-hover, #F8F9FA)' } : {})
                }}
              />
            </div>

            {/* Status */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Account Status
              </label>
              <select
                className="cred-select"
                value={bankFormData.status}
                onChange={(e) => setBankFormData({ ...bankFormData, status: e.target.value })}
                style={{ width: '100%' }}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            {/* Notes */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Notes / Remittance Details
              </label>
              <textarea
                className="cred-textarea"
                rows={2}
                value={bankFormData.notes}
                onChange={(e) => setBankFormData({ ...bankFormData, notes: e.target.value })}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            {/* Actions */}
            <div className="col-span-2" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="cred-modal-cancel-btn" onClick={() => setIsBankModalOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="cred-modal-submit-btn"
                disabled={submittingBank}
              >
                {submittingBank ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}
                <span>{editingBank ? 'Save Bank Changes' : 'Create Bank Account'}</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 7: PETTY CASH ACCOUNT (ADD / EDIT)                   */}
      {/* ========================================================= */}
      <Modal
        className="cred-modal-shell"
        isOpen={isPettyCashAccountModalOpen}
        onClose={() => setIsPettyCashAccountModalOpen(false)}
        title={editingPettyCashAccount ? `Edit Petty Cash Account: ${editingPettyCashAccount.name}` : 'Add Petty Cash Account'}
        maxWidth="540px"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <form onSubmit={handleSubmitPettyCashAccount}>
          {pettyCashAccountFormError && (
            <div className="error-message" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={16} />
              <span>{pettyCashAccountFormError}</span>
            </div>
          )}

          <div className="form-grid">
            {/* Account Name */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Account Name *
              </label>
              <input
                type="text"
                className="cred-input"
                value={pettyCashAccountFormData.name}
                onChange={(e) => setPettyCashAccountFormData({ ...pettyCashAccountFormData, name: e.target.value })}
                required
                style={{ width: '100%' }}
                autoFocus
              />
            </div>

            {/* Custodian / Holder Name */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Custodian / Responsible Person
              </label>
              <input
                type="text"
                className="cred-input"
                value={pettyCashAccountFormData.holder_name}
                onChange={(e) => setPettyCashAccountFormData({ ...pettyCashAccountFormData, holder_name: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            {/* Link to User (System User) */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Link to User (System Login)</span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted, #8C8C8C)', fontWeight: '500' }}>
                  Auto-selects and filters when this user logs in
                </span>
              </label>
              <select
                className="cred-select"
                value={pettyCashAccountFormData.linked_user || ''}
                onChange={(e) => {
                  const val = e.target.value
                  const foundUser = staffUsers.find(u => String(u.id) === String(val))
                  setPettyCashAccountFormData(prev => ({
                    ...prev,
                    linked_user: val,
                    holder_name: prev.holder_name || (foundUser ? (foundUser.full_name || foundUser.username) : '')
                  }))
                }}
                style={{ width: '100%' }}
              >
                <option value="">-- No Linked User (Unrestricted) --</option>
                {staffUsers.map(u => (
                  <option key={u.id} value={String(u.id)}>
                    {u.full_name || u.username} ({u.username})
                  </option>
                ))}
              </select>
            </div>

            {/* Opening / Live Balance */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                {editingPettyCashAccount ? 'Current Balance (SAR)' : 'Opening Balance (SAR)'}
              </label>
              <input
                type="number"
                step="0.01"
                className="cred-input"
                disabled={Boolean(editingPettyCashAccount)}
                value={pettyCashAccountFormData.balance}
                onChange={(e) => setPettyCashAccountFormData({ ...pettyCashAccountFormData, balance: e.target.value })}
                style={{
                  width: '100%',
                  fontWeight: '700',
                  ...(editingPettyCashAccount ? { opacity: 0.7, cursor: 'not-allowed', backgroundColor: 'var(--fill-ghost-hover, #F8F9FA)' } : {})
                }}
              />
            </div>

            {/* Status */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Account Status
              </label>
              <select
                className="cred-select"
                value={pettyCashAccountFormData.status}
                onChange={(e) => setPettyCashAccountFormData({ ...pettyCashAccountFormData, status: e.target.value })}
                style={{ width: '100%' }}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            {/* Notes */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Notes / Allocation Scope
              </label>
              <textarea
                className="cred-textarea"
                rows={2}
                value={pettyCashAccountFormData.notes}
                onChange={(e) => setPettyCashAccountFormData({ ...pettyCashAccountFormData, notes: e.target.value })}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            {/* Actions */}
            <div className="col-span-2" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="cred-modal-cancel-btn" onClick={() => setIsPettyCashAccountModalOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="cred-modal-submit-btn"
                disabled={submittingPettyCashAccount}
              >
                {submittingPettyCashAccount ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}
                <span>{editingPettyCashAccount ? 'Save Account Changes' : 'Create Petty Cash Account'}</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ========================================================= */}
      {/* MODAL 8: TRANSFER FUNDS (PETTY CASH <-> BANK ACCOUNT)      */}
      {/* ========================================================= */}
      <Modal
        className="cred-modal-shell"
        isOpen={isTransferModalOpen}
        onClose={() => { setIsTransferModalOpen(false); setEditingTransfer(null); }}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: isDarkMode ? '#1e2025' : '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#a1a7b2' : '#475569'
            }}>
              <ArrowLeftRight size={18} strokeWidth={2.4} />
            </div>
            <span>{editingTransfer ? 'Edit Transfer' : 'Transfer Funds'}</span>
          </div>
        }
        maxWidth="560px"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <form onSubmit={handleSubmitTransfer}>
          {transferFormError && (
            <div className="error-message" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', background: isDarkMode ? '#450a0a' : '#fef2f2', border: '1px solid #f87171', borderRadius: '8px', color: '#ef4444' }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>{transferFormError}</span>
            </div>
          )}

          <div className="form-grid cb-transfer-form-grid">
            {/* Account Selection: Modern Interactive Banking Transfer Cards (Option 3) */}
            {(() => {
              const transferFromOptions = []
              const availablePcasFrom = pettyCashAccounts.filter(pca => `pca_${pca.id}` !== transferFormData.to_account)
              if (availablePcasFrom.length > 0) {
                transferFromOptions.push({ id: 'pca_header', label: 'Petty Cash Accounts', isHeader: true })
                availablePcasFrom.forEach(pca => {
                  transferFromOptions.push({
                    id: `pca_${pca.id}`,
                    label: pca.name
                  })
                })
              }
              const availableBanksFrom = banks.filter(b => `bank_${b.id}` !== transferFormData.to_account)
              if (availableBanksFrom.length > 0) {
                transferFromOptions.push({ id: 'bank_header', label: 'Bank Accounts', isHeader: true })
                availableBanksFrom.forEach(b => {
                  transferFromOptions.push({
                    id: `bank_${b.id}`,
                    label: b.bank_name
                  })
                })
              }

              const transferToOptions = []
              const availableBanksTo = banks.filter(b => `bank_${b.id}` !== transferFormData.from_account)
              if (availableBanksTo.length > 0) {
                transferToOptions.push({ id: 'bank_header', label: 'Bank Accounts', isHeader: true })
                availableBanksTo.forEach(b => {
                  transferToOptions.push({
                    id: `bank_${b.id}`,
                    label: b.bank_name
                  })
                })
              }
              const availablePcasTo = pettyCashAccounts.filter(pca => `pca_${pca.id}` !== transferFormData.from_account)
              if (availablePcasTo.length > 0) {
                transferToOptions.push({ id: 'pca_header', label: 'Petty Cash Accounts', isHeader: true })
                availablePcasTo.forEach(pca => {
                  transferToOptions.push({
                    id: `pca_${pca.id}`,
                    label: pca.name
                  })
                })
              }

              const handleFromChange = (val) => {
                let nextTo = transferFormData.to_account
                if (nextTo === val) {
                  const nextBank = banks.find(b => `bank_${b.id}` !== val)
                  const nextPca = pettyCashAccounts.find(a => `pca_${a.id}` !== val)
                  nextTo = nextBank ? `bank_${nextBank.id}` : (nextPca ? `pca_${nextPca.id}` : '')
                }
                setTransferFormData(prev => ({ ...prev, from_account: val, to_account: nextTo }))
              }

              const handleToChange = (val) => {
                let nextFrom = transferFormData.from_account
                if (nextFrom === val) {
                  const nextPca = pettyCashAccounts.find(a => `pca_${a.id}` !== val)
                  const nextBank = banks.find(b => `bank_${b.id}` !== val)
                  nextFrom = nextPca ? `pca_${nextPca.id}` : (nextBank ? `bank_${nextBank.id}` : '')
                }
                setTransferFormData(prev => ({ ...prev, to_account: val, from_account: nextFrom }))
              }

              const handleSwapAccounts = () => {
                setTransferFormData(prev => ({
                  ...prev,
                  from_account: prev.to_account,
                  to_account: prev.from_account
                }))
              }

              // Compute selected source details & balance
              let fromBalance = 0
              let fromIsBank = false
              if (transferFormData.from_account?.startsWith('pca_')) {
                const pId = transferFormData.from_account.replace('pca_', '')
                const pca = pettyCashAccounts.find(p => String(p.id) === pId)
                if (pca) {
                  fromBalance = parseFloat(pca.balance || 0)
                  fromIsBank = false
                }
              } else if (transferFormData.from_account?.startsWith('bank_')) {
                const bId = transferFormData.from_account.replace('bank_', '')
                const b = banks.find(x => String(x.id) === bId)
                if (b) {
                  fromBalance = parseFloat(b.balance || 0)
                  fromIsBank = true
                }
              }

              // Compute selected destination details & balance
              let toBalance = 0
              let toIsBank = false
              if (transferFormData.to_account?.startsWith('pca_')) {
                const pId = transferFormData.to_account.replace('pca_', '')
                const pca = pettyCashAccounts.find(p => String(p.id) === pId)
                if (pca) {
                  toBalance = parseFloat(pca.balance || 0)
                  toIsBank = false
                }
              } else if (transferFormData.to_account?.startsWith('bank_')) {
                const bId = transferFormData.to_account.replace('bank_', '')
                const b = banks.find(x => String(x.id) === bId)
                if (b) {
                  toBalance = parseFloat(b.balance || 0)
                  toIsBank = true
                }
              }

              const transferAmt = parseFloat(transferFormData.amount) || 0
              const isInsufficient = transferAmt > 0 && fromBalance < transferAmt

              return (
                <div className="col-span-2" style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                  marginBottom: '0.25rem'
                }}>
                  {/* Card 1: Source (From) Account */}
                  <div style={{
                    background: isDarkMode ? '#131518' : '#f8fafc',
                    border: isDarkMode ? (isInsufficient ? '1px solid #7f1d1d' : '1px solid #282a2e') : (isInsufficient ? '1px solid #fca5a5' : '1px solid #e2e8f0'),
                    borderRadius: '12px',
                    padding: '0.75rem 0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    boxSizing: 'border-box',
                    transition: 'border-color 0.15s ease'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                      <label style={{
                        fontWeight: '700',
                        fontSize: '0.72rem',
                        color: isDarkMode ? '#a1a7b2' : '#64748b',
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em'
                      }}>
                        {fromIsBank ? <Landmark size={13} strokeWidth={2.4} /> : <Wallet size={13} strokeWidth={2.4} />}
                        <span>From Account *</span>
                      </label>

                      {/* Prominent Balance Badge */}
                      <span style={{
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: isDarkMode ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
                        color: isDarkMode ? '#a1a7b2' : '#475569',
                        border: isDarkMode ? '1px solid #2e3138' : '1px solid #e2e8f0',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        <span style={{ opacity: 0.8, fontWeight: '500' }}>Available:</span>
                        <strong style={{ fontWeight: '800' }}>
                          {fromBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SAR
                        </strong>
                      </span>
                    </div>

                    <CashbookSelect
                      value={transferFormData.from_account}
                      onChange={handleFromChange}
                      options={transferFromOptions}
                      variant="modal-field"
                      ariaLabel="Select source account"
                      isDark={isDarkMode}
                    />

                    {/* Dynamic projected balance preview if amount entered */}
                    {transferAmt > 0 && (
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.72rem',
                        color: isInsufficient ? '#ef4444' : (isDarkMode ? '#94a3b8' : '#64748b'),
                        paddingTop: '2px'
                      }}>
                        <span>Projected Balance After:</span>
                        <span style={{ fontWeight: '700', color: isInsufficient ? '#ef4444' : (isDarkMode ? '#cbd5e1' : '#334155') }}>
                          {isInsufficient ? '⚠️ Insufficient funds' : `${Math.max(0, fromBalance - transferAmt).toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR`}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Circular Quick-Swap Button */}
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '-0.35rem 0', zIndex: 2 }}>
                    <button
                      type="button"
                      onClick={handleSwapAccounts}
                      title="Swap source and destination accounts"
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: isDarkMode ? '#22252a' : '#ffffff',
                        border: isDarkMode ? '1.5px solid #363a42' : '1.5px solid #cbd5e1',
                        boxShadow: isDarkMode ? '0 3px 10px rgba(0, 0, 0, 0.4)' : '0 2px 8px rgba(0, 0, 0, 0.1)',
                        color: isDarkMode ? '#cbd5e1' : '#475569',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        transition: 'all 0.18s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'rotate(180deg) scale(1.08)'
                        e.currentTarget.style.color = isDarkMode ? '#ffffff' : '#111111'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'rotate(0deg) scale(1)'
                        e.currentTarget.style.color = isDarkMode ? '#cbd5e1' : '#475569'
                      }}
                    >
                      <ArrowUpDown size={14} strokeWidth={2.4} />
                    </button>
                  </div>

                  {/* Card 2: Destination (To) Account */}
                  <div style={{
                    background: isDarkMode ? '#131518' : '#f8fafc',
                    border: isDarkMode ? '1px solid #282a2e' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '0.75rem 0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    boxSizing: 'border-box',
                    transition: 'border-color 0.15s ease'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                      <label style={{
                        fontWeight: '700',
                        fontSize: '0.72rem',
                        color: isDarkMode ? '#a1a7b2' : '#64748b',
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em'
                      }}>
                        {toIsBank ? <Landmark size={13} strokeWidth={2.4} /> : <Wallet size={13} strokeWidth={2.4} />}
                        <span>To Account *</span>
                      </label>

                      {/* Prominent Balance Badge */}
                      <span style={{
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: isDarkMode ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
                        color: isDarkMode ? '#a1a7b2' : '#475569',
                        border: isDarkMode ? '1px solid #2e3138' : '1px solid #e2e8f0',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        <span style={{ opacity: 0.8, fontWeight: '500' }}>Balance:</span>
                        <strong style={{ fontWeight: '800' }}>
                          {toBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SAR
                        </strong>
                      </span>
                    </div>

                    <CashbookSelect
                      value={transferFormData.to_account}
                      onChange={handleToChange}
                      options={transferToOptions}
                      variant="modal-field"
                      ariaLabel="Select destination account"
                      isDark={isDarkMode}
                    />

                    {/* Dynamic projected balance preview if amount entered */}
                    {transferAmt > 0 && (
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.72rem',
                        color: isDarkMode ? '#94a3b8' : '#64748b',
                        paddingTop: '2px'
                      }}>
                        <span>Projected Balance After:</span>
                        <span style={{ fontWeight: '700', color: isDarkMode ? '#cbd5e1' : '#334155' }}>
                          {(toBalance + transferAmt).toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}
            {/* Transfer Amount */}
            <div className="form-group">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Transfer Amount (SAR) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="cred-input"
                value={transferFormData.amount}
                onChange={(e) => setTransferFormData({ ...transferFormData, amount: e.target.value })}
                required
                style={{ width: '100%', fontWeight: '800', fontSize: '1rem' }}
                autoFocus
              />
            </div>

            {/* Transfer Date */}
            <div className="form-group" style={{ minWidth: 0 }}>
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Date *
              </label>
              <input
                type="date"
                className="cred-input"
                value={transferFormData.date}
                onChange={(e) => setTransferFormData({ ...transferFormData, date: e.target.value })}
                required
                style={{ width: '100%', minWidth: 0, boxSizing: 'border-box' }}
              />
            </div>

            {/* Reference / Cheque / Transaction Number */}
            <div className="form-group col-span-2" style={{ minWidth: 0 }}>
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Reference / Receipt #
              </label>
              <input
                type="text"
                className="cred-input"
                value={transferFormData.reference_number}
                onChange={(e) => setTransferFormData({ ...transferFormData, reference_number: e.target.value })}
                style={{ width: '100%', minWidth: 0, boxSizing: 'border-box' }}
              />
            </div>

            {/* Notes / Description */}
            <div className="form-group col-span-2">
              <label className="cred-form-label" style={{ marginBottom: '0.35rem', display: 'block' }}>
                Notes / Narration
              </label>
              <input
                type="text"
                className="cred-input"
                value={transferFormData.notes}
                onChange={(e) => setTransferFormData({ ...transferFormData, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            {/* Modal Actions */}
            <div className="col-span-2" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0' }}>
              <button type="button" className="cred-modal-cancel-btn" onClick={() => { setIsTransferModalOpen(false); setEditingTransfer(null); }}>
                Cancel
              </button>
              <button
                type="submit"
                className="cred-modal-submit-btn"
                disabled={submittingTransfer}
              >
                {submittingTransfer ? <RefreshCw size={15} className="animate-spin" /> : <ArrowLeftRight size={15} />}
                <span>{submittingTransfer ? 'Processing Transfer...' : (editingTransfer ? 'Update Transfer' : 'Complete Transfer')}</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Category Management Modal */}
      <Modal
        className="cred-modal-shell"
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        title="Manage Transaction Categories"
        style={{
          borderRadius: '24px',
          background: 'var(--card-bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)'
        }}
      >
        <div style={{ padding: '0.5rem 0' }}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label className="cred-form-label" style={{ display: 'block', marginBottom: '0.5rem' }}>
              Add New Category
            </label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="cred-input"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (newCategoryInput.trim()) {
                      handleSaveCategory(newCategoryInput.trim())
                    }
                  }
                }}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="cred-modal-submit-btn"
                onClick={() => {
                  if (newCategoryInput.trim()) {
                    handleSaveCategory(newCategoryInput.trim())
                  }
                }}
              >
                <Plus size={16} /> Add
              </button>
            </div>
          </div>

          <div style={{ borderTop: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0', paddingTop: '1rem' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: '700', color: isDarkMode ? '#cbd5e1' : '#334155', marginBottom: '0.65rem' }}>
              Available Categories ({allCategories.length})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', maxHeight: '250px', overflowY: 'auto', padding: '2px' }}>
              {allCategories.map(cat => {
                const isCustom = customCategories.includes(cat)
                return (
                  <span
                    key={cat}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.35rem 0.75rem',
                      borderRadius: '999px',
                      background: isDarkMode ? '#1e2024' : '#f1f5f9',
                      color: isDarkMode ? '#ffffff' : '#1e293b',
                      fontSize: '0.8rem',
                      fontWeight: '600',
                      border: isDarkMode ? '1px solid #2a2d33' : '1px solid #e2e8f0'
                    }}
                  >
                    <span>{cat}</span>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = customCategories.filter(c => c !== cat)
                          setCustomCategories(updated)
                          try {
                            localStorage.setItem('cashbook_custom_categories', JSON.stringify(updated))
                          } catch (e) {}
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          padding: 0,
                          fontSize: '1rem',
                          lineHeight: 1,
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title="Delete custom category"
                      >
                        ×
                      </button>
                    )}
                  </span>
                )
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem', paddingTop: '0.75rem', borderTop: isDarkMode ? '1px solid #232528' : '1px solid #e2e8f0' }}>
            <button
              type="button"
              className="cred-modal-submit-btn"
              onClick={() => setIsCategoryModalOpen(false)}
            >
              Done
            </button>
          </div>
        </div>
      </Modal>

      <style>{`
        .cashbook-table-row:hover {
          background: #f8fafc !important;
        }
        .cashbook-table-row .row-hover-actions {
          opacity: 0;
          transition: opacity 0.15s ease;
        }
        .cashbook-table-row:hover .row-hover-actions {
          opacity: 1;
        }
      `}</style>
    </div>
  )
}

export default Cashbook
