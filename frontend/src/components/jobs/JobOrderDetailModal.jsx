import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  X, 
  Download, 
  Printer, 
  Edit3, 
  Check, 
  ChevronLeft, 
  ChevronRight, 
  Building2, 
  User, 
  ShieldCheck, 
  FileText, 
  Receipt, 
  Coins, 
  Calendar, 
  ExternalLink,
  Eye,
  Paperclip,
  Clock,
  AlertCircle,
  XCircle,
  RotateCcw
} from 'lucide-react'
import api from '../../api'
import { showSuccess, showError, showToast } from '../../utils/swal'
import {
  requiresCancellationApproval,
  isCancellationPending,
  canRespondToCancellation
} from '../../utils/jobCancellation'

export default function JobOrderDetailModal({
  isOpen,
  onClose,
  job,
  currentUser = null,
  onUpdateJob = null,
  onEditOrder = null,
  onCancelOrder = null,
  onApproveCancellation = null,
  onRejectCancellation = null,
  onRestoreOrder = null,
  isDarkMode = false
}) {
  const buildDraftFromJob = (j) => ({
    title: j?.title || '',
    description: j?.description || '',
    total_amount: j?.total_amount !== undefined && j?.total_amount !== null ? String(j.total_amount) : '0',
    status: j?.status || 'Pending',
    order_id: j?.order_id || '',
    salesperson: j?.salesperson ? String(j.salesperson) : '',
    salesperson_name: j?.salesperson_name || j?.salesperson_detail?.name || '',
    invoice_number: j?.invoice_number || '',
    quotation_number: j?.quotation_number || '',
    payment_type: j?.payment_type || 'full',
  })

  const [activeJob, setActiveJob] = useState(job)
  const [isFetchingDetails, setIsFetchingDetails] = useState(false)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const [isEditingInline, setIsEditingInline] = useState(false)
  const [isSavingInline, setIsSavingInline] = useState(false)
  const [draft, setDraft] = useState(() => buildDraftFromJob(job))
  const [salespersons, setSalespersons] = useState([])
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 640 : false))
  const [isCompactToolbar, setIsCompactToolbar] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 768 : false))

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 640)
      setIsCompactToolbar(window.innerWidth <= 768)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])
  
  // Lightbox / Multi-Image Gallery & Inline PDF Preview State
  const [activeLightboxIndex, setActiveLightboxIndex] = useState(null)
  const [previewPdf, setPreviewPdf] = useState(null)

  useEffect(() => {
    setActiveJob(job)
  }, [job])

  useEffect(() => {
    setDraft(buildDraftFromJob(job))
    setIsEditingInline(false)
    setActiveLightboxIndex(null)
    setPreviewPdf((prev) => {
      if (prev?.blobUrl) {
        try { window.URL.revokeObjectURL(prev.blobUrl) } catch (_) {}
      }
      return null
    })
    // Fetch full detail with attachments and relations on-demand when opening modal
    if (isOpen && job && job.id) {
      let alive = true
      setIsFetchingDetails(true)
      api.get(`job-orders/${job.id}/`).then(res => {
        if (alive && res.data) {
          setActiveJob(res.data)
          setDraft(buildDraftFromJob(res.data))
        }
      }).catch(() => {}).finally(() => {
        if (alive) setIsFetchingDetails(false)
      })
      return () => { alive = false }
    }
  }, [job?.id, isOpen])

  const startInlineEdit = () => {
    setDraft(buildDraftFromJob(activeJob))
    setIsEditingInline(true)
    if (salespersons.length === 0) {
      api.get('salespersons/', { params: { nopage: 'true' } })
        .then((res) => {
          const rows = Array.isArray(res.data) ? res.data : (res.data?.results || [])
          setSalespersons(rows)
        })
        .catch(() => {})
    }
  }

  const handleSaveInline = async () => {
    if (!activeJob?.id || isSavingInline) return
    const trimmedTitle = String(draft.title || '').trim()
    if (!trimmedTitle) {
      showError('Missing Title', 'Job order title cannot be empty.')
      return
    }
    const parsedTotal = draft.total_amount === '' ? 0 : parseFloat(draft.total_amount)
    if (Number.isNaN(parsedTotal) || parsedTotal < 0) {
      showError('Invalid Amount', 'Total amount must be a valid non-negative number.')
      return
    }
    const currentAdvance = parseFloat(activeJob.advance_amount || 0)
    if (currentAdvance > 0 && parsedTotal < currentAdvance) {
      showError('Invalid Amount', `Total amount cannot be less than the logged advance (SAR ${currentAdvance.toFixed(2)}).`)
      return
    }

    const payload = {
      title: trimmedTitle,
      description: draft.description ?? '',
      total_amount: parsedTotal.toFixed(2),
      order_id: String(draft.order_id || '').trim(),
      invoice_number: String(draft.invoice_number || '').trim() || null,
      quotation_number: String(draft.quotation_number || '').trim() || null,
      payment_type: draft.payment_type || 'full',
    }
    if (String(activeJob.status || '').toLowerCase() !== 'cancelled') {
      payload.status = draft.status || 'Pending'
    }
    if (draft.salesperson) {
      payload.salesperson = Number(draft.salesperson)
      const sp = salespersons.find((s) => String(s.id) === String(draft.salesperson))
      payload.salesperson_name = sp ? sp.name : (draft.salesperson_name || '')
    } else {
      payload.salesperson = null
      payload.salesperson_name = ''
    }

    try {
      setIsSavingInline(true)
      const res = await api.patch(`job-orders/${activeJob.id}/`, payload)
      const updated = { ...activeJob, ...(res.data || payload) }
      setActiveJob(updated)
      setDraft(buildDraftFromJob(updated))
      setIsEditingInline(false)
      onUpdateJob?.(updated)
      showToast('Job order updated successfully.', 'success')
    } catch (err) {
      const data = err?.response?.data
      const msg =
        (typeof data === 'string' && data) ||
        data?.detail ||
        data?.error ||
        (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : '') ||
        'Could not update job order.'
      showError('Update Failed', msg)
    } finally {
      setIsSavingInline(false)
    }
  }

  if (!isOpen || !activeJob) return null

  const normalizeAtt = (att, idx) => ({
    ...att,
    name: att.name || att.file_name || `Attachment ${idx + 1}`,
    url: att.url || att.file_url || att.file || '',
    type: att.type || att.file_type || '',
  })

  // Extract all attachments safely
  const allAttachments = (() => {
    if (Array.isArray(activeJob.attachments) && activeJob.attachments.length > 0) {
      const normalized = activeJob.attachments.map(normalizeAtt).filter(a => a.url)
      if (normalized.length > 0) return normalized
    }
    const cf = (typeof activeJob.custom_fields === 'object' && activeJob.custom_fields) ? activeJob.custom_fields : {}
    if (Array.isArray(cf.attachments) && cf.attachments.length > 0) {
      const normalized = cf.attachments.map(normalizeAtt).filter(a => a.url)
      if (normalized.length > 0) return normalized
    }
    if (activeJob.attachment || cf.attachment) {
      return [{
        name: activeJob.attachment_name || cf.attachment_name || 'Site Photo',
        url: activeJob.attachment || cf.attachment,
        type: activeJob.attachment_type || cf.attachment_type || 'image/jpeg'
      }]
    }
    return []
  })()

  // Filter image vs PDF attachments
  const isImageAttachment = (att) => {
    if (!att || !att.url) return false
    const u = String(att.url).toLowerCase()
    const t = String(att.type || '').toLowerCase()
    const n = String(att.name || '').toLowerCase()
    return u.startsWith('data:image/') || t.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(n)
  }

  const isPdfAttachment = (att) => {
    if (!att) return false
    const u = String(att.url || '').toLowerCase()
    const t = String(att.type || '').toLowerCase()
    const n = String(att.name || '').toLowerCase()
    return u.startsWith('data:application/pdf') || t.includes('pdf') || /\.pdf$/i.test(n)
  }

  const handleOpenDocumentAttachment = (att) => {
    const rawUrl = att?.url || ''
    const fileName = att?.name || 'document.pdf'
    const mimeType = att?.type || (isPdfAttachment(att) ? 'application/pdf' : 'application/octet-stream')
    if (!rawUrl) return
    if (rawUrl.startsWith('data:')) {
      try {
        const arr = rawUrl.split(',')
        const mimeMatch = arr[0].match(/:(.*?);/)
        const resolvedMime = (mimeMatch && mimeMatch[1]) || mimeType
        const bstr = atob(arr[1] || '')
        const u8arr = new Uint8Array(bstr.length)
        for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i)
        const blob = new Blob([u8arr], { type: resolvedMime })
        const blobUrl = window.URL.createObjectURL(blob)
        setPreviewPdf({ name: fileName, type: resolvedMime, blobUrl })
        return
      } catch (e) {
        console.error('Failed to decode attachment blob:', e)
      }
    }
    setPreviewPdf({ name: fileName, type: mimeType, blobUrl: rawUrl })
  }

  const imageAttachments = allAttachments.filter(isImageAttachment)

  // Check admin rights
  const isAdmin = Boolean(
    currentUser?.is_superuser || 
    currentUser?.role === 'Admin' || 
    currentUser?.user_permissions?.includes('admin') ||
    String(activeJob.assigned_to) === String(currentUser?.id)
  )

  // Handle server-side PDF download
  const handleDownloadPdf = async () => {
    try {
      setIsDownloadingPdf(true)
      const res = await api.get(`job-orders/${activeJob.id}/pdf/`, {
        responseType: 'blob'
      })
      const blob = new Blob([res.data], { type: 'application/pdf' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const orderRef = activeJob.order_id || `JOB${activeJob.id}`
      const clientName = activeJob.customer_name ? activeJob.customer_name.replace(/[^a-zA-Z0-9_-]/g, '_') : 'client'
      link.download = `job_order_${orderRef}_${clientName}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Failed to download job order PDF:', err)
      showError('Download Failed', 'Could not generate official Job Order PDF.')
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  // Handle direct print
  const handlePrint = async () => {
    try {
      setIsDownloadingPdf(true)
      const res = await api.get(`job-orders/${activeJob.id}/pdf/`, {
        responseType: 'blob'
      })
      const blob = new Blob([res.data], { type: 'application/pdf' })
      const url = window.URL.createObjectURL(blob)
      const iframe = document.createElement('iframe')
      iframe.style.position = 'fixed'
      iframe.style.right = '0'
      iframe.style.bottom = '0'
      iframe.style.width = '0'
      iframe.style.height = '0'
      iframe.style.border = '0'
      iframe.style.visibility = 'hidden'
      iframe.src = url
      document.body.appendChild(iframe)
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus()
          iframe.contentWindow?.print()
        } catch (e) {
          window.open(url, '_blank')
        }
        setTimeout(() => {
          try {
            document.body.removeChild(iframe)
            window.URL.revokeObjectURL(url)
          } catch (_) {}
        }, 60000)
      }
    } catch (err) {
      console.error('Print failed:', err)
      window.print()
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  // Financial calculations (live-updated while inline-editing)
  const totalVal = isEditingInline
    ? (Number.isFinite(parseFloat(draft.total_amount)) ? Math.max(0, parseFloat(draft.total_amount)) : 0)
    : parseFloat(activeJob.total_amount || 0)
  const paidVal = parseFloat(activeJob.paid_amount || 0)
  const advVal = parseFloat(activeJob.advance_amount || 0)
  const balanceVal = Math.max(0, totalVal - paidVal)

  // Status Styling
  const getStatusBadge = (status) => {
    const s = (status || 'Pending').toLowerCase()
    if (s === 'completed') {
      return { bg: '#dcfce7', text: '#15803d', border: '#bbf7d0', label: 'Completed' }
    }
    if (s === 'in progress') {
      return { bg: '#dbeafe', text: '#1d4ed8', border: '#bfdbfe', label: 'In Progress' }
    }
    if (s === 'cancelled') {
      return { bg: '#fee2e2', text: '#b91c1c', border: '#fecaca', label: 'Cancelled' }
    }
    return { bg: '#fef3c7', text: '#b45309', border: '#fde68a', label: 'Pending' }
  }

  const effectiveStatus = isEditingInline ? (draft.status || activeJob.status) : activeJob.status
  const stBadge = getStatusBadge(effectiveStatus)

  // Format dates
  const formatDate = (val) => {
    if (!val) return '—'
    try {
      const d = new Date(val)
      if (isNaN(d.getTime())) return String(val)
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' })
    } catch {
      return String(val)
    }
  }

  const formatDateDDMMYYYY = (val) => {
    if (!val) return '08-11-2026'
    try {
      const d = new Date(val)
      if (isNaN(d.getTime())) return String(val)
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year = d.getFullYear()
      return `${day}-${month}-${year}`
    } catch {
      return String(val)
    }
  }

  // Parse scope lines
  const scopeLines = (() => {
    const desc = activeJob.description || ''
    const lines = desc.split('\n').map(l => l.trim()).filter(Boolean)
    if (lines.length > 0) return lines
    return [activeJob.title || 'General Job Contract']
  })()

  const modalContent = (
    <>
      <div 
        className="cred-modal-overlay"
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(10, 10, 12, 0.78)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: isMobile ? 'flex-start' : 'center',
          zIndex: 999999,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: isMobile
            ? 'calc(12px + env(safe-area-inset-top, 0px)) 10px calc(20px + env(safe-area-inset-bottom, 0px))'
            : '16px 12px',
          boxSizing: 'border-box'
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        {/* SAFE CENTERING WRAPPER */}
        <div 
          style={{ 
            margin: isMobile ? '0 auto' : 'auto',
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center',
            width: isMobile ? '100%' : 'fit-content',
            maxWidth: isMobile ? '520px' : '96vw',
            flexShrink: 0
          }}
        >
        {/* TOP FLOATING ACTION BAR - System New Design Language (Pill on Desktop, 2-Row Card on Mobile) */}
        <div 
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: isCompactToolbar ? 'column' : 'row',
            alignItems: isCompactToolbar ? 'stretch' : 'center',
            justifyContent: 'space-between',
            gap: isCompactToolbar ? '8px' : '12px',
            marginBottom: '10px',
            background: isDarkMode ? '#18181b' : '#ffffff',
            border: isDarkMode ? '1px solid rgba(255, 255, 255, 0.12)' : '1px solid #e2e8f0',
            borderRadius: isCompactToolbar ? '18px' : '9999px',
            padding: isCompactToolbar ? '10px 12px' : '6px 14px',
            boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
            boxSizing: 'border-box',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0, width: isCompactToolbar ? '100%' : 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap', flex: 1 }}>
              <span style={{ fontWeight: 700, fontSize: '13px', color: isDarkMode ? '#ffffff' : '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Job Order #{activeJob.order_id || `JOB${activeJob.id}`}
              </span>
              <span 
                style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  backgroundColor: stBadge.bg,
                  color: stBadge.text,
                  border: `1px solid ${stBadge.border}`,
                  whiteSpace: 'nowrap'
                }}
              >
                {stBadge.label}
              </span>
              {isCancellationPending(activeJob) && (
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: '#fef3c7',
                    color: '#b45309',
                    border: '1px solid #fde68a',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Cancel Requested
                </span>
              )}
            </div>

            {isCompactToolbar && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '9999px',
                  border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                  backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                  color: isDarkMode ? '#ffffff' : '#0A0A0A',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
                aria-label="Close"
              >
                <X size={15} strokeWidth={2} />
              </button>
            )}
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            flexShrink: isCompactToolbar ? 1 : 0,
            width: isCompactToolbar ? '100%' : 'auto'
          }}>
            {!isEditingInline ? (
              <>
                {/* Download PDF Button - Solid Black Pill (Primary CRED action) */}
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 14px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: isDarkMode ? 'none' : '1px solid rgba(255,255,255,0.1)',
                    backgroundColor: isDarkMode ? '#ffffff' : '#0A0A0A',
                    color: isDarkMode ? '#0A0A0A' : '#ffffff',
                    cursor: isDownloadingPdf ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                    whiteSpace: 'nowrap'
                  }}
                  title="Download Official Job Order PDF"
                >
                  <Download size={13} strokeWidth={2.2} />
                  <span>{isDownloadingPdf ? 'Generating...' : 'Download PDF'}</span>
                </button>

                {/* Print Button - Outline Pill (Secondary CRED action) */}
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isDownloadingPdf}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 13px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                    color: isDarkMode ? '#ffffff' : '#0A0A0A',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap'
                  }}
                  title="Print Job Order"
                >
                  <Printer size={13} strokeWidth={2} />
                  <span>Print</span>
                </button>

                {/* Inline Edit Inside PDF Button */}
                <button
                  type="button"
                  onClick={startInlineEdit}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 13px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                    color: isDarkMode ? '#ffffff' : '#0A0A0A',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    whiteSpace: 'nowrap'
                  }}
                  title="Edit job order directly inside this PDF preview"
                >
                  <Edit3 size={13} strokeWidth={2} />
                  <span>Edit</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSaveInline}
                  disabled={isSavingInline}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 14px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: 'none',
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    cursor: isSavingInline ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: '0 2px 8px rgba(22,163,74,0.28)',
                    whiteSpace: 'nowrap'
                  }}
                  title="Save changes to this job order"
                >
                  <Check size={13} strokeWidth={2.4} />
                  <span>{isSavingInline ? 'Saving...' : 'Save Changes'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDraft(buildDraftFromJob(activeJob))
                    setIsEditingInline(false)
                  }}
                  disabled={isSavingInline}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 13px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                    color: isDarkMode ? '#ffffff' : '#0A0A0A',
                    cursor: isSavingInline ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                  title="Discard unsaved changes"
                >
                  <X size={13} strokeWidth={2} />
                  <span>Cancel Edit</span>
                </button>

                {onEditOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingInline(false)
                      onClose()
                      onEditOrder(activeJob)
                    }}
                    disabled={isSavingInline}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      height: isMobile ? '30px' : '32px',
                      padding: isMobile ? '0 11px' : '0 13px',
                      fontSize: isMobile ? '11.5px' : '12px',
                      fontWeight: 600,
                      borderRadius: '9999px',
                      border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                      backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                      color: isDarkMode ? '#ffffff' : '#0A0A0A',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                    title="Open full edit modal (attachments, customer, advance payment)"
                  >
                    <ExternalLink size={12} strokeWidth={2} />
                    <span>Full Form</span>
                  </button>
                )}
              </>
            )}

            {/* Assigner Cancel Request Decision Buttons */}
            {canRespondToCancellation(activeJob, currentUser) && onApproveCancellation && (
              <>
                <button
                  type="button"
                  onClick={() => onApproveCancellation(activeJob)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: isMobile ? '30px' : '32px',
                    padding: isMobile ? '0 11px' : '0 13px',
                    fontSize: isMobile ? '11.5px' : '12px',
                    fontWeight: 600,
                    borderRadius: '9999px',
                    border: 'none',
                    backgroundColor: '#10b981',
                    color: '#ffffff',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                  title="Accept cancellation request and cancel this job order"
                >
                  <Check size={13} strokeWidth={2.2} />
                  <span>Accept Cancel</span>
                </button>
                {onRejectCancellation && (
                  <button
                    type="button"
                    onClick={() => onRejectCancellation(activeJob)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      height: isMobile ? '30px' : '32px',
                      padding: isMobile ? '0 11px' : '0 13px',
                      fontSize: isMobile ? '11.5px' : '12px',
                      fontWeight: 600,
                      borderRadius: '9999px',
                      border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid #fecaca',
                      backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2',
                      color: '#ef4444',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                    title="Reject cancellation request"
                  >
                    <X size={13} strokeWidth={2} />
                    <span>Reject Cancel</span>
                  </button>
                )}
              </>
            )}

            {/* Cancel / Request Cancellation Button */}
            {onCancelOrder && (activeJob?.status || '').toLowerCase() !== 'cancelled' && !isCancellationPending(activeJob) && (
              <button
                type="button"
                onClick={() => onCancelOrder(activeJob)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  height: isMobile ? '30px' : '32px',
                  padding: isMobile ? '0 11px' : '0 13px',
                  fontSize: isMobile ? '11.5px' : '12px',
                  fontWeight: 600,
                  borderRadius: '9999px',
                  border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid #fecaca',
                  backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2',
                  color: '#ef4444',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap'
                }}
                title={requiresCancellationApproval(activeJob, currentUser)
                  ? `Request cancellation from ${activeJob?.assigned_by_name || 'the assigner'}`
                  : 'Cancel this job order'}
              >
                <XCircle size={13} strokeWidth={2} />
                <span>{requiresCancellationApproval(activeJob, currentUser) ? 'Request Cancel' : 'Cancel'}</span>
              </button>
            )}

            {/* Restore Job Order Button */}
            {onRestoreOrder && (activeJob?.status || '').toLowerCase() === 'cancelled' && (
              <button
                type="button"
                onClick={() => onRestoreOrder(activeJob)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  height: isMobile ? '30px' : '32px',
                  padding: isMobile ? '0 11px' : '0 13px',
                  fontSize: isMobile ? '11.5px' : '12px',
                  fontWeight: 600,
                  borderRadius: '9999px',
                  border: isDarkMode ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid #bbf7d0',
                  backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.1)' : '#f0fdf4',
                  color: '#10b981',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap'
                }}
                title="Restore this job order"
              >
                <RotateCcw size={13} strokeWidth={2} />
                <span>Restore</span>
              </button>
            )}

            {/* Close Button - Circular Pill (Desktop) */}
            {!isCompactToolbar && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9999px',
                  border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                  backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                  color: isDarkMode ? '#ffffff' : '#0A0A0A',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  marginLeft: '2px'
                }}
                aria-label="Close"
              >
                <X size={15} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>

        {/* ── LIGHT FINTECH A4 DOCUMENT SHEET (JOB LOG) ── */}
        {(() => {
          const fmtSar = (n) =>
            `SAR ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          const orderNumStr = isEditingInline ? (draft.order_id || activeJob.order_id || `JOB${activeJob.id}`) : (activeJob.order_id || `JOB${activeJob.id}`)
          const clientLabel = (activeJob.customer_name || 'CLIENT').toUpperCase()
          const salespersonLabel = activeJob.salesperson_name || activeJob.salesperson_detail?.name || '—'
          const creatorLabel = activeJob.created_by_staff || activeJob.created_by_name || 'System'
          const isSettled = totalVal > 0 && balanceVal <= 0.01
          const heroAmountColor = isSettled ? '#16A34A' : '#0F172A'

          return (
            <div
              className="job-order-pdf-page"
              style={{
                height: isMobile ? 'auto' : 'min(calc(94vh - 58px), 820px)',
                width: isMobile ? '100%' : 'calc(min(calc(94vh - 58px), 820px) * 0.7071)',
                aspectRatio: isMobile ? 'auto' : '210 / 297',
                maxWidth: isMobile ? '100%' : '96vw',
                backgroundColor: '#FFFFFF',
                color: '#0F172A',
                borderRadius: isMobile ? '12px' : '6px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.35), 0 0 0 1px #E2E8F0',
                padding: isMobile ? '16px 14px 14px' : '22px 26px 14px',
                boxSizing: 'border-box',
                fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
                position: 'relative',
                overflow: isMobile ? 'visible' : 'hidden',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              {/* Subtle centered watermark */}
              <div style={{
                position: 'absolute',
                top: '52%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                opacity: 0.035,
                pointerEvents: 'none',
                zIndex: 0,
              }}>
                <img src="/logo_black.png" alt="" style={{ width: '210px', height: '210px', objectFit: 'contain' }} />
              </div>

              {/* TOP SECTION: Header + Hero + Meta Grid */}
              <div style={{ position: 'relative', zIndex: 1, flexShrink: 0 }}>
                {/* 1. Brand & Document Header */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: '10px',
                  borderBottom: '1px solid #E2E8F0',
                }}>
                  <img
                    src="/logo_colored_wordmark.png"
                    alt="Arab Season"
                    style={{ height: '30px', width: 'auto', objectFit: 'contain' }}
                  />
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', letterSpacing: '0.04em' }}>
                      JOB ORDER LOG
                    </div>
                    <div style={{ fontSize: '9.5px', fontWeight: 600, color: '#64748B', marginTop: '1px' }}>
                      #{orderNumStr} &nbsp;·&nbsp; {formatDateDDMMYYYY(activeJob.created_at)}
                    </div>
                  </div>
                </div>

                {/* 2. Hero Amount & Status Pill */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  padding: '12px 0 10px',
                  gap: '12px',
                }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '8.5px', fontWeight: 700, color: '#64748B', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                      JOB ORDER VALUE
                    </div>
                    {isEditingInline ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                        <span style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>SAR</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft.total_amount}
                          onChange={(e) => setDraft(prev => ({ ...prev, total_amount: e.target.value }))}
                          aria-label="Job Order Value"
                          style={{
                            width: isMobile ? '140px' : '165px',
                            fontSize: '18px',
                            fontWeight: 800,
                            color: '#0F172A',
                            backgroundColor: '#F8FAFC',
                            border: '1px solid #94A3B8',
                            borderRadius: '6px',
                            padding: '3px 8px',
                            outline: 'none',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      </div>
                    ) : (
                      <div
                        onDoubleClick={startInlineEdit}
                        title="Click Edit above to change value"
                        style={{
                          fontSize: '23px',
                          fontWeight: 800,
                          color: heroAmountColor,
                          letterSpacing: '-0.02em',
                          lineHeight: 1.15,
                          marginTop: '2px',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {fmtSar(totalVal)}
                      </div>
                    )}
                    <div style={{ fontSize: '9.5px', color: '#475569', marginTop: '2px', fontWeight: 500 }}>
                      {isSettled ? 'Fully settled' : balanceVal > 0 ? `Balance due: ${fmtSar(balanceVal)}` : 'Open job order'}
                    </div>
                  </div>

                  {isEditingInline && String(activeJob.status || '').toLowerCase() !== 'cancelled' ? (
                    <select
                      value={draft.status}
                      onChange={(e) => setDraft(prev => ({ ...prev, status: e.target.value }))}
                      aria-label="Job Order Status"
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '4px 9px',
                        borderRadius: '9999px',
                        backgroundColor: stBadge.bg,
                        color: stBadge.text,
                        border: `1px solid ${stBadge.border}`,
                        cursor: 'pointer',
                        outline: 'none',
                        marginTop: '2px',
                      }}
                    >
                      <option value="Pending">Pending</option>
                      {activeJob.status === 'Approved' && <option value="Approved">Approved</option>}
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                  ) : (
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '4px 11px',
                      borderRadius: '9999px',
                      backgroundColor: stBadge.bg,
                      color: stBadge.text,
                      border: `1px solid ${stBadge.border}`,
                      whiteSpace: 'nowrap',
                      marginTop: '2px',
                    }}>
                      {stBadge.label}
                    </span>
                  )}
                </div>

                {/* 3. 2-Column Key-Value Details Grid (Hairline Dividers) */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                  gap: '0 22px',
                  borderTop: '1px solid #E2E8F0',
                  marginBottom: '10px',
                }}>
                  {isEditingInline ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '5px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Client</span>
                        <span style={{ color: '#0F172A', fontWeight: 700, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{clientLabel}</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '4px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Job Order No.</span>
                        <input
                          type="text"
                          value={draft.order_id}
                          onChange={(e) => setDraft(prev => ({ ...prev, order_id: e.target.value }))}
                          aria-label="Job Order Number"
                          style={{
                            width: '115px',
                            fontSize: '9.5px',
                            fontWeight: 700,
                            fontFamily: 'monospace',
                            color: '#0F172A',
                            backgroundColor: '#F8FAFC',
                            border: '1px solid #CBD5E1',
                            borderRadius: '4px',
                            padding: '2px 6px',
                            textAlign: 'right',
                            outline: 'none',
                          }}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '5px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Date Created</span>
                        <span style={{ color: '#0F172A', fontWeight: 600, textAlign: 'right' }}>{formatDateDDMMYYYY(activeJob.created_at)}</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '5px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Created By</span>
                        <span style={{ color: '#0F172A', fontWeight: 600, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{creatorLabel}</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '4px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Salesperson</span>
                        <select
                          value={draft.salesperson}
                          onChange={(e) => {
                            const val = e.target.value
                            const found = salespersons.find((s) => String(s.id) === String(val))
                            setDraft(prev => ({
                              ...prev,
                              salesperson: val,
                              salesperson_name: found ? found.name : ''
                            }))
                          }}
                          aria-label="Salesperson"
                          style={{
                            maxWidth: '140px',
                            fontSize: '9.5px',
                            fontWeight: 600,
                            color: '#0F172A',
                            backgroundColor: '#F8FAFC',
                            border: '1px solid #CBD5E1',
                            borderRadius: '4px',
                            padding: '2px 5px',
                            outline: 'none',
                          }}
                        >
                          <option value="">— None —</option>
                          {draft.salesperson && !salespersons.some((s) => String(s.id) === String(draft.salesperson)) && (
                            <option value={draft.salesperson}>{draft.salesperson_name || `Salesperson #${draft.salesperson}`}</option>
                          )}
                          {salespersons.map((sp) => (
                            <option key={sp.id} value={String(sp.id)}>{sp.name}</option>
                          ))}
                        </select>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', padding: '4px 0', borderBottom: '1px solid #F1F5F9', fontSize: '9.5px' }}>
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>Reference</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="text"
                            value={draft.invoice_number}
                            onChange={(e) => setDraft(prev => ({ ...prev, invoice_number: e.target.value }))}
                            placeholder="Inv #"
                            aria-label="Invoice Number"
                            style={{
                              width: '66px',
                              fontSize: '9px',
                              fontWeight: 600,
                              color: '#0F172A',
                              backgroundColor: '#F8FAFC',
                              border: '1px solid #CBD5E1',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              textAlign: 'right',
                              outline: 'none',
                            }}
                          />
                          <input
                            type="text"
                            value={draft.quotation_number}
                            onChange={(e) => setDraft(prev => ({ ...prev, quotation_number: e.target.value }))}
                            placeholder="Quote #"
                            aria-label="Quotation Number"
                            style={{
                              width: '66px',
                              fontSize: '9px',
                              fontWeight: 600,
                              color: '#0F172A',
                              backgroundColor: '#F8FAFC',
                              border: '1px solid #CBD5E1',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              textAlign: 'right',
                              outline: 'none',
                            }}
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    [
                      { k: 'Client', v: clientLabel, bold: true },
                      { k: 'Job Order No.', v: orderNumStr, mono: true, bold: true },
                      { k: 'Date Created', v: formatDateDDMMYYYY(activeJob.created_at) },
                      { k: 'Created By', v: creatorLabel },
                      { k: 'Salesperson', v: salespersonLabel },
                      { k: 'Reference', v: activeJob.invoice_number || activeJob.quotation_number || '—' },
                    ].map((row, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '5px 0',
                          borderBottom: '1px solid #F1F5F9',
                          fontSize: '9.5px',
                        }}
                      >
                        <span style={{ color: '#64748B', fontWeight: 500, whiteSpace: 'nowrap' }}>{row.k}</span>
                        <span style={{
                          color: '#0F172A',
                          fontWeight: row.bold ? 700 : 600,
                          fontFamily: row.mono ? 'monospace' : 'inherit',
                          textAlign: 'right',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}>
                          {row.v}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* MIDDLE SECTION: Work Description & Attachments Rounded Card */}
              <div style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                border: '1px solid #E2E8F0',
                borderRadius: '10px',
                backgroundColor: '#FFFFFF',
                overflow: 'hidden',
                position: 'relative',
                zIndex: 1,
                marginBottom: '10px',
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 12px',
                  backgroundColor: '#F8FAFC',
                  borderBottom: '1px solid #E2E8F0',
                  flexShrink: 0,
                }}>
                  <span style={{ fontSize: '8.5px', fontWeight: 700, color: '#475569', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
                    WORK SCOPE & SITE ATTACHMENTS
                  </span>
                  <span style={{ fontSize: '8.5px', fontWeight: 600, color: '#64748B' }}>
                    {allAttachments.length} {allAttachments.length === 1 ? 'file' : 'files'}
                  </span>
                </div>

                <div style={{ flex: 1, padding: '10px 12px', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                  {isEditingInline ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => setDraft(prev => ({ ...prev, title: e.target.value }))}
                        placeholder="Job order title"
                        aria-label="Work Scope Title"
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#0F172A',
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #94A3B8',
                          borderRadius: '6px',
                          padding: '5px 8px',
                          outline: 'none',
                        }}
                      />
                      <textarea
                        rows={3}
                        value={draft.description}
                        onChange={(e) => setDraft(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Work scope description / notes..."
                        aria-label="Work Scope Description"
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          fontSize: '9.5px',
                          color: '#334155',
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #CBD5E1',
                          borderRadius: '6px',
                          padding: '5px 8px',
                          lineHeight: '1.4',
                          resize: 'vertical',
                          fontFamily: 'inherit',
                          outline: 'none',
                        }}
                      />
                    </div>
                  ) : (
                    <>
                      <div
                        onDoubleClick={startInlineEdit}
                        style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '-0.01em', marginBottom: '3px' }}
                      >
                        {activeJob.title || 'GENERAL CONTRACT WORK'}
                      </div>

                      {activeJob.description && activeJob.description.trim() && activeJob.description.trim() !== activeJob.title && (
                        <div
                          onDoubleClick={startInlineEdit}
                          style={{ fontSize: '9.5px', color: '#475569', marginBottom: '8px', whiteSpace: 'pre-line', lineHeight: '1.4' }}
                        >
                          {activeJob.description.trim()}
                        </div>
                      )}
                    </>
                  )}

                  {isFetchingDetails && allAttachments.length === 0 && activeJob.has_attachment ? (
                    <div style={{ margin: 'auto 0', padding: '16px', textAlign: 'center', color: '#64748B', fontSize: '10px' }}>
                      Loading attached images & files...
                    </div>
                  ) : allAttachments.length > 0 ? (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)',
                      gap: '6px',
                      marginTop: '6px',
                    }}>
                      {allAttachments.map((att, idx) => {
                        const isImg = isImageAttachment(att)
                        const isPdf = isPdfAttachment(att)
                        const rawName = att.name || `ITEM-${idx + 1}`
                        const cleanCaption = rawName.replace(/\.[a-zA-Z0-9]+$/, '').toUpperCase()

                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              if (isImg) {
                                const imgIdx = imageAttachments.findIndex(i => i.url === att.url)
                                setActiveLightboxIndex(imgIdx >= 0 ? imgIdx : 0)
                              } else {
                                handleOpenDocumentAttachment(att)
                              }
                            }}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              cursor: 'pointer',
                              transition: 'transform 0.12s ease',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.02)')}
                            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                          >
                            <div style={{
                              width: '100%',
                              height: '62px',
                              backgroundColor: '#F8FAFC',
                              borderRadius: '6px',
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: '1px solid #E2E8F0',
                              boxSizing: 'border-box',
                            }}>
                              {isImg ? (
                                <>
                                  <img
                                    src={att.url}
                                    alt={cleanCaption}
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none'
                                      if (e.currentTarget.nextElementSibling) {
                                        e.currentTarget.nextElementSibling.style.display = 'flex'
                                      }
                                    }}
                                    style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#FFFFFF' }}
                                  />
                                  <div style={{
                                    display: 'none',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '2px',
                                    color: '#475569',
                                    width: '100%',
                                    height: '100%',
                                    backgroundColor: '#F8FAFC',
                                  }}>
                                    <FileText size={16} style={{ color: '#0F7638' }} />
                                    <span style={{ fontSize: '7.5px', fontWeight: 700, color: '#334155' }}>
                                      {(rawName.split('.').pop() || 'FILE').toUpperCase()}
                                    </span>
                                  </div>
                                </>
                              ) : isPdf ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', color: '#DC2626', backgroundColor: '#FEF2F2', width: '100%', height: '100%', justifyContent: 'center' }}>
                                  <FileText size={18} />
                                  <span style={{ fontSize: '8px', fontWeight: 800, letterSpacing: '0.04em' }}>PDF</span>
                                </div>
                              ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', color: '#2563EB', backgroundColor: '#EFF6FF', width: '100%', height: '100%', justifyContent: 'center' }}>
                                  <FileText size={18} />
                                  <span style={{ fontSize: '7.5px', fontWeight: 700 }}>DOCUMENT</span>
                                </div>
                              )}
                            </div>
                            <div style={{ marginTop: '3px', fontSize: '7.5px', fontWeight: 700, color: '#334155', textAlign: 'center', wordBreak: 'break-word', lineHeight: '1.15' }}>
                              {cleanCaption}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div style={{
                      margin: 'auto 0',
                      padding: '12px',
                      border: '1px dashed #CBD5E1',
                      borderRadius: '8px',
                      backgroundColor: '#F8FAFC',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      color: '#64748B',
                      fontSize: '9.5px',
                    }}>
                      <Paperclip size={12} />
                      <span>No site images attached.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* BOTTOM SECTION: 2 Side-by-Side Rounded Cards + Signatures + Footer */}
              <div style={{ position: 'relative', zIndex: 1, flexShrink: 0 }}>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: isMobile ? '8px' : '10px', marginBottom: '12px' }}>
                  {/* Card 1: Customer Billing Summary */}
                  <div style={{
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    backgroundColor: '#FFFFFF',
                  }}>
                    <div style={{ fontSize: '8px', fontWeight: 700, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '6px' }}>
                      CLIENT BILLING · {clientLabel.slice(0, 18)}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: '#475569', marginBottom: '3px' }}>
                      <span>Total Amount</span>
                      <span style={{ fontWeight: 600, color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>{fmtSar(totalVal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: '#475569', paddingBottom: '5px', borderBottom: '1px solid #F1F5F9' }}>
                      <span>Amount Received</span>
                      <span style={{ fontWeight: 600, color: paidVal > 0 ? '#16A34A' : '#0F172A', fontVariantNumeric: 'tabular-nums' }}>
                        {paidVal > 0 ? `- ${fmtSar(paidVal)}` : fmtSar(0)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, marginTop: '5px' }}>
                      <span style={{ color: '#0F172A' }}>Balance Due</span>
                      <span style={{ color: balanceVal > 0.01 ? '#DC2626' : '#16A34A', fontVariantNumeric: 'tabular-nums' }}>
                        {fmtSar(balanceVal)}
                      </span>
                    </div>
                  </div>

                  {/* Card 2: Order Summary / Remarks */}
                  <div style={{
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    backgroundColor: '#FFFFFF',
                  }}>
                    <div style={{ fontSize: '8px', fontWeight: 700, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '6px' }}>
                      ORDER SUMMARY
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: '#475569', marginBottom: '3px' }}>
                      <span>Advance Logged</span>
                      <span style={{ fontWeight: 600, color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>{fmtSar(advVal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9.5px', color: '#475569', paddingBottom: '5px', borderBottom: '1px solid #F1F5F9' }}>
                      <span>Payment Terms</span>
                      {isEditingInline ? (
                        <select
                          value={draft.payment_type}
                          onChange={(e) => setDraft(prev => ({ ...prev, payment_type: e.target.value }))}
                          aria-label="Payment Terms"
                          style={{
                            fontSize: '9.5px',
                            fontWeight: 600,
                            color: '#0F172A',
                            backgroundColor: '#F8FAFC',
                            border: '1px solid #CBD5E1',
                            borderRadius: '4px',
                            padding: '1px 5px',
                            outline: 'none',
                          }}
                        >
                          <option value="full">Full Payment</option>
                          <option value="advance">Advance</option>
                          <option value="installment">Installment</option>
                        </select>
                      ) : (
                        <span style={{ fontWeight: 600, color: '#0F172A' }}>{activeJob.payment_type || 'Standard'}</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, marginTop: '5px' }}>
                      <span style={{ color: '#0F172A' }}>Collection State</span>
                      <span style={{ color: isSettled ? '#16A34A' : '#C2410C' }}>
                        {isSettled ? 'Settled' : balanceVal > 0.01 ? 'Due' : 'Open'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3-Column Signature Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '18px', marginTop: '4px', marginBottom: '8px' }}>
                  {['Prepared by', 'Project Lead', 'Approved by'].map((lbl) => (
                    <div key={lbl} style={{ borderTop: '1px solid #CBD5E1', paddingTop: '3px', fontSize: '8px', color: '#64748B' }}>
                      {lbl}
                    </div>
                  ))}
                </div>

                {/* Minimal Footer */}
                <div style={{
                  borderTop: '1px solid #F1F5F9',
                  paddingTop: '5px',
                  textAlign: 'center',
                  fontSize: '8.5px',
                  fontWeight: 600,
                  color: '#64748B',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '12px',
                }}>
                  <span>057 078 7710 / 057 528 7403</span>
                  <span>·</span>
                  <span>ad@arabseason.net</span>
                </div>
              </div>
            </div>
          )
        })()}
      </div>
    </div>

      {/* ── FULL-SCREEN LIGHTBOX GALLERY MODAL ── */}
      {activeLightboxIndex !== null && imageAttachments[activeLightboxIndex] && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.94)',
            zIndex: 1000000,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'blur(10px)',
            padding: '20px'
          }}
          onClick={() => setActiveLightboxIndex(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' && activeLightboxIndex < imageAttachments.length - 1) {
              setActiveLightboxIndex(activeLightboxIndex + 1)
            } else if (e.key === 'ArrowLeft' && activeLightboxIndex > 0) {
              setActiveLightboxIndex(activeLightboxIndex - 1)
            } else if (e.key === 'Escape') {
              setActiveLightboxIndex(null)
            }
          }}
          tabIndex={0}
        >
          {/* Top Bar */}
          <div 
            style={{
              position: 'absolute',
              top: '20px',
              left: '24px',
              right: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: '#ffffff'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '14px', fontWeight: 700 }}>
              Photo {activeLightboxIndex + 1} of {imageAttachments.length} • {imageAttachments[activeLightboxIndex].name}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <a
                href={imageAttachments[activeLightboxIndex].url}
                download={imageAttachments[activeLightboxIndex].name || 'photo.jpg'}
                style={{
                  color: '#ffffff',
                  backgroundColor: 'rgba(255,255,255,0.15)',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  textDecoration: 'none'
                }}
              >
                <Download size={14} />
                <span>Download</span>
              </a>

              <button
                type="button"
                onClick={() => setActiveLightboxIndex(null)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  color: '#ffffff',
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Active Image */}
          <div 
            style={{
              maxWidth: '90vw',
              maxHeight: '75vh',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img 
              src={imageAttachments[activeLightboxIndex].url}
              alt=""
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                if (e.currentTarget.nextElementSibling) {
                  e.currentTarget.nextElementSibling.style.display = 'flex';
                }
              }}
              style={{
                maxWidth: '100%',
                maxHeight: '75vh',
                objectFit: 'contain',
                borderRadius: '8px',
                boxShadow: '0 20px 50px rgba(0,0,0,0.5)'
              }}
            />
            <div 
              style={{ 
                display: 'none', 
                flexDirection: 'column', 
                alignItems: 'center', 
                justifyContent: 'center',
                gap: '12px', 
                color: '#ffffff', 
                padding: '40px',
                backgroundColor: 'rgba(255,255,255,0.1)',
                borderRadius: '12px'
              }}
            >
              <FileText size={48} />
              <div style={{ fontSize: '15px', fontWeight: 600 }}>Preview not supported in browser</div>
              <div style={{ fontSize: '12px', color: '#94a3b8' }}>Please download the file using the button above to view it.</div>
            </div>
          </div>

          {/* Prev / Next Controls */}
          {imageAttachments.length > 1 && (
            <>
              {activeLightboxIndex > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setActiveLightboxIndex(activeLightboxIndex - 1)
                  }}
                  style={{
                    position: 'absolute',
                    left: '24px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.2)',
                    color: '#ffffff',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <ChevronLeft size={28} />
                </button>
              )}

              {activeLightboxIndex < imageAttachments.length - 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setActiveLightboxIndex(activeLightboxIndex + 1)
                  }}
                  style={{
                    position: 'absolute',
                    right: '24px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.2)',
                    color: '#ffffff',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <ChevronRight size={28} />
                </button>
              )}
            </>
          )}

          {/* Bottom Thumbnail Strip */}
          {imageAttachments.length > 1 && (
            <div 
              style={{
                position: 'absolute',
                bottom: '20px',
                display: 'flex',
                gap: '8px',
                overflowX: 'auto',
                maxWidth: '80vw',
                padding: '6px 12px',
                backgroundColor: 'rgba(0,0,0,0.6)',
                borderRadius: '12px'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {imageAttachments.map((img, idx) => (
                <div
                  key={idx}
                  onClick={() => setActiveLightboxIndex(idx)}
                  style={{
                    width: '50px',
                    height: '50px',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    border: idx === activeLightboxIndex ? '2px solid #22c55e' : '2px solid transparent',
                    opacity: idx === activeLightboxIndex ? 1 : 0.6
                  }}
                >
                  <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── PDF / DOCUMENT ATTACHMENT PREVIEW OVERLAY ── */}
      {previewPdf && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(10, 10, 14, 0.88)',
            zIndex: 1000001,
            display: 'flex',
            flexDirection: 'column',
            padding: '16px',
            backdropFilter: 'blur(8px)',
          }}
          onClick={() => setPreviewPdf(null)}
        >
          <div
            style={{
              maxWidth: '960px',
              width: '100%',
              margin: '0 auto 10px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              background: '#18181b',
              color: '#ffffff',
              padding: '10px 14px',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <FileText size={16} color="#f87171" />
              <span style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {previewPdf.name}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <a
                href={previewPdf.blobUrl}
                download={previewPdf.name}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  background: '#ffffff',
                  color: '#0A0A0A',
                  fontSize: '12px',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <Download size={13} />
                <span>Download</span>
              </a>
              <a
                href={previewPdf.blobUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  background: 'rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={13} />
                <span>Open</span>
              </a>
              <button
                type="button"
                onClick={() => setPreviewPdf(null)}
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                aria-label="Close document preview"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <div
            style={{
              maxWidth: '960px',
              width: '100%',
              flex: 1,
              margin: '0 auto',
              borderRadius: '12px',
              overflow: 'hidden',
              background: '#ffffff',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <iframe
              src={previewPdf.blobUrl}
              title={previewPdf.name}
              style={{ width: '100%', height: '100%', border: 'none' }}
            />
          </div>
        </div>
      )}
    </>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
}
