import React from 'react'
import { ChevronDown } from 'lucide-react'
import api from '../../api'
import { showConfirm, showError, showToast } from '../../utils/swal'
import {
  requiresCancellationApproval,
  isCancellationPending
} from '../../utils/jobCancellation'

/**
 * Normalize a job order's operational status into display dot color, label, and option value.
 */
export const getOperationalStatusMeta = (status) => {
  const s = String(status || '').trim()
  const normalized = s.toLowerCase()
  if (normalized === 'pending') return { dotColor: '#f59e0b', label: 'Pending', value: 'Pending' }
  if (normalized === 'in progress') return { dotColor: '#3b82f6', label: 'In Progress', value: 'In Progress' }
  if (normalized === 'completed') return { dotColor: '#10b981', label: 'Completed', value: 'Completed' }
  if (normalized === 'cancelled') return { dotColor: '#dc2626', label: 'Cancelled', value: 'Cancelled' }
  return { dotColor: '#8C8C8C', label: s || 'Pending', value: s || 'Pending' }
}

/**
 * Apply an inline operational status transition while preserving cancellation-approval and admin-restore rules.
 */
export const applyInlineJobOrderStatus = async ({
  job,
  newStatus,
  isAdmin,
  onCancelJob,
  setUpdatingStatusId,
  onUpdated,
  onAfterPatch,
  onAfterRestore
}) => {
  if (!job || !newStatus || newStatus === job.status) return

  if (newStatus === 'Cancelled') {
    if (onCancelJob) await onCancelJob(job)
    return
  }

  if (job.status === 'Cancelled') {
    if (!isAdmin) {
      showError('Restore Not Allowed', 'Only administrators can restore cancelled job orders.')
      return
    }
    const orderRef = job.order_id || `#${job.id}`
    const confirmed = await showConfirm({
      title: 'Restore Job Order?',
      text: `Restore cancelled Job Order ${orderRef} and set status to ${newStatus}?`,
      confirmButtonText: `Yes, Set ${newStatus}`,
    })
    if (!confirmed) return

    try {
      setUpdatingStatusId(job.id)
      let res = await api.post(`job-orders/${job.id}/restore-job/`)
      if (newStatus !== 'Pending') {
        res = await api.patch(`job-orders/${job.id}/`, { status: newStatus })
      }
      const updated = { ...job, ...(res.data || {}), status: newStatus, cancellation_status: 'none' }
      if (onUpdated) onUpdated(updated)
      showToast(`Job Order ${orderRef} restored to ${newStatus}.`, 'success')
      if (onAfterRestore) await onAfterRestore(updated)
    } catch (err) {
      console.error('Failed to restore job order status', err)
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to restore job order.'
      showError('Restore Failed', errorMsg)
    } finally {
      setUpdatingStatusId(null)
    }
    return
  }

  try {
    setUpdatingStatusId(job.id)
    const res = await api.patch(`job-orders/${job.id}/`, { status: newStatus })
    const updatedData = res.data || {}
    const updatedStatus = updatedData.status || newStatus
    const updated = { ...job, ...updatedData, status: updatedStatus }
    if (onUpdated) onUpdated(updated)
    showToast(`Status updated to ${updatedStatus}`, 'success')
    if (onAfterPatch) await onAfterPatch(updatedStatus, updated)
  } catch (err) {
    console.error('Failed to update job status', err)
    const statusErr = Array.isArray(err.response?.data?.status) ? err.response.data.status[0] : err.response?.data?.status
    const errorMsg = statusErr || err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to update job status.'
    showError('Status Update Failed', errorMsg)
  } finally {
    setUpdatingStatusId(null)
  }
}

/**
 * Borderless minimal inline status selector overlaying an accessible native select over the status display.
 */
const InlineJobStatusSelect = ({
  job,
  currentUser,
  isAdmin,
  isSaving = false,
  onChange,
  children,
  style = {}
}) => {
  const { dotColor, label, value } = getOperationalStatusMeta(job?.status)
  const cancelPending = isCancellationPending(job)
  const cancelRequiresApproval = job?.status !== 'Cancelled' && requiresCancellationApproval(job, currentUser)
  const lockedCancelled = job?.status === 'Cancelled' && !isAdmin
  const isDisabled = isSaving || lockedCancelled

  return (
    <span
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 4px',
        marginLeft: '-4px',
        borderRadius: '6px',
        fontSize: '12.5px',
        fontWeight: 400,
        color: 'var(--text, #111111)',
        opacity: isSaving ? 0.55 : 1,
        cursor: isDisabled ? 'default' : 'pointer',
        whiteSpace: 'nowrap',
        ...style
      }}
      title={lockedCancelled ? 'Only administrators can restore cancelled job orders' : 'Click to change status'}
    >
      {children || (
        <>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: dotColor, flexShrink: 0 }} />
          <span>{label}</span>
        </>
      )}
      {!lockedCancelled && (
        <ChevronDown
          size={11}
          style={{
            color: 'var(--text-muted, #8C8C8C)',
            opacity: 0.65,
            flexShrink: 0,
            marginLeft: '-2px'
          }}
        />
      )}
      {!lockedCancelled && (
        <select
          aria-label={`Change status for ${job?.order_id || job?.title || `Job #${job?.id}`}`}
          value={value}
          disabled={isDisabled}
          onChange={(e) => onChange(job, e.target.value)}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            minWidth: 0,
            minHeight: 0,
            padding: 0,
            margin: 0,
            border: 'none',
            opacity: 0,
            cursor: isDisabled ? 'default' : 'pointer'
          }}
        >
          <option value="Pending">Pending</option>
          <option value="In Progress">In Progress</option>
          <option value="Completed">Completed</option>
          <option value="Cancelled" disabled={cancelPending}>
            {cancelPending ? 'Cancelled (Requested)' : (cancelRequiresApproval ? 'Request Cancellation' : 'Cancelled')}
          </option>
        </select>
      )}
    </span>
  )
}

export default InlineJobStatusSelect
