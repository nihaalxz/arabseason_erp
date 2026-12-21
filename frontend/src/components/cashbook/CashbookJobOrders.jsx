import React, { useState, useEffect, useMemo, useRef, useCallback, Children } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { 
  Plus, Search, X, RefreshCw, AlertCircle, Trash2, 
  Briefcase, User, Calendar, CreditCard, Receipt 
} from '../icons'
import { 
  Pencil, CheckCircle2, Folder, ArrowDownRight, Clock, UserPlus, ArrowLeft,
  UploadCloud, Paperclip, FileText, Eye, RotateCcw, History
} from 'lucide-react'
import api from '../../api'
import Modal from '../common/Modal'
import JobOrderModal from '../jobs/JobOrderModal'
import JobOrderDetailModal from '../jobs/JobOrderDetailModal'
import JobOrderEditHistoryModal from '../jobs/JobOrderEditHistoryModal'
import InlineJobStatusSelect, { applyInlineJobOrderStatus } from '../jobs/InlineJobStatusSelect'
import { isUserAdmin } from '../../constants/permissions'
import CashbookSelect from '../common/CashbookSelect'
import PlainFilterDropdown from '../common/PlainFilterDropdown'
import CredAnimatedTabs from './cred/CredAnimatedTabs'
import GooeyMenu from './cred/GooeyMenu'
import CredStatus from './cred/CredStatus'
import CredRowIconButton from './cred/CredRowIconButton'
import CredPagination from './cred/CredPagination'
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, formatJobRef, formatCompactKpi, getAmountFontSize } from './cred/usePagination'
import { showConfirm, showError, showSuccess, showWarning } from '../../utils/swal';
import {
  requiresCancellationApproval,
  isCancellationPending,
  canRespondToCancellation,
  getCancelConfirmConfig
} from '../../utils/jobCancellation'
import ExportTablePdfBtn from './common/ExportTablePdfBtn'
import VoucherPrintBtn from './common/VoucherPrintBtn'
import { exportTableToPdf, printPaymentVoucher, formatCurrency } from '../../utils/cashbookPdfGenerator'

const MONTH_CODES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const getCurrentMonthCode = () => MONTH_CODES[new Date().getMonth()]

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
          touchAction: 'pan-x pan-y',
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
    </div>
  )
}

