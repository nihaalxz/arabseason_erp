import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowLeft,
  Landmark, 
  Wallet, 
  Coins, 
  ArrowLeftRight, 
  Search, 
  X, 
  RefreshCw, 
  Download, 
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  ArrowDownLeft,
  TrendingUp,
  Folder,
  Users,
  Building2,
  HardHat,
  Receipt,
  UserCheck,
  Banknote,
  Plus,
  Pencil,
  Trash2,
  Printer,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Layers
} from 'lucide-react';
import CredAnimatedTabs from '../CredAnimatedTabs';
import GooeyMenu from '../GooeyMenu';
import CredPagination from '../CredPagination';
import CredCardCarousel from '../CredCardCarousel';
import MoneyCard from '../MoneyCard';
import Money from '../Money';
import NetBalanceBreakdownCard from '../NetBalanceBreakdownCard';
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, sortNewestFirst, formatJobRef } from '../usePagination';
import ExportTablePdfBtn from '../../common/ExportTablePdfBtn';
import VoucherPrintBtn from '../../common/VoucherPrintBtn';
import { exportTableToPdf, printPaymentVoucher, formatCurrency } from '../../../../utils/cashbookPdfGenerator';

const PERIOD_OPTIONS = [
  { id: 'all', value: 'all', label: 'All Time' },
  { id: 'today', value: 'today', label: 'Today' },
  { id: '7d', value: '7d', label: 'Last 7 Days' },
  { id: 'month', value: 'month', label: 'This Month' },
  { id: '30d', value: '30d', label: 'Last 30 Days' },
  { id: 'year', value: 'year', label: 'This Year' }
];

const CHANNEL_OPTIONS = [
  { id: 'all', value: 'all', label: 'All Channels (Banks & Petty Cash)', icon: Layers },
  { id: 'bank', value: 'bank', label: 'Bank Accounts & Transfers', icon: Landmark },
  { id: 'petty_cash', value: 'petty_cash', label: 'Petty Cash Accounts', icon: Wallet },
  { id: 'transfer', value: 'transfer', label: 'Internal Fund Transfers', icon: ArrowLeftRight }
];

