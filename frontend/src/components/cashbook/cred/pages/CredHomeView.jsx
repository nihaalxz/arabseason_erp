import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import CredPageHeader from '../CredPageHeader';
import MoneyCard from '../MoneyCard';
import CredSearchInput from '../CredSearchInput';
import CredDropdownSelect from '../CredDropdownSelect';
import GooeyMenu from '../GooeyMenu';
import CredAnimatedTabs from '../CredAnimatedTabs';
import CredLedgerTable, { getEntryEntities } from '../CredLedgerTable';
import Money from '../Money';
import CredCardCarousel from '../CredCardCarousel';
import CredPagination from '../CredPagination';
import CredMobileTxList from '../CredMobileTxList';
import CredMyHistoryView from './CredMyHistoryView';
import { showWarning, showSuccess } from '../../../../utils/swal';
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, sortNewestFirst } from '../usePagination';
import { 
  Coins, 
  ArrowDownLeft, 
  ArrowUpRight, 
  TrendingUp, 
  ChevronDown, 
  Check, 
  Wallet, 
  Landmark, 
  Users, 
  User, 
  Building2, 
  HardHat, 
  Briefcase, 
  Receipt,
  ArrowLeftRight,
  Layers,
  FileText,
  History
} from 'lucide-react';

/**
 * CredHomeView (Task C: Home Page = Cash Ledger)
 * 1. Shared Page Header at the top
 * 2. Four MoneyCards row (total flow, cash in, cash out, net flow) acting as filters
 * 3. Compact 36px filter toolbar: All Payments dropdown, minimal date tabs, clear all filters, search box
 * 4. LEDGER (n) Section Header
 * 5. Outlined 20px card with CRED table (8 columns, sticky header, 56px rows, dotted separators)
 */