export default function CashbookJobOrders({ 
  isDarkMode = false, 
  isMobileScreen = false,
  currentUser: currentUserProp = null,
  customers: initialCustomers = [],
  vendors: initialVendors = [],
  banks: initialBanks = [],
  pettyCashAccounts: initialPettyCashAccounts = [],
  books: initialBooks = [],
  initialJobOrders = [],
  onRefreshJobOrders = null,
  onReceivePayment = null,
  onBack,
  onNavigate
}) {
  const navigate = useNavigate()
  const currentUser = currentUserProp || (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}')
    } catch (e) {
      return {}
    }
  })()

  const [internalIsMobile, setInternalIsMobile] = useState(() => {
    if (typeof window !== 'undefined') return window.innerWidth <= 768
    return isMobileScreen
  })

  useEffect(() => {
    const handleResize = () => {
      setInternalIsMobile(window.innerWidth <= 768)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const effectiveIsMobile = isMobileScreen || internalIsMobile

  const [jobOrders, setJobOrders] = useState(() => Array.isArray(initialJobOrders) ? initialJobOrders : [])
  const jobOrdersCountRef = useRef(Array.isArray(initialJobOrders) ? initialJobOrders.length : 0)
  const initialJobOrdersRef = useRef(initialJobOrders)
  const isFetchingJobOrdersRef = useRef(false)
  const jobOrdersFetchedRef = useRef(false)

  const [loading, setLoading] = useState(() => (!initialJobOrders || initialJobOrders.length === 0))
  const [customers, setCustomers] = useState(initialCustomers || [])
  const [vendors, setVendors] = useState(initialVendors || [])
  const [banks, setBanks] = useState(initialBanks || [])
  const [pettyCashAccounts, setPettyCashAccounts] = useState(initialPettyCashAccounts || [])
  const [cashbooks, setCashbooks] = useState(initialBooks || [])
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [filterPayment, setFilterPayment] = useState('')
  const [filterClient, setFilterClient] = useState('all')
  const [filterCreatedBy, setFilterCreatedBy] = useState('all')
  const [filterSalesperson, setFilterSalesperson] = useState('all')
  const [filterZeroTotal, setFilterZeroTotal] = useState(false)
  const [sortValue, setSortValue] = useState('created_at:desc')
  const [staffOptions, setStaffOptions] = useState([])
  const [salespersons, setSalespersons] = useState([])
  const [historyJob, setHistoryJob] = useState(null)

  useEffect(() => {
    Promise.all([
      api.get('job-orders/staff-options/').catch(() => ({ data: [] })),
      api.get('salespersons/', { params: { nopage: 'true' } }).catch(() => ({ data: [] }))
    ]).then(([stRes, spRes]) => {
      setStaffOptions(Array.isArray(stRes.data) ? stRes.data : [])
      const spData = spRes.data?.results || spRes.data || []
      setSalespersons(Array.isArray(spData) ? spData : [])
    })
  }, [])

  // Sync initialJobOrders if passed or updated from parent without creating loop
  useEffect(() => {
    if (initialJobOrders && initialJobOrders.length > 0 && initialJobOrders !== initialJobOrdersRef.current) {
      initialJobOrdersRef.current = initialJobOrders
      jobOrdersCountRef.current = initialJobOrders.length
      setJobOrders(initialJobOrders)
      setLoading(false)
    }
  }, [initialJobOrders])

  const isAdmin = isUserAdmin(currentUser)
  const [updatingStatusId, setUpdatingStatusId] = useState(null)

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingJob, setEditingJob] = useState(null)
  const [selectedJobForDetail, setSelectedJobForDetail] = useState(null)
  const [previewAttachment, setPreviewAttachment] = useState(null)

  const handleOpenAttachmentPreview = (dataUrl, fileName, mimeType) => {
    if (!dataUrl) return
    try {
      const arr = dataUrl.split(',')
      if (arr.length > 1) {
        const bstr = atob(arr[1])
        let n = bstr.length
        const u8arr = new Uint8Array(n)
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n)
        }
        const type = mimeType || (fileName?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
        const blob = new Blob([u8arr], { type })
        const blobUrl = URL.createObjectURL(blob)
        setPreviewAttachment({
          blobUrl,
          dataUrl,
          name: fileName || 'Attachment',
          type
        })
        return
      }
    } catch (err) {
      console.error('Preview error:', err)
    }
    setPreviewAttachment({
      blobUrl: dataUrl,
      dataUrl,
      name: fileName || 'Attachment',
      type: mimeType || 'image/jpeg'
    })
  }
  const [modalSubmitting, setModalSubmitting] = useState(false)
  const [modalError, setModalError] = useState('')
  const [formData, setFormData] = useState({
    order_id: '',
    title: '',
    customer: '',
    vendor: '',
    status: 'Pending',
    total_amount: '',
    advance_amount: '',
    account_type: 'pca', // 'bank' or 'pca'
    selected_account_id: '',
    cashbook: '',
    project_name: '',
    created_by_staff: '',
    assigned_to: '',
    description: '',
    attachment: '',
    attachment_name: '',
    attachment_type: ''
  })

  // Assignable Admins State
  const [assignableAdmins, setAssignableAdmins] = useState([])
  useEffect(() => {
    api.get('job-orders/assignable-admins/')
      .then(res => setAssignableAdmins(res.data || []))
      .catch(err => console.error('Failed to load assignable admins:', err))
  }, [])

  // Quick Customer Creation Modal State
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [customerForm, setCustomerForm] = useState({ name: '', company_name: '', phone: '', email: '' })
  const [submittingCustomer, setSubmittingCustomer] = useState(false)

  const handleCreateCustomer = async (e) => {
    e.preventDefault()
    if (!customerForm.name.trim()) return
    try {
      setSubmittingCustomer(true)
      const res = await api.post('customers/', customerForm)
      const newCust = res.data
      setCustomers(prev => [newCust, ...prev])
      setFormData(prev => ({ ...prev, customer: newCust.id }))
      setIsCustomerModalOpen(false)
      setCustomerForm({ name: '', company_name: '', phone: '', email: '' })
      showSuccess('Customer created successfully')
    } catch (err) {
      console.error('Failed to create customer:', err)
      showError('Failed to create customer.')
    } finally {
      setSubmittingCustomer(false)
    }
  }

  // Quick Payment Modal State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [selectedJobForPayment, setSelectedJobForPayment] = useState(null)
  const [paymentSubmitting, setPaymentSubmitting] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [paymentFormData, setPaymentFormData] = useState({
    amount: '',
    date: new Date().toISOString().split('T')[0],
    account_type: 'pca',
    selected_account_id: '',
    cashbook: '',
    payment_mode: 'Petty Cash',
    remark: ''
  })

  useEffect(() => {
    if (initialVendors?.length) {
      setVendors(initialVendors)
    } else {
      api.get('vendors/?page_size=100')
        .then(res => setVendors(Array.isArray(res.data) ? res.data : (res.data?.results || [])))
        .catch(() => {})
    }
  }, [initialVendors])

  useEffect(() => {
    if (!initialBanks?.length || !initialPettyCashAccounts?.length) {
      Promise.all([
        api.get('bank-accounts/?limit=100').catch(() => ({ data: [] })),
        api.get('petty-cash-accounts/?limit=100').catch(() => ({ data: [] })),
        api.get('cashbooks/?limit=100').catch(() => ({ data: [] }))
      ]).then(([bRes, pRes, cRes]) => {
        if (!initialBanks?.length) setBanks(Array.isArray(bRes.data) ? bRes.data : (bRes.data?.results || []))
        if (!initialPettyCashAccounts?.length) setPettyCashAccounts(Array.isArray(pRes.data) ? pRes.data : (pRes.data?.results || []))
        if (!initialBooks?.length) setCashbooks(Array.isArray(cRes.data) ? cRes.data : (cRes.data?.results || []))
      })
    }
  }, [initialBanks, initialPettyCashAccounts, initialBooks])

  // Theme colors matching tab=vendors
  const cardBg = isDarkMode ? '#121417' : '#ffffff'
  const borderColor = isDarkMode ? '#232528' : '#e2e8f0'
  const textPrimary = isDarkMode ? '#ffffff' : '#0f172a'
  const textMuted = isDarkMode ? '#8b9096' : '#64748b'
  const inputBg = isDarkMode ? '#17191d' : '#f8fafc'
  const inputBorder = isDarkMode ? '#282b32' : '#cbd5e1'

  const safeFormatAmount = (val) => {
    try {
      const num = parseFloat(val || 0)
      return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    } catch {
      return val || '0'
    }
  }

  // Fetch job orders without infinite loop
  const fetchJobOrders = useCallback(async (notifyParent = false) => {
    if (isFetchingJobOrdersRef.current) return
    isFetchingJobOrdersRef.current = true
    try {
      setLoading(prev => jobOrdersCountRef.current === 0 ? true : prev)
      const res = await api.get('job-orders/?view_scope=all&nopage=true')
      const data = res.data?.results || res.data || []
      const list = Array.isArray(data) ? data : []
      jobOrdersCountRef.current = list.length
      setJobOrders(list)
      if (notifyParent && onRefreshJobOrders) {
        onRefreshJobOrders(list)
      }
    } catch (err) {
      console.error('Failed to load job orders for cashbook:', err)
      if (jobOrdersCountRef.current === 0) showError('Failed to load job orders.')
    } finally {
      isFetchingJobOrdersRef.current = false
      setLoading(false)
    }
  }, [onRefreshJobOrders])

  const [jobSummary, setJobSummary] = useState(null)

  const fetchJobSummary = useCallback(async () => {
    try {
      const res = await api.get('job-orders/summary/?view_scope=all')
      if (res.data) setJobSummary(res.data)
    } catch (err) {
      console.error('Failed to load job summary for cashbook:', err)
    }
  }, [])

  const customersFetchedRef = useRef(false)

  // Fetch customers if not passed
  const fetchCustomers = useCallback(async () => {
    try {
      const res = await api.get('customers/?nopage=true')
      const data = res.data?.results || res.data || []
      setCustomers(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to load customers for job orders:', err)
    }
  }, [])

  useEffect(() => {
    if (!jobOrdersFetchedRef.current) {
      jobOrdersFetchedRef.current = true
      fetchJobOrders(false)
      fetchJobSummary()
    }
    if (!customersFetchedRef.current) {
      customersFetchedRef.current = true
      if (!initialCustomers || initialCustomers.length === 0) {
        fetchCustomers()
      }
    }
  }, [fetchJobOrders, fetchJobSummary, fetchCustomers, initialCustomers])

  // Universal refresh event listener
  useEffect(() => {
    const handleUniversalRefresh = () => {
      fetchJobOrders(false)
      fetchJobSummary()
    }
    window.addEventListener('refresh-cash-ledger', handleUniversalRefresh)
    return () => window.removeEventListener('refresh-cash-ledger', handleUniversalRefresh)
  }, [fetchJobOrders, fetchJobSummary])

  // Sync passed customers if updated
  useEffect(() => {
    if (initialCustomers && initialCustomers.length > 0) {
      setCustomers(initialCustomers)
    }
  }, [initialCustomers])

  // Computed Metrics
  const isCancelledView = statusFilter === 'Cancelled'

  const activeJobOrders = useMemo(() => {
    return jobOrders.filter(j => (j.status || '').toLowerCase() !== 'cancelled')
  }, [jobOrders])

  const cancelledOrders = useMemo(() => {
    return jobOrders.filter(j => (j.status || '').toLowerCase() === 'cancelled')
  }, [jobOrders])

  const totalContractValue = useMemo(() => {
    return activeJobOrders.reduce((sum, j) => sum + (parseFloat(j.total_amount) || 0), 0)
  }, [activeJobOrders])

  const cancelledContractValue = useMemo(() => {
    return cancelledOrders.reduce((sum, j) => sum + (parseFloat(j.total_amount) || 0), 0)
  }, [cancelledOrders])

  const displayContractValue = isCancelledView 
    ? (jobSummary?.cancelled_summary?.total_value ?? cancelledContractValue)
    : (jobSummary?.total_value ?? totalContractValue)

  const totalPaid = useMemo(() => {
    return activeJobOrders.reduce((sum, j) => sum + (parseFloat(j.paid_amount) || 0), 0)
  }, [activeJobOrders])

  const cancelledPaid = useMemo(() => {
    return cancelledOrders.reduce((sum, j) => sum + (parseFloat(j.paid_amount) || 0), 0)
  }, [cancelledOrders])

  const displayPaid = isCancelledView 
    ? (jobSummary?.cancelled_summary?.total_paid ?? cancelledPaid)
    : (jobSummary?.total_paid ?? totalPaid)

  // Net balance due matches /jobs and backend summary: max(0, total_val - total_paid)
  const totalDue = useMemo(() => {
    return Math.max(0, totalContractValue - totalPaid)
  }, [totalContractValue, totalPaid])

  const displayDue = isCancelledView 
    ? 0 
    : (jobSummary?.total_balance !== undefined ? jobSummary.total_balance : totalDue)

  const displayOrdersCount = isCancelledView 
    ? (jobSummary?.cancelled_summary?.count ?? cancelledOrders.length)
    : (jobSummary?.count ?? activeJobOrders.length)

  const inProgressOrders = useMemo(() => {
    return jobOrders.filter(j => (j.status || '').toLowerCase() === 'in progress')
  }, [jobOrders])

  const completedOrders = useMemo(() => {
    return jobOrders.filter(j => (j.status || '').toLowerCase() === 'completed')
  }, [jobOrders])

  const pendingOrders = useMemo(() => {
    return jobOrders.filter(j => (j.status || '').toLowerCase() === 'pending')
  }, [jobOrders])

  const dueOrders = useMemo(() => {
    return jobOrders.filter(j => {
      if ((j.status || '').toLowerCase() === 'cancelled') return false
      const bal = parseFloat(j.balance)
      if (!isNaN(bal)) return bal > 0.01
      const total = parseFloat(j.total_amount) || 0
      const paid = parseFloat(j.paid_amount) || 0
      return (total - paid) > 0.01
    })
  }, [jobOrders])

  const settledOrders = useMemo(() => {
    return jobOrders.filter(j => {
      if ((j.status || '').toLowerCase() === 'cancelled') return false
      const total = parseFloat(j.total_amount) || 0
      const paid = parseFloat(j.paid_amount) || 0
      const bal = parseFloat(j.balance)
      const due = !isNaN(bal) ? bal : (total - paid)
      return total > 0 && due <= 0.01
    })
  }, [jobOrders])

  const zeroTotalOrdersCount = useMemo(() => {
    return jobOrders.filter(j => {
      if ((j.status || '').toLowerCase() === 'cancelled') return false
      const total = parseFloat(j.total_amount)
      return isNaN(total) || Math.abs(total) <= 0.001
    }).length
  }, [jobOrders])

  // Filtered & Sorted List (includes Accounting JobOrders filters)
  const filteredJobOrders = useMemo(() => {
    const list = jobOrders.filter(j => {
      const isCancelled = (j.status || '').trim().toLowerCase() === 'cancelled'
      // Only show cancelled orders when 'Cancelled' tab is explicitly selected
      if (statusFilter === 'Cancelled') {
        if (!isCancelled) return false
      } else {
        // In all other views ('All', 'In Progress', 'Payment Due', etc.), never show cancelled orders
        if (isCancelled) return false
      }

      // Status filter
      const normStatus = (j.status || '').trim().toLowerCase()
      if (statusFilter === 'In Progress' && normStatus !== 'in progress') return false
      if (statusFilter === 'Completed' && normStatus !== 'completed') return false
      if (statusFilter === 'Pending' && normStatus !== 'pending') return false
      if (statusFilter === 'Payment Due') {
        const bal = parseFloat(j.balance)
        const due = !isNaN(bal) ? bal : ((parseFloat(j.total_amount) || 0) - (parseFloat(j.paid_amount) || 0))
        if (due <= 0.01) return false
      }
      if (statusFilter === 'Settled') {
        const total = parseFloat(j.total_amount) || 0
        const bal = parseFloat(j.balance)
        const due = !isNaN(bal) ? bal : (total - (parseFloat(j.paid_amount) || 0))
        if (total <= 0 || due > 0.01) return false
      }

      // Payment filter
      if (filterPayment) {
        const total = parseFloat(j.total_amount) || 0
        const paid = parseFloat(j.paid_amount) || 0
        const bal = parseFloat(j.balance)
        const due = !isNaN(bal) ? bal : Math.max(0, total - paid)
        if (filterPayment === 'paid' && due > 0.01) return false
        if (filterPayment === 'unpaid' && due <= 0.01) return false
      }

      // Client filter
      if (filterClient !== 'all' && String(j.customer || j.customer_id || '') !== filterClient) {
        return false
      }

      // Created By filter
      if (filterCreatedBy !== 'all') {
        const matchedStaff = staffOptions.find(st => String(st.id ?? st.username) === filterCreatedBy)
        const matchId = [j.created_by, j.assigned_by, j.original_creator]
          .filter(Boolean)
          .some(idVal => String(idVal) === filterCreatedBy)
        const matchName = matchedStaff && [
          j.created_by_name,
          j.assigned_by_name,
          j.original_creator_name,
          j.created_by_staff
        ]
          .filter(Boolean)
          .some(n => {
            const lower = String(n).toLowerCase()
            return lower === String(matchedStaff.username || '').toLowerCase() ||
              lower === String(matchedStaff.name || '').toLowerCase()
          })
        if (!matchId && !matchName) return false
      }

      // Salesperson filter
      if (filterSalesperson !== 'all' && String(j.salesperson || j.salesperson_id || '') !== filterSalesperson) {
        return false
      }

      // Total amount = 0 filter (job orders where total amount is not added)
      if (filterZeroTotal) {
        const total = parseFloat(j.total_amount)
        if (!isNaN(total) && Math.abs(total) > 0.001) return false
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const orderId = (j.order_id || '').toLowerCase()
        const title = (j.title || '').toLowerCase()
        const customer = (j.customer_name || '').toLowerCase()
        const project = (j.project_name || '').toLowerCase()
        const desc = (j.description || '').toLowerCase()
        const createdBy = (j.created_by_name || j.created_by_staff || '').toLowerCase()
        const salesperson = (j.salesperson_name || '').toLowerCase()
        return orderId.includes(q) || title.includes(q) || customer.includes(q) || project.includes(q) || desc.includes(q) || createdBy.includes(q) || salesperson.includes(q)
      }

      return true
    })

    const [sf, sd] = sortValue.split(':')
    const dir = sd === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      if (sf === 'created_at') {
        const da = new Date(a.created_at || a.date || 0).getTime()
        const db = new Date(b.created_at || b.date || 0).getTime()
        return (da - db) * dir
      }
      if (sf === 'total_amount') {
        return ((parseFloat(a.total_amount) || 0) - (parseFloat(b.total_amount) || 0)) * dir
      }
      if (sf === 'customer') {
        return String(a.customer_name || '').localeCompare(String(b.customer_name || '')) * dir
      }
      return String(a[sf] || '').localeCompare(String(b[sf] || '')) * dir
    })
  }, [jobOrders, statusFilter, filterPayment, filterClient, filterCreatedBy, filterSalesperson, filterZeroTotal, searchQuery, sortValue, staffOptions])

  const paymentDropdownOptions = useMemo(() => [
    { value: '', label: 'All payments' },
    { value: 'paid', label: 'Fully Settled' },
    { value: 'unpaid', label: 'Has Balance' }
  ], [])

  const clientDropdownOptions = useMemo(() => [
    { value: 'all', label: 'All clients' },
    ...customers.map(c => ({ value: String(c.id), label: c.name }))
  ], [customers])

  const createdByDropdownOptions = useMemo(() => {
    const list = [{ value: 'all', label: 'All created by' }]
    const seen = new Set()
    staffOptions.forEach(st => {
      const val = String(st.id ?? st.username)
      const label = st.name || st.username
      if (!seen.has(val) && label && !seen.has(label.toLowerCase())) {
        seen.add(val)
        seen.add(label.toLowerCase())
        list.push({ value: val, label })
      }
    })
    return list
  }, [staffOptions])

  const salespersonDropdownOptions = useMemo(() => [
    { value: 'all', label: 'All salespersons' },
    ...salespersons.map(sp => ({ value: String(sp.id), label: sp.name }))
  ], [salespersons])

  const sortDropdownOptions = useMemo(() => [
    { value: 'created_at:desc', label: 'Newest first' },
    { value: 'created_at:asc', label: 'Oldest first' },
    { value: 'order_id:asc', label: 'Contract ID: A-Z' },
    { value: 'order_id:desc', label: 'Contract ID: Z-A' },
    { value: 'total_amount:desc', label: 'Total: High to Low' },
    { value: 'total_amount:asc', label: 'Total: Low to High' },
    { value: 'title:asc', label: 'Title: A to Z' },
    { value: 'title:desc', label: 'Title: Z to A' },
    { value: 'customer:asc', label: 'Client: A to Z' },
    { value: 'customer:desc', label: 'Client: Z to A' },
    { value: 'status:asc', label: 'Status: A to Z' }
  ], [])

  // Pagination for job orders
  const jobOrdersResetKey = `${statusFilter}_${filterPayment}_${filterClient}_${filterCreatedBy}_${filterSalesperson}_${filterZeroTotal}_${sortValue}_${searchQuery}`;
  const {
    pageItems: pagedJobOrders,
    page: jobOrdersPage,
    setPage: setJobOrdersPage,
    totalPages: totalJobOrdersPages,
    rangeStart: jobOrdersRangeStart,
    rangeEnd: jobOrdersRangeEnd,
    total: totalJobOrdersCount
  } = usePagination(filteredJobOrders, effectiveIsMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, jobOrdersResetKey);

  const filterPills = [
    { id: 'All', label: 'All', count: jobSummary?.count ?? activeJobOrders.length },
    { id: 'In Progress', label: 'In Progress', count: jobSummary?.in_progress_count ?? inProgressOrders.length },
    { id: 'Payment Due', label: 'Payment Due', count: dueOrders.length },
    { id: 'Completed', label: 'Completed', count: jobSummary?.completed_count ?? completedOrders.length },
    { id: 'Pending', label: 'Pending', count: jobSummary?.pending_count ?? pendingOrders.length },
    { id: 'Cancelled', label: 'Cancelled', count: jobSummary?.cancelled_summary?.count ?? cancelledOrders.length }
  ]

  const mapJobToVoucher = (j) => {
    if (!j) return null
    const total = parseFloat(j.total_amount) || 0
    const paid = parseFloat(j.paid_amount) || 0
    const bal = parseFloat(j.due_amount != null ? j.due_amount : j.balance)
    const due = !isNaN(bal) ? bal : Math.max(0, total - paid)
    return {
      voucherType: 'JOB ORDER COST & DISBURSEMENT VOUCHER',
      voucherNo: `${j.order_id || `JOB-${j.id}`}`,
      date: j.created_at ? j.created_at.substring(0, 10) : (j.date || new Date().toISOString().split('T')[0]),
      amount: total,
      totalAmount: total,
      paidAmount: paid,
      balanceDue: due,
      payeeName: j.customer_name || 'Project Client',
      payeeRole: 'Contract Client / Job Owner',
      payeePhone: (j.customer_phone && j.customer_phone !== '-') ? j.customer_phone : '',
      paymentMode: 'Contract Milestone / Bank Transfer',
      jobOrder: `${j.order_id || ''} - ${j.title || ''}`,
      reference: j.order_id || `JOB-${j.id}`,
      category: 'Job Order Execution & Direct Site Costs',
      description: `${j.title || 'Job Order Works'} - ${j.project_name ? 'Project: ' + j.project_name : 'Direct Project Execution'}`,
      particulars: [
        { item: `Contract Scope: ${j.title || 'Works'}`, qty: '1', rate: total, amount: total }
      ],
      status: (j.status || 'Active').toUpperCase(),
      notes: ''
    }
  }

  const handleExportPDF = () => {
    const columns = [
      { header: 'JOB #', dataKey: 'order_id' },
      { header: 'TITLE / SCOPE', dataKey: 'title' },
      { header: 'CUSTOMER', dataKey: 'customer' },
      { header: 'CONTRACT VAL', dataKey: 'total' },
      { header: 'RECEIVED', dataKey: 'paid' },
      { header: 'BALANCE DUE', dataKey: 'due' },
      { header: 'STATUS', dataKey: 'status' }
    ]
    const rows = filteredJobOrders.map(j => {
      const tot = parseFloat(j.total_amount) || 0
      const pd = parseFloat(j.paid_amount) || 0
      const bal = parseFloat(j.due_amount != null ? j.due_amount : j.balance)
      const due = !isNaN(bal) ? bal : Math.max(0, tot - pd)
      return {
        order_id: j.order_id || `#${j.id}`,
        title: j.title || j.project_name || '-',
        customer: j.customer_name || '-',
        total: formatCurrency(tot),
        paid: formatCurrency(pd),
        due: formatCurrency(due),
        status: (j.status || '').toUpperCase()
      }
    })
    exportTableToPdf({
      title: 'Job Orders Financial & Cost Summary',
      subtitle: `Status: ${statusFilter} | Total Jobs: ${filteredJobOrders.length}`,
      columns,
      rows,
      totals: {
        total: formatCurrency(displayContractValue),
        paid: formatCurrency(displayPaid),
        due: formatCurrency(displayDue)
      },
      fileName: `job_orders_${new Date().toISOString().split('T')[0]}.pdf`
    })
  }

  // Modal open / edit
  const handleOpenAddModal = () => {
    setEditingJob(null)
    setIsModalOpen(true)
  }

  const handleOpenEditModal = (job) => {
    setEditingJob(job)
    setIsModalOpen(true)
  }

  const handleAttachmentChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      showError('File Too Large', 'Please select an image or PDF smaller than 10MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setFormData(prev => ({
        ...prev,
        attachment: reader.result,
        attachment_name: file.name,
        attachment_type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
      }))
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveAttachment = () => {
    setFormData(prev => ({
      ...prev,
      attachment: '',
      attachment_name: '',
      attachment_type: ''
    }))
  }

  const handleSaveJobOrder = async (e) => {
    e.preventDefault()
    if (!formData.title.trim()) {
      setModalError('Job Order title is required.')
      return
    }
    if (!formData.customer) {
      setModalError('Please select a customer.')
      return
    }
    const parsedTotal = parseFloat(formData.total_amount)
    if (isNaN(parsedTotal) || parsedTotal < 0) {
      setModalError('Please enter a valid total contract amount.')
      return
    }
    const parsedAdv = parseFloat(formData.advance_amount || 0)
    if (isNaN(parsedAdv) || parsedAdv < 0) {
      setModalError('Advance amount cannot be negative.')
      return
    }
    if (parsedAdv > parsedTotal && parsedTotal > 0) {
      setModalError('Advance amount cannot exceed the total contract amount.')
      return
    }

    try {
      setModalSubmitting(true)
      setModalError('')
      const payload = {
        order_id: formData.order_id.trim(),
        title: formData.title.trim(),
        customer: formData.customer,
        vendor: formData.vendor ? parseInt(formData.vendor, 10) : null,
        status: formData.status,
        total_amount: parsedTotal,
        advance_amount: parsedAdv,
        project_name: formData.project_name.trim(),
        created_by_staff: formData.created_by_staff.trim(),
        assigned_to: formData.assigned_to ? formData.assigned_to : null,
        description: formData.description.trim(),
        attachment: formData.attachment || '',
        attachment_name: formData.attachment_name || '',
        attachment_type: formData.attachment_type || '',
        ...(parsedAdv > 0 && formData.account_type === 'bank' ? { bank_account: formData.selected_account_id, payment_mode: 'Bank Transfer' } : {}),
        ...(parsedAdv > 0 && formData.account_type === 'pca' ? { petty_cash_account: formData.selected_account_id, payment_mode: 'Petty Cash' } : {}),
        cashbook: formData.cashbook || null
      }

      if (editingJob) {
        const res = await api.put(`job-orders/${editingJob.id}/`, payload)
        setJobOrders(prev => prev.map(j => j.id === editingJob.id ? { ...j, ...res.data } : j))
        showSuccess('Job order updated successfully')
      } else {
        const res = await api.post('job-orders/', payload)
        setJobOrders(prev => [res.data, ...prev])
        showSuccess('Job order created successfully')
      }
      setIsModalOpen(false)
      fetchJobOrders(true)
      fetchJobSummary()
    } catch (err) {
      console.error('Failed to save job order:', err)
      const msg = err.response?.data?.order_id?.[0] || 
                  err.response?.data?.detail || 
                  'Failed to save job order. Please check inputs.'
      setModalError(msg)
    } finally {
      setModalSubmitting(false)
    }
  }

  const handleOpenReceivePaymentModal = (job) => {
    const total = parseFloat(job.total_amount) || 0
    const paid = parseFloat(job.paid_amount) || 0
    const bal = parseFloat(job.due_amount != null ? job.due_amount : job.balance) || Math.max(0, total - paid)

    setSelectedJobForPayment(job)
    setPaymentFormData({
      amount: bal > 0 ? bal.toFixed(2) : '',
      date: new Date().toISOString().split('T')[0],
      account_type: 'pca',
      selected_account_id: pettyCashAccounts[0]?.id || '',
      cashbook: cashbooks[0]?.id || '',
      payment_mode: 'Petty Cash',
      remark: `Job ${String(job.order_id || job.id).trim().startsWith('JOB') ? String(job.order_id || job.id).trim() : `#${String(job.order_id || job.id).replace(/^#+/, '')}`} - ${job.title}`
    })
    setPaymentError('')
    setIsPaymentModalOpen(true)
  }

  const handleSavePayment = async (e) => {
    e.preventDefault()
    if (!selectedJobForPayment) return
    const amt = parseFloat(paymentFormData.amount)
    if (isNaN(amt) || amt <= 0) {
      setPaymentError('Please enter a valid payment amount greater than 0.')
      return
    }

    try {
      setPaymentSubmitting(true)
      setPaymentError('')

      const isBank = paymentFormData.account_type === 'bank'
      const bankAcc = isBank ? (banks.find(b => String(b.id) === String(paymentFormData.selected_account_id)) || null) : null
      const pcaAcc = !isBank ? (pettyCashAccounts.find(p => String(p.id) === String(paymentFormData.selected_account_id)) || null) : null

      const payload = {
        entry_type: 'in',
        amount: amt,
        date: paymentFormData.date,
        time: '12:00:00',
        remark: paymentFormData.remark.trim() || `Job ${String(selectedJobForPayment.order_id || selectedJobForPayment.id).trim().startsWith('JOB') ? String(selectedJobForPayment.order_id || selectedJobForPayment.id).trim() : `#${String(selectedJobForPayment.order_id || selectedJobForPayment.id).replace(/^#+/, '')}`} - ${selectedJobForPayment.title}`,
        category: 'Sales',
        payment_mode: isBank ? 'Bank Transfer' : 'Petty Cash',
        transaction_type: 'Customer Payment',
        customer: selectedJobForPayment.customer || selectedJobForPayment.customer_id,
        job_order: selectedJobForPayment.id,
        party_name: selectedJobForPayment.customer_name || 'Customer',
        bank_account: bankAcc?.id || null,
        bank_account_name: bankAcc?.bank_name || '',
        petty_cash_account: pcaAcc?.id || null,
        petty_cash_account_name: pcaAcc?.name || '',
        cashbook: paymentFormData.cashbook || null
      }

      await api.post('cashbook-entries/', payload)
      showSuccess('Payment received and recorded successfully')
      setIsPaymentModalOpen(false)
      setSelectedJobForPayment(null)
      fetchJobOrders(true)
      fetchJobSummary()
    } catch (err) {
      console.error('Failed to record customer payment:', err)
      const msg = err.response?.data?.detail || 'Failed to record customer payment.'
      setPaymentError(msg)
    } finally {
      setPaymentSubmitting(false)
    }
  }

  const handleDeleteJob = async (job) => {
    const confirmed = await showConfirm(
      'Delete Job Order?',
      `Are you sure you want to delete "${job.title}" (${job.order_id || 'ID #' + job.id})?`
    )
    if (!confirmed) return

    try {
      await api.delete(`job-orders/${job.id}/`)
      setJobOrders(prev => prev.filter(j => j.id !== job.id))
      fetchJobSummary()
      if (onRefreshJobOrders) onRefreshJobOrders()
      showSuccess('Job order deleted')
    } catch (err) {
      console.error('Failed to delete job order:', err)
      showError('Failed to delete job order.')
    }
  }

  const handleCancelJob = async (job) => {
    if (!job || !job.id) return
    if (isCancellationPending(job)) {
      showWarning(`Cancellation request is already awaiting approval from ${job.assigned_by_name || 'the assigner'}.`)
      return
    }

    const cfg = getCancelConfirmConfig(job, currentUser)
    const confirmed = await showConfirm({
      title: cfg.title,
      text: cfg.text,
      confirmButtonText: cfg.confirmButtonText,
      isDangerous: true,
      allowPermanent: false
    })
    if (!confirmed) return

    try {
      setLoading(true)
      const res = await api.post(`job-orders/${job.id}/cancel-job/`)
      const updatedJob = res.data || job
      const msg = res.data?.message || (cfg.isRequest
        ? `Cancellation request sent to ${job.assigned_by_name || 'the assigner'} for approval.`
        : `Job Order ${job.order_id || `#${job.id}`} has been cancelled.`)
      showSuccess(msg)
      setJobOrders(prev => prev.map(j => j.id === job.id ? { ...j, ...updatedJob } : j))
      if (selectedJobForDetail && selectedJobForDetail.id === job.id) {
        setSelectedJobForDetail(prev => (prev ? { ...prev, ...updatedJob } : null))
      }
      await Promise.all([
        fetchJobOrders(true),
        fetchJobSummary()
      ])
      if (onRefreshJobOrders) onRefreshJobOrders()
    } catch (err) {
      console.error('Failed to cancel job order:', err)
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to cancel job order.'
      showError('Cancellation Failed', errorMsg)
    } finally {
      setLoading(false)
    }
  }

  const handleApproveCancellation = async (job) => {
    if (!job || !job.id) return
    const orderRef = job.order_id || `#${job.id}`
    const confirmed = await showConfirm({
      title: 'Accept Cancellation Request?',
      text: `Accept the cancellation request for Job Order ${orderRef}? This will mark it as Cancelled.`,
      confirmButtonText: 'Yes, Accept Cancellation',
      isDangerous: true,
      allowPermanent: false
    })
    if (!confirmed) return
    try {
      setLoading(true)
      const res = await api.post(`job-orders/${job.id}/approve-cancellation/`)
      showSuccess(res.data?.message || `Cancellation accepted. Job Order ${orderRef} is now Cancelled.`)
      await Promise.all([fetchJobOrders(true), fetchJobSummary()])
      if (onRefreshJobOrders) onRefreshJobOrders()
    } catch (err) {
      showError('Approval Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to accept cancellation request.')
    } finally {
      setLoading(false)
    }
  }

  const handleRejectCancellation = async (job) => {
    if (!job || !job.id) return
    const orderRef = job.order_id || `#${job.id}`
    const confirmed = await showConfirm({
      title: 'Reject Cancellation Request?',
      text: `Reject the cancellation request for Job Order ${orderRef} and keep it active?`,
      confirmButtonText: 'Yes, Reject Request'
    })
    if (!confirmed) return
    try {
      setLoading(true)
      const res = await api.post(`job-orders/${job.id}/reject-cancellation/`)
      showSuccess(res.data?.message || `Cancellation request rejected for Job Order ${orderRef}.`)
      await Promise.all([fetchJobOrders(true), fetchJobSummary()])
      if (onRefreshJobOrders) onRefreshJobOrders()
    } catch (err) {
      showError('Rejection Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to reject cancellation request.')
    } finally {
      setLoading(false)
    }
  }

  const handleRestoreJob = async (job) => {
    if (!job || !job.id) return

    const confirmed = await showConfirm({
      title: 'Restore Job Order?',
      text: `Are you sure you want to restore Job Order ${job.order_id || `#${job.id}`} back to active status?`,
      confirmButtonText: 'Yes, Restore Job',
      isDangerous: false,
      allowPermanent: false
    })
    if (!confirmed) return

    try {
      setLoading(true)
      await api.post(`job-orders/${job.id}/restore-job/`)
      showSuccess(`Job Order ${job.order_id || `#${job.id}`} restored to active status.`)
      setJobOrders(prev => prev.map(j => j.id === job.id ? { ...j, status: 'In Progress' } : j))
      if (selectedJobForDetail && selectedJobForDetail.id === job.id) {
        setSelectedJobForDetail(prev => (prev ? { ...prev, status: 'In Progress' } : null))
      }
      await Promise.all([
        fetchJobOrders(true),
        fetchJobSummary()
      ])
      if (onRefreshJobOrders) onRefreshJobOrders()
    } catch (err) {
      console.error('Failed to restore job order:', err)
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to restore job order.'
      showError('Restore Failed', errorMsg)
    } finally {
      setLoading(false)
    }
  }

  const handleInlineStatusChange = (job, newStatus) => applyInlineJobOrderStatus({
    job,
    newStatus,
    isAdmin,
    onCancelJob: handleCancelJob,
    setUpdatingStatusId,
    onUpdated: (updated) => {
      setJobOrders(prev => prev.map(j => j.id === updated.id ? { ...j, ...updated } : j))
      if (selectedJobForDetail?.id === updated.id) {
        setSelectedJobForDetail(prev => (prev ? { ...prev, ...updated } : null))
      }
    },
    onAfterPatch: async () => {
      await Promise.all([fetchJobOrders(true), fetchJobSummary()])
      if (onRefreshJobOrders) onRefreshJobOrders()
    },
    onAfterRestore: async () => {
      await Promise.all([fetchJobOrders(true), fetchJobSummary()])
      if (onRefreshJobOrders) onRefreshJobOrders()
    }
  })

  const getStatusBadgeStyle = (status) => {
    const s = (status || '').toLowerCase()
    if (s === 'completed') {
      return {
        background: isDarkMode ? 'rgba(34, 197, 94, 0.15)' : '#dcfce7',
        color: isDarkMode ? '#4ade80' : '#16a34a',
        border: `1px solid ${isDarkMode ? 'rgba(74, 222, 128, 0.25)' : '#bbf7d0'}`
      }
    }
    if (s === 'in progress') {
      return {
        background: isDarkMode ? 'rgba(59, 130, 246, 0.15)' : '#dbeafe',
        color: isDarkMode ? '#60a5fa' : '#2563eb',
        border: `1px solid ${isDarkMode ? 'rgba(96, 165, 250, 0.25)' : '#bfdbfe'}`
      }
    }
    if (s === 'pending') {
      return {
        background: isDarkMode ? 'rgba(234, 179, 8, 0.15)' : '#fef9c3',
        color: isDarkMode ? '#facc15' : '#ca8a04',
        border: `1px solid ${isDarkMode ? 'rgba(250, 204, 21, 0.25)' : '#fef08a'}`
      }
    }
    if (s === 'cancelled') {
      return {
        background: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#fee2e2',
        color: isDarkMode ? '#f87171' : '#dc2626',
        border: `1px solid ${isDarkMode ? 'rgba(248, 113, 113, 0.25)' : '#fecaca'}`
      }
    }
    return {
      background: isDarkMode ? '#1e2024' : '#f1f5f9',
      color: textMuted,
      border: `1px solid ${borderColor}`
    }
  }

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

  return (
    <div style={{
      padding: effectiveIsMobile ? '0.75rem 0.75rem 5rem' : '1.25rem 0.75rem 3rem',
      maxWidth: '100%',
      width: '100%',
      margin: '0 auto',
      boxSizing: 'border-box'
    }}>
      {/* ========================================================= */}
      {/* COMMAND HEADER                                            */}
      {/* ========================================================= */}
      {effectiveIsMobile ? (
        <div style={{ marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => onBack ? onBack() : onNavigate && onNavigate('more')}
            aria-label="Back to More"
            style={{
              background: 'none',
              border: 'none',
              padding: '4px 0',
              marginBottom: '10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text, #0A0A0A)',
              outline: 'none',
              width: 'fit-content'
            }}
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', textTransform: 'lowercase' }}>
              job orders
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('assigned_job_orders')}
                  title="Assigned Job Orders History"
                  style={{
                    background: isDarkMode ? '#17191d' : '#f1f5f9',
                    color: textPrimary,
                    border: `1px solid ${borderColor}`,
                    borderRadius: '999px',
                    padding: '6px 10px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <History size={13} />
                  <span>Assigned</span>
                </button>
              )}
              <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
              <button
                type="button"
                id="btn-create-job-order-mobile"
                onClick={handleOpenAddModal}
                style={{
                  background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                  color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Create</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.25rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h2 style={{
                fontSize: '1.55rem',
                fontWeight: '600',
                color: textPrimary,
                margin: 0,
                letterSpacing: '-0.02em'
              }}>
                Job Orders
              </h2>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {onNavigate && (
              <button
                type="button"
                id="btn-open-assigned-job-orders"
                onClick={() => onNavigate('assigned_job_orders')}
                style={{
                  background: isDarkMode ? '#17191d' : '#f8fafc',
                  color: textPrimary,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '12px',
                  padding: '0.6rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap'
                }}
              >
                <History size={15} />
                <span>Assigned Job Orders</span>
              </button>
            )}
            <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
            <button
              type="button"
              id="btn-create-job-order"
              onClick={handleOpenAddModal}
              style={{
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '12px',
                padding: '0.65rem 1.25rem',
                fontWeight: '700',
                fontSize: '0.85rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                cursor: 'pointer',
                boxShadow: isDarkMode ? '0 2px 12px rgba(255,255,255,0.1)' : '0 2px 10px rgba(15,23,42,0.15)',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-1px)' }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)' }}
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Create Job Order</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 4 KPI SUMMARY CARDS / MOBILE CAROUSEL                     */}
      {/* ========================================================= */}
      <MobileCardCarousel
        isMobile={effectiveIsMobile}
        isDarkMode={isDarkMode}
        desktopColumns={4}
        gap={effectiveIsMobile ? '0.65rem' : '1rem'}
        marginBottom={effectiveIsMobile ? '1rem' : '1.25rem'}
      >
        {/* Card 1: Total Job Orders */}
        <div 
          onClick={() => setStatusFilter('All')}
          style={{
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
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Contracts
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? '#1a1c20' : '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#ffffff' : '#0f172a'
            }}>
              <Briefcase size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {displayOrdersCount}
          </div>
        </div>

        {/* Card 2: Total Contract Value */}
        <div 
          onClick={() => setStatusFilter('All')}
          style={{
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
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Contract Value
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? '#1a1c20' : '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#ffffff' : '#0f172a'
            }}>
              <Receipt size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {effectiveIsMobile && formatCompactKpi(displayContractValue) ? (
              <span className="cred-tnum">{formatCompactKpi(displayContractValue)}</span>
            ) : (
              `SAR ${safeFormatAmount(displayContractValue)}`
            )}
          </div>
        </div>

        {/* Card 3: Payments Received */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'Completed' ? 'All' : 'Completed')}
          style={{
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
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Cash In Paid
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(59, 130, 246, 0.15)' : '#dbeafe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#60a5fa' : '#2563eb'
            }}>
              <ArrowDownRight size={15} strokeWidth={2.5} />
            </div>
          </div>
          <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#60a5fa' : '#2563eb', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {effectiveIsMobile && formatCompactKpi(displayPaid) ? (
              <span className="cred-tnum">{formatCompactKpi(displayPaid)}</span>
            ) : (
              `SAR ${safeFormatAmount(displayPaid)}`
            )}
          </div>
        </div>

        {/* Card 4: Outstanding Balance Due */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'Payment Due' ? 'All' : 'Payment Due')}
          style={{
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
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Balance Due
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(220, 38, 38, 0.15)' : '#fee2e2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#f87171' : '#dc2626'
            }}>
              <AlertCircle size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobileScreen ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#f87171' : '#dc2626', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {effectiveIsMobile && formatCompactKpi(displayDue) ? (
              <span className="cred-tnum">{formatCompactKpi(displayDue)}</span>
            ) : (
              `SAR ${safeFormatAmount(displayDue)}`
            )}
          </div>
        </div>
      </MobileCardCarousel>

      {/* ========================================================= */}
      {/* FILTER PILLS & SEARCH BAR ROW                             */}
      {/* ========================================================= */}
      <div style={{
        display: 'flex',
        flexDirection: effectiveIsMobile ? 'column' : 'row',
        alignItems: effectiveIsMobile ? 'stretch' : 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 40,
        overflow: 'visible'
      }}>
        {/* Filter Pills / Mobile GooeyMenu */}
        {effectiveIsMobile ? (
          <div style={{ position: 'relative', zIndex: 40, overflow: 'visible', width: '100%' }}>
            <GooeyMenu
              id="cred-job-orders-filter-dropdown"
              value={statusFilter}
              onSelect={(opt) => setStatusFilter(opt.value || opt.id || opt)}
              options={filterPills.map(tab => ({
                value: tab.id,
                label: `${tab.label} (${tab.count})`
              }))}
              width="100%"
              pillHeight={40}
              ariaLabel="Filter job orders"
            />
          </div>
        ) : (
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            overflow: 'visible',
            flexShrink: 0
          }}>
            <CredAnimatedTabs
              tabs={filterPills}
              value={statusFilter}
              onChange={(newVal) => setStatusFilter(newVal)}
              className="case-preserve"
              layoutId="cred-job-orders-tabs-pill"
            />
          </div>
        )}

        {/* Search Bar */}
        <div style={{
          position: 'relative',
          width: effectiveIsMobile ? '100%' : '320px'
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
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
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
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

      {/* ACCOUNTING FILTERS ROW (desktop only) */}
      {!effectiveIsMobile && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          marginBottom: '1rem',
          position: 'relative',
          zIndex: 35
        }}>
          <PlainFilterDropdown
            id="officebook-jobs-payment-filter"
            value={filterPayment}
            onChange={setFilterPayment}
            options={paymentDropdownOptions}
            minWidth={115}
            ariaLabel="Filter payment"
          />
          <PlainFilterDropdown
            id="officebook-jobs-client-filter"
            value={filterClient}
            onChange={setFilterClient}
            options={clientDropdownOptions}
            minWidth={110}
            ariaLabel="Filter client"
          />
          <PlainFilterDropdown
            id="officebook-jobs-created-by-filter"
            value={filterCreatedBy}
            onChange={setFilterCreatedBy}
            options={createdByDropdownOptions}
            minWidth={125}
            ariaLabel="Filter created by"
          />
          <PlainFilterDropdown
            id="officebook-jobs-salesperson-filter"
            value={filterSalesperson}
            onChange={setFilterSalesperson}
            options={salespersonDropdownOptions}
            minWidth={125}
            ariaLabel="Filter salesperson"
          />
          <PlainFilterDropdown
            id="officebook-jobs-sort-filter"
            value={sortValue}
            onChange={setSortValue}
            options={sortDropdownOptions}
            minWidth={120}
            align="right"
            ariaLabel="Sort job orders"
          />
          <button
            type="button"
            id="officebook-jobs-zero-total-filter"
            onClick={() => setFilterZeroTotal(prev => !prev)}
            aria-pressed={filterZeroTotal}
            title="Show only job orders where total amount is 0 or not added"
            style={{
              height: '38px',
              padding: '0 14px',
              borderRadius: '10px',
              border: filterZeroTotal
                ? `1px solid ${isDarkMode ? '#FFFFFF' : '#0A0A0A'}`
                : `1px solid ${inputBorder}`,
              background: filterZeroTotal
                ? (isDarkMode ? '#FFFFFF' : '#0A0A0A')
                : inputBg,
              color: filterZeroTotal
                ? (isDarkMode ? '#0A0A0A' : '#FFFFFF')
                : textPrimary,
              fontSize: '0.825rem',
              fontWeight: filterZeroTotal ? 600 : 500,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s ease'
            }}
          >
            <span>total amount = 0</span>
            <span style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              opacity: filterZeroTotal ? 0.85 : 0.65,
              fontVariantNumeric: 'tabular-nums'
            }}>
              {zeroTotalOrdersCount}
            </span>
          </button>
        </div>
      )}

      {effectiveIsMobile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1rem' }}>
          <button
            type="button"
            id="officebook-jobs-zero-total-filter-mobile"
            onClick={() => setFilterZeroTotal(prev => !prev)}
            aria-pressed={filterZeroTotal}
            style={{
              height: '36px',
              padding: '0 14px',
              borderRadius: '999px',
              border: filterZeroTotal
                ? `1px solid ${isDarkMode ? '#FFFFFF' : '#0A0A0A'}`
                : `1px solid ${inputBorder}`,
              background: filterZeroTotal
                ? (isDarkMode ? '#FFFFFF' : '#0A0A0A')
                : inputBg,
              color: filterZeroTotal
                ? (isDarkMode ? '#0A0A0A' : '#FFFFFF')
                : textPrimary,
              fontSize: '0.8rem',
              fontWeight: filterZeroTotal ? 600 : 500,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap'
            }}
          >
            <span>total amount = 0</span>
            <span style={{ fontSize: '0.72rem', opacity: 0.75, fontVariantNumeric: 'tabular-nums' }}>
              {zeroTotalOrdersCount}
            </span>
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* JOB ORDERS DATA TABLE / MOBILE CARDS                      */}
      {/* ========================================================= */}
      {loading && jobOrders.length === 0 ? (
        <div style={{
          background: cardBg,
          border: `1px solid ${borderColor}`,
          borderRadius: '16px',
          padding: '2.5rem',
          textAlign: 'center',
          color: textMuted
        }}>
          <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
          <div style={{ fontSize: '0.875rem', fontWeight: '600' }}>Loading job orders...</div>
        </div>
      ) : filteredJobOrders.length === 0 ? (
        <div style={{
          background: effectiveIsMobile ? 'transparent' : cardBg,
          border: '1px solid var(--border, #E4E4E4)',
          borderRadius: '16px',
          padding: effectiveIsMobile ? '2.5rem 1rem' : '3rem 1.5rem',
          textAlign: 'center',
          boxShadow: isDarkMode || effectiveIsMobile ? 'none' : '0 1px 3px rgba(0,0,0,0.02)'
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            background: isDarkMode ? '#1a1c20' : '#f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem',
            color: textMuted
          }}>
            <Briefcase size={24} strokeWidth={1.8} />
          </div>
          <h4 style={{ fontSize: '1rem', fontWeight: '700', color: textPrimary, margin: '0 0 0.25rem' }}>
            No job orders found
          </h4>
          <p style={{ fontSize: '0.825rem', color: textMuted, margin: '0 0 1rem', maxWidth: '360px', marginLeft: 'auto', marginRight: 'auto' }}>
            {searchQuery 
              ? `No job orders match "${searchQuery}". Try adjusting your search query.`
              : `No job orders in "${statusFilter}".`}
          </p>
          {!searchQuery && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              style={{
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.55rem 1.15rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                margin: '0 auto'
              }}
            >
              <Plus size={15} strokeWidth={2.5} />
              Create Job Order
            </button>
          )}
        </div>
      ) : effectiveIsMobile ? (
        /* Mobile Cards View: CRED two-tier row layout with inset dashed separator */
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: '20px' }}>
          {pagedJobOrders.map((job) => {
            const total = parseFloat(job.total_amount) || 0;
            const paid = parseFloat(job.paid_amount) || 0;
            const bal = parseFloat(job.balance);
            const due = !isNaN(bal) ? bal : (total - paid);
            const hasDue = due > 0.01;
            const initialLetter = (job.title || 'J').charAt(0).toUpperCase();
            const refCode = formatJobRef(job.order_id || job.id);
            const editCount = Number(job.edit_count || 0);
            const isEdited = Boolean(job.is_edited || editCount > 0);
            const s = (job.status || '').toLowerCase();
            const isProgress = s === 'in progress';
            const isCompleted = s === 'completed' || s === 'settled';

            return (
              <div 
                key={job.id} 
                style={{ display: 'flex', flexDirection: 'column', cursor: 'pointer' }}
                onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
              >
                {/* Tier 1: Avatar | Title + Subline | Status dot + plain text */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '12px 0 4px',
                  boxSizing: 'border-box'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      border: isDarkMode ? '1px solid rgba(255,255,255,0.12)' : '1px solid var(--border, #E4E4E4)',
                      background: isDarkMode ? 'rgba(255,255,255,0.04)' : '#fafafa',
                      color: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                      fontWeight: 500,
                      fontSize: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      {initialLetter}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{
                        fontWeight: 500,
                        fontSize: '14px',
                        color: 'var(--text, #0A0A0A)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        lineHeight: 1.3
                      }}>
                        {job.title}
                      </div>
                      <div style={{
                        fontSize: '12px',
                        color: 'var(--text-muted, #8C8C8C)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        marginTop: '2px',
                        lineHeight: 1.3
                      }}>
                        {isEdited ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistoryJob(job);
                            }}
                            title={`Edited ${editCount || 1} time${(editCount || 1) > 1 ? 's' : ''} — Click to view edit history`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              font: 'inherit',
                              fontWeight: 600,
                              color: isDarkMode ? '#fbbf24' : '#b45309',
                              cursor: 'pointer',
                              textDecoration: 'underline',
                              textDecorationStyle: 'dotted',
                              textUnderlineOffset: '2px'
                            }}
                          >
                            <span>{refCode}</span>
                            <History size={11} />
                          </button>
                        ) : (
                          <span>{refCode}</span>
                        )}
                        {` · ${job.customer_name || 'Client'}${job.vendor_name ? ' · ' + job.vendor_name : ''}`}
                      </div>
                    </div>
                  </div>

                  {/* Status: small dot + plain text + inline minimal dropdown */}
                  <div style={{ flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    <InlineJobStatusSelect
                      job={job}
                      currentUser={currentUser}
                      isAdmin={isAdmin}
                      isSaving={updatingStatusId === job.id}
                      onChange={handleInlineStatusChange}
                      style={{ marginLeft: 0 }}
                    >
                      <span style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: isProgress ? 'var(--accent, #3b82f6)' : (hasDue || s === 'pending' || s === 'payment due') ? 'var(--danger, #dc2626)' : 'var(--positive, #16a34a)'
                      }} />
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 500,
                        color: isProgress ? 'var(--accent, #3b82f6)' : (hasDue || s === 'pending' || s === 'payment due') ? 'var(--danger, #dc2626)' : 'var(--text-muted, #8C8C8C)',
                        textTransform: 'lowercase'
                      }}>
                        {job.status}
                      </span>
                    </InlineJobStatusSelect>
                  </div>
                </div>

                {/* Tier 2: 3 figures as quiet inline trio (inset 56px to align with text) */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                  padding: '6px 0 4px 56px',
                  boxSizing: 'border-box'
                }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '9px', fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '2px' }}>
                      Total
                    </div>
                    <div style={{ fontSize: getAmountFontSize(total), fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: 'var(--text, #0A0A0A)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      SAR {safeFormatAmount(total)}
                    </div>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '9px', fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '2px' }}>
                      Received
                    </div>
                    <div style={{ fontSize: getAmountFontSize(paid), fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: 'var(--text, #0A0A0A)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      SAR {safeFormatAmount(paid)}
                    </div>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '9px', fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '2px' }}>
                      Balance
                    </div>
                    <div style={{ fontSize: getAmountFontSize(due), fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: hasDue ? 'var(--danger, #dc2626)' : 'var(--text-muted, #8C8C8C)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      SAR {hasDue ? safeFormatAmount(due) : '0.00'}
                    </div>
                  </div>
                </div>

                {/* Row actions: one small right-aligned line of minimal text-or-icon buttons */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '12px',
                  padding: '4px 0 10px 56px'
                }}>

                  {(() => {
                    const attList = Array.isArray(job.attachments) && job.attachments.length > 0
                      ? job.attachments
                      : (Array.isArray(job.custom_fields?.attachments) && job.custom_fields.attachments.length > 0
                          ? job.custom_fields.attachments
                          : ((job.attachment || job.custom_fields?.attachment) ? [{
                              url: job.attachment || job.custom_fields?.attachment,
                              name: job.attachment_name || job.custom_fields?.attachment_name || '',
                              type: job.attachment_type || job.custom_fields?.attachment_type || ''
                            }] : []))
                    if (attList.length === 0) return null
                    const first = attList[0]
                    const isImg = first.url?.startsWith('data:image/') || first.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(first.name || '')
                    return (
                      <button
                        type="button"
                        title={attList.length > 1 ? `View ${attList.length} Attachments` : (first.name || 'View Attachment')}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenAttachmentPreview(first.url, first.name, first.type)
                        }}
                        style={{
                          background: isDarkMode ? '#1e2025' : '#eef2ff',
                          border: `1px solid ${isDarkMode ? '#4f46e5' : '#c7d2fe'}`,
                          borderRadius: '8px',
                          padding: '0.35rem 0.65rem',
                          color: '#6366f1',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        {isImg ? (
                          <img
                            src={first.url}
                            alt=""
                            style={{ width: '16px', height: '16px', objectFit: 'cover', borderRadius: '3px' }}
                          />
                        ) : (
                          <Paperclip size={12} />
                        )}
                        <span>{attList.length > 1 ? `${attList.length} Files` : (isImg ? 'Image' : 'File')}</span>
                      </button>
                    )
                  })()}
                  <VoucherPrintBtn
                    onClick={(e) => {
                      e?.stopPropagation?.();
                      setSelectedJobForDetail(job);
                    }}
                    title={`Preview & Print Job Order PDF for ${job.title}`}
                    isDarkMode={isDarkMode}
                  />
                  <button
                    type="button"
                    title="Edit Job Order"
                    aria-label="Edit Job Order"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditModal(job);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: 'var(--text-muted, #8C8C8C)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                  >
                    <Pencil size={13} />
                  </button>
                  {(job.status || '').toLowerCase() === 'cancelled' && (
                    <button
                      type="button"
                      title="Restore Job Order"
                      aria-label="Restore Job Order"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRestoreJob(job);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: '#10b981',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>

                {/* Inset dashed separator */}
                <div style={{
                  marginLeft: '56px',
                  borderBottom: isDarkMode ? '1px dashed rgba(255,255,255,0.08)' : '1px dashed rgba(0,0,0,0.08)'
                }} />
              </div>
            );
          })}
        </div>
      ) : (
        /* Desktop Table View */
        <div style={{
          background: cardBg,
          border: `1px solid ${borderColor}`,
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
          width: '100%',
          boxSizing: 'border-box'
        }}>
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
              <thead>
                <tr style={{
                  borderBottom: `1px solid ${borderColor}`,
                  background: isDarkMode ? '#141517' : '#f8fafc'
                }}>
                  <th style={{ padding: '10px 10px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '20%' }}>
                    JOB ORDER / TITLE
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '13%' }}>
                    CUSTOMER
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '9%' }}>
                    STATUS
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '11%' }}>
                    ESTIMATED TOTAL
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '11%' }}>
                    CUSTOMER PAID
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '11%' }} title="Due Amount (Customer Owed)">
                    DUE AMOUNT
                  </th>
                  <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: '9%' }}>
                    CREATED DATE
                  </th>
                  <th style={{ padding: '10px 18px 10px 8px', fontSize: '11px', fontWeight: '500', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right', whiteSpace: 'nowrap', width: '18%', minWidth: '190px' }}>
                    ACTIONS
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedJobOrders.map((job, idx) => {
                  const total = parseFloat(job.total_amount) || 0
                  const paid = parseFloat(job.paid_amount) || 0
                  const bal = parseFloat(job.due_amount != null ? job.due_amount : job.balance)
                  const due = !isNaN(bal) ? bal : Math.max(0, total - paid)
                  const hasDue = due > 0.01
                  const orderIdCode = formatJobRef(job.order_id || `JOB${job.id.toString().padStart(4, '0')}`)
                  const editCount = Number(job.edit_count || 0)
                  const isEdited = Boolean(job.is_edited || editCount > 0)
                  
                  const statusNormalized = String(job.status || '').toLowerCase().trim()
                  const statusTone = (statusNormalized === 'in progress' || statusNormalized === 'in_progress')
                    ? 'ink'
                    : statusNormalized === 'pending'
                    ? 'warning'
                    : (statusNormalized === 'completed' || statusNormalized === 'done' || statusNormalized === 'settled')
                    ? 'success'
                    : 'muted'

                  return (
                    <tr
                      key={job.id || idx}
                      className="cred-table-row"
                      style={{
                        borderBottom: `1px solid ${borderColor}`,
                        cursor: 'pointer'
                      }}
                      onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
                    >
                      {/* Job Order / Title (Two-line cell: title ink, id muted below, no boxed id) */}
                      <td style={{ padding: '8px 8px', verticalAlign: 'middle' }}>
                        <div className="cred-cell-2l">
                          <span className="cred-cell-2l__primary" title={job.title} style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {job.title}
                          </span>
                          <span className="cred-cell-2l__secondary">
                            {isEdited ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setHistoryJob(job)
                                }}
                                title={`Edited ${editCount || 1} time${(editCount || 1) > 1 ? 's' : ''} — Click to view edit history`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  font: 'inherit',
                                  fontWeight: 600,
                                  color: isDarkMode ? '#fbbf24' : '#b45309',
                                  cursor: 'pointer',
                                  textDecoration: 'underline',
                                  textDecorationStyle: 'dotted',
                                  textUnderlineOffset: '2px'
                                }}
                              >
                                <span>{orderIdCode}</span>
                                <History size={11} />
                              </button>
                            ) : (
                              orderIdCode
                            )}
                            {job.project_name ? ` • ${job.project_name}` : ''}
                          </span>
                        </div>
                      </td>

                      {/* Customer */}
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', color: textPrimary, fontWeight: '600', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                          <div style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: isDarkMode ? '#1e2024' : '#e2e8f0',
                            color: textPrimary,
                            fontWeight: '700',
                            fontSize: '0.72rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            {((job.customer_name || 'C').charAt(0)).toUpperCase()}
                          </div>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '130px' }} title={job.customer_name}>
                            {job.customer_name || '—'}
                          </span>
                        </div>
                      </td>

                      {/* Status (CredStatus: inline minimal dropdown) */}
                      <td
                        onClick={(e) => e.stopPropagation()}
                        style={{ padding: '8px 8px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}
                      >
                        <InlineJobStatusSelect
                          job={job}
                          currentUser={currentUser}
                          isAdmin={isAdmin}
                          isSaving={updatingStatusId === job.id}
                          onChange={handleInlineStatusChange}
                        >
                          <CredStatus tone={statusTone} label={job.status} />
                        </InlineJobStatusSelect>
                      </td>

                      {/* Estimated Total (Ink) */}
                      <td style={{ padding: '8px 8px', fontSize: '0.84rem', fontWeight: '500', color: textPrimary, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                        SAR {safeFormatAmount(total)}
                      </td>

                      {/* Customer Paid (Ink, remove blue) */}
                      <td style={{ padding: '8px 8px', fontSize: '0.84rem', fontWeight: '500', color: textPrimary, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                        SAR {safeFormatAmount(paid)}
                      </td>

                      {/* Due Amount (Customer Owed) */}
                      <td style={{ padding: '8px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {hasDue ? (
                          <span style={{ fontSize: '0.84rem', fontWeight: '500', color: 'var(--dot-danger, #E5482E)' }}>
                            SAR {safeFormatAmount(due)}
                          </span>
                        ) : (
                          <div className="cred-cell-2l">
                            <span className="cred-cell-2l__primary" style={{ fontSize: '0.84rem', fontWeight: '500' }}>
                              SAR 0.00
                            </span>
                            <span className="cred-cell-2l__secondary">
                              settled
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Created Date */}
                      <td style={{ padding: '8px 8px', fontSize: '0.76rem', color: textMuted, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                        {job.created_at ? job.created_at.split('T')[0] : '—'}
                      </td>

                      {/* Actions ("receive payment" row text action, CredRowIconButton for edit & delete) */}
                      <td style={{ padding: '8px 18px 8px 8px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'middle', width: '18%', minWidth: '190px' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', whiteSpace: 'nowrap' }}>

                          <CredRowIconButton
                            title="View Job Order & Contract Details"
                            ariaLabel="View Details"
                            onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
                          >
                            <Eye size={13} />
                          </CredRowIconButton>

                          <VoucherPrintBtn
                            onClick={(e) => {
                              e?.stopPropagation?.()
                              setSelectedJobForDetail(job)
                            }}
                            title={`Preview & Print Job Order PDF for ${job.title}`}
                            isDarkMode={isDarkMode}
                          />
                          {(() => {
                            const attList = Array.isArray(job.attachments) && job.attachments.length > 0
                              ? job.attachments
                              : (Array.isArray(job.custom_fields?.attachments) && job.custom_fields.attachments.length > 0
                                  ? job.custom_fields.attachments
                                  : ((job.attachment || job.custom_fields?.attachment) ? [{
                                      url: job.attachment || job.custom_fields?.attachment,
                                      name: job.attachment_name || job.custom_fields?.attachment_name || '',
                                      type: job.attachment_type || job.custom_fields?.attachment_type || ''
                                    }] : []))
                            if (attList.length === 0) return null
                            const first = attList[0]
                            return (
                              <CredRowIconButton
                                title={attList.length > 1 ? `View ${attList.length} Attachments` : (first.name || 'View Attachment')}
                                ariaLabel="View Attachment"
                                onClick={() => handleOpenAttachmentPreview(first.url, first.name, first.type)}
                              >
                                <Paperclip size={13} />
                              </CredRowIconButton>
                            )
                          })()}
                          <CredRowIconButton
                            title="Edit Job Order"
                            ariaLabel="Edit Job Order"
                            onClick={() => handleOpenEditModal(job)}
                          >
                            <Pencil size={13} />
                          </CredRowIconButton>

                          {(job.status || '').toLowerCase() === 'cancelled' && (
                            <CredRowIconButton
                              title="Restore Job Order"
                              ariaLabel="Restore Job Order"
                              onClick={() => handleRestoreJob(job)}
                              style={{ color: '#10b981' }}
                            >
                              <RotateCcw size={13} />
                            </CredRowIconButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAGINATION (Directly below table/list, 16px gap, outside table card) */}
      <CredPagination
        page={jobOrdersPage}
        totalPages={totalJobOrdersPages}
        rangeStart={jobOrdersRangeStart}
        rangeEnd={jobOrdersRangeEnd}
        total={totalJobOrdersCount}
        onPageChange={setJobOrdersPage}
        isMobile={effectiveIsMobile}
      />

      {/* ========================================================= */}
      {/* Attachment Preview Modal */}
      {previewAttachment && (
        <Modal
          isOpen={true}
          onClose={() => setPreviewAttachment(null)}
          title={previewAttachment.name || 'Attachment Preview'}
          maxWidth="720px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
            <div style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              background: isDarkMode ? '#1e2025' : '#f8fafc',
              borderRadius: '12px',
              padding: '0.75rem',
              border: isDarkMode ? '1px solid #2d3139' : '1px solid #e2e8f0',
              overflow: 'hidden'
            }}>
              {previewAttachment.type?.includes('pdf') || previewAttachment.name?.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewAttachment.blobUrl || previewAttachment.dataUrl}
                  style={{ width: '100%', height: '65vh', border: 'none', borderRadius: '8px' }}
                  title={previewAttachment.name}
                />
              ) : (
                <img
                  src={previewAttachment.blobUrl || previewAttachment.dataUrl}
                  alt={previewAttachment.name}
                  style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: '8px' }}
                />
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', gap: '8px' }}>
              <a
                href={previewAttachment.blobUrl || previewAttachment.dataUrl}
                download={previewAttachment.name || 'attachment'}
                className="cred-action-btn"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 600,
                  textDecoration: 'none',
                  background: isDarkMode ? '#282a2e' : '#f1f5f9',
                  color: isDarkMode ? '#f1f5f9' : '#0f172a',
                  border: isDarkMode ? '1px solid #374151' : '1px solid #cbd5e1'
                }}
              >
                Download
              </a>
            </div>
          </div>
        </Modal>
      )}

      {/* ADD / EDIT JOB ORDER MODAL — uses shared JobOrderModal component */}
      {/* ========================================================= */}
      <JobOrderModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setEditingJob(null)
        }}
        editingJob={editingJob}
        existingJobs={jobOrders || []}
        currentUser={currentUser}
        onSuccess={(savedJob, isNew) => {
          if (isNew) {
            setJobOrders(prev => [savedJob, ...prev])
          } else {
            setJobOrders(prev => prev.map(j => j.id === savedJob.id ? { ...j, ...savedJob } : j))
          }
          setEditingJob(null)
          fetchJobOrders(true)
          fetchJobSummary()
        }}
      />

      {/* JOB ORDER DETAIL / PDF VIEW MODAL */}
      {selectedJobForDetail && (
        <JobOrderDetailModal
          isOpen={!!selectedJobForDetail}
          onClose={() => setSelectedJobForDetail(null)}
          job={selectedJobForDetail}
          currentUser={currentUser}
          isDarkMode={isDarkMode}
          onUpdateJob={(updated) => {
            setJobOrders(prev => prev.map(j => j.id === updated.id ? { ...j, ...updated } : j))
            setSelectedJobForDetail(prev => prev && prev.id === updated.id ? { ...prev, ...updated } : prev)
            fetchJobSummary()
          }}
          onEditOrder={(job) => {
            setSelectedJobForDetail(null)
            handleOpenEditModal(job)
          }}
          onCancelOrder={(job) => {
            setSelectedJobForDetail(null)
            handleCancelJob(job)
          }}
          onApproveCancellation={(job) => {
            setSelectedJobForDetail(null)
            handleApproveCancellation(job)
          }}
          onRejectCancellation={(job) => {
            setSelectedJobForDetail(null)
            handleRejectCancellation(job)
          }}
          onRestoreOrder={(job) => {
            setSelectedJobForDetail(null)
            handleRestoreJob(job)
          }}
        />
      )}

      {/* ========================================================= */}
      {/* RECEIVE CUSTOMER PAYMENT MODAL                            */}
      {/* ========================================================= */}
      {isPaymentModalOpen && selectedJobForPayment && typeof document !== 'undefined' && createPortal(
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
            width: '100%',
            height: '100%',
            background: isDarkMode ? 'rgba(0, 0, 0, 0.75)' : 'rgba(11, 27, 68, 0.50)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: effectiveIsMobile ? 'flex-end' : 'center',
            justifyContent: 'center',
            padding: effectiveIsMobile ? 0 : '2rem 1rem',
            boxSizing: 'border-box',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch'
          }}
        >
          <div
            className="modal-container cb-expense-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: cardBg,
              colorScheme: isDarkMode ? 'dark' : 'light',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '24px',
              padding: effectiveIsMobile 
                ? '0.75rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom, 16px)) 1.25rem' 
                : '2rem 2.25rem',
              boxShadow: '0 20px 48px rgba(0, 0, 0, 0.16)',
              maxWidth: effectiveIsMobile ? '100%' : '540px',
              width: '100%',
              maxHeight: effectiveIsMobile ? '90vh' : 'calc(100vh - 3.5rem)',
              overflowX: 'hidden',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              position: 'relative',
              margin: effectiveIsMobile ? 0 : 'auto',
              boxSizing: 'border-box',
              overscrollBehavior: 'contain',
              touchAction: 'pan-y'
            }}
          >
            {/* Close Button Top Right */}
            <button
              type="button"
              onClick={() => setIsPaymentModalOpen(false)}
              style={{
                position: 'absolute',
                top: effectiveIsMobile ? '1rem' : '1.5rem',
                right: effectiveIsMobile ? '1rem' : '1.5rem',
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
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 8px', borderRadius: '6px', background: '#ecfdf5', color: '#059669', fontSize: '0.75rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                <CreditCard size={12} /> Receive Customer Payment
              </div>
              <h3 style={{
                fontSize: '1.25rem',
                fontWeight: '800',
                color: textPrimary,
                margin: '0 0 0.25rem',
                letterSpacing: '-0.02em'
              }}>
                {selectedJobForPayment.title}
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: textMuted }}>
                Customer: <strong>{selectedJobForPayment.customer_name || 'Customer'}</strong> • Job: <strong>{selectedJobForPayment.order_id || `#${selectedJobForPayment.id}`}</strong>
              </p>
            </div>

            {/* Quick Balance Overview */}
            {(() => {
              const est = parseFloat(selectedJobForPayment.total_amount) || 0
              const paid = parseFloat(selectedJobForPayment.paid_amount) || 0
              const due = parseFloat(selectedJobForPayment.due_amount != null ? selectedJobForPayment.due_amount : selectedJobForPayment.balance) || Math.max(0, est - paid)
              return (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '0.5rem',
                  padding: '0.65rem 0.85rem',
                  background: isDarkMode ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                  border: `1px solid ${borderColor}`,
                  borderRadius: '12px',
                  marginBottom: '1rem',
                  textAlign: 'center'
                }}>
                  <div>
                    <div style={{ fontSize: '0.65rem', color: textMuted, fontWeight: '700', textTransform: 'uppercase' }}>Estimated Total</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '800', color: textPrimary, marginTop: '2px' }}>
                      SAR {safeFormatAmount(est)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.65rem', color: '#10b981', fontWeight: '700', textTransform: 'uppercase' }}>Customer Paid</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '800', color: '#10b981', marginTop: '2px' }}>
                      SAR {safeFormatAmount(paid)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.65rem', color: due > 0 ? '#ef4444' : '#10b981', fontWeight: '700', textTransform: 'uppercase' }}>Due Amount</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '800', color: due > 0 ? '#ef4444' : '#10b981', marginTop: '2px' }}>
                      SAR {safeFormatAmount(due)}
                    </div>
                  </div>
                </div>
              )
            })()}

            {paymentError && (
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
                {paymentError}
              </div>
            )}

            <form onSubmit={handleSavePayment} autoComplete="off">
              {/* Payment Amount & Date */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label style={{ ...fieldLabelStyle, marginBottom: 0 }}>Amount (SAR) *</label>
                    {(() => {
                      const est = parseFloat(selectedJobForPayment.total_amount) || 0
                      const paid = parseFloat(selectedJobForPayment.paid_amount) || 0
                      const due = parseFloat(selectedJobForPayment.due_amount != null ? selectedJobForPayment.due_amount : selectedJobForPayment.balance) || Math.max(0, est - paid)
                      return due > 0 ? (
                        <button
                          type="button"
                          onClick={() => setPaymentFormData(prev => ({ ...prev, amount: due.toFixed(2) }))}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: '#10b981',
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            textDecoration: 'underline'
                          }}
                        >
                          Fill Full Due ({safeFormatAmount(due)})
                        </button>
                      ) : null
                    })()}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={paymentFormData.amount}
                    onChange={(e) => setPaymentFormData(prev => ({ ...prev, amount: e.target.value }))}
                    placeholder="0.00"
                    style={inputControlStyle}
                    autoFocus
                  />
                </div>
                <div>
                  <label style={fieldLabelStyle}>Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={paymentFormData.date}
                    onChange={(e) => setPaymentFormData(prev => ({ ...prev, date: e.target.value }))}
                    style={inputControlStyle}
                  />
                </div>
              </div>

              {/* Payment Account Selection */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                <div>
                  <label style={fieldLabelStyle}>Account Type *</label>
                  <select
                    value={paymentFormData.account_type}
                    onChange={(e) => {
                      const type = e.target.value
                      setPaymentFormData(prev => ({
                        ...prev,
                        account_type: type,
                        selected_account_id: type === 'bank' ? (banks[0]?.id || '') : (pettyCashAccounts[0]?.id || '')
                      }))
                    }}
                    style={{ ...inputControlStyle, cursor: 'pointer' }}
                  >
                    <option value="pca">Petty Cash Account</option>
                    <option value="bank">Bank Account</option>
                  </select>
                </div>
                <div>
                  <label style={fieldLabelStyle}>Destination Account *</label>
                  <select
                    required
                    value={paymentFormData.selected_account_id}
                    onChange={(e) => setPaymentFormData(prev => ({ ...prev, selected_account_id: e.target.value }))}
                    style={{ ...inputControlStyle, cursor: 'pointer' }}
                  >
                    {paymentFormData.account_type === 'bank' ? (
                      banks.map(b => (
                        <option key={b.id} value={b.id}>{b.bank_name || b.account_name} ({safeFormatAmount(b.balance)} SAR)</option>
                      ))
                    ) : (
                      pettyCashAccounts.map(p => (
                        <option key={p.id} value={p.id}>{p.name} ({safeFormatAmount(p.balance)} SAR)</option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {/* Cashbook Selection */}
              {cashbooks && cashbooks.length > 0 && (
                <div style={{ marginBottom: '1rem' }}>
                  <label style={fieldLabelStyle}>Cashbook</label>
                  <select
                    value={paymentFormData.cashbook}
                    onChange={(e) => setPaymentFormData(prev => ({ ...prev, cashbook: e.target.value }))}
                    style={{ ...inputControlStyle, cursor: 'pointer' }}
                  >
                    <option value="">Default Cashbook</option>
                    {cashbooks.map(cb => (
                      <option key={cb.id} value={cb.id}>{cb.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Remark */}
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={fieldLabelStyle}>Remark / Note</label>
                <input
                  type="text"
                  value={paymentFormData.remark}
                  onChange={(e) => setPaymentFormData(prev => ({ ...prev, remark: e.target.value }))}
                  placeholder="e.g. Received partial payment for phase 1"
                  style={inputControlStyle}
                />
              </div>

              {/* Modal Action Buttons */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '0.65rem',
                marginTop: '1.5rem',
                paddingTop: '1rem',
                borderTop: `1px solid ${borderColor}`
              }}>
                <button
                  type="button"
                  className="cred-modal-cancel-btn"
                  onClick={() => setIsPaymentModalOpen(false)}
                  disabled={paymentSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cred-modal-submit-btn"
                  disabled={paymentSubmitting}
                >
                  {paymentSubmitting ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Recording...</span>
                    </>
                  ) : (
                    <span>Record Payment</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Quick Customer Creation Modal */}
      <Modal
        className="cred-modal-shell"
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        title="Add New Customer"
        maxWidth="480px"
      >
        <form onSubmit={handleCreateCustomer}>
          <div style={{ marginBottom: '0.85rem' }}>
            <label style={fieldLabelStyle}>Customer / Client Name *</label>
            <input
              type="text"
              required
              value={customerForm.name}
              onChange={(e) => setCustomerForm(prev => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Abdullah Al-Otaibi"
              style={inputControlStyle}
              autoFocus
            />
          </div>

          <div style={{ marginBottom: '0.85rem' }}>
            <label style={fieldLabelStyle}>Company / Organization (Optional)</label>
            <input
              type="text"
              value={customerForm.company_name}
              onChange={(e) => setCustomerForm(prev => ({ ...prev, company_name: e.target.value }))}
              placeholder="e.g. Al-Arab Est."
              style={inputControlStyle}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <label style={fieldLabelStyle}>Phone Number</label>
              <input
                type="text"
                value={customerForm.phone}
                onChange={(e) => setCustomerForm(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="e.g. +966 50 123 4567"
                style={inputControlStyle}
              />
            </div>
            <div>
              <label style={fieldLabelStyle}>Email Address</label>
              <input
                type="email"
                value={customerForm.email}
                onChange={(e) => setCustomerForm(prev => ({ ...prev, email: e.target.value }))}
                placeholder="e.g. client@email.com"
                style={inputControlStyle}
              />
            </div>
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            paddingTop: '0.85rem',
            borderTop: `1px solid ${borderColor}`
          }}>
            <button
              type="button"
              onClick={() => setIsCustomerModalOpen(false)}
              disabled={submittingCustomer}
              style={{
                background: isDarkMode ? '#1e2025' : '#f1f5f9',
                color: textPrimary,
                border: 'none',
                borderRadius: '10px',
                padding: '0.6rem 1.15rem',
                fontWeight: '600',
                fontSize: '0.85rem',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingCustomer}
              style={{
                background: 'var(--primary, #5B4BDB)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.6rem 1.35rem',
                fontWeight: '700',
                fontSize: '0.85rem',
                cursor: submittingCustomer ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              {submittingCustomer ? (
                <>
                  <RefreshCw size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save Customer</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      <JobOrderEditHistoryModal
        job={historyJob}
        isOpen={Boolean(historyJob)}
        onClose={() => setHistoryJob(null)}
        isDarkMode={isDarkMode}
        onOpenJobDetail={(target) => navigate(`/jobs/${target.id}?from=officebook`)}
      />

    </div>
  )
}
