import React, { useState, useMemo } from 'react';

import { motion, AnimatePresence } from 'framer-motion';

import CredPageHeader from '../CredPageHeader';

import MoneyCard from '../MoneyCard';

import CredCardCarousel from '../CredCardCarousel';

import CredLedgerTable from '../CredLedgerTable';

import Money from '../Money';

import CredMobileTxList from '../CredMobileTxList';

import { fadeFast } from '../motionTokens';

import CredPagination from '../CredPagination';

import CredSearchInput from '../CredSearchInput';

import GooeyMenu from '../GooeyMenu';

import CredAnimatedTabs from '../CredAnimatedTabs';

import NetBalanceBreakdownCard from '../NetBalanceBreakdownCard';

import { isEntryBankSource } from '../CredChannelCell';

import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, sortNewestFirst } from '../usePagination';

/**

 * CredOverviewView (Dashboard Page)

 * Task 2: Exact five cards row (net balance, inflows, credit due, expenses, customers)

 * Task 3: Cards filter the table below (latest transactions, inflows, expenses, credit due, customers)

 * Task 4: View all links navigate to matching pages with preserved filter state

 */

const CredOverviewView = ({

  isMobile = false,

  netBalance = '0.00',

  statement = {},

  kpis = {},

  latestTransactions = [],

  customers = [],

  vendors = [],

  salesmen = [],

  labourers = [],

  expensesList = [],

  reportsAllEntries = [],

  reportsEditedEntries = [],

  onOpenReportsAll = null,

  onNavigate = null,

  onNavigateSection = null,

  onViewAllTransactions = null,

  initialDrawer = null,

  isLoading = false,

  onPrintVoucher = null

}) => {

  const {

    totalInflows = '0.00',

    creditDue = '0.00',

    totalExpenses = '0.00'

  } = kpis;

  const [reportSearch, setReportSearch] = useState('');
  const [reportModeFilter, setReportModeFilter] = useState('All');
  const [txSourceFilter, setTxSourceFilter] = useState('all'); // 'all' | 'bank' | 'petty_cash'
  const [showNetBalanceBreakdown, setShowNetBalanceBreakdown] = useState(false);

  // Active card filter: 'net_balance' | 'inflows' | 'credit_due' | 'expenses' | 'all_reports' | 'vendors' | 'salesmen' | 'labour'

  // Preselect from ?view= URL param if an old URL contains view=inflows, view=credit_due, etc.

  const [activeCard, setActiveCard] = useState(() => {

    if (initialDrawer === 'inflows') return 'inflows';

    if (initialDrawer === 'credit_due') return 'credit_due';

    if (initialDrawer === 'expenses') return 'expenses';

    if (initialDrawer === 'all' || initialDrawer === 'all_reports' || initialDrawer === 'reports') return 'all_reports';

    if (initialDrawer === 'clientele' || initialDrawer === 'customers') return 'customers';

    if (initialDrawer === 'vendors') return 'vendors';

    if (initialDrawer === 'salesmen') return 'salesmen';

    if (initialDrawer === 'labour' || initialDrawer === 'labor') return 'labour';

    return 'net_balance';

  });

  // Clicking a card switches the table content; clicking Net Balance toggles its calculation breakdown

  const handleCardClick = (cardKey) => {

    if (cardKey === 'net_balance') {

      if (activeCard === 'net_balance') {

        setShowNetBalanceBreakdown((prev) => !prev);

      } else {

        setActiveCard('net_balance');

        setShowNetBalanceBreakdown(true);

      }

      return;

    }

    setShowNetBalanceBreakdown(false);

    if (activeCard === cardKey) {

      setActiveCard('net_balance');

    } else {

      setActiveCard(cardKey);

    }

  };

  const isTransferFund = (e) => {

    if (!e) return false;

    const cat = (e.category || '').toLowerCase().trim();

    const party = (e.party_name || e.party || '').toLowerCase().trim();

    const remark = (e.remark || '').toLowerCase().trim();

    const txType = (e.transaction_type || '').toLowerCase().trim();

    const debitType = (e.debit_type || '').toLowerCase().trim();

    if (cat === 'transfer' || debitType === 'transfer') return true;
    if (cat === 'expense allowance' || txType === 'petty cash allowance') return true;
    if (e.custom_fields && e.custom_fields.is_staff_allowance) return true;

    if (party.includes('internal transfer') || party.includes('internal bank transfer') || party.includes('internal petty cash transfer') || party.includes('➔') || party.includes('->')) return true;

    if (remark.includes('bank withdrawal to petty cash') || remark.includes('petty cash to bank') || remark.includes('internal transfer')) return true;

    if (e.petty_cash_account && e.bank_account) return true;

    if (txType === 'bank withdrawal' && !e.customer && !e.customer_name) return true;

    return false;

  };

  const isBookEntry = (e) => {

    return Boolean(e && (e.cashbook != null && e.cashbook !== '' && e.cashbook !== false));

  };

  // 1. Transaction Modes Data & Filtering (Custom Cash Books & Internal transfers strictly excluded)

  const cleanLatestTransactions = useMemo(() => {

    return (latestTransactions || []).filter(t => !isTransferFund(t) && !isBookEntry(t));

  }, [latestTransactions]);

  const cashInTransactions = useMemo(() => {

    return cleanLatestTransactions.filter(t => t.entry_type === 'in' || t.type === 'in');

  }, [cleanLatestTransactions]);

  const cashOutTransactions = useMemo(() => {

    return cleanLatestTransactions.filter(t => t.entry_type === 'out' || t.type === 'out');

  }, [cleanLatestTransactions]);

  const applyTxSource = (list) => {
    if (txSourceFilter === 'bank') return list.filter(t => isEntryBankSource(t));
    if (txSourceFilter === 'petty_cash') return list.filter(t => !isEntryBankSource(t));
    return list;
  };

  const sourceFilteredLatest = useMemo(() => applyTxSource(cleanLatestTransactions), [cleanLatestTransactions, txSourceFilter]);
  const sourceFilteredIn = useMemo(() => applyTxSource(cashInTransactions), [cashInTransactions, txSourceFilter]);
  const sourceFilteredOut = useMemo(() => applyTxSource(cashOutTransactions), [cashOutTransactions, txSourceFilter]);

  const safeFormatAmount = (val) => {

    if (val == null || val === '') return '0.00';

    const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, ''));

    if (isNaN(num)) return '0.00';

    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  };

    const getCustomerCreditDue = (c) => {
    if (!c) return 0;
    const raw = c.credit_due ?? c.pending_balance ?? c.outstanding_balance ?? c.balance_due ?? c.due_amount;
    if (raw != null) {
      const parsed = parseFloat(String(raw).replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0.01) return parsed;
    }
    if (c.total_billed != null && c.paid_amount != null) {
      const billed = parseFloat(String(c.total_billed).replace(/,/g, '')) || 0;
      const paid = parseFloat(String(c.paid_amount).replace(/,/g, '')) || 0;
      const diff = billed - paid;
      if (diff > 0.01) return diff;
    }
    return 0;
  };

  // 2. Customer Modes Data & Filtering
  const customersWithCreditDue = useMemo(() => {
    return (customers || []).filter(c => getCustomerCreditDue(c) > 0.01);
  }, [customers]);

  const totalCreditDueAmount = useMemo(() => {
    const sum = customersWithCreditDue.reduce((acc, c) => acc + getCustomerCreditDue(c), 0);
    if (sum > 0.01) return safeFormatAmount(sum);
    const parsedProp = parseFloat(String(creditDue || '0').replace(/,/g, ''));
    if (!isNaN(parsedProp) && parsedProp > 0.01) return safeFormatAmount(parsedProp);
    return '0.00';
  }, [customersWithCreditDue, creditDue]);

  // 3. Financial Reports -> All tab rows & edited audit rows (mirrors /reports?tab=all)
  const filteredReportAllRows = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return (reportsAllEntries || []).filter((r) => {
      if (reportModeFilter !== 'All') {
        const m = String(r.payment_mode || '').toLowerCase();
        if (reportModeFilter === 'Petty Cash' && !(m.includes('petty') || m === 'cash' || !m)) return false;
        if (reportModeFilter === 'Bank Transfer' && !(m.includes('bank') || m.includes('transfer') || m.includes('card'))) return false;
      }
      if (!q) return true;
      return [
        r.date, r.type_label, r.party_or_desc, r.category, r.account_label,
        r.job_order_number, r.remark, r.reference_number, r.created_by_name
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [reportsAllEntries, reportSearch, reportModeFilter]);

  const filteredReportEditedRows = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return (reportsEditedEntries || []).filter((r) => {
      if (reportModeFilter !== 'All') {
        const acct = String(r.account_label || '').toLowerCase();
        if (reportModeFilter === 'Petty Cash' && acct.includes('bank')) return false;
        if (reportModeFilter === 'Bank Transfer' && !acct.includes('bank')) return false;
      }
      if (!q) return true;
      return [
        r.edited_at, r.edit_type_label, r.entry_date, r.account_label,
        r.party_or_desc, r.changes_summary, r.edited_by_name, r.reference_number
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [reportsEditedEntries, reportSearch, reportModeFilter]);

  const reportSummaryTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let transfer = 0;
    filteredReportAllRows.forEach((r) => {
      const amt = Number(r.amount || 0);
      if (r.flow === 'in') inflow += amt;
      else if (r.flow === 'out') outflow += amt;
      else if (r.flow === 'transfer') transfer += amt;
    });
    return { inflow, outflow, transfer };
  }, [filteredReportAllRows]);

  // Section title, total count, view all text and destination

  const sectionConfig = useMemo(() => {

    switch (activeCard) {

      case 'inflows':

        return {

          title: 'CASH IN TRANSACTIONS',

          count: sourceFilteredIn.length,

          viewAllText: 'view all cash in >',

          ariaLabel: 'view all cash in transactions in the cash ledger',

          navigate: () => {

            if (onNavigate) onNavigate('ledger', { flow: 'in' });

            else if (onNavigateSection) onNavigateSection('ledger', { flow: 'in' });

          }

        };

      case 'expenses':

        return {

          title: 'EXPENSES & CASHOUT',

          count: sourceFilteredOut.length,

          viewAllText: 'view all cash out >',

          ariaLabel: 'view all cash out transactions in the cash ledger',

          navigate: () => {

            if (onNavigate) onNavigate('ledger', { flow: 'out' });

            else if (onNavigateSection) onNavigateSection('ledger', { flow: 'out' });

          }

        };

      case 'credit_due':

        return {

          title: 'CREDIT DUE',

          count: customersWithCreditDue.length,

          viewAllText: 'view all customers with credit due >',

          ariaLabel: 'view all customers with credit due',

          navigate: () => {

            if (onNavigate) onNavigate('customers', { due: '1' });

            else if (onNavigateSection) onNavigateSection('customers', { due: '1' });

          }

        };

      case 'all_reports':

        return {

          title: 'ALL CASHBOOK & BANK TRANSACTIONS REPORT',

          count: filteredReportAllRows.length,

          viewAllText: null,

          ariaLabel: 'open financial reports all tab',

          navigate: () => {

            if (onOpenReportsAll) onOpenReportsAll();

          }

        };

      case 'customers':

        return {

          title: 'CUSTOMERS',

          count: customers.length,

          viewAllText: 'view all customers >',

          ariaLabel: 'view all customers',

          navigate: () => {

            if (onNavigate) onNavigate('customers');

            else if (onNavigateSection) onNavigateSection('customers');

          }

        };

      case 'vendors':

        return {

          title: 'VENDORS',

          count: vendors.length,

          viewAllText: 'view all vendors >',

          ariaLabel: 'view all vendors',

          navigate: () => {

            if (onNavigate) onNavigate('vendors');

            else if (onNavigateSection) onNavigateSection('vendors');

          }

        };

      case 'salesmen':

        return {

          title: 'SALESMEN',

          count: salesmen.length,

          viewAllText: 'view all salesmen >',

          ariaLabel: 'view all salesmen',

          navigate: () => {

            if (onNavigate) onNavigate('salesmen');

            else if (onNavigateSection) onNavigateSection('salesmen');

          }

        };

      case 'labour':

        return {

          title: 'LABOUR',

          count: labourers.length,

          viewAllText: 'view all labour >',

          ariaLabel: 'view all labour',

          navigate: () => {

            if (onNavigate) onNavigate('labour');

            else if (onNavigateSection) onNavigateSection('labour');

          }

        };

      case 'net_balance':

      default:

        return {

          title: 'LATEST TRANSACTIONS',

          count: sourceFilteredLatest.length,

          viewAllText: 'view all transactions >',

          ariaLabel: 'view all transactions in the cash ledger',

          navigate: () => {

            if (onNavigate) onNavigate('ledger');

            else if (onViewAllTransactions) onViewAllTransactions();

            else if (onNavigateSection) onNavigateSection('ledger');

          }

        };

    }

  }, [activeCard, sourceFilteredIn, sourceFilteredOut, sourceFilteredLatest, customersWithCreditDue, customers, vendors, salesmen, labourers, filteredReportAllRows.length, onNavigate, onNavigateSection, onViewAllTransactions, onOpenReportsAll]);

  // Formatted date headline (e.g. "OCTOBER 24, 2026")

  const dateHeadline = useMemo(() => {

    try {

      return new Date().toLocaleDateString('en-US', {

        month: 'long',

        day: 'numeric',

        year: 'numeric'

      }).toUpperCase();

    } catch (e) {

      return 'TODAY';

    }

  }, []);

  const isDirectoryMode = ['credit_due', 'customers', 'vendors', 'salesmen', 'labour'].includes(activeCard);

  const activeEntriesList = useMemo(() => {

    if (activeCard === 'inflows') return sortNewestFirst(sourceFilteredIn);

    if (activeCard === 'expenses') return sortNewestFirst(sourceFilteredOut);

    if (activeCard === 'credit_due') return customersWithCreditDue;

    if (activeCard === 'all_reports') return filteredReportAllRows;

    if (activeCard === 'customers') return customers;

    if (activeCard === 'vendors') return vendors;

    if (activeCard === 'salesmen') return salesmen;

    if (activeCard === 'labour') return labourers;

    return sortNewestFirst(sourceFilteredLatest);

  }, [activeCard, sourceFilteredIn, sourceFilteredOut, customersWithCreditDue, filteredReportAllRows, customers, vendors, salesmen, labourers, sourceFilteredLatest]);

  const resetKey = `${activeCard}-${reportSearch}-${reportModeFilter}-${txSourceFilter}`;

  const {

    pageItems,

    page,

    setPage,

    totalPages,

    rangeStart,

    rangeEnd,

    total

  } = usePagination(activeEntriesList, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, resetKey);

  return (

    <div className="cred-overview-page" style={{ width: '100%', position: 'relative' }}>

      {/* Page Header: Title "dashboard", no buttons on right */}

      <CredPageHeader

        title="dashboard"

        dateHeadline={dateHeadline}

        actions={null}

      />

      {/* Top Summary Cards: 4-col x 2-row grid on desktop, horizontal swipe carousel on mobile */}

      <CredCardCarousel

        isMobile={isMobile}

        activeId={activeCard}

        className="cred-dashboard-cards-grid"

        desktopGridColumns="repeat(4, minmax(0, 1fr))"

        style={{

          marginBottom: '28px'

        }}

      >

        {/* Card 1: Net Balance */}

        <MoneyCard

          label="NET BALANCE"

          value={netBalance}

          variant="default"

          caption="available cash & bank reserves"

          isActive={activeCard === 'net_balance'}

          onClick={() => handleCardClick('net_balance')}

        />

        {/* Card 2: Total Company Inflows */}

        <MoneyCard

          label="TOTAL COMPANY INFLOWS"

          value={totalInflows}

          variant="positive"

          caption="all channels: banks, books & cash"

          isActive={activeCard === 'inflows'}

          onClick={() => handleCardClick('inflows')}

        />

        {/* Card 3: Credit Due */}

        <MoneyCard

          label="CREDIT DUE"

          value={totalCreditDueAmount}

          variant={parseFloat(String(totalCreditDueAmount).replace(/,/g, '')) > 0 ? 'danger' : 'default'}

          caption={`${customersWithCreditDue.length} customer${customersWithCreditDue.length === 1 ? '' : 's'} with balance`}

          tag={customersWithCreditDue.length > 0 ? `${customersWithCreditDue.length}` : null}

          isActive={activeCard === 'credit_due'}

          onClick={() => handleCardClick('credit_due')}

        />

        {/* Card 4: Total Company Expenses */}

        <MoneyCard

          label="TOTAL COMPANY EXPENSES"

          value={totalExpenses}

          variant="danger"

          caption="all business costs & cash out"

          isActive={activeCard === 'expenses'}

          onClick={() => handleCardClick('expenses')}

        />

        {/* Card 5: All Transactions Report (/reports?tab=all) */}

        <MoneyCard

          label="ALL REPORTS"

          value={reportsAllEntries.length}

          isCount={true}

          variant="default"

          caption="cashbook, bank & edited log"

          isActive={activeCard === 'all_reports'}

          onClick={() => handleCardClick('all_reports')}

        />

        {/* Card 6: Vendors */}

        <MoneyCard

          label="VENDORS"

          value={vendors.length}

          isCount={true}

          variant="default"

          caption="saved suppliers"

          isActive={activeCard === 'vendors'}

          onClick={() => handleCardClick('vendors')}

        />

        {/* Card 7: Salesmen */}

        <MoneyCard

          label="SALESMEN"

          value={salesmen.length}

          isCount={true}

          variant="default"

          caption="sales representatives"

          isActive={activeCard === 'salesmen'}

          onClick={() => handleCardClick('salesmen')}

        />

        {/* Card 8: Labour */}

        <MoneyCard

          label="LABOUR"

          value={labourers.length}

          isCount={true}

          variant="default"

          caption="workforce accounts"

          isActive={activeCard === 'labour'}

          onClick={() => handleCardClick('labour')}

        />

      </CredCardCarousel>

      <NetBalanceBreakdownCard
        isOpen={showNetBalanceBreakdown}
        title="Net Balance"
        netBalance={netBalance}
        totalIn={totalInflows}
        totalOut={totalExpenses}
        openingLabel="Opening & Reserves"
        onClose={() => setShowNetBalanceBreakdown(false)}
      />

      {/* Task 3 & 4: Section Header Row with Uppercase Label + Count & "View All >" link */}

      {activeCard === 'net_balance' ? (

        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px', width: '100%' }}>

          {/* Section 1: Latest Transactions */}

          <div>

            <div 

              style={{ 

                display: 'flex', 

                alignItems: 'center', 

                justifyContent: 'space-between', 

                flexWrap: 'wrap',

                gap: '10px',

                marginBottom: '12px',

                userSelect: 'none',

                WebkitUserSelect: 'none'

              }}

            >

              <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)' }}>

                LATEST TRANSACTIONS <span style={{ opacity: 0.7 }}>({sourceFilteredLatest.length})</span>

              </div>

              <CredAnimatedTabs
                tabs={[
                  { id: 'petty_cash', label: 'Petty Cash' },
                  { id: 'bank', label: 'Bank' },
                  { id: 'all', label: 'All' }
                ]}
                value={txSourceFilter}
                onChange={setTxSourceFilter}
                className="case-preserve"
                layoutId="cred-overview-source-tabs-main"
                ariaLabel="Filter overview transactions by payment source"
              />

            </div>

            <div

              className="cred-dashboard-table-card"

              style={isMobile ? {

                borderRadius: 0,

                border: 'none',

                background: 'transparent',

                overflow: 'visible',

                minHeight: 'auto',

                boxShadow: 'none',

                padding: 0

              } : {

                borderRadius: '20px',

                border: '1px solid var(--border, #E4E4E4)',

                background: 'var(--bg, #FFFFFF)',

                overflow: 'hidden',

                minHeight: cleanLatestTransactions.length > 0 ? 'auto' : '150px'

              }}

            >

              {isMobile ? (

                <CredMobileTxList

                  entries={sourceFilteredLatest.slice(0, 10)}

                  isClickable={false}

                  showBalance={false}

                  isLoading={isLoading}

                  emptyMessage="no transactions found"

                  onPrintVoucher={onPrintVoucher}

                />

              ) : (

                <CredLedgerTable

                  entries={sourceFilteredLatest.slice(0, 10)}

                  columns={['date', 'particulars', 'relation', 'channel', 'flow', 'amount']}

                  isClickable={false}

                  isLoading={isLoading}

                  emptyMessage="no transactions found"

                  onPrintVoucher={onPrintVoucher}

                />

              )}

            </div>

          </div>

          {/* Section 2: Credit Due Applications (Directly visible on dashboard!) */}
          <div>

              <div 

                style={{ 

                  display: 'flex', 

                  alignItems: 'center', 

                  justifyContent: 'space-between', 

                  marginBottom: '12px',

                  userSelect: 'none',

                  WebkitUserSelect: 'none'

                }}

              >

                <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)' }}>

                  CREDIT DUE <span style={{ opacity: 0.7 }}>({customersWithCreditDue.length})</span>

                </div>

                <button

                  type="button"

                  onClick={() => setActiveCard('credit_due')}

                  style={{

                    background: 'none',

                    border: 'none',

                    color: 'var(--text-muted, #8C8C8C)',

                    fontSize: '11px',

                    fontWeight: 600,

                    cursor: 'pointer',

                    padding: 0

                  }}

                >

                  view all ({customersWithCreditDue.length}) →

                </button>

              </div>

              <div

                className="cred-dashboard-table-card"

                style={isMobile ? {

                  borderRadius: 0,

                  border: 'none',

                  background: 'transparent',

                  overflow: 'visible',

                  minHeight: 'auto',

                  boxShadow: 'none',

                  padding: 0

                } : {

                  borderRadius: '20px',

                  border: '1px solid var(--border, #E4E4E4)',

                  background: 'var(--bg, #FFFFFF)',

                  overflow: 'hidden',

                  minHeight: 'auto'

                }}

              >

                <div className="cred-ledger-table-wrap">

                  <div 

                    className="cred-ledger-table-head"

                    style={{ gridTemplateColumns: 'minmax(240px, 2fr) minmax(160px, 1.2fr) 140px' }}

                  >

                    <div>CUSTOMER</div>

                    <div>PHONE</div>

                    <div style={{ textAlign: 'right' }}>BALANCE DUE</div>

                  </div>

                  {customersWithCreditDue.slice(0, 10).map((customer) => {

                    const dueAmount = getCustomerCreditDue(customer);

                    const isDue = parseFloat(dueAmount || 0) > 0;

                    const initial = (customer.name || 'C')[0].toUpperCase();

                    return (

                      <div 

                        key={customer.id}

                        className="cred-ledger-table-row"

                        style={{

                          gridTemplateColumns: 'minmax(240px, 2fr) minmax(160px, 1.2fr) 140px',

                          cursor: 'pointer'

                        }}

                        onClick={() => {

                          if (onNavigate) onNavigate('customers', { customerId: customer.id });

                          else if (onNavigateSection) onNavigateSection('customers', { customerId: customer.id });

                        }}

                      >

                        {/* 1. CUSTOMER: Avatar initial + name + company */}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>

                          <div 

                            style={{

                              width: '34px',

                              height: '34px',

                              borderRadius: '50%',

                              border: '1px solid var(--border, #E4E4E4)',

                              background: 'var(--bg-panel, #F7F7F7)',

                              display: 'flex',

                              alignItems: 'center',

                              justifyContent: 'center',

                              fontWeight: 700,

                              fontSize: '12px',

                              color: 'var(--text, #0A0A0A)',

                              flexShrink: 0

                            }}

                          >

                            {initial}

                          </div>

                          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>

                              {customer.name || 'Unnamed Client'}

                            </div>

                            <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>

                              {customer.company || 'Direct Client'}

                            </div>

                          </div>

                        </div>

                        {/* 2. PHONE */}

                        <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                          {customer.phone || '—'}

                        </div>

                        {/* 3. BALANCE DUE */}

                        <div 

                          style={{ 

                            textAlign: 'right', 

                            fontSize: '13px', 

                            fontWeight: 700,

                            color: isDue ? 'var(--danger, #E5482E)' : 'var(--text-muted, #8C8C8C)'

                          }}

                        >

                          <Money value={dueAmount} />

                        </div>

                      </div>

                    );

                  })}

                </div>

              </div>

            </div>

        </div>

      ) : (

        /* Filtered View when an individual card is clicked */

        <div>

          <div 

            style={{ 

              display: 'flex', 

              alignItems: 'center', 

              justifyContent: 'space-between', 

              flexWrap: 'wrap',

              gap: '10px',

              marginBottom: '12px',

              userSelect: 'none',

              WebkitUserSelect: 'none'

            }}

          >

            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)' }}>

              {sectionConfig.title} <span style={{ opacity: 0.7 }}>({sectionConfig.count})</span>

            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {(activeCard === 'inflows' || activeCard === 'expenses') && (
                <CredAnimatedTabs
                  tabs={[
                    { id: 'petty_cash', label: 'Petty Cash' },
                    { id: 'bank', label: 'Bank' },
                    { id: 'all', label: 'All' }
                  ]}
                  value={txSourceFilter}
                  onChange={setTxSourceFilter}
                  className="case-preserve"
                  layoutId="cred-overview-source-tabs-filtered"
                  ariaLabel="Filter transactions by payment source"
                />
              )}

            {sectionConfig.viewAllText && (

              <button

                type="button"

                onClick={sectionConfig.navigate}

                aria-label={sectionConfig.ariaLabel}

                style={{

                  background: 'none',

                  border: 'none',

                  color: 'var(--text-muted, #8C8C8C)',

                  fontSize: '11px',

                  fontWeight: 600,

                  cursor: 'pointer',

                  padding: 0

                }}

              >

                {sectionConfig.viewAllText}

              </button>

            )}
            </div>

          </div>

          <div

            className="cred-dashboard-table-card"

            style={isMobile ? {

              borderRadius: 0,

              border: 'none',

              background: 'transparent',

              overflow: 'visible',

              minHeight: 'auto',

              boxShadow: 'none',

              padding: 0

            } : {

              borderRadius: '20px',

              border: '1px solid var(--border, #E4E4E4)',

              background: 'var(--bg, #FFFFFF)',

              overflow: 'hidden',

              minHeight: '400px'

            }}

          >

            <AnimatePresence mode="wait">

              <motion.div

                key={activeCard}

                initial={{ opacity: 0 }}

                animate={{ opacity: 1 }}

                exit={{ opacity: 0 }}

                transition={fadeFast}

                style={{ width: '100%' }}

              >

                {activeCard === 'all_reports' ? (

                  /* /reports?tab=all section embedded cleanly inside Overview */

                  <div style={{ padding: isMobile ? '4px 0' : '20px' }}>

                    {/* Summary Strip */}

                    <div style={{

                      display: isMobile ? 'grid' : 'flex',

                      gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : undefined,

                      flexWrap: 'wrap',

                      gap: '8px',

                      alignItems: 'center',

                      marginBottom: '12px'

                    }}>

                      {[

                        { label: 'All Transactions', val: filteredReportAllRows.length, color: 'var(--text, #0A0A0A)' },

                        { label: 'Total Inflows', val: `SAR ${safeFormatAmount(reportSummaryTotals.inflow)}`, color: '#059669' },

                        { label: 'Total Outflows', val: `SAR ${safeFormatAmount(reportSummaryTotals.outflow)}`, color: '#dc2626' },

                        { label: 'Fund Transfers', val: `SAR ${safeFormatAmount(reportSummaryTotals.transfer)}`, color: '#2563eb' },

                        { label: 'Edited Entries', val: filteredReportEditedRows.length, color: '#d97706' },

                      ].map((k, idx) => (

                        <div

                          key={k.label}

                          style={{

                            padding: isMobile ? '8px 10px' : '7px 12px',

                            borderRadius: '12px',

                            border: '1px solid var(--border, #E4E4E4)',

                            background: isMobile ? 'var(--card-bg, #FFFFFF)' : 'var(--bg-subtle, #F7F7F7)',

                            fontSize: '12px',

                            gridColumn: isMobile && idx === 4 ? '1 / -1' : undefined,

                            display: 'flex',

                            alignItems: 'center',

                            justifyContent: 'space-between',

                            gap: '6px'

                          }}

                        >

                          <span style={{ color: 'var(--text-muted, #8C8C8C)', fontSize: '11.5px' }}>{k.label}</span>

                          <strong style={{ color: k.color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{k.val}</strong>

                        </div>

                      ))}

                    </div>

                    {/* Single Aligned Filter Row: Channel Dropdown + Search Bar */}

                    <div style={{

                      display: 'flex',

                      flexDirection: isMobile ? 'column' : 'row',

                      alignItems: isMobile ? 'stretch' : 'center',

                      justifyContent: 'space-between',

                      gap: '10px',

                      marginBottom: '14px'

                    }}>

                      <div style={{ position: 'relative', zIndex: 30, flexShrink: 0 }}>

                        <GooeyMenu

                          id="cred-overview-reports-channel"

                          value={reportModeFilter}

                          onChange={(val) => setReportModeFilter(val)}

                          options={[

                            { value: 'All', id: 'All', label: 'All Channels' },

                            { value: 'Petty Cash', id: 'Petty Cash', label: 'Petty Cash' },

                            { value: 'Bank Transfer', id: 'Bank Transfer', label: 'Bank Transfer' }

                          ]}

                          width={isMobile ? '100%' : 175}

                          pillHeight={38}

                          className="case-preserve"

                          ariaLabel="Channel Filter"

                        />

                      </div>

                      <div style={{ flex: isMobile ? 'none' : '1 1 260px', maxWidth: isMobile ? '100%' : '340px' }}>

                        <CredSearchInput

                          value={reportSearch}

                          onChange={(e) => setReportSearch(e.target.value)}

                          placeholder="Search party, remark, category, ref..."

                          compact={true}

                          style={{ width: '100%' }}

                        />

                      </div>

                    </div>

                    {/* All Cashbook & Bank Transactions: Mobile Cards vs Desktop Table */}

                    {isMobile ? (

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>

                        {pageItems.length > 0 ? pageItems.map((row, idx) => {

                          const isTransfer = row.flow === 'transfer';

                          const isIn = row.flow === 'in';

                          const badgeBg = isTransfer ? '#dbeafe' : isIn ? '#dcfce7' : '#fee2e2';

                          const badgeColor = isTransfer ? '#1d4ed8' : isIn ? '#15803d' : '#b91c1c';

                          const amtColor = isTransfer ? '#2563eb' : isIn ? '#059669' : '#dc2626';

                          const amtPrefix = isIn ? '+' : isTransfer ? '' : '-';

                          const initial = (row.party_or_desc || row.category || 'T')[0].toUpperCase();

                          return (

                            <div

                              key={`${row.entry_type || 'tx'}-${row.id || idx}`}

                              style={{

                                background: 'var(--card-bg, #FFFFFF)',

                                border: '1px solid var(--border, #E4E4E4)',

                                borderRadius: '16px',

                                padding: '14px 16px',

                                display: 'flex',

                                flexDirection: 'column',

                                gap: '10px'

                              }}

                            >

                              {/* Top Meta Row: Date & Type Badge */}

                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>

                                <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)' }}>

                                  {row.date}

                                </span>

                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>

                                  <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: badgeBg, color: badgeColor }}>

                                    {row.type_label}

                                  </span>

                                  {row.is_edited && (

                                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>

                                      Edited

                                    </span>

                                  )}

                                </div>

                              </div>

                              {/* Middle Main Row: Avatar + Title + Amount */}

                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>

                                  <div style={{

                                    width: '36px',

                                    height: '36px',

                                    borderRadius: '50%',

                                    border: '1px solid var(--border, #E4E4E4)',

                                    background: 'var(--bg-subtle, #F5F5F5)',

                                    display: 'flex',

                                    alignItems: 'center',

                                    justifyContent: 'center',

                                    fontWeight: 700,

                                    fontSize: '13px',

                                    color: 'var(--text, #0A0A0A)',

                                    flexShrink: 0

                                  }}>

                                    {initial}

                                  </div>

                                  <div style={{ minWidth: 0, flex: 1 }}>

                                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text, #0A0A0A)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                                      {row.party_or_desc || '-'}

                                    </div>

                                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                                      {[row.category, row.account_label, row.job_order_number].filter(Boolean).join(' • ') || 'Transaction'}

                                    </div>

                                  </div>

                                </div>

                                <div style={{ fontSize: '13.5px', fontWeight: 800, color: amtColor, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>

                                  {amtPrefix}SAR {safeFormatAmount(row.amount)}

                                </div>

                              </div>

                              {/* Optional Remark / Ref Footer */}

                              {(row.remark || row.reference_number) && (

                                <div style={{

                                  fontSize: '11.5px',

                                  color: 'var(--text-muted, #64748b)',

                                  borderTop: '1px solid var(--border, #E4E4E4)',

                                  paddingTop: '8px',

                                  wordBreak: 'break-word'

                                }}>

                                  {row.remark || ''}{row.remark && row.reference_number ? ' · ' : ''}{row.reference_number ? `Ref: ${row.reference_number}` : ''}

                                </div>

                              )}

                            </div>

                          );

                        }) : (

                          <div style={{

                            background: 'var(--card-bg, #FFFFFF)',

                            border: '1px solid var(--border, #E4E4E4)',

                            borderRadius: '16px',

                            padding: '32px 16px',

                            textAlign: 'center',

                            color: 'var(--text-muted, #8C8C8C)',

                            fontSize: '13px'

                          }}>

                            No transactions found matching the current filters.

                          </div>

                        )}

                      </div>

                    ) : (

                      <div style={{ border: '1px solid var(--border, #E4E4E4)', borderRadius: '12px', overflowX: 'auto', background: 'var(--bg, #FFFFFF)' }}>

                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px', fontSize: '12.5px' }}>

                          <thead>

                            <tr style={{ borderBottom: '1px solid var(--border, #E4E4E4)', background: 'var(--bg-subtle, #F7F7F7)', textAlign: 'left' }}>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>DATE</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>TYPE</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>PARTY / DESCRIPTION</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>CATEGORY</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>ACCOUNT / ROUTE</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>JOB ORDER</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>REMARK / REF</th>

                              <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600, textAlign: 'right' }}>AMOUNT (SAR)</th>

                            </tr>

                          </thead>

                          <tbody>

                            {pageItems.length > 0 ? pageItems.map((row, idx) => {

                              const isTransfer = row.flow === 'transfer';

                              const isIn = row.flow === 'in';

                              const badgeBg = isTransfer ? '#dbeafe' : isIn ? '#dcfce7' : '#fee2e2';

                              const badgeColor = isTransfer ? '#1d4ed8' : isIn ? '#15803d' : '#b91c1c';

                              const amtColor = isTransfer ? '#2563eb' : isIn ? '#059669' : '#dc2626';

                              const amtPrefix = isIn ? '+' : isTransfer ? '' : '-';

                              return (

                                <tr key={`${row.entry_type || 'tx'}-${row.id || idx}`} style={{ borderBottom: '1px solid var(--border, #E4E4E4)' }}>

                                  <td style={{ padding: '10px 12px', fontWeight: 600, color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>{row.date}</td>

                                  <td style={{ padding: '10px 12px' }}>

                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>

                                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: badgeBg, color: badgeColor, whiteSpace: 'nowrap' }}>

                                        {row.type_label}

                                      </span>

                                      {row.is_edited && (

                                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', whiteSpace: 'nowrap' }}>

                                          Edited

                                        </span>

                                      )}

                                    </div>

                                  </td>

                                  <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>{row.party_or_desc || '-'}</td>

                                  <td style={{ padding: '10px 12px', color: 'var(--text, #0A0A0A)' }}>{row.category || '-'}</td>

                                  <td style={{ padding: '10px 12px', fontWeight: 600, color: 'var(--text, #334155)' }}>{row.account_label || '-'}</td>

                                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>{row.job_order_number || '-'}</td>

                                  <td style={{ padding: '10px 12px', color: 'var(--text-muted, #475569)' }}>

                                    <div>{row.remark || '-'}</div>

                                    {row.reference_number ? <div style={{ fontSize: '11px', fontFamily: 'monospace' }}>Ref: {row.reference_number}</div> : null}

                                  </td>

                                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: amtColor, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>

                                    {amtPrefix}SAR {safeFormatAmount(row.amount)}

                                  </td>

                                </tr>

                              );

                            }) : (

                              <tr>

                                <td colSpan="8" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted, #8C8C8C)' }}>

                                  No transactions found matching the current filters.

                                </td>

                              </tr>

                            )}

                          </tbody>

                        </table>

                      </div>

                    )}

                    {/* Edited Entries Audit Section from /reports?tab=all */}

                    <div style={{ marginTop: '22px', paddingTop: '16px', borderTop: '1px dashed var(--border, #CBD5E1)' }}>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>

                        <div>

                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>

                            Edited Entries (Cashbook &amp; Bank Accounts)

                          </div>

                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)' }}>

                            Audit trail of edits made to bank account transactions, internal transfers, and cashbook entries.

                          </div>

                        </div>

                        <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>

                          {filteredReportEditedRows.length} Edited {filteredReportEditedRows.length === 1 ? 'Entry' : 'Entries'}

                        </span>

                      </div>

                      {isMobile ? (

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>

                          {filteredReportEditedRows.length > 0 ? filteredReportEditedRows.slice(0, 20).map((row, idx) => {

                            const isTransfer = row.action === 'TRANSFER_EDIT';

                            const hasDiffAmt = row.old_amount !== null && row.old_amount !== undefined && Number(row.old_amount) !== Number(row.new_amount);

                            return (

                              <div

                                key={row.id || idx}

                                style={{

                                  background: 'var(--card-bg, #FFFFFF)',

                                  border: '1px solid var(--border, #E4E4E4)',

                                  borderRadius: '16px',

                                  padding: '14px 16px',

                                  display: 'flex',

                                  flexDirection: 'column',

                                  gap: '8px'

                                }}

                              >

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>

                                  <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)' }}>

                                    {row.edited_at || row.entry_date || '-'}

                                  </span>

                                  <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: isTransfer ? '#fef3c7' : '#eef2ff', color: isTransfer ? '#b45309' : '#4338ca' }}>

                                    {row.edit_type_label || (isTransfer ? 'Transfer Edit' : 'Entry Edit')}

                                  </span>

                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>

                                  <div style={{ minWidth: 0, flex: 1 }}>

                                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text, #0A0A0A)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                                      {row.party_or_desc || '-'}

                                    </div>

                                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>

                                      {row.account_label || '-'} • by {row.edited_by_name || 'System'}

                                    </div>

                                  </div>

                                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>

                                    {hasDiffAmt ? (

                                      <div>

                                        <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)', textDecoration: 'line-through' }}>SAR {safeFormatAmount(row.old_amount)}</div>

                                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#d97706' }}>SAR {safeFormatAmount(row.new_amount)}</div>

                                      </div>

                                    ) : (

                                      <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text, #0A0A0A)' }}>SAR {safeFormatAmount(row.new_amount)}</span>

                                    )}

                                  </div>

                                </div>

                                <div style={{

                                  fontSize: '11.5px',

                                  background: 'var(--bg-subtle, #F7F7F7)',

                                  border: '1px solid var(--border, #E4E4E4)',

                                  borderRadius: '8px',

                                  padding: '6px 10px',

                                  color: 'var(--text, #0A0A0A)',

                                  wordBreak: 'break-word'

                                }}>

                                  {row.changes_summary || 'Modified'}

                                </div>

                              </div>

                            );

                          }) : (

                            <div style={{

                              background: 'var(--card-bg, #FFFFFF)',

                              border: '1px solid var(--border, #E4E4E4)',

                              borderRadius: '16px',

                              padding: '24px 16px',

                              textAlign: 'center',

                              color: 'var(--text-muted, #8C8C8C)',

                              fontSize: '13px'

                            }}>

                              No edited entries recorded for the current filters.

                            </div>

                          )}

                        </div>

                      ) : (

                        <div style={{ border: '1px solid var(--border, #E4E4E4)', borderRadius: '12px', overflowX: 'auto', background: 'var(--bg, #FFFFFF)' }}>

                          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px', fontSize: '12.5px' }}>

                            <thead>

                              <tr style={{ borderBottom: '1px solid var(--border, #E4E4E4)', background: 'var(--bg-subtle, #F7F7F7)', textAlign: 'left' }}>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>EDITED AT</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>ACTION</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>ENTRY DATE</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>ACCOUNT / ROUTE</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>PARTY / REMARK</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>CHANGES (OLD -&gt; NEW)</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600 }}>EDITED BY</th>

                                <th style={{ padding: '10px 12px', fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 600, textAlign: 'right' }}>AMOUNT (SAR)</th>

                              </tr>

                            </thead>

                            <tbody>

                              {filteredReportEditedRows.length > 0 ? filteredReportEditedRows.slice(0, 20).map((row, idx) => {

                                const isTransfer = row.action === 'TRANSFER_EDIT';

                                const hasDiffAmt = row.old_amount !== null && row.old_amount !== undefined && Number(row.old_amount) !== Number(row.new_amount);

                                return (

                                  <tr key={row.id || idx} style={{ borderBottom: '1px solid var(--border, #E4E4E4)' }}>

                                    <td style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>{row.edited_at || '-'}</td>

                                    <td style={{ padding: '10px 12px' }}>

                                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: isTransfer ? '#fef3c7' : '#eef2ff', color: isTransfer ? '#b45309' : '#4338ca', whiteSpace: 'nowrap' }}>

                                        {row.edit_type_label || (isTransfer ? 'Transfer Edit' : 'Entry Edit')}

                                      </span>

                                    </td>

                                    <td style={{ padding: '10px 12px', color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>{row.entry_date || '-'}</td>

                                    <td style={{ padding: '10px 12px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>{row.account_label || '-'}</td>

                                    <td style={{ padding: '10px 12px', color: 'var(--text, #0A0A0A)' }}>

                                      <div style={{ fontWeight: 600 }}>{row.party_or_desc || '-'}</div>

                                      {row.reference_number ? <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-muted, #8C8C8C)' }}>Ref: {row.reference_number}</div> : null}

                                    </td>

                                    <td style={{ padding: '10px 12px', fontSize: '12px', maxWidth: '280px' }}>

                                      <span style={{ display: 'inline-block', background: 'var(--bg-subtle, #F7F7F7)', border: '1px solid var(--border, #E4E4E4)', borderRadius: '6px', padding: '2px 8px' }}>

                                        {row.changes_summary || 'Modified'}

                                      </span>

                                    </td>

                                    <td style={{ padding: '10px 12px', color: 'var(--text-muted, #475569)' }}>{row.edited_by_name || 'System'}</td>

                                    <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>

                                      {hasDiffAmt ? (

                                        <div>

                                          <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)', textDecoration: 'line-through' }}>SAR {safeFormatAmount(row.old_amount)}</div>

                                          <div style={{ fontWeight: 800, color: '#d97706' }}>SAR {safeFormatAmount(row.new_amount)}</div>

                                        </div>

                                      ) : (

                                        <span style={{ fontWeight: 800, color: 'var(--text, #0A0A0A)' }}>SAR {safeFormatAmount(row.new_amount)}</span>

                                      )}

                                    </td>

                                  </tr>

                                );

                              }) : (

                                <tr>

                                  <td colSpan="8" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted, #8C8C8C)' }}>

                                    No edited entries recorded for the current filters.

                                  </td>

                                </tr>

                              )}

                            </tbody>

                          </table>

                        </div>

                      )}

                    </div>

                  </div>

                ) : isDirectoryMode ? (

                  /* Directory Modes: Credit Due / Customers / Vendors / Salesmen / Labour */

                  (() => {

                    const directoryMeta = {

                      credit_due: {

                        col1: 'CUSTOMER', col2: 'PHONE', col3: 'BALANCE DUE', empty: 'no customers with credit due',

                        mapRow: (c) => ({

                          key: `cd-${c.id}`, name: c.name || 'Unnamed Client', sub: c.company || 'Direct Client',

                          col2: c.phone || '—', amount: getCustomerCreditDue(c),

                          onClick: () => (onNavigate ? onNavigate('customers', { customerId: c.id }) : onNavigateSection?.('customers', { customerId: c.id }))

                        })

                      },

                      customers: {

                        col1: 'CUSTOMER', col2: 'PHONE', col3: 'BALANCE DUE', empty: 'no customers recorded',

                        mapRow: (c) => ({

                          key: `cust-${c.id}`, name: c.name || 'Unnamed Client', sub: c.company || 'Direct Client',

                          col2: c.phone || '—', amount: getCustomerCreditDue(c),

                          onClick: () => (onNavigate ? onNavigate('customers', { customerId: c.id }) : onNavigateSection?.('customers', { customerId: c.id }))

                        })

                      },

                      vendors: {

                        col1: 'VENDOR', col2: 'PHONE / CONTACT', col3: 'BALANCE DUE', empty: 'no vendors recorded',

                        mapRow: (v) => ({

                          key: `ven-${v.id}`, name: v.name || 'Unnamed Vendor', sub: v.business_group || v.company || 'Vendor / Supplier',

                          col2: v.phone || v.email || '—', amount: Math.max(0, (parseFloat(v.total_billed) || 0) - (parseFloat(v.paid_amount) || 0)),

                          onClick: () => (onNavigate ? onNavigate('vendors', { vendorId: v.id }) : onNavigateSection?.('vendors', { vendorId: v.id }))

                        })

                      },

                      salesmen: {

                        col1: 'SALESMAN', col2: 'PHONE / EMAIL', col3: 'PENDING DUE', empty: 'no salesmen recorded',

                        mapRow: (s) => ({

                          key: `sp-${s.id}`, name: s.name || 'Unnamed Salesman',

                          sub: parseFloat(s.commission_rate) > 0 ? `${parseFloat(s.commission_rate)}% commission` : 'Sales Representative',

                          col2: s.phone || s.email || '—',

                          amount: Math.max(0, parseFloat(s.pending_balance) || ((parseFloat(s.total_sales) || 0) - (parseFloat(s.paid_amount) || 0))),

                          onClick: () => (onNavigate ? onNavigate('salesmen') : onNavigateSection?.('salesmen'))

                        })

                      },

                      labour: {

                        col1: 'LABOURER', col2: 'PHONE', col3: 'WAGES DUE', empty: 'no labourers recorded',

                        mapRow: (l, i) => ({

                          key: `lab-${l.name || i}`, name: l.name || 'Unnamed Labourer',

                          sub: `${l.entries?.length || 0} work record${(l.entries?.length || 0) === 1 ? '' : 's'}`,

                          col2: l.phone || '—', amount: Math.max(0, parseFloat(l.totalDue) || 0),

                          onClick: () => (onNavigate ? onNavigate('labour') : onNavigateSection?.('labour'))

                        })

                      }

                    };

                    const meta = directoryMeta[activeCard] || directoryMeta.customers;

                    return (

                      <div className="cred-ledger-table-wrap">

                        <div

                          className="cred-ledger-table-head"

                          style={{ gridTemplateColumns: 'minmax(220px, 2fr) minmax(140px, 1.2fr) 140px' }}

                        >

                          <div>{meta.col1}</div>

                          <div>{meta.col2}</div>

                          <div style={{ textAlign: 'right' }}>{meta.col3}</div>

                        </div>

                        {isLoading ? (

                          <div style={{ padding: '40px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>

                            {[1, 2, 3, 4, 5].map(n => (

                              <div

                                key={n}

                                style={{

                                  height: '42px',

                                  borderRadius: '10px',

                                  background: 'var(--bg-subtle, #F5F5F5)',

                                  animation: 'pulse 1.5s infinite ease-in-out'

                                }}

                              />

                            ))}

                          </div>

                        ) : total === 0 ? (

                          <div style={{ padding: '60px 24px', textAlign: 'center' }}>

                            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>

                              {meta.empty}

                            </div>

                          </div>

                        ) : (

                          pageItems.map((rawItem, idx) => {

                            const row = meta.mapRow(rawItem, idx);

                            const isDue = parseFloat(row.amount || 0) > 0;

                            const initial = (row.name || '?')[0].toUpperCase();

                            return (

                              <div

                                key={row.key}

                                className="cred-ledger-table-row"

                                style={{

                                  gridTemplateColumns: isMobile ? 'minmax(0, 1fr) auto' : 'minmax(220px, 2fr) minmax(140px, 1.2fr) 140px',

                                  cursor: 'pointer'

                                }}

                                onClick={row.onClick}

                              >

                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>

                                  <div

                                    style={{

                                      width: '34px',

                                      height: '34px',

                                      borderRadius: '50%',

                                      border: '1px solid var(--border, #E4E4E4)',

                                      background: 'var(--bg-panel, #F7F7F7)',

                                      display: 'flex',

                                      alignItems: 'center',

                                      justifyContent: 'center',

                                      fontWeight: 700,

                                      fontSize: '12px',

                                      color: 'var(--text, #0A0A0A)',

                                      flexShrink: 0

                                    }}

                                  >

                                    {initial}

                                  </div>

                                  <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>

                                      {row.name}

                                    </div>

                                    <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '2px' }}>

                                      {row.sub}{isMobile && row.col2 !== '—' ? ` • ${row.col2}` : ''}

                                    </div>

                                  </div>

                                </div>

                                {!isMobile && (

                                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>

                                    {row.col2}

                                  </div>

                                )}

                                <div

                                  style={{

                                    textAlign: 'right',

                                    fontSize: '13px',

                                    fontWeight: 700,

                                    color: isDue ? 'var(--danger, #E5482E)' : 'var(--text-muted, #8C8C8C)'

                                  }}

                                >

                                  <Money value={row.amount} />

                                </div>

                              </div>

                            );

                          })

                        )}

                      </div>

                    );

                  })()

                ) : isMobile ? (

                  /* Mobile Transaction List */

                  <CredMobileTxList

                    entries={pageItems}

                    isClickable={false}

                    showBalance={false}

                    isLoading={isLoading}

                    emptyMessage={

                      activeCard === 'inflows' 

                        ? 'no cash-in transactions found' 

                        : activeCard === 'expenses' 

                          ? 'no expenses recorded' 

                          : 'no transactions found'

                    }

                    onPrintVoucher={onPrintVoucher}

                  />

                ) : (

                  /* Desktop Transaction Table */

                  <CredLedgerTable

                    entries={pageItems}

                    columns={['date', 'particulars', 'relation', 'channel', 'flow', 'amount']}

                    isClickable={false}

                    isLoading={isLoading}

                    emptyMessage={

                      activeCard === 'inflows' 

                        ? 'no cash-in transactions found' 

                        : activeCard === 'expenses' 

                          ? 'no expenses recorded' 

                          : 'no transactions found'

                    }

                    onPrintVoucher={onPrintVoucher}

                  />

                )}

              </motion.div>

            </AnimatePresence>

          </div>

          {/* Pagination */}

          <CredPagination

            page={page}

            totalPages={totalPages}

            rangeStart={rangeStart}

            rangeEnd={rangeEnd}

            total={total}

            onPageChange={setPage}

            isMobile={isMobile}

          />

        </div>

      )}

    </div>

  );

};

export default CredOverviewView;

