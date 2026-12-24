import { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate, useSearchParams, useOutletContext, useLocation, Link } from 'react-router-dom'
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
  History,
  XCircle,
  RotateCcw,
  CheckCircle2,
  Eye,
  Upload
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
import { showError, showSuccess, showWarning, showConfirm } from '../utils/swal'
import {
  requiresCancellationApproval,
  isCancellationPending,
  canRespondToCancellation,
  getCancelConfirmConfig
} from '../utils/jobCancellation'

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
  const location = useLocation()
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
  const [cancelBusy, setCancelBusy] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false)
  const [fullJobForEdit, setFullJobForEdit] = useState(null)
  const [previewAtt, setPreviewAtt] = useState(null)
  const [hydratedAttachments, setHydratedAttachments] = useState(null)
  const [loadingAttachments, setLoadingAttachments] = useState(false)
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
      setHydratedAttachments(null)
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

  useEffect(() => {
    const onAppRefresh = () => fetchData()
    window.addEventListener('app:refresh', onAppRefresh)
    return () => window.removeEventListener('app:refresh', onAppRefresh)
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
    if (location.state?.backTo) {
      navigate(location.state.backTo)
    } else if (fromSource === 'officebook' || fromSource === 'cashbook') {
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

  const handleCancelJob = async (targetJob = null) => {
    const activeJob = targetJob || fullJobForEdit || job
    if (!activeJob || !activeJob.id) return
    if (isCancellationPending(activeJob)) {
      showWarning(`Cancellation request is already awaiting approval from ${activeJob.assigned_by_name || 'the assigner'}.`)
      return
    }
    const cfg = getCancelConfirmConfig(activeJob, resolvedUser)
    const confirmed = await showConfirm({
      title: cfg.title,
      text: cfg.text,
      confirmButtonText: cfg.confirmButtonText,
      isDangerous: true,
      allowPermanent: false
    })
    if (!confirmed) return
    try {
      setCancelBusy(true)
      const res = await api.post(`job-orders/${activeJob.id}/cancel-job/`)
      showSuccess(res.data?.message || (cfg.isRequest
        ? `Cancellation request sent to ${activeJob.assigned_by_name || 'the assigner'} for approval.`
        : `Job Order ${activeJob.order_id || `#${activeJob.id}`} has been cancelled.`))
      await fetchData()
    } catch (err) {
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to cancel job order.'
      showError('Cancellation Failed', errorMsg)
    } finally {
      setCancelBusy(false)
    }
  }

  const handleApproveCancellation = async (targetJob = null) => {
    const activeJob = targetJob || fullJobForEdit || job
    if (!activeJob || !activeJob.id) return
    const orderRef = activeJob.order_id || `#${activeJob.id}`
    const confirmed = await showConfirm({
      title: 'Accept Cancellation Request?',
      text: `Accept the cancellation request for Job Order ${orderRef}? This will mark it as Cancelled.`,
      confirmButtonText: 'Yes, Accept Cancellation',
      isDangerous: true,
      allowPermanent: false
    })
    if (!confirmed) return
    try {
      setCancelBusy(true)
      const res = await api.post(`job-orders/${activeJob.id}/approve-cancellation/`)
      showSuccess(res.data?.message || `Cancellation accepted. Job Order ${orderRef} is now Cancelled.`)
      await fetchData()
    } catch (err) {
      showError('Approval Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to accept cancellation request.')
    } finally {
      setCancelBusy(false)
    }
  }

  const handleRejectCancellation = async (targetJob = null) => {
    const activeJob = targetJob || fullJobForEdit || job
    if (!activeJob || !activeJob.id) return
    const orderRef = activeJob.order_id || `#${activeJob.id}`
    const confirmed = await showConfirm({
      title: 'Reject Cancellation Request?',
      text: `Reject the cancellation request for Job Order ${orderRef} and keep it active?`,
      confirmButtonText: 'Yes, Reject Request'
    })
    if (!confirmed) return
    try {
      setCancelBusy(true)
      const res = await api.post(`job-orders/${activeJob.id}/reject-cancellation/`)
      showSuccess(res.data?.message || `Cancellation request rejected for Job Order ${orderRef}.`)
      await fetchData()
    } catch (err) {
      showError('Rejection Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to reject cancellation request.')
    } finally {
      setCancelBusy(false)
    }
  }

  const handleRestoreJob = async (targetJob = null) => {
    const activeJob = targetJob || fullJobForEdit || job
    if (!activeJob || !activeJob.id) return
    const confirmed = await showConfirm({
      title: 'Restore Job Order?',
      text: `Are you sure you want to restore Job Order ${activeJob.order_id || `#${activeJob.id}`} back to active status?`,
      confirmButtonText: 'Yes, Restore Job',
      isDangerous: false,
      allowPermanent: false
    })
    if (!confirmed) return
    try {
      setCancelBusy(true)
      await api.post(`job-orders/${activeJob.id}/restore-job/`)
      showSuccess(`Job Order ${activeJob.order_id || `#${activeJob.id}`} restored to active status.`)
      await fetchData()
    } catch (err) {
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to restore job order.'
      showError('Restore Failed', errorMsg)
    } finally {
      setCancelBusy(false)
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
  const displayAttachments = hydratedAttachments || attachments
  const linkedProjectTitle = useMemo(() => getLinkedProjectTitle(job), [job])

  // Lazy-fetch full attachment URLs/blobs when the attachments tab is opened
  useEffect(() => {
    if (currentTab !== 'attachments') return
    if (!job?.id) return
    if (hydratedAttachments !== null) return
    const needsHydration = attachments.some((att) => !att.url && att.has_blob)
    if (!needsHydration) return

    let cancelled = false
    setLoadingAttachments(true)
    api.get(`job-orders/${id}/`)
      .then((res) => {
        if (cancelled) return
        const fullAtts = getAttachmentsList(res.data)
        if (fullAtts.length > 0) {
          setHydratedAttachments(fullAtts)
        }
        if (res.data) setFullJobForEdit(res.data)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingAttachments(false)
      })
    return () => { cancelled = true }
  }, [currentTab, job?.id, id, attachments, hydratedAttachments])

  const handleDownloadAttachment = useCallback((att) => {
    if (!att?.url) {
      handleOpenAttachment(att)
      return
    }
    try {
      const link = document.createElement('a')
      link.href = att.url
      link.download = att.name || 'attachment'
      link.target = '_blank'
      link.rel = 'noreferrer'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch (e) {
      window.open(att.url, '_blank', 'noreferrer')
    }
  }, [handleOpenAttachment])

  const isImageAttachment = (att) => {
    const t = String(att?.type || '').toLowerCase()
    const n = String(att?.name || '').toLowerCase()
    const u = String(att?.url || '').toLowerCase()
    if (t.startsWith('image/') && !t.includes('tiff')) return true
    return /\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/.test(n) || /\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/.test(u) || u.startsWith('data:image/') && !u.startsWith('data:image/tiff')
  }

  const getFileExtension = (att) => {
    const name = String(att?.name || '')
    const parts = name.split('.')
    if (parts.length > 1) return parts.pop().toUpperCase().slice(0, 6)
    const t = String(att?.type || '')
    if (t.includes('/')) return t.split('/')[1].toUpperCase().slice(0, 6)
    return 'FILE'
  }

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
    { id: 'attachments', label: `attachments (${displayAttachments.length})` },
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
                  to={isOfficebookOrigin ? `/officebook/customers/${job.customer}` : `/accounting/customers/${job.customer}`}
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
          <PageHeaderButton icon={Edit3} label="Edit Job Order" onClick={handleOpenEdit} style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          <PageHeaderButton icon={Printer} label="Print" onClick={() => setPdfPreviewOpen(true)} style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          <PageHeaderButton icon={Download} label={pdfBusy ? 'Generating...' : 'Download PDF'} onClick={() => handlePdfAction('download')} disabled={pdfBusy} variant="primary" style={isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : undefined} />
          {canRespondToCancellation(job, resolvedUser) && (
            <>
              <PageHeaderButton
                icon={CheckCircle2}
                label="Accept Cancel"
                onClick={() => handleApproveCancellation(job)}
                disabled={cancelBusy}
                style={{
                  background: isDarkMode ? 'rgba(220, 38, 38, 0.2)' : '#fef2f2',
                  color: '#dc2626',
                  border: '1px solid rgba(220, 38, 38, 0.35)',
                  ...(isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : {})
                }}
              />
              <PageHeaderButton
                icon={XCircle}
                label="Reject Cancel"
                onClick={() => handleRejectCancellation(job)}
                disabled={cancelBusy}
                style={{
                  background: isDarkMode ? 'rgba(255, 255, 255, 0.08)' : '#f8fafc',
                  color: isDarkMode ? '#e2e8f0' : '#334155',
                  border: `1px solid ${isDarkMode ? '#334155' : '#cbd5e1'}`,
                  ...(isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0 } : {})
                }}
              />
            </>
          )}
          {statusLower !== 'cancelled' && !isCancellationPending(job) && (
            <PageHeaderButton
              icon={XCircle}
              label={cancelBusy ? 'Cancelling...' : (requiresCancellationApproval(job, resolvedUser) ? 'Request Cancel' : 'Cancel Job Order')}
              onClick={() => handleCancelJob(job)}
              disabled={cancelBusy}
              title={requiresCancellationApproval(job, resolvedUser)
                ? `Request cancellation from ${job.assigned_by_name || 'the assigner'}`
                : 'Cancel this job order'}
              style={{
                background: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#fef2f2',
                color: isDarkMode ? '#f87171' : '#dc2626',
                border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid #fecaca',
                ...(isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0, gridColumn: 'span 2' } : {})
              }}
            />
          )}
          {statusLower !== 'cancelled' && isCancellationPending(job) && (
            <PageHeaderButton
              icon={XCircle}
              label="Cancel Requested"
              disabled={true}
              title={`Cancellation awaiting approval from ${job.assigned_by_name || 'the assigner'}`}
              style={{
                background: isDarkMode ? 'rgba(245, 158, 11, 0.14)' : '#fffbeb',
                color: '#d97706',
                border: '1px solid #fcd34d',
                cursor: 'not-allowed',
                ...(isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0, gridColumn: 'span 2' } : {})
              }}
            />
          )}
          {statusLower === 'cancelled' && (
            <PageHeaderButton
              icon={RotateCcw}
              label={cancelBusy ? 'Restoring...' : 'Restore Job'}
              onClick={() => handleRestoreJob(job)}
              disabled={cancelBusy}
              style={{
                background: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : '#f0fdf4',
                color: '#10b981',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                ...(isMobile ? { width: '100%', justifyContent: 'center', minWidth: 0, gridColumn: 'span 2' } : {})
              }}
            />
          )}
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

      {/* TAB: ATTACHMENTS */}
      {currentTab === 'attachments' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                Attachments ({displayAttachments.length})
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                Preview or download files linked to this job order
              </div>
            </div>
            <PageHeaderButton
              icon={Upload}
              label="Manage Attachments"
              onClick={handleOpenEdit}
            />
          </div>

          {loadingAttachments ? (
            <div style={{ ...cardStyle, padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted, #8C8C8C)', fontSize: '13.5px' }}>
              <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 10px', display: 'block' }} />
              Loading attachments...
            </div>
          ) : displayAttachments.length === 0 ? (
            <div style={{ ...cardStyle, padding: '3rem 1.5rem', textAlign: 'center' }}>
              <div style={{
                width: '52px',
                height: '52px',
                borderRadius: '14px',
                background: isDarkMode ? 'rgba(255,255,255,0.06)' : '#F4F4F5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 12px',
                color: 'var(--text-muted, #8C8C8C)',
              }}>
                <Paperclip size={22} />
              </div>
              <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text, #0A0A0A)', marginBottom: '4px' }}>
                No attachments uploaded yet
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted, #8C8C8C)', marginBottom: '14px' }}>
                Add site photos, invoices, PDFs, or supporting documents via Edit Job Order.
              </div>
              <PageHeaderButton icon={Upload} label="Add Attachment" onClick={handleOpenEdit} variant="primary" />
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '14px',
            }}>
              {displayAttachments.map((att) => {
                const isImg = isImageAttachment(att)
                const isPdf = String(att.type || '').toLowerCase().includes('pdf') || String(att.name || '').toLowerCase().endsWith('.pdf')
                const ext = getFileExtension(att)
                return (
                  <div
                    key={att.id}
                    style={{
                      ...cardStyle,
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div
                      onClick={() => handleOpenAttachment(att)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleOpenAttachment(att) }}
                      style={{
                        width: '100%',
                        height: isMobile ? '180px' : '168px',
                        borderRadius: '12px',
                        background: isDarkMode ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                        border: '1px solid var(--border, #EFEFEF)',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                        position: 'relative',
                      }}
                    >
                      {isImg && att.url ? (
                        <img
                          src={att.url}
                          alt={att.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <>
                          {isPdf ? (
                            <FileText size={36} style={{ color: '#ef4444' }} />
                          ) : (
                            <Paperclip size={32} style={{ color: 'var(--text-muted, #8C8C8C)' }} />
                          )}
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: isDarkMode ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                            color: 'var(--text, #0A0A0A)',
                          }}>
                            {ext}
                          </span>
                        </>
                      )}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div
                        title={att.name}
                        style={{
                          fontSize: '13.5px',
                          fontWeight: 600,
                          color: 'var(--text, #0A0A0A)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {att.name}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>
                        {att.type || `${ext} document`}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenAttachment(att)}
                        style={{
                          flex: 1,
                          height: '34px',
                          borderRadius: '10px',
                          border: '1px solid var(--border, #E4E4E4)',
                          background: isDarkMode ? 'rgba(255,255,255,0.05)' : '#FFFFFF',
                          color: 'var(--text, #0A0A0A)',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <Eye size={14} />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadAttachment(att)}
                        style={{
                          flex: 1,
                          height: '34px',
                          borderRadius: '10px',
                          border: 'none',
                          background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                          color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <Download size={14} />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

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

          {/* Job Order Metadata & Notes */}
          <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)', marginBottom: '14px' }}>
              Job Order Metadata & Notes
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', columnGap: '16px', rowGap: '14px', fontSize: '13px', alignItems: 'start' }}>
              <div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>Customer</div>
                <div style={{ fontWeight: 500, marginTop: '4px', minHeight: '20px', display: 'flex', alignItems: 'center' }}>
                  {job.customer ? (
                    <Link to={isOfficebookOrigin ? `/officebook/customers/${job.customer}` : `/accounting/customers/${job.customer}`} style={{ color: 'var(--text, #0A0A0A)', textDecoration: 'underline' }}>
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
                          to={`/officebook/vendors/${v.id}`}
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
                            to={`/officebook/vendors/${v.id}`}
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
                            <> · <Link to={`/officebook/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>{item.vendor_name}</Link></>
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
                            <Link to={`/officebook/vendors/${item.vendor_id}`} style={{ color: 'var(--text, #0A0A0A)', fontWeight: 500, textDecoration: 'underline' }}>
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
            onCancelOrder={(target) => {
              setPdfPreviewOpen(false)
              handleCancelJob(target)
            }}
            onApproveCancellation={(target) => {
              setPdfPreviewOpen(false)
              handleApproveCancellation(target)
            }}
            onRejectCancellation={(target) => {
              setPdfPreviewOpen(false)
              handleRejectCancellation(target)
            }}
            onRestoreOrder={(target) => {
              setPdfPreviewOpen(false)
              handleRestoreJob(target)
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
