/**
 * Server-Sided Cashbook PDF Generator Bridge
 * Routes all PDF generation to the Django UniversalPDFGenerator backend (pdf_generator.py),
 * matching the exact publication layout of timesheet_nihaal_sep_2026.pdf:
 * - Branded Corporate Header with Arab Season Logo & CR/VAT details
 * - Navy #0f172a Title Banner with dynamic Ref Code & Period
 * - 4-5 Card KPI Summary block
 * - Publication-grade Table with alternating rows & accounting alignment
 * - Standardized 3-Column Verification & Signature Block
 * - Two-pass NumberedCanvas with confidential notice & outer border
 */

import api from '../api';
import { handlePdfResponse, getFilenameFromResponse } from './pdfDownload';
import { numberToWords } from './numberToWords.js';
import { showError } from './swal';

export { numberToWords };

/**
 * Format currency amount with commas and 2 decimals
 */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount) || amount === '') return 'SAR 0.00';
  return 'SAR ' + Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Server-Sided Table Report Export
 * POSTs filtered table dataset to Django server for ReportLab compilation
 */
export async function exportTableToPdf({
  title = 'CASHBOOK REPORT',
  subtitle = '',
  columns = [],
  rows = [],
  totals = null,
  kpis = null,
  filename = 'report.pdf',
  fileName = null,
  orientation = 'portrait',
  filenamePrefix = 'cashbook_report'
}) {
  const fallbackFilename = fileName || filename || 'cashbook_report.pdf';
  try {
    const payload = {
      title,
      period_text: subtitle,
      columns,
      rows,
      totals,
      kpis,
      filename_prefix: filenamePrefix,
      orientation
    };

    const res = await api.post('cashbook/export-table-pdf/', payload, { responseType: 'blob' });
    handlePdfResponse(res, fallbackFilename);
    return true;
  } catch (err) {
    console.error('Failed to generate server-side table report PDF:', err);
    let serverMessage = err.message || 'Unknown network error';
    if (err.response?.data instanceof Blob) {
      try {
        const text = await err.response.data.text();
        try {
          const json = JSON.parse(text);
          serverMessage = json.detail || json.error || text;
        } catch (_) {
          serverMessage = text.slice(0, 300);
        }
      } catch (_) {}
    } else if (err.response?.data) {
      const d = err.response.data;
      serverMessage = typeof d === 'object' ? (d.detail || d.error || JSON.stringify(d)) : String(d);
    }
    const statusPrefix = err.response?.status ? `[HTTP ${err.response.status}] ` : '';
    await showError('PDF Export Failed', `Failed to generate PDF report from server: ${statusPrefix}${serverMessage}`);
    throw err;
  }
}

async function extractPdfErrorMessage(err) {
  let serverMessage = err.message || 'Unknown network error';
  if (err.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text();
      try {
        const json = JSON.parse(text);
        serverMessage = json.detail || json.error || text;
      } catch (_) {
        serverMessage = text.slice(0, 300);
      }
    } catch (_) {}
  } else if (err.response?.data) {
    const d = err.response.data;
    serverMessage = typeof d === 'object' ? (d.detail || d.error || JSON.stringify(d)) : String(d);
  }
  const statusPrefix = err.response?.status ? `[HTTP ${err.response.status}] ` : '';
  return `${statusPrefix}${serverMessage}`;
}

/**
 * Fetch exact server-generated voucher PDF blob & object URL without triggering download.
 */
