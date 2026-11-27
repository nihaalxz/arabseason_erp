/**
 * Shared helpers for the Job Order cancellation approval workflow.
 * An assigned job order can only be cancelled after the user who assigned it
 * accepts the cancellation request.
 */

export function requiresCancellationApproval(job, currentUser) {
  if (!job) return false
  if (job.assigned_by && currentUser?.id) {
    return String(job.assigned_by) !== String(currentUser.id)
  }
  return Boolean(job.requires_cancellation_approval)
}

export function isCancellationPending(job) {
  if (!job) return false
  return job.cancellation_status === 'pending' && String(job.status || '').toLowerCase() !== 'cancelled'
}

export function canRespondToCancellation(job, currentUser) {
  if (!isCancellationPending(job)) return false
  if (job.assigned_by && currentUser?.id) {
    return String(job.assigned_by) === String(currentUser.id)
  }
  return Boolean(job.can_respond_cancellation)
}

export function getCancelConfirmConfig(job, currentUser) {
  const orderRef = job?.order_id || `#${job?.id}`
  if (requiresCancellationApproval(job, currentUser)) {
    const assignerName = job?.assigned_by_name || 'the user who assigned it'
    return {
      title: 'Request Job Order Cancellation?',
      text: `Job Order ${orderRef} can only be cancelled after ${assignerName} accepts your cancellation request. Send cancellation request now?`,
      confirmButtonText: 'Send Cancellation Request',
      isRequest: true
    }
  }
  return {
    title: 'Cancel Job Order?',
    text: `Are you sure you want to cancel Job Order ${orderRef}? The job order number will be retained under Cancelled status and the receivable balance will be cleared.`,
    confirmButtonText: 'Yes, Cancel Job',
    isRequest: false
  }
}
