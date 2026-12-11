import { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate, useSearchParams, useOutletContext, Link } from 'react-router-dom'
import {
  ArrowLeft,
  RefreshCw,
  Download,
  Printer,
  Edit3,
  User,
  Building2,
  FolderKanban,
  FileText,
  Receipt,
  TrendingUp,
  TrendingDown,
  Wallet,
  CreditCard,
  Calendar,
  Paperclip,
  ExternalLink,
  Store,
  History
} from 'lucide-react'
import api from '../api'
import { CredAnimatedTabs } from '../components/cashbook/cred/CredAnimatedTabs'
import CredPagination from '../components/cashbook/cred/CredPagination'
import CredSearchInput from '../components/cashbook/cred/CredSearchInput'
import CredStatus from '../components/cashbook/cred/CredStatus'
import PageHeaderButton from '../components/common/PageHeaderButton'
import SkeletonLoader from '../components/common/SkeletonLoader'
import Modal from '../components/common/Modal'
import AppShell from '../components/cashbook/cred/AppShell'
import { useTheme } from '../contexts/ThemeContext'
import { showError } from '../utils/swal'

const JobOrderModal = lazy(() => import('../components/jobs/JobOrderModal'))
const JobOrderDetailModal = lazy(() => import('../components/jobs/JobOrderDetailModal'))
const JobOrderEditHistoryModal = lazy(() => import('../components/jobs/JobOrderEditHistoryModal'))

const STATUS_TONE_MAP = {
  accepted: 'success',
  completed: 'success',
  'in progress': 'warning',
  pending: 'muted',
  cancelled: 'danger',
}