const CredAccountsView = ({
  isCashStaff = false,
  isMobile = false,
  isDarkMode = false,
  onNavigate,
  banks = [],
  pettyCashAccounts = [],
  selectedAccountForStatement = null,
  onSelectAccount,
  accountsFilterTab = 'all',
  onAccountsFilterTabChange,
  statementData = null,
  statementLoading = false,
  statementFlowFilter = 'all',
  onFlowFilterChange,
  statementChannelFilter = 'all',
  onChannelFilterChange,
  statementSearchQuery = '',
  onSearchChange,
  statementDateRangePreset = 'all',
  onPresetChange,
  onOpenTransfer,
  onAddBank,
  onEditBank,
  onDeleteBank,
  onAddPettyCash,
  onEditPettyCash,
  onDeletePettyCash,
  onEditTransaction,
  onDeleteTransaction,
  onExportStatementCSV,
  formatDateDisplay = (d) => d || '—',
  formatTimeDisplay = (t) => t || '',
  safeFormatAmount = (val) => {
    const num = parseFloat(val);
    if (isNaN(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}) => {
  const isAllTab = accountsFilterTab === 'all';
  const isBanksTab = !isCashStaff && accountsFilterTab === 'banks';
  const isPettyCashTab = accountsFilterTab === 'petty_cash';
  const [showClosingBreakdown, setShowClosingBreakdown] = useState(false);

  const activeAccObj = isAllTab
    ? { id: 'all', name: 'All Accounts (Banks & Petty Cash)' }
    : (selectedAccountForStatement?.account || (isBanksTab ? banks[0] : pettyCashAccounts[0]) || {});
  const isBankType = !isAllTab && !isCashStaff && (selectedAccountForStatement?.type || (isBanksTab ? 'bank' : 'petty_cash')) === 'bank';
  const activeAccName = isAllTab
    ? 'All Accounts'
    : (activeAccObj.name || activeAccObj.bank_name || (isBankType ? 'Selected Bank' : 'Selected Petty Cash'));

  // Handle switching between All, Banks and Petty Cash
  const handleTabChange = (newTab) => {
    onAccountsFilterTabChange?.(newTab);
    if (newTab === 'all') {
      onSelectAccount?.({ type: 'all', account: { id: 'all', name: 'All Accounts' } });
    } else if (newTab === 'banks') {
      if (banks.length > 0) {
        onSelectAccount?.({ type: 'bank', account: banks[0] });
      }
    } else if (newTab === 'petty_cash') {
      if (pettyCashAccounts.length > 0) {
        onSelectAccount?.({ type: 'petty_cash', account: pettyCashAccounts[0] });
      }
    }
  };

  // Gooey Account Selector Options
  const accountOptions = useMemo(() => {
    const currentList = isBanksTab ? banks : pettyCashAccounts;
    return currentList.map((item) => {
      const itemName = isBanksTab ? item.bank_name : item.name;
      const bal = safeFormatAmount(item.balance || item.current_balance || '0.00');
      return {
        id: String(item.id),
        value: String(item.id),
        label: itemName,
        sub: `${bal} SAR`,
        icon: isBanksTab ? Landmark : Wallet,
        raw: item
      };
    });
  }, [isBanksTab, banks, pettyCashAccounts, safeFormatAmount]);

  const selectedAccountId = activeAccObj?.id ? String(activeAccObj.id) : (accountOptions[0]?.value || '');

  // Statement Summary
  const summary = statementData?.summary || {
    opening_balance: parseFloat(activeAccObj.balance || activeAccObj.current_balance) || 0,
    total_credits: 0,
    total_debits: 0,
    net_change: 0,
    closing_balance: parseFloat(activeAccObj.balance || activeAccObj.current_balance) || 0,
    transactions_count: 0
  };

  const transactionsList = statementData?.transactions || [];

  // Sort newest first: entry date & time descending, tie-break by id descending
  const sortedTransactions = useMemo(() => sortNewestFirst(transactionsList), [transactionsList]);

  // Pagination for statement transactions
  const statementResetKey = `${accountsFilterTab}_${statementChannelFilter}_${statementFlowFilter}_${statementSearchQuery}_${statementDateRangePreset}_${activeAccObj?.id}`;
  const {
    pageItems: pagedTransactions,
    page: statementPage,
    setPage: setStatementPage,
    totalPages: totalStatementPages,
    rangeStart: statementRangeStart,
    rangeEnd: statementRangeEnd,
    total: totalStatementTransactions
  } = usePagination(sortedTransactions, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, statementResetKey);

  const mapTxToVoucher = (tx) => {
    if (!tx) return null;
    const isTransfer = Boolean(tx.is_transfer);
    const isCredit = (parseFloat(tx.credit) || 0) > 0;
    const amt = isTransfer && (parseFloat(tx.transfer_amount) || 0) > 0
      ? parseFloat(tx.transfer_amount)
      : (isCredit ? parseFloat(tx.credit) : parseFloat(tx.debit || tx.amount || 0));
    const txAccLabel = tx.account_name || activeAccName;
    return {
      entryId: tx.id,
      type: isTransfer ? 'transfer' : (isCredit ? 'receipt' : 'payment'),
      voucherType: isTransfer
        ? 'INTERNAL FUND TRANSFER VOUCHER'
        : (isCredit ? 'RECEIPT VOUCHER - BANK / CASH DEPOSIT' : 'PAYMENT VOUCHER - BANK / CASH DISBURSEMENT'),
      voucherNo: tx.reference_number || `ACC-${tx.id || 'TX'}`,
      date: tx.date || new Date().toISOString().split('T')[0],
      amount: amt,
      payeeName: tx.party_name || (isCredit ? 'Depositor / Client' : 'Beneficiary / Payee'),
      payeeRole: isCredit ? 'Payer / Depositor' : 'Beneficiary / Payee',
      payeePhone: '-',
      paymentMode: tx.payment_mode || (isBankType ? `Bank Transfer (${txAccLabel})` : `Petty Cash (${txAccLabel})`),
      accountName: txAccLabel,
      category: tx.category || 'Bank / Cash Operations',
      description: tx.remark || `${isCredit ? 'Deposit into' : 'Disbursement from'} ${txAccLabel}`,
      particulars: [
        { item: tx.remark || 'Account Transaction', qty: '1', rate: formatCurrency(amt), amount: formatCurrency(amt) }
      ],
      runningBalance: parseFloat(tx.running_balance || 0),
      notes: ''
    };
  };

  const handleExportPDF = () => {
    const columns = isAllTab
      ? [
          { header: 'DATE', dataKey: 'date' },
          { header: 'REF #', dataKey: 'ref' },
          { header: 'ACCOUNT / BY', dataKey: 'account' },
          { header: 'DESCRIPTION', dataKey: 'desc' },
          { header: 'PARTY / BENEFICIARY', dataKey: 'party' },
          { header: 'OUT', dataKey: 'debit' },
          { header: 'IN', dataKey: 'credit' },
          { header: 'BALANCE', dataKey: 'bal' }
        ]
      : [
          { header: 'DATE', dataKey: 'date' },
          { header: 'REF #', dataKey: 'ref' },
          { header: 'DESCRIPTION', dataKey: 'desc' },
          { header: 'PARTY / BENEFICIARY', dataKey: 'party' },
          { header: 'CATEGORY', dataKey: 'cat' },
          { header: 'MONEY OUT (DEBIT)', dataKey: 'debit' },
          { header: 'MONEY IN (CREDIT)', dataKey: 'credit' },
          { header: 'RUNNING BALANCE', dataKey: 'bal' }
        ];
    const rows = sortedTransactions.map(tx => ({
      date: `${formatDateDisplay(tx.date)} ${formatTimeDisplay(tx.time)}`.trim(),
      ref: tx.reference_number || `TX-${tx.id}`,
      account: [tx.account_name, tx.created_by_name ? `by ${tx.created_by_name}` : ''].filter(Boolean).join(' · '),
      desc: tx.remark || 'Transaction',
      party: tx.party_name || '-',
      cat: tx.category || 'General',
      debit: tx.debit > 0 ? formatCurrency(tx.debit) : (tx.is_transfer && tx.transfer_amount > 0 ? `TRF ${formatCurrency(tx.transfer_amount)}` : '-'),
      credit: tx.credit > 0 ? formatCurrency(tx.credit) : '-',
      bal: formatCurrency(tx.running_balance)
    }));
    exportTableToPdf({
      title: isAllTab
        ? 'All Accounts Combined Statement (Banks & Petty Cash)'
        : `${activeAccName} Statement & Transaction Ledger`,
      subtitle: isAllTab
        ? `Period: ${statementDateRangePreset} | Channel: ${statementChannelFilter} | Flow: ${statementFlowFilter} | Total: ${sortedTransactions.length}`
        : `Period: ${statementDateRangePreset} | Flow: ${statementFlowFilter} | Total Transactions: ${sortedTransactions.length}`,
      columns,
      rows,
      totals: {
        debit: formatCurrency(summary.total_debits),
        credit: formatCurrency(summary.total_credits),
        bal: `Close: ${formatCurrency(summary.closing_balance)}`
      },
      fileName: `${activeAccName.replace(/[^a-zA-Z0-9]/g, '_')}_statement_${new Date().toISOString().split('T')[0]}.pdf`
    });
  };

  // Local card active indicator
  const isOpeningActive = statementFlowFilter === 'all';
  const isInActive = statementFlowFilter === 'in';
  const isOutActive = statementFlowFilter === 'out';
  const isClosingActive = statementFlowFilter === 'all';

  // Theme tokens
  const cardBg = isDarkMode ? '#111214' : '#ffffff';
  const borderColor = isDarkMode ? '#232528' : '#e2e8f0';
  const textPrimary = isDarkMode ? '#ffffff' : '#0f172a';
  const textMuted = isDarkMode ? '#94a3b8' : '#64748b';
  const activeBorderColor = isDarkMode ? '#ffffff' : '#0f172a';

  return (
    <div style={{
      width: '100%',
      maxWidth: '1440px',
      margin: '0 auto',
      boxSizing: 'border-box',
      padding: isMobile ? '0.5rem 0.5rem 4rem' : '0.5rem 0 3rem'
    }}>
      {/* ── 2. COMMAND BAR (TITLE & TOP ACTION BUTTONS) ── */}
      {isMobile ? (
        <div style={{ marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('more')}
            aria-label="Back to More"
            style={{
              background: 'none',
              border: 'none',
              padding: '4px 0',
              marginBottom: '10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text, #0A0A0A)',
              outline: 'none',
              width: 'fit-content'
            }}
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', textTransform: 'lowercase' }}>
              accounts
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ExportTablePdfBtn onClick={handleExportPDF} label="PDF" isDarkMode={isDarkMode} />
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'nowrap',
          gap: '0.75rem',
          marginBottom: '1rem'
        }}>
          <h1 style={{
            margin: 0,
            fontSize: '1.5rem',
            fontWeight: '800',
            color: textPrimary,
            letterSpacing: '-0.02em'
          }}>
            Accounts
          </h1>

          {/* Action Buttons in Command Bar */}
          {!isCashStaff && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onOpenTransfer}
                style={{
                  background: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '0.55rem 1.15rem',
                  fontSize: '0.825rem',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? '0 2px 10px rgba(37, 99, 235, 0.35)' : '0 2px 8px rgba(37, 99, 235, 0.2)',
                  transition: 'all 0.15s ease'
                }}
              >
                <ArrowLeftRight size={15} strokeWidth={2.4} />
                <span>Transfer Funds</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── 3. TOOLBAR: ALL / BANKS / PETTY CASH TABS + ACCOUNT OR CHANNEL SELECTOR ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: isMobile ? 'wrap' : 'nowrap',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 35
      }}>
        {/* Animated Tabs: All vs Banks vs Petty Cash */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          overflow: 'visible',
          flexShrink: 0
        }}>
          <CredAnimatedTabs
            tabs={
              isCashStaff
                ? [
                    { id: 'all', label: 'All' },
                    { id: 'petty_cash', label: 'Petty Cash', count: pettyCashAccounts.length }
                  ]
                : [
                    { id: 'all', label: 'All' },
                    { id: 'banks', label: 'Banks', count: banks.length },
                    { id: 'petty_cash', label: 'Petty Cash', count: pettyCashAccounts.length }
                  ]
            }
            value={accountsFilterTab}
            onChange={handleTabChange}
            className="case-preserve"
            layoutId="cred-accounts-type-tabs-pill"
          />
        </div>

        {/* Right Controls: Channel Filter (in All tab) or Single Account Selector */}
        <div style={{ position: 'relative', zIndex: 35, flexShrink: 0, width: isMobile ? '100%' : 'auto' }}>
          {isAllTab ? (
            <GooeyMenu
              key="cred-accounts-channel-dropdown"
              id="cred-accounts-channel-dropdown"
              options={CHANNEL_OPTIONS}
              value={statementChannelFilter}
              onSelect={(raw) => {
                const nextCh = raw?.value || raw?.id || 'all';
                onChannelFilterChange?.(nextCh);
              }}
              onChange={(val) => {
                onChannelFilterChange?.(val || 'all');
              }}
              width={isMobile ? 320 : 340}
              pillHeight={40}
              rowHeight={42}
              className="case-preserve"
              ariaLabel="Filter Account Channel"
            />
          ) : (
            <GooeyMenu
              key={`cred-account-selector-dropdown-${accountsFilterTab}`}
              id={`cred-account-selector-dropdown-${accountsFilterTab}`}
              options={accountOptions}
              value={selectedAccountId}
              onSelect={(raw) => {
                if (raw) {
                  onSelectAccount?.({ type: isBanksTab ? 'bank' : 'petty_cash', account: raw });
                }
              }}
              onChange={(val, raw) => {
                if (raw) {
                  onSelectAccount?.({ type: isBanksTab ? 'bank' : 'petty_cash', account: raw });
                }
              }}
              width={isMobile ? 320 : 360}
              pillHeight={40}
              rowHeight={46}
              className="case-preserve"
              ariaLabel={`Select ${isBanksTab ? 'Bank Account' : 'Petty Cash Account'}`}
            />
          )}
        </div>
      </div>

      {/* ── 4. 3 KPI CARDS DECK ── */}
      <CredCardCarousel
        isMobile={isMobile}
        activeId={showClosingBreakdown ? 'closing' : statementFlowFilter}
        desktopGridColumns="repeat(3, 1fr)"
        style={{
          marginBottom: isMobile ? '16px' : '20px'
        }}
      >
        {/* Card 1: Closing / Net Balance */}
        <MoneyCard
          icon={TrendingUp}
          label="CLOSING BALANCE"
          value={summary.closing_balance}
          caption={`Net balance · ${summary.transactions_count || transactionsList.length} entries`}
          isActive={showClosingBreakdown}
          onClick={() => {
            onFlowFilterChange?.('all');
            setShowClosingBreakdown((prev) => !prev);
          }}
          iconBg={isDarkMode ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9'}
          iconColor={isDarkMode ? '#ffffff' : '#0f172a'}
        />

        {/* Card 2: Cash In / Received */}
        <MoneyCard
          icon={ArrowUpRight}
          label="TOTAL CASH IN"
          value={summary.total_credits}
          variant="positive"
          caption="Total received"
          isActive={isInActive}
          onClick={() => {
            setShowClosingBreakdown(false);
            const next = statementFlowFilter === 'in' ? 'all' : 'in';
            onFlowFilterChange?.(next);
          }}
          iconBg={isDarkMode ? 'rgba(22, 163, 74, 0.12)' : '#dcfce7'}
          iconColor="#16a34a"
        />

        {/* Card 3: Cash Out / Spent */}
        <MoneyCard
          icon={ArrowDownRight}
          label="TOTAL CASH OUT"
          value={summary.total_debits}
          variant="danger"
          caption="Total spent"
          isActive={isOutActive}
          onClick={() => {
            setShowClosingBreakdown(false);
            const next = statementFlowFilter === 'out' ? 'all' : 'out';
            onFlowFilterChange?.(next);
          }}
          iconBg={isDarkMode ? 'rgba(220, 38, 38, 0.12)' : '#fee2e2'}
          iconColor="#dc2626"
        />
      </CredCardCarousel>

      <NetBalanceBreakdownCard
        isOpen={showClosingBreakdown}
        title="Net Balance (Closing)"
        netBalance={summary.closing_balance}
        totalIn={summary.total_credits}
        totalOut={summary.total_debits}
        openingOrAdjustment={summary.opening_balance}
        openingLabel="Opening Balance"
        onClose={() => setShowClosingBreakdown(false)}
      />

      {/* ── 5. SEARCH & PERIOD TOOLBAR ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 30
      }}>
        {/* Search Bar */}
        <div style={{
          position: 'relative',
          flex: 1,
          minWidth: isMobile ? '100%' : '260px',
          maxWidth: isMobile ? 'none' : '360px'
        }}>
          <Search size={15} style={{
            position: 'absolute',
            left: '0.85rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: textMuted,
            pointerEvents: 'none'
          }} />
          <input
            type="text"
            placeholder="Search remark, party, ref #..."
            value={statementSearchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            style={{
              width: '100%',
              height: '38px',
              padding: '0 2rem 0 2.35rem',
              borderRadius: '10px',
              border: `1px solid ${borderColor}`,
              background: isDarkMode ? '#16181b' : '#f8fafc',
              color: textPrimary,
              fontSize: '0.825rem',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {statementSearchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange?.('')}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: textMuted,
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Period Selection (Statements only) */}
        <div style={{ position: 'relative', zIndex: 30 }}>
          <GooeyMenu
            id="cred-accounts-period-dropdown"
            options={PERIOD_OPTIONS}
            value={statementDateRangePreset}
            onSelect={(raw) => {
              if (raw?.value || raw?.id) {
                onPresetChange?.(raw.value || raw.id);
              }
            }}
            width={200}
            pillHeight={38}
            rowHeight={38}
            labelPrefix="Period: "
            className="case-preserve"
            ariaLabel="Filter Statement Period"
          />
        </div>
      </div>

      {/* ── 6. TABLE CARD SECTION ── */}
      {(
        /* ═════════════════════════════════════════════════════════════════════
           BANK / PETTY CASH STATEMENT VIEW
           ═════════════════════════════════════════════════════════════════════ */
        statementLoading && (!sortedTransactions || sortedTransactions.length === 0) ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '48px 24px',
              textAlign: 'center',
              color: 'var(--text-muted, #8C8C8C)'
            }}
          >
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
            <div style={{ fontSize: '14px', fontWeight: 600 }}>Loading statement ledger...</div>
          </div>
        ) : sortedTransactions.length === 0 ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '54px 24px',
              textAlign: 'center'
            }}
          >
            <div 
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'var(--bg-panel, #f1f5f9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
                color: 'var(--text-muted, #8C8C8C)'
              }}
            >
              <Coins size={22} />
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text, #0A0A0A)', margin: '0 0 6px' }}>
              No Statement Transactions Recorded
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted, #8C8C8C)', margin: '0 0 16px' }}>
              {statementSearchQuery || statementFlowFilter !== 'all' 
                ? 'No results match your search query or flow filter.' 
                : `No entries recorded for ${activeAccName}.`}
            </p>
          </div>
        ) : isMobile ? (
          /* MOBILE VIEW: Cards data arrangement */
          <div className="cred-ledger-table-wrap cred-mobile-tx-list" style={{ marginBottom: '20px' }}>
            {pagedTransactions.map((tx, idx) => {
              const isCredit = (parseFloat(tx.credit) || 0) > 0;
              const isDebit = (parseFloat(tx.debit) || 0) > 0;
              const isPureTransfer = Boolean(tx.is_transfer && !isCredit && !isDebit && (parseFloat(tx.transfer_amount) || 0) > 0);
              const amount = isPureTransfer ? tx.transfer_amount : (isCredit ? tx.credit : isDebit ? tx.debit : (tx.amount || 0));
              const dateStr = formatDateDisplay(tx.date);
              const timeStr = tx.time ? formatTimeDisplay(tx.time) : '';

              const cat = (tx.category || '').toLowerCase();
              const EntityIcon = isPureTransfer
                ? ArrowLeftRight
                : cat.includes('customer')
                ? Users
                : cat.includes('vendor')
                ? Building2
                : (cat.includes('salary') || cat.includes('labour'))
                ? HardHat
                : cat.includes('expense')
                ? Receipt
                : (tx.channel_type === 'bank' || isBanksTab)
                ? Landmark
                : Wallet;

              const rawParty = String(tx.party_name || '').trim();
              const rawRemark = String(tx.remark || '').trim();
              const title = rawParty || rawRemark || (isCredit ? 'Deposit / Cash In' : 'Disbursement / Cash Out');
              const titleLow = title.toLowerCase();

              const descParts = [];
              const pushPart = (val) => {
                const s = String(val || '').trim();
                if (!s) return;
                const low = s.toLowerCase();
                if (low === titleLow) return;
                if (descParts.some((p) => {
                  const pLow = p.toLowerCase();
                  return pLow === low || pLow.includes(low) || low.includes(pLow);
                })) return;
                descParts.push(s);
              };

              if (isAllTab && tx.account_name) {
                pushPart(tx.account_name);
              }
              if (rawRemark && !(isPureTransfer && tx.account_name && /transfer from/i.test(rawRemark))) {
                pushPart(rawRemark);
              }
              if (descParts.length === 0 || (isAllTab && descParts.length === 1 && tx.account_name)) {
                const catName = String(tx.category || '').trim();
                if (catName && !['general', 'transfer'].includes(catName.toLowerCase())) {
                  pushPart(catName);
                }
              }
              const descriptionText = descParts.join(' · ');

              return (
                <div 
                  key={tx.id || idx} 
                  className="cred-ledger-table-row cred-mobile-tx-card is-inert"
                  style={{
                    background: isDarkMode ? 'var(--bg-panel, #141414)' : 'var(--bg-panel, #F7F7F7)',
                    borderRadius: '20px',
                    padding: '14px 16px',
                    marginBottom: '12px',
                    boxSizing: 'border-box'
                  }}
                >
                  <div className="cred-table-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                    {/* Top Metadata */}
                    <div 
                      className="cred-mobile-card-top" 
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        width: '100%',
                        lineHeight: 1.2
                      }}
                    >
                      <span 
                        className="cred-mobile-card-datetime" 
                        style={{
                          fontSize: '11px',
                          fontWeight: 400,
                          color: 'var(--text-muted, #8C8C8C)',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {dateStr}{timeStr ? `, ${timeStr}` : ''}
                      </span>

                      <div 
                        className="cred-mobile-card-top-right" 
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexShrink: 0
                        }}
                      >
                        <span 
                          className="cred-mobile-card-balance" 
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-muted, #8C8C8C)',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          bal: <Money value={tx.running_balance} />
                        </span>
                        <VoucherPrintBtn
                          onClick={() => printPaymentVoucher(mapTxToVoucher(tx))}
                          title={`Print Voucher for ${tx.remark || tx.reference_number || 'Transaction'}`}
                          isDarkMode={isDarkMode}
                        />
                        {onEditTransaction && (
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            title={tx.is_transfer ? 'Edit Transfer' : 'Edit Transaction'}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '4px',
                              color: 'var(--text-muted, #8C8C8C)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {onDeleteTransaction && (
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx)}
                            title={tx.is_transfer ? 'Delete Transfer & Reverse Both Accounts' : 'Delete Transaction'}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '4px',
                              color: '#dc2626',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Middle Row */}
                    <div 
                      className="cred-mobile-card-main" 
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        width: '100%'
                      }}
                    >
                      <div 
                        className="cred-mobile-card-entity" 
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                          flex: 1
                        }}
                      >
                        <div 
                          className="cred-particulars-icon"
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: isDarkMode ? '#1e2024' : '#f1f5f9',
                            border: `1px solid ${borderColor}`,
                            color: textPrimary,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                            flexShrink: 0
                          }}
                        >
                          <EntityIcon size={16} strokeWidth={1.7} />
                          <div
                            className="cred-direction-badge"
                            style={{
                              position: 'absolute',
                              right: '-2px',
                              bottom: '-2px',
                              width: '14px',
                              height: '14px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#ffffff',
                              background: isCredit ? '#19B25B' : isDebit ? '#E5482E' : '#8C8C8C',
                              boxShadow: '0 0 0 1.5px var(--card-bg, #ffffff)'
                            }}
                          >
                            {isCredit ? (
                              <ArrowDownLeft size={9} strokeWidth={2.5} />
                            ) : isDebit ? (
                              <ArrowUpRight size={9} strokeWidth={2.5} />
                            ) : (
                              <ArrowLeftRight size={8} strokeWidth={2.5} />
                            )}
                          </div>
                        </div>

                        <div 
                          className="cred-mobile-card-title" 
                          style={{
                            fontSize: '15px',
                            fontWeight: 600,
                            color: 'var(--text, #0A0A0A)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            lineHeight: 1.25
                          }}
                        >
                          {title}
                        </div>
                      </div>

                      <div 
                        className="cred-mobile-card-amount"
                        style={{
                          fontSize: '15.5px',
                          fontWeight: 600,
                          textAlign: 'right',
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                          color: isPureTransfer ? '#2563EB' : (isCredit ? 'var(--positive, #19B25B)' : isDebit ? 'var(--danger, #E5482E)' : 'var(--text, #0A0A0A)')
                        }}
                      >
                        <span style={{ marginRight: '1px' }}>{isPureTransfer ? '⇄ ' : (isCredit ? '+' : isDebit ? '-' : '')}</span>
                        <Money value={amount} />
                      </div>
                    </div>

                    {/* Bottom Row */}
                    {descriptionText && (
                      <div 
                        className="cred-mobile-card-bottom" 
                        style={{
                          paddingLeft: '42px',
                          fontSize: '12px',
                          lineHeight: 1.45,
                          color: 'var(--text-muted, #737373)',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          overflow: 'visible'
                        }}
                      >
                        {descriptionText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* DESKTOP TABLE VIEW */
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
            width: '100%',
            boxSizing: 'border-box'
          }}>
            {/* Table Top Action Bar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.75rem 1rem',
              background: isDarkMode ? '#141517' : '#f8fafc',
              borderBottom: `1px solid ${borderColor}`,
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <span style={{ fontSize: '0.74rem', fontWeight: '800', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {isAllTab ? 'ALL ACCOUNTS (BANKS & PETTY CASH) COMBINED STATEMENT' : `${activeAccName} STATEMENT TRANSACTIONS`}
              </span>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
                <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
                <button
                  type="button"
                  className="cred-quiet-btn"
                  onClick={onExportStatementCSV}
                  title="Export CSV"
                >
                  <Download size={16} />
                  <span>export csv</span>
                </button>
              </div>
            </div>

            {/* Proportional Table */}
            <div style={{ width: '100%', overflowX: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{
                    borderBottom: `1px solid ${borderColor}`,
                    background: isDarkMode ? '#141517' : '#f8fafc'
                  }}>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '12%' }}>DATE & TIME</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '11%' }}>REF # / VOUCHER</th>
                    {isAllTab && (
                      <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '15%' }}>ACCOUNT / BY</th>
                    )}
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: isAllTab ? '16%' : '21%' }}>DESCRIPTION</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: isAllTab ? '12%' : '14%' }}>PARTY / BENEFICIARY</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '9%' }}>CATEGORY</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '8%' }}>MONEY OUT</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '8%' }}>MONEY IN</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textPrimary, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '9%' }}>RUNNING BALANCE</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'center', whiteSpace: 'nowrap', width: '7%' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTransactions.map((tx, idx) => (
                    <tr
                      key={tx.id || idx}
                      className="cred-table-row"
                      style={{ borderBottom: `1px solid ${borderColor}` }}
                    >
                      <td style={{ padding: '8px 8px', fontSize: '0.8rem', color: textPrimary, verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: '600' }}>{formatDateDisplay(tx.date)}</div>
                        {tx.time && (
                          <div style={{ fontSize: '0.68rem', color: textMuted }}>
                            {formatTimeDisplay(tx.time)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.74rem', fontFamily: 'monospace', color: textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.reference_number || `TX-${tx.id}`}
                      </td>
                      {isAllTab && (
                        <td style={{ padding: '8px 8px', fontSize: '0.78rem', color: textPrimary, verticalAlign: 'middle', maxWidth: '175px' }}>
                          <div style={{ fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: tx.channel_type === 'transfer' ? '#2563EB' : textPrimary }} title={tx.account_name}>
                            {tx.account_name || '—'}
                          </div>
                          {tx.created_by_name && (
                            <div style={{ fontSize: '0.68rem', color: textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              by {tx.created_by_name}
                            </div>
                          )}
                        </td>
                      )}
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '600', color: textPrimary, verticalAlign: 'middle', maxWidth: '180px' }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.remark || 'Transaction'}>
                          {tx.remark || 'Transaction'}
                        </div>
                        {tx.cashbook_name && (
                          <div style={{ fontSize: '0.68rem', color: textMuted, fontWeight: '400', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            Via: {tx.cashbook_name}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.8rem', color: textPrimary, verticalAlign: 'middle', maxWidth: '130px' }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.party_name}>
                          {tx.party_name || '—'}
                        </div>
                      </td>
                      <td style={{ padding: '8px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <span style={{ color: 'var(--text-muted, #8C8C8C)', fontSize: '12px', fontWeight: 500 }}>
                          {tx.category || 'General'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.debit > 0 ? '#dc2626' : textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.debit > 0 ? `-${safeFormatAmount(tx.debit)}` : '—'}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.credit > 0 ? '#16a34a' : (tx.is_transfer && tx.transfer_amount > 0 ? '#2563EB' : textMuted), verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.credit > 0 ? `+${safeFormatAmount(tx.credit)}` : (tx.is_transfer && tx.transfer_amount > 0 ? `⇄ ${safeFormatAmount(tx.transfer_amount)}` : '—')}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.84rem', fontWeight: '800', textAlign: 'right', color: textPrimary, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {safeFormatAmount(tx.running_balance)} <span style={{ fontSize: '0.7rem', fontWeight: '600', color: textMuted }}>SAR</span>
                      </td>
                      <td style={{ padding: '8px 8px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                          <VoucherPrintBtn
                            onClick={() => printPaymentVoucher(mapTxToVoucher(tx))}
                            title={`Print Voucher for ${tx.remark || tx.reference_number || 'Transaction'}`}
                            isDarkMode={isDarkMode}
                          />
                          {onEditTransaction && (
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              title={tx.is_transfer ? 'Edit Transfer' : 'Edit Transaction'}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: '4px',
                                color: textMuted,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '6px'
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          {onDeleteTransaction && (
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx)}
                              title={tx.is_transfer ? 'Delete Transfer & Reverse Both Accounts' : 'Delete Transaction'}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: '4px',
                                color: '#dc2626',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '6px'
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* ── 7. PAGINATION ── */}
      <CredPagination
        page={statementPage}
        totalPages={totalStatementPages}
        rangeStart={statementRangeStart}
        rangeEnd={statementRangeEnd}
        total={totalStatementTransactions}
        onPageChange={setStatementPage}
        isMobile={isMobile}
      />
    </div>
  );
};

export default CredAccountsView;
