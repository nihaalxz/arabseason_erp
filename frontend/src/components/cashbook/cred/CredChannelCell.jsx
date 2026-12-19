import React from 'react';
import { Landmark, Wallet } from 'lucide-react';
import { formatJobRef } from './usePagination';

const _cleanAccountName = (val) => {
  const s = String(val || '').trim();
  if (!s || s.toLowerCase() === 'unspecified bank' || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') {
    return '';
  }
  return s;
};

export const isEntryBankSource = (item) => {
  if (!item) return false;
  const cf = (item.custom_fields && typeof item.custom_fields === 'object') ? item.custom_fields : {};
  const bankAccName = _cleanAccountName(item.bank_account_name || cf.bank_account_name);
  if (item.bank_account || bankAccName) return true;
  const raw = String(item.payment_method || item.payment_mode || cf.payment_method || cf.payment_mode || '').toLowerCase();
  return /bank|card|cheque|online|wire|pos/i.test(raw);
};

export const getEntryChannelInfo = (item) => {
  if (!item) return { isBankChannel: false, channelName: 'Petty Cash', accountName: '' };
  const cf = (item.custom_fields && typeof item.custom_fields === 'object') ? item.custom_fields : {};
  const isBankChannel = isEntryBankSource(item);
  const rawMode = String(item.payment_method || item.payment_mode || cf.payment_method || cf.payment_mode || '').trim();
  const channelName = rawMode || (isBankChannel ? 'Bank Transfer' : 'Petty Cash');
  const bankAcc = _cleanAccountName(item.bank_account_name || cf.bank_account_name);
  const pettyAcc = _cleanAccountName(item.petty_cash_account_name || cf.petty_cash_account_name);
  const accountName = isBankChannel ? (bankAcc || pettyAcc) : (pettyAcc || bankAcc);
  return { isBankChannel, channelName, accountName };
};

/**
 * Builds a clean, non-redundant description string for mobile transaction cards,
 * avoiding duplicate party titles, creator names, internal refs, and generic categories.
 */
export const buildCleanCardDescription = (item, title = '') => {
  if (!item) return '';
  const titleLow = String(title || '').trim().toLowerCase();
  const parts = [];

  const pushUnique = (val) => {
    const s = String(val || '').trim();
    if (!s) return;
    const low = s.toLowerCase();
    if (low === titleLow) return;
    if (parts.some((p) => {
      const pLow = p.toLowerCase();
      return pLow === low || pLow.includes(low) || low.includes(pLow);
    })) return;
    parts.push(s);
  };

  // Job Order reference + title
  if (item.job_order_title || item.job_order_number || item.job_order) {
    const jobNum = item.job_order_number ? formatJobRef(item.job_order_number) : '';
    const jobStr = [jobNum, item.job_order_title].filter(Boolean).join(' ');
    if (jobStr) pushUnique(jobStr);
  }

  // Vendor partial/billed summary if meaningful
  if (item.billed_amount && parseFloat(item.billed_amount) > 0) {
    const bAmt = parseFloat(item.billed_amount);
    const pAmt = parseFloat(item.amount || 0);
    if (bAmt > pAmt) {
      pushUnique(`Bill SAR ${bAmt.toFixed(2)} · Due SAR ${(bAmt - pAmt).toFixed(2)}`);
    }
  }

  // Remark (skip auto-generated redundant phrasing if job info already covers it)
  if (item.remark) {
    pushUnique(item.remark);
  }

  // Show party only if card title didn't already show it (e.g. title came from remark)
  const extraParty = item.customer_name || item.vendor_name || item.labour_name || item.staff_name;
  if (extraParty && String(extraParty).trim().toLowerCase() !== titleLow && !titleLow.includes(String(extraParty).trim().toLowerCase())) {
    pushUnique(extraParty);
  }

  // Category only as a clean fallback or when distinct and non-generic
  const cat = String(item.category || '').trim();
  if (cat && !['general', 'transfer'].includes(cat.toLowerCase())) {
    if (parts.length === 0 || (parts.length === 1 && !['sales', 'purchase'].includes(cat.toLowerCase()))) {
      pushUnique(cat);
    }
  }

  return parts.join(' · ');
};

/**
 * CredChannelCell
 * Reusable payment channel indicator shared across Office Ledger, Overview, and Expenses.
 * Displays Bank Building (Landmark) for bank channels or Wallet for petty cash,
 * plus the Paid From account name either below (desktop cell) or inline (`Mode | Account`).
 */
const CredChannelCell = ({
  channel = 'Petty Cash',
  account = '',
  isBank = undefined,
  inline = false,
  className = '',
  style = {}
}) => {
  const chLow = String(channel || '').toLowerCase();
  const isBankChannel = isBank !== undefined
    ? Boolean(isBank)
    : (/bank|card|cheque|online|wire|pos/i.test(chLow) && !/petty/i.test(chLow));
  const ChannelIcon = isBankChannel ? Landmark : Wallet;
  const channelName = channel || (isBankChannel ? 'Bank Transfer' : 'Petty Cash');

  if (inline) {
    return (
      <div
        className={`cred-channel-cell is-inline ${className}`}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '5px',
          minWidth: 0,
          maxWidth: '100%',
          marginTop: '4px',
          fontSize: '11.5px',
          fontWeight: 500,
          color: 'var(--text, #0A0A0A)',
          ...style
        }}
      >
        <ChannelIcon
          size={12}
          strokeWidth={1.9}
          style={{ color: isBankChannel ? '#2563EB' : '#059669', flexShrink: 0, marginTop: '2px' }}
        />
        <span style={{ minWidth: 0, flex: '1 1 auto', whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word', lineHeight: 1.35 }}>
          {channelName}{account ? ` | ${account}` : ''}
        </span>
      </div>
    );
  }

  return (
    <div className={`cred-channel-cell ${className}`} style={{ minWidth: 0, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
        <ChannelIcon
          size={14}
          style={{ color: isBankChannel ? '#2563EB' : 'var(--text-muted, #8C8C8C)', flexShrink: 0 }}
        />
        <span style={{ fontSize: '12px', color: 'var(--text, #0A0A0A)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {channelName}
        </span>
      </div>
      {account && (
        <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px', paddingLeft: '20px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {account}
        </div>
      )}
    </div>
  );
};

export default CredChannelCell;