export async function fetchPaymentVoucherPdf(voucherData) {
  if (!voucherData) throw new Error('Missing voucher data');
  const vType = (voucherData.voucherType || 'voucher').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const party = (voucherData.payeeName || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const vNo = (voucherData.voucherNo || 'vch').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const fallbackFilename = [vType, party, vNo, new Date().toISOString().slice(0, 10)].filter(Boolean).join('_') + '.pdf';

  try {
    const res = await api.post('cashbook/voucher-pdf/', voucherData, { responseType: 'blob' });
    const filename = getFilenameFromResponse(res, fallbackFilename);
    const blob = new Blob([res.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    return { res, blob, url, filename };
  } catch (err) {
    const msg = await extractPdfErrorMessage(err);
    throw new Error(`Failed to generate voucher PDF from server: ${msg}`);
  }
}

/**
 * Server-Sided Official Payment / Receipt / Agreement Voucher
 * POSTs voucher payload to Django server for ReportLab compilation
 */
export async function printPaymentVoucher(voucherData) {
  if (!voucherData) return;
  try {
    const { res, url, filename } = await fetchPaymentVoucherPdf(voucherData);
    handlePdfResponse(res, filename);
    try { window.URL.revokeObjectURL(url); } catch (_) {}
    return true;
  } catch (err) {
    console.error('Failed to generate server-side payment voucher PDF:', err);
    await showError('Voucher Export Failed', err.message || 'Failed to generate voucher PDF from server.');
    throw err;
  }
}

/**
 * Generate server-side voucher PDF blob and open the browser print dialog via hidden iframe.
 */
export async function openPaymentVoucherPrint(voucherData) {
  if (!voucherData) return;
  try {
    const { url } = await fetchPaymentVoucherPdf(voucherData);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {
        window.open(url, '_blank');
      }
      setTimeout(() => {
        try {
          document.body.removeChild(iframe);
          window.URL.revokeObjectURL(url);
        } catch (_) {}
      }, 60000);
    };
    return true;
  } catch (err) {
    console.error('Failed to print server-side payment voucher PDF:', err);
    window.print();
    return false;
  }
}

/**
 * Build a standardized Payment / Receipt Voucher payload for any Cashbook ledger or dashboard entry.
 */
export function buildEntryVoucherPayload(entry) {
  if (!entry) return null;

  const entryType = entry.entry_type || entry.type || '';
  const isIn = entryType === 'in';
  const debitType = entry.debit_type || '';
  const catLower = (entry.category || '').toLowerCase();
  const isTransfer = debitType === 'Transfer' || catLower === 'transfer';

  const paidAmt = parseFloat(entry.amount ?? entry.credit ?? entry.debit ?? 0) || 0;
  const billedAmt = parseFloat(entry.billed_amount || 0) || 0;
  const displayAmt = paidAmt > 0 ? paidAmt : billedAmt;

  const isCust = !isTransfer && Boolean(
    entry.customer || entry.customer_name || entry.customer_payment || debitType === 'CUSTOMER' ||
    (isIn && (catLower.includes('customer') || catLower === 'sales'))
  );
  const isVend = !isTransfer && Boolean(
    entry.vendor || entry.vendor_name || entry.vendor_payment || debitType === 'VENDOR'
  );
  const isLabour = !isTransfer && !isVend && !isCust && Boolean(
    entry.labour || entry.labour_name || entry.salary_payment || entry.staff_user || entry.staff_name ||
    debitType === 'LABOUR' || debitType === 'SALARY'
  );

  const payeeName =
    entry.party_name ||
    entry.customer_name ||
    entry.vendor_name ||
    entry.labour_name ||
    entry.staff_name ||
    entry.party ||
    (isTransfer ? 'Internal Account Transfer' : (isIn ? 'Customer / Payer' : 'Beneficiary / Payee'));

  let payeeRole = isIn ? 'Payer / Remitter' : 'Beneficiary / Payee';
  if (isCust) payeeRole = 'Customer / Payer';
  else if (isVend) payeeRole = 'Vendor / Supplier';
  else if (isLabour) payeeRole = 'Labour / Staff';
  else if (isTransfer) payeeRole = 'Internal Transfer';

  const voucherType = isTransfer
    ? 'INTERNAL TRANSFER VOUCHER'
    : (isIn ? 'RECEIPT VOUCHER' : 'PAYMENT VOUCHER');

  const rawDate = entry.date || (entry.created_at ? String(entry.created_at).slice(0, 10) : '') || new Date().toISOString().slice(0, 10);
  const jobOrderNum = entry.job_order_number || entry.job_order_ref || '';
  const jobOrderTitle = entry.job_order_title || '';
  const jobOrder = (jobOrderNum && jobOrderTitle)
    ? `${jobOrderNum} · ${jobOrderTitle}`
    : (jobOrderNum || jobOrderTitle || '');
  const accountName =
    entry.bank_account_name ||
    entry.petty_cash_account_name ||
    entry.account_name ||
    (entry.payment_mode === 'Bank Transfer' ? 'Bank Account' : 'Petty Cash');

  const description = entry.remark || entry.description || `${entry.category || 'Cashbook'} transaction`;
  const notes = (isVend && billedAmt > 0 && billedAmt !== paidAmt)
    ? `Total Billed: ${formatCurrency(billedAmt)} | Paid Now: ${formatCurrency(paidAmt)}`
    : '';
  const cf = (entry.custom_fields && typeof entry.custom_fields === 'object') ? entry.custom_fields : {};
  const attachmentName = entry.attachment_name || cf.attachment_name || (Array.isArray(cf.attachments) && cf.attachments[0]?.name) || '';

  return {
    entryId: entry.id || null,
    entryType: entryType || (isIn ? 'in' : 'out'),
    debitType,
    voucherType,
    voucherNo: entry.voucher_no || entry.reference_number || `VCH-${entry.id || Date.now().toString().slice(-6)}`,
    date: rawDate,
    amount: displayAmt,
    billedAmount: billedAmt,
    payeeName,
    payeeRole,
    payeePhone: entry.phone || entry.mobile || '-',
    payeeId: entry.id_number || entry.tax_number || '',
    paymentMode: entry.payment_mode || (entry.bank_account_name ? 'Bank Transfer' : 'Petty Cash'),
    accountName,
    referenceNo: entry.reference_no || entry.reference_number || (entry.id ? `TX-${entry.id}` : ''),
    jobOrder,
    invoiceNumber: entry.invoice_number || '',
    category: entry.category || 'General',
    description,
    runningBalance: entry.running_balance ?? entry.runningBalance ?? null,
    attachmentName,
    particulars: [
      {
        item: description,
        qty: '1',
        rate: formatCurrency(displayAmt),
        amount: formatCurrency(displayAmt)
      }
    ],
    notes
  };
}
