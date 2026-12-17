import React from 'react';
import { Landmark, Wallet } from 'lucide-react';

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
