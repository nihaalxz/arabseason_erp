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

    totalExpenses = '0.00',

    customersCount = customers.length

  } = kpis;

  // Active card filter: 'net_balance' | 'inflows' | 'credit_due' | 'expenses' | 'customers' | 'vendors' | 'salesmen' | 'labour'

  // Preselect from ?view= URL param if an old URL contains view=inflows, view=credit_due, etc.

  const [activeCard, setActiveCard] = useState(() => {

    if (initialDrawer === 'inflows') return 'inflows';

    if (initialDrawer === 'credit_due') return 'credit_due';

    if (initialDrawer === 'expenses') return 'expenses';

    if (initialDrawer === 'clientele' || initialDrawer === 'customers') return 'customers';

    if (initialDrawer === 'vendors') return 'vendors';

    if (initialDrawer === 'salesmen') return 'salesmen';

    if (initialDrawer === 'labour' || initialDrawer === 'labor') return 'labour';

    return 'net_balance';

  });

  // Clicking a card switches the table content; clicking active card again returns to default (net balance)

  const handleCardClick = (cardKey) => {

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

  // Section title, total count, view all text and destination

  const sectionConfig = useMemo(() => {

    switch (activeCard) {

      case 'inflows':

        return {

          title: 'CASH IN TRANSACTIONS',

          count: cashInTransactions.length,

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

          count: cashOutTransactions.length,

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

          count: cleanLatestTransactions.length,

          viewAllText: 'view all transactions >',

          ariaLabel: 'view all transactions in the cash ledger',

          navigate: () => {

            if (onNavigate) onNavigate('ledger');

            else if (onViewAllTransactions) onViewAllTransactions();

            else if (onNavigateSection) onNavigateSection('ledger');

          }

        };

    }

  }, [activeCard, cashInTransactions, cashOutTransactions, customersWithCreditDue, customers, vendors, salesmen, labourers, latestTransactions, onNavigate, onNavigateSection, onViewAllTransactions]);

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

    if (activeCard === 'inflows') return sortNewestFirst(cashInTransactions);

    if (activeCard === 'expenses') return sortNewestFirst(cashOutTransactions);

    if (activeCard === 'credit_due') return customersWithCreditDue;

    if (activeCard === 'customers') return customers;

    if (activeCard === 'vendors') return vendors;

    if (activeCard === 'salesmen') return salesmen;

    if (activeCard === 'labour') return labourers;

    return sortNewestFirst(cleanLatestTransactions);

  }, [activeCard, cashInTransactions, cashOutTransactions, customersWithCreditDue, customers, vendors, salesmen, labourers, cleanLatestTransactions]);

  const resetKey = `${activeCard}`;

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

        {/* Card 5: Customers */}

        <MoneyCard

          label="CUSTOMERS"

          value={customersCount}

          isCount={true}

          variant="default"

          caption="saved accounts"

          isActive={activeCard === 'customers'}

          onClick={() => handleCardClick('customers')}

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

                marginBottom: '12px',

                userSelect: 'none',

                WebkitUserSelect: 'none'

              }}

            >

              <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)' }}>

                LATEST TRANSACTIONS <span style={{ opacity: 0.7 }}>({cleanLatestTransactions.length})</span>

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

                minHeight: cleanLatestTransactions.length > 0 ? 'auto' : '150px'

              }}

            >

              {isMobile ? (

                <CredMobileTxList

                  entries={cleanLatestTransactions.slice(0, 10)}

                  isClickable={false}

                  showBalance={false}

                  isLoading={isLoading}

                  emptyMessage="no transactions found"

                  onPrintVoucher={onPrintVoucher}

                />

              ) : (

                <CredLedgerTable

                  entries={cleanLatestTransactions.slice(0, 10)}

                  columns={['date', 'particulars', 'relation', 'flow', 'amount']}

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

              marginBottom: '12px',

              userSelect: 'none',

              WebkitUserSelect: 'none'

            }}

          >

            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-muted, #8C8C8C)' }}>

              {sectionConfig.title} <span style={{ opacity: 0.7 }}>({sectionConfig.count})</span>

            </div>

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

                {isDirectoryMode ? (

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

                    columns={['date', 'particulars', 'relation', 'flow', 'amount']}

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

