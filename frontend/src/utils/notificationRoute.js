/**
 * Resolve the destination ERP / Cashbook route for a notification item.
 */
export function resolveNotificationRoute(notif, inOfficebook = false) {
  if (!notif) return inOfficebook ? '/officebook?tab=ledger' : '/accounting';

  const explicitUrl = notif.action_data?.url || notif.action_data?.route;
  if (typeof explicitUrl === 'string' && explicitUrl.startsWith('/')) {
    if (explicitUrl.startsWith('/cashbook')) return explicitUrl.replace('/cashbook', '/officebook');
    if (explicitUrl === '/enquiries') return '/officebook?tab=enquiries';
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
    if (inOfficebook) {
      return jobId ? `/officebook?tab=job_orders&jobId=${jobId}` : '/officebook?tab=job_orders';
    }
    return jobId ? `/jobs?jobId=${jobId}` : '/jobs';
  }

  if (
    nType === 'petty_cash_approval' ||
    aType === 'approve_petty_cash' ||
    combined.includes('petty cash') ||
    combined.includes('allowance')
  ) {
    return '/officebook?tab=bank_accounts';
  }

  if (combined.includes('invoice')) return '/invoices';
  if (combined.includes('quotation')) return '/accounting/quotations';
  if (combined.includes('estimation')) return '/accounting/estimations';
  if (combined.includes('credit note')) return '/credit-notes';
  if (combined.includes('delivery note')) return '/delivery-notes';
  if (combined.includes('salary') || combined.includes('payroll')) return '/salary';
  if (combined.includes('enquir')) return '/officebook?tab=enquiries';
  if (combined.includes('planning') || combined.includes('project plan')) return '/officebook?tab=planning';

  if (combined.includes('vendor')) {
    return inOfficebook ? '/officebook?tab=vendors' : '/accounting/vendors';
  }
  if (combined.includes('customer')) {
    return inOfficebook ? '/officebook?tab=customers' : '/accounting/customers';
  }
  if (combined.includes('expense')) {
    return '/officebook?tab=expenses';
  }
  if (combined.includes('fund transfer') || combined.includes('transfer')) {
    return '/officebook?tab=bank_accounts';
  }

  return inOfficebook ? '/officebook?tab=ledger' : '/officebook';
}