const CredHomeView = ({
  isMobile = false,
  kpi = {},
  transactions = [],
  banks = [],
  accounts = [],
  pettyCashAccounts = [],
  duration = 'all',
  onDurationChange = () => {},
  searchQuery = '',
  onSearchChange = () => {},
  onExport = () => {},
  isDarkMode = false,
  onToggleTheme = () => {},
  onOpenEntry = () => {},
  onOpenCashIn = () => {},
  onOpenCashOut = () => {},
  onOpenTransfer = () => {},
  onRefresh = () => {},
  isRefreshing = false,
  onOpenMembers = () => {},
  onOpenRecycleBin = () => {},
  recycleBinCount = 0,
  selectedScope = '__all__',
  onScopeChange = () => {},
  isLoading = false,
  isCashStaff = undefined,
  onPrintVoucher = null,
  onOpenMyHistory = null
}) => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Card filter state: null | 'in' | 'out' | 'net' (initialized from URL if present)
  const [cardFilter, setCardFilter] = useState(() => {
    const f = searchParams.get('flow');
    return (f === 'in' || f === 'out' || f === 'net') ? f : null;
  });

  // Sync flow param when searchParams change (e.g. browser back/forward or tab navigation)
  useEffect(() => {
    const flowParam = searchParams.get('flow');
    if (flowParam === 'in' || flowParam === 'out' || flowParam === 'net') {
      setCardFilter(flowParam);
    } else if (!flowParam && cardFilter !== null) {
      setCardFilter(null);
    }
  }, [searchParams]);

  // Table payment type & source filters: 'all' | 'customer' | 'vendor' | 'labour' | 'job_order' | 'expense' | 'my_history'
  const [paymentTypeFilter, setPaymentTypeFilter] = useState('all');
  const [paymentSourceFilter, setPaymentSourceFilter] = useState('all'); // 'all' | 'bank' | 'petty_cash'
  const [paymentAccountFilter, setPaymentAccountFilter] = useState('all'); // 'all' | '<account_id>'
  const [isPaymentDropdownOpen, setIsPaymentDropdownOpen] = useState(false);
  const [myHistoryTotal, setMyHistoryTotal] = useState(0);
  const [myHistoryRefreshTick, setMyHistoryRefreshTick] = useState(0);

  const bankAccountsList = useMemo(() => {
    if (Array.isArray(banks) && banks.length > 0) return banks;
    return (accounts || []).filter(a => a && a.bank_name !== undefined);
  }, [banks, accounts]);

  const pettyAccountsList = useMemo(() => {
    if (Array.isArray(pettyCashAccounts) && pettyCashAccounts.length > 0) return pettyCashAccounts;
    return (accounts || []).filter(a => a && a.bank_name === undefined);
  }, [pettyCashAccounts, accounts]);

  const isBankSourceEntry = (e) => {
    if (!e) return false;
    if (e.bank_account || e.bank_account_name) return true;
    const mode = (e.payment_mode || '').trim().toLowerCase();
    return mode === 'bank transfer' || mode === 'bank' || mode === 'card' || mode === 'cheque' || mode === 'online';
  };

  const isPettySourceEntry = (e) => {
    if (!e) return false;
    if (isBankSourceEntry(e)) return false;
    if (e.petty_cash_account || e.petty_cash_account_name) return true;
    const mode = (e.payment_mode || '').trim().toLowerCase();
    return mode === 'petty cash' || mode === 'cash' || mode === 'self account' || !mode || mode === 'cash (general)' || mode === 'by hand';
  };

  const formatKpiMoney = (val) => {
    const num = Number(val) || 0;
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Handle card click with URL sync (Task 4)
  const handleCardClick = (filterType) => {
    let nextFilter = null;
    if (filterType !== 'all') {
      nextFilter = cardFilter === filterType ? null : filterType;
    }
    setCardFilter(nextFilter);
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      if (nextFilter) {
        p.set('flow', nextFilter);
      } else {
        p.delete('flow');
      }
      return p;
    }, { replace: true });
  };

  // Check if any filter is active for the "clear all filters" link
  const isAnyFilterActive = Boolean(
    cardFilter !== null || 
    duration !== 'all' || 
    paymentTypeFilter !== 'all' || 
    paymentSourceFilter !== 'all' ||
    paymentAccountFilter !== 'all' ||
    (searchQuery && searchQuery.trim().length > 0)
  );

  const handleClearAllFilters = () => {
    setCardFilter(null);
    setPaymentTypeFilter('all');
    setPaymentSourceFilter('all');
    setPaymentAccountFilter('all');
    if (onDurationChange) onDurationChange('all');
    if (onSearchChange) onSearchChange('');
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      p.delete('flow');
      return p;
    }, { replace: true });
  };

  const isTransferFund = (e) => {
    if (!e) return false;
    const cat = (e.category || '').toLowerCase().trim();
    const party = (e.party_name || e.party || '').toLowerCase().trim();
    const remark = (e.remark || '').toLowerCase().trim();
    const txType = (e.transaction_type || '').toLowerCase().trim();
    const debitType = (e.debit_type || '').toLowerCase().trim();
    if (cat === 'transfer' || debitType === 'transfer') return true;
    if (party.includes('internal transfer') || party.includes('internal bank transfer') || party.includes('internal petty cash transfer') || party.includes('➔') || party.includes('->')) return true;
    if (remark.includes('bank withdrawal to petty cash') || remark.includes('petty cash to bank') || remark.includes('internal transfer')) return true;
    if (e.petty_cash_account && e.bank_account) return true;
    if (txType === 'bank withdrawal' && !e.customer && !e.customer_name) return true;
    return false;
  };

  // Base ledger entries filtered by Payment Source, Account, and Payment Entity (used to compute KPIs & table)
  const sourceAndEntityEntries = useMemo(() => {
    let list = (transactions || []).filter(e => !isTransferFund(e));

    // 1. Payment Source & optional Account filter (All | Bank | Petty Cash)
    if (paymentSourceFilter === 'bank') {
      list = list.filter(e => isBankSourceEntry(e));
      if (paymentAccountFilter !== 'all') {
        const selectedBank = bankAccountsList.find(b => String(b.id) === String(paymentAccountFilter));
        const bankNameLow = (selectedBank?.bank_name || '').trim().toLowerCase();
        list = list.filter(e =>
          String(e.bank_account || '') === String(paymentAccountFilter) ||
          (bankNameLow && (e.bank_account_name || '').trim().toLowerCase() === bankNameLow)
        );
      }
    } else if (paymentSourceFilter === 'petty_cash') {
      list = list.filter(e => isPettySourceEntry(e));
      if (paymentAccountFilter !== 'all') {
        const selectedPetty = pettyAccountsList.find(p => String(p.id) === String(paymentAccountFilter));
        const pettyNameLow = (selectedPetty?.name || '').trim().toLowerCase();
        list = list.filter(e =>
          String(e.petty_cash_account || '') === String(paymentAccountFilter) ||
          (pettyNameLow && (e.petty_cash_account_name || '').trim().toLowerCase() === pettyNameLow)
        );
      }
    }

    // 2. Payment Entity dropdown filter (Task 1)
    if (paymentTypeFilter === 'customer') {
      list = list.filter(e => getEntryEntities(e).isCust);
    } else if (paymentTypeFilter === 'vendor') {
      list = list.filter(e => getEntryEntities(e).isVend);
    } else if (paymentTypeFilter === 'labour') {
      list = list.filter(e => getEntryEntities(e).isLabour);
    } else if (paymentTypeFilter === 'job_order') {
      list = list.filter(e => getEntryEntities(e).isJob);
    } else if (paymentTypeFilter === 'expense') {
      list = list.filter(e => (e.entry_type === 'out' || e.type === 'out') && getEntryEntities(e).isExp);
    }

    return list;
  }, [transactions, paymentSourceFilter, paymentAccountFilter, paymentTypeFilter, bankAccountsList, pettyAccountsList]);

  // Recalculate KPI cards dynamically for active filters (source, account, entity type, date, search)
  const {
    totalFlow,
    cashIn,
    cashOut,
    netFlow,
    entriesCount,
    inCount,
    outCount
  } = useMemo(() => {
    let inSum = 0;
    let outSum = 0;
    let inCnt = 0;
    let outCnt = 0;
    sourceAndEntityEntries.forEach((e) => {
      const amt = parseFloat(e.amount || 0) || 0;
      if (e.entry_type === 'in' || e.type === 'in') {
        inSum += amt;
        inCnt += 1;
      } else {
        outSum += amt;
        outCnt += 1;
      }
    });
    return {
      totalFlow: formatKpiMoney(inSum + outSum),
      cashIn: formatKpiMoney(inSum),
      cashOut: formatKpiMoney(outSum),
      netFlow: formatKpiMoney(inSum - outSum),
      entriesCount: sourceAndEntityEntries.length,
      inCount: inCnt,
      outCount: outCnt
    };
  }, [sourceAndEntityEntries]);

  // Table entries also apply clicked KPI card filter ('in' | 'out' | 'net')
  const tableEntries = useMemo(() => {
    if (cardFilter === 'in') {
      return sourceAndEntityEntries.filter(e => e.entry_type === 'in' || e.type === 'in');
    }
    if (cardFilter === 'out') {
      return sourceAndEntityEntries.filter(e => e.entry_type === 'out' || e.type === 'out');
    }
    if (cardFilter === 'net') {
      return sourceAndEntityEntries.filter(e => e.entry_type === 'in' || e.entry_type === 'out' || e.type === 'in' || e.type === 'out');
    }
    return sourceAndEntityEntries;
  }, [sourceAndEntityEntries, cardFilter]);

  // Chronological running balance calculation (if not already attached to items)
  const entriesWithBalance = useMemo(() => {
    // Check if items already have running_balance or calculated_running_balance
    const hasBalances = tableEntries.some(e => e.calculated_running_balance !== undefined || e.running_balance !== undefined);
    if (hasBalances) {
      return tableEntries.map(e => ({
        ...e,
        display_running_balance: e.calculated_running_balance ?? e.running_balance
      }));
    }

    // Sort ascending for cumulative balance calculation
    const sortedAsc = [...tableEntries].sort((a, b) => {
      const dComp = (a.date || '').localeCompare(b.date || '');
      if (dComp !== 0) return dComp;
      const tComp = (a.time || '').localeCompare(b.time || '');
      if (tComp !== 0) return tComp;
      return (a.id || 0) - (b.id || 0);
    });

    let running = 0;
    const withRunning = sortedAsc.map(item => {
      const amt = parseFloat(item.amount || 0) || 0;
      if (item.entry_type === 'in' || item.type === 'in') {
        running += amt;
      } else {
        running -= amt;
      }
      return {
        ...item,
        display_running_balance: running
      };
    });

    // Reverse back to latest first for table view
    return withRunning.reverse();
  }, [tableEntries]);

  // Ensure strict newest first display order: date desc, time desc, id desc
  const sortedEntries = useMemo(() => {
    return sortNewestFirst(entriesWithBalance);
  }, [entriesWithBalance]);

  // Pagination for cash ledger
  const resetKey = `${cardFilter}_${paymentTypeFilter}_${paymentSourceFilter}_${paymentAccountFilter}_${duration}_${searchQuery}_${selectedScope}`;
  const {
    pageItems,
    page,
    setPage,
    totalPages,
    rangeStart,
    rangeEnd,
    total
  } = usePagination(sortedEntries, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, resetKey);

  // Payment entity dropdown options (Task 1: All Payments, Customers, Vendors, Labour, Job Orders, Expenses, My History)
  const paymentEntityOptions = useMemo(() => [
    { value: 'all', id: 'all', label: 'all payments', icon: Layers },
    { value: 'customer', id: 'customer', label: 'customers', icon: User },
    { value: 'vendor', id: 'vendor', label: 'vendors', icon: Building2 },
    { value: 'labour', id: 'labour', label: 'labour', icon: HardHat },
    { value: 'job_order', id: 'job_order', label: 'job orders', icon: FileText },
    { value: 'expense', id: 'expense', label: 'expenses', icon: Receipt },
    { value: 'my_history', id: 'my_history', label: 'my history', icon: History },
  ], []);

  // Account options for second-level source dropdown (Bank accounts or Petty Cash accounts)
  const sourceAccountOptions = useMemo(() => {
    if (paymentSourceFilter === 'bank') {
      return [
        { id: 'all', value: 'all', label: 'All Banks', icon: Landmark },
        ...bankAccountsList.map((b) => ({
          id: String(b.id),
          value: String(b.id),
          label: b.bank_name || b.name || `Bank #${b.id}`,
          icon: Landmark
        }))
      ];
    }
    if (paymentSourceFilter === 'petty_cash') {
      return [
        { id: 'all', value: 'all', label: 'All Petty Cash', icon: Wallet },
        ...pettyAccountsList.map((p) => ({
          id: String(p.id),
          value: String(p.id),
          label: p.name || p.holder_name || `Petty Cash #${p.id}`,
          icon: Wallet
        }))
      ];
    }
    return [];
  }, [paymentSourceFilter, bankAccountsList, pettyAccountsList]);

  const handleExportLedgerCSV = () => {
    const listToExport = entriesWithBalance && entriesWithBalance.length > 0 ? entriesWithBalance : tableEntries;
    if (!listToExport || listToExport.length === 0) {
      showWarning('No Entries', 'No ledger transactions to export');
      return;
    }

    const headers = [
      'Date',
      'Time',
      'Type',
      'Party / Name',
      'Remark / Description',
      'Category',
      'Payment Mode',
      'Account / Channel',
      'Cash In (SAR)',
      'Cash Out (SAR)',
      'Balance (SAR)',
      'Reference'
    ];

    const escapeCsv = (str) => `"${String(str || '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;

    const rows = listToExport.map(e => {
      const isIn = e.entry_type === 'in' || e.type === 'in';
      const isOut = e.entry_type === 'out' || e.type === 'out';
      const amt = parseFloat(e.amount) || 0;
      const channel = e.petty_cash_account_name || e.bank_account_name || e.payment_mode || 'Cash';
      const bal = e.display_running_balance ?? e.running_balance ?? e.calculated_running_balance ?? '';
      
      return [
        e.date || '',
        e.time || '',
        isIn ? 'Cash In' : (isOut ? 'Cash Out' : ''),
        escapeCsv(e.party_name || e.customer_name || e.vendor_name || e.staff_name || ''),
        escapeCsv(e.remark || ''),
        escapeCsv(e.category || ''),
        escapeCsv(e.payment_mode || ''),
        escapeCsv(channel),
        isIn ? amt.toFixed(2) : '',
        isOut ? amt.toFixed(2) : '',
        bal !== '' && !isNaN(parseFloat(bal)) ? parseFloat(bal).toFixed(2) : '',
        escapeCsv(e.reference_number || '')
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const srcSuffix = paymentSourceFilter !== 'all' ? `_${paymentSourceFilter}` : '';
    const accSuffix = paymentAccountFilter !== 'all' ? `_${paymentAccountFilter}` : '';
    const filterSuffix = `${srcSuffix}${accSuffix}${paymentTypeFilter !== 'all' ? `_${paymentTypeFilter}` : (cardFilter ? `_${cardFilter}` : '')}`;
    link.setAttribute('download', `Cash_Ledger${filterSuffix}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showSuccess('Cash ledger CSV exported successfully!');
  };

  return (
    <div className="cred-home-page" style={{ width: '100%', boxSizing: 'border-box' }}>
      {/* 1. SHARED PAGE HEADER (TASK B) */}
      <CredPageHeader
        title="office ledger"
        isMobile={isMobile}
        showScope={false}
        onExport={handleExportLedgerCSV}
        onOpenCashIn={onOpenCashIn}
        onOpenCashOut={onOpenCashOut}
        onOpenTransfer={onOpenTransfer}
        onRefresh={() => {
          if (paymentTypeFilter === 'my_history') {
            setMyHistoryRefreshTick((t) => t + 1);
          }
          onRefresh();
        }}
        isRefreshing={isRefreshing}
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        onOpenMembers={onOpenMembers}
        onOpenRecycleBin={onOpenRecycleBin}
        recycleBinCount={recycleBinCount}
        isCashStaff={isCashStaff}
      />

      {/* 2. FOUR MONEYCARDS: SHARED CAROUSEL */}
      <CredCardCarousel
        isMobile={isMobile}
        activeId={cardFilter}
        desktopGridColumns="repeat(4, 1fr)"
        style={{ marginBottom: '24px' }}
      >
        {/* Card 1: Total Ledger Flow */}
        <MoneyCard
          icon={Coins}
          label="TOTAL LEDGER FLOW"
          value={totalFlow}
          caption={`${entriesCount} ${entriesCount === 1 ? 'entry' : 'entries'} recorded`}
          isActive={cardFilter === null}
          onClick={() => handleCardClick('all')}
        />

        {/* Card 2: Ledger Cash In */}
        <MoneyCard
          icon={ArrowDownLeft}
          label="LEDGER CASH IN"
          value={cashIn}
          variant="positive"
          caption={`${inCount} received transactions`}
          isActive={cardFilter === 'in'}
          onClick={() => handleCardClick('in')}
        />

        {/* Card 3: Ledger Cash Out */}
        <MoneyCard
          icon={ArrowUpRight}
          label="LEDGER CASH OUT"
          value={cashOut}
          variant="danger"
          caption={`${outCount} paid transactions`}
          isActive={cardFilter === 'out'}
          onClick={() => handleCardClick('out')}
        />

        {/* Card 4: Net Period Flow */}
        <MoneyCard
          icon={TrendingUp}
          label="NET PERIOD FLOW"
          value={netFlow}
          variant={parseFloat(String(netFlow).replace(/,/g, '')) >= 0 ? 'positive' : 'danger'}
          caption="net balance"
          isActive={cardFilter === 'net'}
          onClick={() => handleCardClick('net')}
        />
      </CredCardCarousel>

      {/* 3. TOOLBAR DIRECTLY ABOVE TABLE (TASK 2: TWO ROWS) */}
      {/* ROW 1: [all payments v] [All | Bank | Petty Cash] [Account v] on left ........ [search] on right (~300px) */}
      <div 
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
          position: 'relative',
          zIndex: 40,
          overflow: 'visible'
        }}
      >
        {/* Left: All Payments Dropdown + Payment Source Filter + Optional Account Selector */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', position: 'relative', zIndex: 40, overflow: 'visible' }}>
          <GooeyMenu
            id="cred-payments-dropdown-btn"
            value={paymentTypeFilter}
            onSelect={(opt) => setPaymentTypeFilter(opt.value || opt.id || opt)}
            options={paymentEntityOptions}
            width={210}
            pillHeight={40}
            ariaLabel="Filter payment category"
          />

          {paymentTypeFilter !== 'my_history' && (
            <>
              <CredAnimatedTabs
                tabs={[
                  { id: 'all', label: 'All' },
                  { id: 'bank', label: 'Bank' },
                  { id: 'petty_cash', label: 'Petty Cash' }
                ]}
                value={paymentSourceFilter}
                onChange={(nextSrc) => {
                  setPaymentSourceFilter(nextSrc);
                  setPaymentAccountFilter('all');
                }}
                className="case-preserve"
                layoutId="cred-ledger-source-tabs"
                ariaLabel="Filter payment source"
              />

              {paymentSourceFilter !== 'all' && sourceAccountOptions.length > 1 && (
                <GooeyMenu
                  key={`cred-ledger-source-account-${paymentSourceFilter}`}
                  id={`cred-ledger-source-account-${paymentSourceFilter}`}
                  value={paymentAccountFilter}
                  onSelect={(opt) => setPaymentAccountFilter(opt.value || opt.id || 'all')}
                  options={sourceAccountOptions}
                  width={isMobile ? 210 : 230}
                  pillHeight={40}
                  className="case-preserve"
                  ariaLabel={`Filter by specific ${paymentSourceFilter === 'bank' ? 'bank account' : 'petty cash account'}`}
                />
              )}
            </>
          )}
        </div>

        {/* Right: Search Box with clean responsive sizing */}
        <div style={{ width: isMobile ? '100%' : '260px', flex: isMobile ? '1 1 100%' : '0 1 280px', maxWidth: isMobile ? '100%' : '300px' }}>
          <CredSearchInput
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="search customer, job or remark"
            compact={false}
            ariaLabel="Search cash ledger"
          />
        </div>
      </div>

      {/* ROW 2: [all dates | today | this month] on left ........ "N entries" muted text & "clear all filters" link on right */}
      <div 
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '12px'
        }}
      >
        {/* Left: Minimal Date Tabs (all dates | today | this month) animated with EasyUI layoutId spring pill */}
        <CredAnimatedTabs
          tabs={[
            { id: 'all', label: 'all dates' },
            { id: 'today', label: 'today' },
            { id: 'this_month', label: 'this month' }
          ]}
          value={duration}
          onChange={onDurationChange}
          ariaLabel="Date range filter"
        />

        {/* Right side: "N entries" muted text */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <span 
            className="cred-entries-count"
            style={{ 
              fontSize: '13px', 
              color: 'var(--text-muted, #8C8C8C)', 
              fontWeight: 500 
            }}
          >
            {(() => {
              const countVal = paymentTypeFilter === 'my_history' ? myHistoryTotal : entriesWithBalance.length;
              return `${countVal} ${countVal === 1 ? 'entry' : 'entries'}`;
            })()}
          </span>
        </div>
      </div>

      {/* 5. DENSE CRED TABLE OR INLINE MY HISTORY VIEW */}
      {paymentTypeFilter === 'my_history' ? (
        <CredMyHistoryView
          embedded={true}
          isDarkMode={isDarkMode}
          isMobile={isMobile}
          externalSearch={searchQuery}
          externalDuration={duration}
          refreshTick={myHistoryRefreshTick}
          onCountChange={setMyHistoryTotal}
        />
      ) : (
        <>
          {isMobile ? (
            <CredMobileTxList
              entries={pageItems}
              isClickable={false}
              showBalance={false}
              isLoading={isLoading}
              emptyMessage="no entries match these filters"
              onClearFilters={handleClearAllFilters}
              isAnyFilterActive={isAnyFilterActive}
              onPrintVoucher={onPrintVoucher}
            />
          ) : (
            <CredLedgerTable
              entries={pageItems}
              columns={['date', 'particulars', 'relation', 'channel', 'category', 'flow', 'amount']}
              isClickable={true}
              onOpenEntry={onOpenEntry}
              isLoading={isLoading}
              emptyMessage="no entries match these filters"
              onClearFilters={handleClearAllFilters}
              isAnyFilterActive={isAnyFilterActive}
              onPrintVoucher={onPrintVoucher}
            />
          )}

          {/* 6. PAGINATION (Directly below table/list, 16px gap, outside table card) */}
          <CredPagination
            page={page}
            totalPages={totalPages}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            total={total}
            onPageChange={setPage}
            isMobile={isMobile}
          />
        </>
      )}
    </div>
  );
};

export default CredHomeView;
