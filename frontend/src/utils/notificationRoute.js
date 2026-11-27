/**
 * Resolve the destination ERP / Cashbook route for a notification item.
 */
export function resolveNotificationRoute(notif, inCashbook = false) {
  if (!notif) return inCashbook ? '/cashbook?tab=ledger' : '/';

  const explicitUrl = notif.action_data?.url || notif.action_data?.route;
  if (typeof explicitUrl === 'string' && explicitUrl.startsWith('/')) {
    return explicitUrl;
  }

  const nType = String(notif.notification_type || '').toLowerCase();
  const aType = String(notif.action_type || '').toLowerCase();
  const title = String(notif.title || '').toLowerCase();
  const msg = String(notif.message || '').toLowerCase();
  const combined = `${nType} ${aType} ${title} ${msg}`;

  const jobId = notif.action_data?.job_order_id || notif.action_data?.job_id;
  if (
    nType.startsWith('job_order') ||
    aType === 'view_job_order' ||
    combined.includes('job order')
  ) {
    if (inCashbook) {
      return jobId ? `/cashbook?tab=job_orders&jobId=${jobId}` : '/cashbook?tab=job_orders';
    }
    return jobId ? `/jobs?jobId=${jobId}` : '/jobs';
  }

  if (
    nType === 'petty_cash_approval' ||
    aType === 'approve_petty_cash' ||
    combined.includes('petty cash') ||
    combined.includes('allowance')
  ) {
    return '/cashbook?tab=bank_accounts';
  }

  if (combined.includes('invoice')) return '/invoices';
  if (combined.includes('quotation')) return '/accounting/quotations';
  if (combined.includes('estimation')) return '/accounting/estimations';
  if (combined.includes('credit note')) return '/credit-notes';
  if (combined.includes('delivery note')) return '/delivery-notes';
  if (combined.includes('salary') || combined.includes('payroll')) return '/salary';
  if (combined.includes('enquir')) return '/enquiries';

  if (combined.includes('vendor')) {
    return inCashbook ? '/cashbook?tab=vendors' : '/accounting/vendors';
  }
  if (combined.includes('customer')) {
    return inCashbook ? '/cashbook?tab=customers' : '/accounting/customers';
  }
  if (combined.includes('expense')) {
    return '/cashbook?tab=expenses';
  }
  if (combined.includes('fund transfer') || combined.includes('transfer')) {
    return '/cashbook?tab=bank_accounts';
  }

  return inCashbook ? '/cashbook?tab=ledger' : '/cashbook';
}