const formatDate = (value) => {
  if (!value) return '—'
  const dt = new Date(value)
  if (Number.isNaN(dt.getTime())) return String(value)
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const getAttachmentsList = (job) => {
  if (!job) return []
  const list = []
  if (Array.isArray(job.attachments)) {
    job.attachments.forEach((att, idx) => {
      const url = att.file_url || att.url || att.file || ''
      if (url || att.has_blob) {
        list.push({
          id: att.id || `att-${idx}`,
          name: att.file_name || att.name || `Attachment ${idx + 1}`,
          url,
          type: att.file_type || att.type || '',
          has_blob: Boolean(att.has_blob),
        })
      }
    })
  }
  const legacyUrl = job.attachment_url || (typeof job.attachment === 'string' ? job.attachment : '')
  if (legacyUrl && !list.some((x) => x.url === legacyUrl)) {
    list.push({
      id: 'legacy-att',
      name: job.attachment_name || legacyUrl.split('/').pop() || 'Attachment',
      url: legacyUrl,
      type: '',
    })
  }
  return list
}

const getLinkedProjectTitle = (job) => {
  if (!job) return ''
  if (job.linked_project_details?.title) return job.linked_project_details.title
  if (job.project_name) {
    return typeof job.project_name === 'object' ? (job.project_name.title || '') : String(job.project_name)
  }
  if (job.linked_project && typeof job.linked_project === 'object') {
    return job.linked_project.title || ''
  }
  return ''
}

export default function JobOrderDetail({ currentUser = null }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const outletCtx = useOutletContext() || {}
  const { isDarkMode } = useTheme()

  const resolvedUser = outletCtx.currentUser || currentUser
  const fromSource = searchParams.get('from') || ''
  const isOfficebookOrigin = fromSource === 'officebook' || fromSource === 'cashbook'
  const currentTab = searchParams.get('tab') || 'overview'

  const [loading, setLoading] = useState(true)
  const [details, setDetails] = useState(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false)
  const [fullJobForEdit, setFullJobForEdit] = useState(null)
  const [previewAtt, setPreviewAtt] = useState(null)
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  ))

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const [vendorSearch, setVendorSearch] = useState('')
  const [expenseSearch, setExpenseSearch] = useState('')
  const [expenseSourceFilter, setExpenseSourceFilter] = useState('all')
  const [expensePage, setExpensePage] = useState(1)
  const pageSize = 15

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await api.get(`job-orders/${id}/financial-details/`)
      setDetails(res.data)
      setFullJobForEdit(null)
    } catch (err) {
      console.error('Failed to load job order details:', err)
      showError('Load Failed', 'Could not load job order financial details.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const formatCurrency = useCallback((amt, withSign = false) => {
    const val = parseFloat(amt || 0)
    const formatted = Math.abs(val).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    if (withSign && val < 0) return `- SAR ${formatted}`
    return `SAR ${formatted}`
  }, [])

  const handleBack = () => {
    if (fromSource === 'officebook' || fromSource === 'cashbook') {
      navigate('/officebook?tab=job_orders')
    } else {
      navigate('/jobs')
    }
  }

  const handleTabChange = (tabId) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tabId)
    setSearchParams(next, { replace: true })
  }

  const handlePdfAction = async (mode = 'download') => {
    if (!details?.job?.id) return
    try {
      setPdfBusy(true)
      const res = await api.get(`job-orders/${details.job.id}/pdf/`, { responseType: 'blob' })
      const blob = new Blob([res.data], { type: 'application/pdf' })
      const url = window.URL.createObjectURL(blob)
      if (mode === 'print') {
        const iframe = document.createElement('iframe')
        iframe.style.display = 'none'
        iframe.src = url
        document.body.appendChild(iframe)
        iframe.onload = () => {
          setTimeout(() => {
            iframe.contentWindow?.print()
          }, 250)
        }
      } else {
        const link = document.createElement('a')
        link.href = url
        const ref = details.job.order_id || `JOB${details.job.id}`
        link.download = `job_order_${ref}.pdf`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
      }
    } catch (err) {
      showError('PDF Error', 'Could not generate Job Order PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  const handleOpenEdit = async () => {
    setEditModalOpen(true)
    if (!fullJobForEdit) {
      try {
        const res = await api.get(`job-orders/${id}/`)
        if (res.data) setFullJobForEdit(res.data)
      } catch (e) {}
    }
  }

  const handleOpenAttachment = async (att) => {
    if (att.url) {
      setPreviewAtt(att)
      return
    }
    try {
      const res = await api.get(`job-orders/${id}/`)
      const fullAtts = Array.isArray(res.data?.attachments) ? res.data.attachments : []
      const matched = fullAtts.find((x) => (x.name || x.file_name) === att.name) || fullAtts[0]
      const url = matched?.url || matched?.file_url || res.data?.attachment || ''
      if (url) {
        setPreviewAtt({ ...att, url })
      } else {
        showError('Preview Unavailable', 'Attachment URL could not be loaded.')
      }
    } catch (e) {
      showError('Preview Unavailable', 'Could not load attachment.')
    }
  }

  const job = details?.job || null
  const summary = details?.summary || {}
  const vendors = details?.vendors || []
  const expenses = details?.expenses || []
  const customerPayments = details?.customer_payments || []

  const attachments = useMemo(() => getAttachmentsList(job), [job])
  const linkedProjectTitle = useMemo(() => getLinkedProjectTitle(job), [job])

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase()
    if (!q) return vendors
    return vendors.filter((v) =>
      [v.name, v.company_name, v.phone, v.business_group]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    )
  }, [vendors, vendorSearch])

  const filteredExpenses = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase()
    return expenses.filter((item) => {
      if (expenseSourceFilter === 'bills' && !['expense'].includes(item.source)) return false
      if (expenseSourceFilter === 'labour' && item.source !== 'labour') return false
      if (expenseSourceFilter === 'payouts' && !['vendor_payment', 'cashbook'].includes(item.source)) return false
      if (!q) return true
      return [item.type, item.category, item.description, item.vendor_name, item.worker_name]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    })
  }, [expenses, expenseSearch, expenseSourceFilter])

  const totalExpensePages = Math.max(1, Math.ceil(filteredExpenses.length / pageSize))
  const safeExpensePage = Math.min(expensePage, totalExpensePages)
  const paginatedExpenses = useMemo(() => {
    const start = (safeExpensePage - 1) * pageSize
    return filteredExpenses.slice(start, start + pageSize)
  }, [filteredExpenses, safeExpensePage])

  const outerPadding = isOfficebookOrigin
    ? (isMobile ? '12px 14px 84px' : '0')
    : (isMobile ? '0 0 1.5rem' : '0 0 3rem')

  const handleOfficebookNav = useCallback((dest, extraParams = {}) => {
    if (dest === 'HOME' || dest === 'home' || dest === 'ledger') {
      navigate('/officebook?tab=ledger')
    } else if (dest === 'BOOKS' || dest === 'books') {
      const bId = extraParams?.book || extraParams?.bookId
      navigate(bId ? `/officebook?tab=books&book=${encodeURIComponent(bId)}` : '/officebook?tab=books')
    } else if (dest === 'OVERVIEW' || dest === 'bank_dashboard') {
      navigate('/officebook?tab=bank_dashboard')
    } else if (dest === 'MORE' || dest === 'more') {
      navigate(isMobile ? '/officebook?tab=more' : '/officebook?tab=ledger')
    } else {
      navigate(`/officebook?tab=${encodeURIComponent(dest)}`)
    }
  }, [navigate, isMobile])

  const wrapWithShell = (content) => {
    if (!isOfficebookOrigin) return content
    return (
      <AppShell
        currentUser={resolvedUser}
        isMobile={isMobile}
        activeDestination="MORE"
        activeTab="job_orders"
        onSelectDestination={handleOfficebookNav}
        onNavigate={handleOfficebookNav}
        onQuickAdd={() => navigate('/officebook?tab=ledger')}
        onRefresh={fetchData}
        isRefreshing={loading}
        isDarkMode={outletCtx.isDarkMode ?? isDarkMode}
        onToggleTheme={outletCtx.onToggleTheme || (() => {})}
        onOpenMembers={() => navigate('/accounting/users')}
        onOpenRecycleBin={() => navigate('/officebook?tab=recycle_bin')}
        topBarProps={{
          currentUser: resolvedUser,
          isDarkMode: outletCtx.isDarkMode ?? isDarkMode,
          onToggleTheme: outletCtx.onToggleTheme,
          onLogout: outletCtx.onLogout,
        }}
      >
        {content}
      </AppShell>
    )
  }

  if (loading && !job) {
    return wrapWithShell(
      <div className="erp-page-container erp-page-transition" style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', boxSizing: 'border-box', padding: outerPadding }}>
        <SkeletonLoader rows={8} />
      </div>
    )
  }

  if (!job) {
    return wrapWithShell(
      <div className="erp-page-container erp-page-transition" style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', padding: outerPadding, textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted, #8C8C8C)', marginBottom: '1rem' }}>Job Order not found or you do not have access to view it.</p>
        <PageHeaderButton icon={ArrowLeft} label="Go Back" onClick={handleBack} />
      </div>
    )
  }

  const orderCode = job.order_id || `JOB${String(job.id).padStart(4, '0')}`
  const jobValue = parseFloat(summary.job_order_value || 0)
  const totalExpenses = parseFloat(summary.total_expenses || 0)
  const expensesPaid = parseFloat(summary.expenses_paid || 0)
  const expensesDue = parseFloat(summary.expenses_due || 0)
  const customerPaid = parseFloat(summary.customer_paid || 0)
  const customerBalance = parseFloat(summary.customer_balance || 0)
  const profit = parseFloat(summary.profit || 0)
  const marginPct = parseFloat(summary.margin_percentage || 0)
  const statusLower = String(job.status || 'Pending').toLowerCase()
  const isProfitable = profit >= 0

  const expenseSharePct = jobValue > 0 ? Math.min(100, Math.max(0, (totalExpenses / jobValue) * 100)) : (totalExpenses > 0 ? 100 : 0)
  const profitSharePct = jobValue > 0 && profit > 0 ? Math.min(100 - expenseSharePct, (profit / jobValue) * 100) : 0
  const collectionPct = jobValue > 0 ? Math.min(100, Math.max(0, (customerPaid / jobValue) * 100)) : 0

  const tabs = [
    { id: 'overview', label: 'overview' },
    { id: 'vendors', label: `linked vendors (${vendors.length})` },
    { id: 'expenses', label: `expenses (${expenses.length})` },
    { id: 'receipts', label: `customer receipts (${customerPayments.length})` },
  ]

  const cardStyle = {
    background: 'var(--card-bg, #FFFFFF)',
    border: '1px solid var(--border, #E4E4E4)',
    borderRadius: isMobile ? '16px' : '20px',
    padding: isMobile ? '14px 15px' : '18px 20px',
    boxSizing: 'border-box',
  }

  const mobileRowCardStyle = {
    padding: '13px 14px',
    borderBottom: '1px solid var(--border, #EFEFEF)',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  }

  const tableContainerStyle = {
    background: 'var(--card-bg, #FFFFFF)',
    border: '1px solid var(--border, #E4E4E4)',
    borderRadius: '18px',
    overflow: 'hidden',
  }

  const thStyle = {
    padding: '12px 16px',
    textAlign: 'left',
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--text-muted, #8C8C8C)',
    borderBottom: '1px solid var(--border, #E4E4E4)',
    background: isDarkMode ? 'rgba(255,255,255,0.02)' : '#FAFAFA',
    whiteSpace: 'nowrap',
  }

  const tdStyle = {
    padding: '13px 16px',
    fontSize: '13px',
    color: 'var(--text, #0A0A0A)',
    borderBottom: '1px solid var(--border, #F0F0F0)',
    verticalAlign: 'middle',
  }

  return wrapWithShell(
    <div className="erp-page-container erp-page-transition" style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', boxSizing: 'border-box', padding: outerPadding }}>
      {/* Header & Navigation */}
      <div
        className="job-detail-header"
        style={{
          marginBottom: isMobile ? '1rem' : '1.35rem',
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'stretch' : 'center',
          flexWrap: 'wrap',
          gap: isMobile ? '12px' : '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '10px' : '14px', minWidth: 0, flex: isMobile ? '0 0 auto' : '1 1 280px' }}>
          <button
            type="button"
            onClick={handleBack}
            title={(fromSource === 'officebook' || fromSource === 'cashbook') ? 'Back to Office Book Job Orders' : 'Back to Job Orders'}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '12px',
              border: '1px solid var(--border, #E4E4E4)',
              background: 'var(--card-bg, #FFFFFF)',
              color: 'var(--text, #0A0A0A)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={16} />
          </button>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {(job.is_edited || Number(job.edit_count || 0) > 0) ? (
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(true)}
                  title={`Edited ${job.edit_count || 1} time${(job.edit_count || 1) > 1 ? 's' : ''} — Click to view edit history`}
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '3px 9px',
                    borderRadius: '7px',
                    border: isDarkMode ? '1px solid rgba(251, 191, 36, 0.35)' : '1px solid #fde68a',
                    background: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#fef3c7',
                    color: isDarkMode ? '#fbbf24' : '#b45309',
                    fontVariantNumeric: 'tabular-nums',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    cursor: 'pointer'
                  }}
                >
                  <span>#{orderCode}</span>
                  <History size={12} />
                </button>
              ) : (
                <span style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: '7px',
                  background: isDarkMode ? 'rgba(255,255,255,0.08)' : '#F4F4F5',
                  color: 'var(--text, #0A0A0A)',
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  #{orderCode}
                </span>
              )}
              <h2 style={{ fontSize: isMobile ? '18px' : '22px', lineHeight: 1.25, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text, #0A0A0A)', margin: 0, wordBreak: 'break-word' }}>
                {job.title}
              </h2>
              <CredStatus tone={STATUS_TONE_MAP[statusLower] || 'muted'} label={job.status || 'Pending'} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px 14px', marginTop: '5px', flexWrap: 'wrap', fontSize: '12.5px', color: 'var(--text-muted, #8C8C8C)' }}>
              {job.customer && (
                <Link
                  to={`/accounting/customers/${job.customer}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'none' }}
                >
                  <User size={13} />
                  <span>{job.customer_name || 'Customer'}</span>
                  <ExternalLink size={11} style={{ opacity: 0.55 }} />
                </Link>
              )}
              {linkedProjectTitle && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FolderKanban size={13} />
                  {linkedProjectTitle}
                </span>
              )}
              {job.invoice_number && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FileText size={13} />
                  Inv: {job.invoice_number}
                </span>
              )}
              {job.quotation_number && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Receipt size={13} />
                  Quote: {job.quotation_number}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Calendar size={13} />
                Created: {formatDate(job.created_at)}
              </span>
            </div>
          </div>
        </div>

        <div style={isMobile ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', width: '100%' } : { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}>
          <PageHeaderButton icon={RefreshCw} label={loading ? 'Refreshing...' : 'Refresh'} onClick={fetchData} disabled={loading} style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          <PageHeaderButton icon={Edit3} label="Edit Job Order" onClick={handleOpenEdit} style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          <PageHeaderButton icon={Printer} label="Print" onClick={() => setPdfPreviewOpen(true)} style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          <PageHeaderButton icon={Download} label={pdfBusy ? 'Generating...' : 'Download PDF'} onClick={() => handlePdfAction('download')} disabled={pdfBusy} variant="primary" style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
        </div>
      </div>

      {/* Top Financial KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(175px, 1fr))', gap: isMobile ? '10px' : '14px', marginBottom: '1.25rem' }}>
        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)' }}>Job Order Value</span>
            <Wallet size={15} style={{ color: 'var(--text-muted, #8C8C8C)' }} />
          </div>
          <div style={{ fontSize: 'clamp(17px, 1.5vw, 23px)', lineHeight: 1.25, fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {formatCurrency(jobValue)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '8px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 10px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Received: {formatCurrency(customerPaid)}</span>
            <span style={{ whiteSpace: 'nowrap', color: customerBalance > 0 ? '#f59e0b' : '#10b981', fontWeight: 500 }}>
              Due: {formatCurrency(customerBalance)}
            </span>
          </div>
        </div>

        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)' }}>Total Expenses</span>
            <CreditCard size={15} style={{ color: '#ef4444' }} />
          </div>
          <div style={{ fontSize: 'clamp(17px, 1.5vw, 23px)', lineHeight: 1.25, fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {formatCurrency(totalExpenses)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '8px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 10px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Paid: {formatCurrency(expensesPaid)}</span>
            <span style={{ whiteSpace: 'nowrap', color: expensesDue > 0 ? '#ef4444' : 'var(--text-muted, #8C8C8C)', fontWeight: expensesDue > 0 ? 500 : 400 }}>
              Due: {formatCurrency(expensesDue)}
            </span>
          </div>
        </div>

        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)' }}>Net Profit</span>
            {isProfitable ? <TrendingUp size={15} style={{ color: '#10b981' }} /> : <TrendingDown size={15} style={{ color: '#ef4444' }} />}
          </div>
          <div style={{
            fontSize: 'clamp(17px, 1.5vw, 23px)',
            lineHeight: 1.25,
            fontWeight: 600,
            color: isProfitable ? '#10b981' : '#ef4444',
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}>
            {formatCurrency(profit, true)}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '8px' }}>
            Value minus total job expenses
          </div>
        </div>

        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)' }}>Profit Margin</span>
            <TrendingUp size={15} style={{ color: isProfitable ? '#10b981' : '#ef4444' }} />
          </div>
          <div style={{
            fontSize: 'clamp(17px, 1.5vw, 23px)',
            lineHeight: 1.25,
            fontWeight: 600,
            color: isProfitable ? '#10b981' : '#ef4444',
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}>
            {marginPct.toFixed(1)}%
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '8px' }}>
            {collectionPct.toFixed(0)}% of job value collected
          </div>
        </div>

        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gridColumn: isMobile ? 'span 2' : 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)' }}>Linked Vendors</span>
            <Store size={15} style={{ color: 'var(--text-muted, #8C8C8C)' }} />
          </div>
          <div style={{ fontSize: 'clamp(17px, 1.5vw, 23px)', lineHeight: 1.25, fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {vendors.length}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '8px' }}>
            {expenses.length} total cost {expenses.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ marginBottom: '1.25rem', overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
        <CredAnimatedTabs
          tabs={tabs}
          value={currentTab}
          onChange={handleTabChange}
          ariaLabel="Job order detail sections"
        />
      </div>

      {/* TAB: OVERVIEW */}
      {currentTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Visual Revenue vs Expenses vs Profit Split Bar */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                Financial Breakdown (Value vs Expenses vs Profit)
              </div>
              <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
                  Expenses ({jobValue > 0 ? ((totalExpenses / jobValue) * 100).toFixed(1) : '0.0'}%)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }} />
                  Profit ({marginPct.toFixed(1)}%)
                </span>
              </div>
            </div>

            <div style={{
              width: '100%',
              height: '12px',
              borderRadius: '999px',
              background: isDarkMode ? 'rgba(255,255,255,0.08)' : '#F4F4F5',
              overflow: 'hidden',
              display: 'flex',
            }}>
              <div style={{ width: `${expenseSharePct}%`, background: '#ef4444', height: '100%', transition: 'width 0.35s ease' }} />
              {profitSharePct > 0 && (
                <div style={{ width: `${profitSharePct}%`, background: '#10b981', height: '100%', transition: 'width 0.35s ease' }} />
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: isMobile ? '12px' : '16px', marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border, #EFEFEF)' }}>
              <div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Purchase & General Expenses</div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                  {formatCurrency(summary.purchase_expenses)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Labour & Vendor Costs</div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                  {formatCurrency(summary.vendor_labor_costs)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Direct Cashbook Outflows</div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                  {formatCurrency(summary.cashbook_direct_expenses)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Customer Collection</div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginTop: '2px', color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>
                  {formatCurrency(customerPaid)} <span style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 400 }}>({collectionPct.toFixed(0)}%)</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2-Column Overview Grid: Linked Vendors + Contract Details */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: isMobile ? '14px' : '18px', alignItems: 'stretch' }}>
            {/* Linked Vendors Preview Card */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                  Linked Vendors ({vendors.length})
                </div>
                {vendors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTabChange('vendors')}
                    style={{ background: 'none', border: 'none', fontSize: '12px', fontWeight: 500, color: 'var(--primary, #2563eb)', cursor: 'pointer', padding: 0 }}
                  >
                    View all
                  </button>
                )}
              </div>
              {vendors.length === 0 ? (
                <div style={{
                  flex: 1,
                  minHeight: '110px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  fontSize: '13px',
                  color: 'var(--text-muted, #8C8C8C)',
                  padding: '1.25rem',
                  borderRadius: '12px',
                  border: '1px dashed var(--border, #E4E4E4)',
                  background: isDarkMode ? 'rgba(255,255,255,0.015)' : '#FAFAFA',
                }}>
                  No vendors linked to this job order yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {vendors.slice(0, 5).map((v) => (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        border: '1px solid var(--border, #EFEFEF)',
                        background: isDarkMode ? 'rgba(255,255,255,0.02)' : '#FAFAFA',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <Link
                          to={`/accounting/vendors/${v.id}`}
                          style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text, #0A0A0A)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        >
                          <Building2 size={13} />
                          <span>{v.name}</span>
                        </Link>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                          {v.company_name || v.business_group || `${v.entries_count} ${v.entries_count === 1 ? 'entry' : 'entries'}`}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600 }}>{formatCurrency(v.total_billed)} billed</div>
                        <div style={{ fontSize: '11.5px', color: v.balance_due > 0 ? '#ef4444' : '#10b981' }}>
                          {v.balance_due > 0 ? `Due ${formatCurrency(v.balance_due)}` : `Paid ${formatCurrency(v.total_paid)}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Job Order Metadata & Scope Card */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', marginBottom: '14px' }}>
                Job Order Metadata & Notes
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '16px', rowGap: '14px', fontSize: '13px', alignItems: 'start' }}>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Customer</div>
                  <div style={{ fontWeight: 500, marginTop: '4px', minHeight: '20px', display: 'flex', alignItems: 'center' }}>
                    {job.customer ? (
                      <Link to={`/accounting/customers/${job.customer}`} style={{ color: 'var(--text, #0A0A0A)', textDecoration: 'underline' }}>
                        {job.customer_name}
                      </Link>
                    ) : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Status</div>
                  <div style={{ marginTop: '4px', minHeight: '20px', display: 'flex', alignItems: 'center' }}>
                    <CredStatus tone={STATUS_TONE_MAP[statusLower] || 'muted'} label={job.status || 'Pending'} />
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Created By</div>
                  <div style={{ fontWeight: 500, marginTop: '4px' }}>{job.created_by_name || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Accepted Date</div>
                  <div style={{ fontWeight: 500, marginTop: '4px' }}>{formatDate(job.accepted_at)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Invoice Number</div>
                  <div style={{ fontWeight: 500, marginTop: '4px' }}>{job.invoice_number || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Quotation Number</div>
                  <div style={{ fontWeight: 500, marginTop: '4px' }}>{job.quotation_number || '—'}</div>
                </div>
              </div>

              {job.description && (
                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border, #EFEFEF)' }}>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginBottom: '4px' }}>Description</div>
                  <div style={{ fontSize: '13px', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{job.description}</div>
                </div>
              )}

              {attachments.length > 0 && (
                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border, #EFEFEF)' }}>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginBottom: '8px' }}>Attachments ({attachments.length})</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => handleOpenAttachment(att)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border, #E4E4E4)',
                          background: isDarkMode ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                          color: 'var(--text, #0A0A0A)',
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        <Paperclip size={12} />
                        <span>{att.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Recent Expenses Preview */}
          <div style={tableContainerStyle}>
            <div style={{ padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border, #E4E4E4)' }}>
              <div style={{ fontSize: '14px', fontWeight: 600 }}>Recent Expenses Under This Job Order</div>
              {expenses.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleTabChange('expenses')}
                  style={{ background: 'none', border: 'none', fontSize: '12px', fontWeight: 500, color: 'var(--primary, #2563eb)', cursor: 'pointer', padding: 0 }}
                >
                  View all ({expenses.length})
                </button>
              )}
            </div>
            {expenses.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted, #8C8C8C)', fontSize: '13px' }}>
                No expenses recorded for this job order yet.
              </div>
            ) : isMobile ? (
              <div>
                {expenses.slice(0, 6).map((item) => (
                  <div key={item.id} style={mobileRowCardStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{item.type}{item.category ? ` · ${item.category}` : ''}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                          {formatDate(item.date)}
                          {item.vendor_id && (
                            <> · <Link to={`/accounting/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>{item.vendor_name}</Link></>
                          )}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{formatCurrency(item.billed_amount)}</div>
                        <div style={{ fontSize: '11.5px', color: item.due_amount > 0 ? '#ef4444' : '#10b981' }}>
                          {item.due_amount > 0 ? `Due ${formatCurrency(item.due_amount)}` : `Paid ${formatCurrency(item.paid_amount)}`}
                        </div>
                      </div>
                    </div>
                    {item.description && (
                      <div style={{ fontSize: '12.5px', color: 'var(--text-muted, #6B7280)' }}>{item.description}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Date</th>
                      <th style={thStyle}>Type & Category</th>
                      <th style={thStyle}>Vendor</th>
                      <th style={thStyle}>Description</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Billed</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Paid</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.slice(0, 6).map((item) => (
                      <tr key={item.id}>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{formatDate(item.date)}</td>
                        <td style={tdStyle}>
                          <div style={{ fontWeight: 500 }}>{item.type}</div>
                          {item.category && <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>{item.category}</div>}
                        </td>
                        <td style={tdStyle}>
                          {item.vendor_id ? (
                            <Link to={`/accounting/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>
                              {item.vendor_name}
                            </Link>
                          ) : (
                            <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                          )}
                        </td>
                        <td style={tdStyle}>{item.description || '—'}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(item.billed_amount)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(item.paid_amount)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: item.due_amount > 0 ? '#ef4444' : 'var(--text-muted, #8C8C8C)', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(item.due_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: LINKED VENDORS */}
      {currentTab === 'vendors' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ maxWidth: '340px' }}>
            <CredSearchInput
              value={vendorSearch}
              onChange={(val) => setVendorSearch(val)}
              placeholder="Search linked vendors..."
            />
          </div>

          <div style={tableContainerStyle}>
            {filteredVendors.length === 0 ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted, #8C8C8C)', fontSize: '13.5px' }}>
                No linked vendors match your search.
              </div>
            ) : isMobile ? (
              <div>
                {filteredVendors.map((v) => (
                  <div key={v.id} style={mobileRowCardStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div style={{ minWidth: 0 }}>
                        <Link
                          to={`/accounting/vendors/${v.id}`}
                          style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        >
                          <Building2 size={14} />
                          <span>{v.name}</span>
                        </Link>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                          {[v.company_name, v.phone, `${v.entries_count} ${v.entries_count === 1 ? 'entry' : 'entries'}`].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{formatCurrency(v.total_billed)}</div>
                        <div style={{ fontSize: '11.5px', color: '#10b981' }}>Paid {formatCurrency(v.total_paid)}</div>
                        <div style={{ fontSize: '11.5px', color: v.balance_due > 0 ? '#ef4444' : 'var(--text-muted, #8C8C8C)', fontWeight: v.balance_due > 0 ? 600 : 400 }}>
                          Due {formatCurrency(v.balance_due)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Vendor Name</th>
                      <th style={thStyle}>Company / Group</th>
                      <th style={thStyle}>Phone</th>
                      <th style={{ ...thStyle, textAlign: 'center' }}>Entries</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Total Billed</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Total Paid</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Remaining Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVendors.map((v) => (
                      <tr key={v.id}>
                        <td style={tdStyle}>
                          <Link
                            to={`/accounting/vendors/${v.id}`}
                            style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                          >
                            <Building2 size={14} />
                            <span>{v.name}</span>
                            <ExternalLink size={11} style={{ opacity: 0.55 }} />
                          </Link>
                        </td>
                        <td style={tdStyle}>
                          <div>{v.company_name || '—'}</div>
                          {v.business_group && <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>{v.business_group}</div>}
                        </td>
                        <td style={tdStyle}>{v.phone || '—'}</td>
                        <td style={{ ...tdStyle, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{v.entries_count}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.total_billed)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: '#10b981', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.total_paid)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: v.balance_due > 0 ? '#ef4444' : 'var(--text-muted, #8C8C8C)', fontWeight: v.balance_due > 0 ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>
                          {formatCurrency(v.balance_due)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: EXPENSES */}
      {currentTab === 'expenses' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ flex: '1 1 260px', maxWidth: '340px' }}>
              <CredSearchInput
                value={expenseSearch}
                onChange={(val) => {
                  setExpenseSearch(val)
                  setExpensePage(1)
                }}
                placeholder="Search description, category, vendor..."
              />
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'bills', label: 'Bills & Expenses' },
                { id: 'labour', label: 'Labour' },
                { id: 'payouts', label: 'Direct Payouts' },
              ].map((pill) => {
                const active = expenseSourceFilter === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setExpenseSourceFilter(pill.id)
                      setExpensePage(1)
                    }}
                    style={{
                      height: '32px',
                      padding: '0 14px',
                      borderRadius: '999px',
                      border: active ? 'none' : '1px solid var(--border, #E4E4E4)',
                      background: active ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                      color: active ? (isDarkMode ? '#0A0A0A' : '#FFFFFF') : 'var(--text-muted, #8C8C8C)',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {pill.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div style={tableContainerStyle}>
            {paginatedExpenses.length === 0 ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted, #8C8C8C)', fontSize: '13.5px' }}>
                No expense entries found for this filter.
              </div>
            ) : isMobile ? (
              <div>
                {paginatedExpenses.map((item) => (
                  <div key={item.id} style={mobileRowCardStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600 }}>
                          {item.type}{item.category ? ` · ${item.category}` : ''}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                          {formatDate(item.date)}
                          {item.vendor_id ? (
                            <> · <Link to={`/accounting/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>{item.vendor_name}</Link></>
                          ) : item.worker_name ? ` · ${item.worker_name}` : ''}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{formatCurrency(item.billed_amount)}</div>
                        <div style={{ fontSize: '11.5px', color: '#10b981' }}>Paid {formatCurrency(item.paid_amount)}</div>
                        {item.due_amount > 0 && (
                          <div style={{ fontSize: '11.5px', color: '#ef4444', fontWeight: 600 }}>Due {formatCurrency(item.due_amount)}</div>
                        )}
                      </div>
                    </div>
                    {item.description && (
                      <div style={{ fontSize: '12.5px', color: 'var(--text-muted, #6B7280)' }}>{item.description}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Date</th>
                      <th style={thStyle}>Type & Category</th>
                      <th style={thStyle}>Vendor / Worker</th>
                      <th style={thStyle}>Description</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Billed Amount</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Paid Amount</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Due Amount</th>
                      <th style={thStyle}>Logged By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedExpenses.map((item) => (
                      <tr key={item.id}>
                        <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{formatDate(item.date)}</td>
                        <td style={tdStyle}>
                          <div style={{ fontWeight: 500 }}>{item.type}</div>
                          {item.category && <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>{item.category}</div>}
                        </td>
                        <td style={tdStyle}>
                          {item.vendor_id ? (
                            <Link to={`/accounting/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>
                              {item.vendor_name}
                            </Link>
                          ) : item.worker_name ? (
                            <span>{item.worker_name}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                          )}
                        </td>
                        <td style={tdStyle}>{item.description || '—'}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(item.billed_amount)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: '#10b981', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(item.paid_amount)}</td>
                        <td style={{ ...tdStyle, textAlign: 'right', color: item.due_amount > 0 ? '#ef4444' : 'var(--text-muted, #8C8C8C)', fontWeight: item.due_amount > 0 ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>
                          {formatCurrency(item.due_amount)}
                        </td>
                        <td style={{ ...tdStyle, color: 'var(--text-muted, #8C8C8C)' }}>{item.created_by_name || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {filteredExpenses.length > pageSize && (
            <CredPagination
              page={safeExpensePage}
              totalPages={totalExpensePages}
              rangeStart={(safeExpensePage - 1) * pageSize + 1}
              rangeEnd={Math.min(safeExpensePage * pageSize, filteredExpenses.length)}
              total={filteredExpenses.length}
              onPageChange={setExpensePage}
            />
          )}
        </div>
      )}

      {/* TAB: CUSTOMER RECEIPTS */}
      {currentTab === 'receipts' && (
        <div style={tableContainerStyle}>
          {customerPayments.length === 0 ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted, #8C8C8C)', fontSize: '13.5px' }}>
              No customer receipts recorded for this job order yet.
            </div>
          ) : isMobile ? (
            <div>
              {customerPayments.map((cp) => (
                <div key={cp.id} style={mobileRowCardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{cp.payment_type || 'Payment'}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                        {formatDate(cp.date)}{cp.created_by_name ? ` · ${cp.created_by_name}` : ''}
                      </div>
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#10b981', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatCurrency(cp.amount)}
                    </div>
                  </div>
                  {cp.notes && (
                    <div style={{ fontSize: '12.5px', color: 'var(--text-muted, #6B7280)' }}>{cp.notes}</div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={thStyle}>Date</th>
                    <th style={thStyle}>Payment Type</th>
                    <th style={thStyle}>Notes</th>
                    <th style={thStyle}>Recorded By</th>
                    <th style={{ ...thStyle, textAlign: 'right' }}>Amount Received</th>
                  </tr>
                </thead>
                <tbody>
                  {customerPayments.map((cp) => (
                    <tr key={cp.id}>
                      <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{formatDate(cp.date)}</td>
                      <td style={tdStyle}>{cp.payment_type || 'Payment'}</td>
                      <td style={tdStyle}>{cp.notes || '—'}</td>
                      <td style={{ ...tdStyle, color: 'var(--text-muted, #8C8C8C)' }}>{cp.created_by_name || '—'}</td>
                      <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>
                        {formatCurrency(cp.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Edit Job Order Modal */}
      {editModalOpen && (
        <Suspense fallback={null}>
          <JobOrderModal
            isOpen={editModalOpen}
            onClose={() => setEditModalOpen(false)}
            editingJob={fullJobForEdit || job}
            currentUser={resolvedUser}
            onSuccess={() => {
              setEditModalOpen(false)
              fetchData()
            }}
          />
        </Suspense>
      )}

      {/* JOB LOG PDF Preview Modal */}
      {pdfPreviewOpen && (
        <Suspense fallback={null}>
          <JobOrderDetailModal
            isOpen={pdfPreviewOpen}
            onClose={() => setPdfPreviewOpen(false)}
            job={fullJobForEdit || job}
            currentUser={resolvedUser}
            isDarkMode={outletCtx.isDarkMode ?? isDarkMode}
            onUpdateJob={() => fetchData()}
            onEditOrder={() => {
              setPdfPreviewOpen(false)
              handleOpenEdit()
            }}
          />
        </Suspense>
      )}

      {/* Attachment Preview Modal */}
      {previewAtt && (
        <Modal
          isOpen={true}
          onClose={() => setPreviewAtt(null)}
          title={previewAtt.name || 'Attachment'}
          maxWidth="760px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
            {previewAtt.type?.includes('pdf') || previewAtt.name?.toLowerCase().endsWith('.pdf') || previewAtt.url?.toLowerCase().includes('.pdf') ? (
              <iframe src={previewAtt.url} title={previewAtt.name} style={{ width: '100%', height: '520px', border: 'none', borderRadius: '10px' }} />
            ) : (
              <img src={previewAtt.url} alt={previewAtt.name} style={{ maxWidth: '100%', maxHeight: '540px', borderRadius: '10px', objectFit: 'contain' }} />
            )}
            <a
              href={previewAtt.url}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: '13px', fontWeight: 500, color: 'var(--primary, #2563eb)', textDecoration: 'underline' }}
            >
              Open original file
            </a>
          </div>
        </Modal>
      )}
      {/* Edit History Modal */}
      {historyModalOpen && (
        <Suspense fallback={null}>
          <JobOrderEditHistoryModal
            job={job}
            isOpen={historyModalOpen}
            onClose={() => setHistoryModalOpen(false)}
            isDarkMode={isDarkMode}
          />
        </Suspense>
      )}
    </div>
  )
}
