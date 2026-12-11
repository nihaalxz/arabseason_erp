import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Users, 
  UserCheck,
  TrendingUp, 
  Coins, 
  ArrowUpRight, 
  ArrowDownRight, 
  AlertCircle, 
  Plus, 
  Pencil, 
  Trash2,
  Search, 
  X, 
  Phone, 
  Mail,
  RefreshCw,
  ArrowLeft,
  User,
  Briefcase,
  FileText,
  BadgePercent,
  CheckCircle2,
  Calendar,
  Download
} from 'lucide-react';
import MoneyCard from '../MoneyCard';
import CredCardCarousel from '../CredCardCarousel';
import CredAnimatedTabs from '../CredAnimatedTabs';
import GooeyMenu from '../GooeyMenu';
import Money from '../Money';
import CredStatus from '../CredStatus';
import CredRowIconButton from '../CredRowIconButton';
import { fadeFast } from '../motionTokens';
import CredPagination from '../CredPagination';
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, formatCompactKpi } from '../usePagination';
import ExportTablePdfBtn from '../../common/ExportTablePdfBtn';
import VoucherPrintBtn from '../../common/VoucherPrintBtn';
import { exportTableToPdf, printPaymentVoucher, formatCurrency } from '../../../../utils/cashbookPdfGenerator';

const getAmountFontSize = (val) => {
  const abs = Math.abs(parseFloat(val) || 0);
  if (abs >= 100000) return '10px';
  if (abs >= 10000) return '11px';
  return '12px';
};

const CredSalesmenView = ({
  isMobile = false,
  salesmen = [],
  salesmenSummary = null,
  isLoading = false,
  isDarkMode = false,
  onAddSalesman,
  onEditSalesman,
  onDeleteSalesman,
  onNavigate
}) => {
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSalesmanId, setSelectedSalesmanId] = useState('all');
  const [activeStatementSalesman, setActiveStatementSalesman] = useState(null);

  const mapSalesmanToVoucher = (s) => {
    if (!s) return null;
    const sales = parseFloat(s.total_sales) || 0;
    const collected = parseFloat(s.paid_amount) || 0;
    const due = parseFloat(s.pending_balance) || Math.max(0, sales - collected);
    const commRate = parseFloat(s.commission_rate) || 0;
    const commEarned = parseFloat(s.commission_earned) || (commRate > 0 ? (sales * commRate / 100) : 0);
    const name = (s.name || 'Sales Representative').trim();

    const particulars = [
      { item: 'Total Sales Orders Attributed', qty: String(s.job_orders_count || 0), rate: sales, amount: sales, debit: sales, credit: 0 }
    ];
    if (collected > 0) {
      particulars.push({ item: 'Total Payments Collected from Client Deals', qty: '1', rate: collected, amount: collected, debit: 0, credit: collected });
    }
    if (commRate > 0) {
      particulars.push({ item: `Sales Commission Due (${commRate}%)`, qty: '1', rate: commEarned, amount: commEarned, debit: commEarned, credit: 0 });
    }

    return {
      voucherType: 'SALESMAN PERFORMANCE & COMMISSION STATEMENT',
      voucherNo: `SLS-STMT-${s.id || Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().split('T')[0],
      amount: sales,
      totalAmount: sales,
      paidAmount: collected,
      balanceDue: due,
      closingBalance: due,
      payeeName: name,
      contactPerson: name,
      payeeRole: 'Sales Representative / Executive',
      payeePhone: s.phone || '',
      payeeEmail: s.email || '',
      payeeAddress: '',
      payeeId: `SLS-${s.id || ''}`,
      paymentMode: 'SALES PERFORMANCE LEDGER',
      referenceNo: `SLS-ID-${s.id || ''}`,
      accountName: 'Sales & Revenue Operations',
      category: 'Salesperson Statement',
      description: `Official sales performance statement for ${name}. Total orders volume: SAR ${sales.toFixed(2)}, collected: SAR ${collected.toFixed(2)}, pending customer collections: SAR ${due.toFixed(2)}. Commission earned: SAR ${commEarned.toFixed(2)}.`,
      particulars,
      preparedBy: 'Sales & Accounts Manager',
      approvedBy: 'Financial Controller',
      notes: ''
    };
  };

  // Strictly deduplicate salesmen by ID
  const deduplicatedSalesmen = useMemo(() => {
    const seen = new Set();
    return (salesmen || []).filter(item => {
      if (!item || item.id == null) return false;
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [salesmen]);

  // Computed summary metrics
  const metrics = useMemo(() => {
    const totalSalesmenCount = deduplicatedSalesmen.length;
    let activeCount = 0;
    let totalSales = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let totalCommission = 0;
    let totalDeals = 0;

    deduplicatedSalesmen.forEach(s => {
      if (s.is_active !== false) activeCount += 1;
      const sales = parseFloat(s.total_sales) || 0;
      const paid = parseFloat(s.paid_amount) || 0;
      const due = parseFloat(s.pending_balance) || Math.max(0, sales - paid);
      const comm = parseFloat(s.commission_earned) || 0;
      const deals = parseInt(s.job_orders_count) || 0;

      totalSales += sales;
      totalCollected += paid;
      totalPending += due;
      totalCommission += comm;
      totalDeals += deals;
    });

    const withDealsCount = deduplicatedSalesmen.filter(s => (s.job_orders_count || 0) > 0).length;
    const withPendingCount = deduplicatedSalesmen.filter(s => (parseFloat(s.pending_balance) || 0) > 0.01).length;
    const inactiveCount = totalSalesmenCount - activeCount;

    return {
      totalSalesmenCount,
      activeCount,
      totalSales,
      totalCollected,
      totalPending,
      totalCommission,
      totalDeals,
      withDealsCount,
      withPendingCount,
      inactiveCount
    };
  }, [deduplicatedSalesmen]);

  // Gooey Dropdown Options
  const salesmanDropdownOptions = useMemo(() => {
    const list = [
      {
        id: 'all',
        value: 'all',
        label: 'All Salesmen',
        sub: `${metrics.totalSalesmenCount} registered`,
        icon: Users
      }
    ];

    const sorted = [...deduplicatedSalesmen].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    sorted.forEach(s => {
      const initial = (s.name || 'S').charAt(0).toUpperCase();
      const sales = parseFloat(s.total_sales) || 0;
      let sub = s.phone || 'Sales Representative';
      if (sales > 0) {
        sub += ` · SAR ${sales.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
      }
      list.push({
        id: String(s.id),
        value: String(s.id),
        label: s.name || 'Unnamed Salesman',
        sub: sub,
        avatarText: initial,
        icon: UserCheck
      });
    });

    return list;
  }, [deduplicatedSalesmen, metrics.totalSalesmenCount]);

  // Filtered salesmen list
  const filteredSalesmen = useMemo(() => {
    return deduplicatedSalesmen.filter(s => {
      // 1. Dropdown filter
      if (selectedSalesmanId && selectedSalesmanId !== 'all') {
        if (String(s.id) !== String(selectedSalesmanId)) return false;
      }

      // 2. Tab Filter
      if (activeFilter === 'Active' && s.is_active === false) return false;
      if (activeFilter === 'With Deals' && (!s.job_orders_count || s.job_orders_count <= 0)) return false;
      if (activeFilter === 'Pending Balance' && (parseFloat(s.pending_balance) || 0) <= 0.01) return false;
      if (activeFilter === 'Inactive' && s.is_active !== false) return false;

      // 3. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const name = (s.name || '').toLowerCase();
        const phone = (s.phone || '').toLowerCase();
        const email = (s.email || '').toLowerCase();
        return name.includes(q) || phone.includes(q) || email.includes(q);
      }

      return true;
    });
  }, [deduplicatedSalesmen, selectedSalesmanId, activeFilter, searchQuery]);

  // Sort newest or alphabetical
  const sortedSalesmen = useMemo(() => {
    return [...filteredSalesmen].sort((a, b) => (b.id || 0) - (a.id || 0));
  }, [filteredSalesmen]);

  // Pagination hook
  const {
    pageItems: pagedSalesmen,
    page: salesmenPage,
    setPage: setSalesmenPage,
    totalPages: totalSalesmenPages,
    rangeStart: salesmenRangeStart,
    rangeEnd: salesmenRangeEnd,
    total: totalSalesmenCount
  } = usePagination(sortedSalesmen, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, `${activeFilter}_${searchQuery}_${selectedSalesmanId}`);

  // PDF Export
  const handleExportPDF = () => {
    const columns = [
      { header: 'SALESMAN NAME', dataKey: 'name' },
      { header: 'CONTACT', dataKey: 'contact' },
      { header: 'ORDERS COUNT', dataKey: 'deals', align: 'center' },
      { header: 'TOTAL SALES (SAR)', dataKey: 'sales', align: 'right' },
      { header: 'COLLECTED (SAR)', dataKey: 'collected', align: 'right' },
      { header: 'BALANCE DUE (SAR)', dataKey: 'due', align: 'right' },
      { header: 'COMMISSION %', dataKey: 'rate', align: 'center' },
      { header: 'COMMISSION EARNED (SAR)', dataKey: 'comm', align: 'right' },
      { header: 'STATUS', dataKey: 'status' }
    ];

    const rows = sortedSalesmen.map(s => {
      const sales = parseFloat(s.total_sales) || 0;
      const collected = parseFloat(s.paid_amount) || 0;
      const due = parseFloat(s.pending_balance) || Math.max(0, sales - collected);
      const rate = parseFloat(s.commission_rate) || 0;
      const comm = parseFloat(s.commission_earned) || 0;

      return {
        name: s.name || 'Unnamed',
        contact: [s.phone, s.email].filter(Boolean).join('  ·  ') || '—',
        deals: String(s.job_orders_count || 0),
        sales: sales.toLocaleString('en-US', { minimumFractionDigits: 2 }),
        collected: collected.toLocaleString('en-US', { minimumFractionDigits: 2 }),
        due: due.toLocaleString('en-US', { minimumFractionDigits: 2 }),
        rate: rate > 0 ? `${rate}%` : '0%',
        comm: comm.toLocaleString('en-US', { minimumFractionDigits: 2 }),
        status: s.is_active !== false ? 'Active' : 'Inactive'
      };
    });

    exportTableToPdf({
      title: 'Salesmen Ledger & Commission Statement',
      columns,
      data: rows,
      filename: `Salesmen_Statement_${new Date().toISOString().split('T')[0]}.pdf`,
      totalLabel: 'Total Salesmen',
      totalValue: `${sortedSalesmen.length} Representatives`
    });
  };

  // CSV Export
  const handleExportCSV = () => {
    const headers = ['ID', 'Name', 'Phone', 'Email', 'Active', 'Orders Count', 'Total Sales SAR', 'Collected SAR', 'Pending Balance SAR', 'Commission Rate %', 'Commission Earned SAR'];
    const rows = sortedSalesmen.map(s => {
      const sales = parseFloat(s.total_sales) || 0;
      const collected = parseFloat(s.paid_amount) || 0;
      const due = parseFloat(s.pending_balance) || Math.max(0, sales - collected);
      const rate = parseFloat(s.commission_rate) || 0;
      const comm = parseFloat(s.commission_earned) || 0;
      return [
        s.id,
        `"${(s.name || '').replace(/"/g, '""')}"`,
        `"${s.phone || ''}"`,
        `"${s.email || ''}"`,
        s.is_active !== false ? 'Yes' : 'No',
        s.job_orders_count || 0,
        sales.toFixed(2),
        collected.toFixed(2),
        due.toFixed(2),
        rate,
        comm.toFixed(2)
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `salesmen_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const headerCellStyle = {
    padding: '12px 14px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--text-muted, #8C8C8C)',
    whiteSpace: 'nowrap'
  };

  const bodyCellStyle = {
    padding: '13px 14px',
    verticalAlign: 'middle'
  };

  return (
    <div style={{ width: '100%', boxSizing: 'border-box' }}>
      {/* ── 1. HEADER: TITLE & PRIMARY ACTION (MATCHING CUSTOMERS & LABOUR) ── */}
      {isMobile ? (
        <div style={{ marginBottom: '14px' }}>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('ledger')}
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
              salesmen
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ExportTablePdfBtn onClick={handleExportPDF} label="PDF" isDarkMode={isDarkMode} />
              <button
                type="button"
                id="btn-add-salesman"
                onClick={() => onAddSalesman && onAddSalesman()}
                style={{
                  background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                  color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '16px',
          gap: '12px'
        }}>
          <div>
            <h1 style={{
              margin: 0,
              fontSize: '24px',
              fontWeight: 700,
              color: 'var(--text, #0A0A0A)',
              letterSpacing: '-0.02em'
            }}>
              Salesmen
            </h1>
          </div>
        </div>
      )}

      {/* ── 2. 4 KPI CARDS (CRED CARD CAROUSEL ON MOBILE, 4-COL GRID ON DESKTOP) ── */}
      <CredCardCarousel isMobile={isMobile} desktopGridColumns="repeat(4, 1fr)" style={{ marginBottom: isMobile ? '14px' : '20px' }}>
        {/* Card 1: Total Salesmen */}
        <MoneyCard
          icon={Users}
          label="TOTAL SALESMEN"
          value={metrics.totalSalesmenCount}
          isCount={true}
          caption={`${metrics.activeCount} active representatives`}
          isActive={activeFilter === 'All'}
          onClick={() => setActiveFilter('All')}
          iconBg={isDarkMode ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9'}
          iconColor={isDarkMode ? '#ffffff' : '#0f172a'}
        />

        {/* Card 2: Total Orders / Deals Value */}
        <MoneyCard
          icon={TrendingUp}
          label="TOTAL SALES ATTRIBUTED"
          value={metrics.totalSales}
          variant="positive"
          caption={`${metrics.totalDeals} job orders booked`}
          isActive={activeFilter === 'With Deals'}
          onClick={() => setActiveFilter(activeFilter === 'With Deals' ? 'All' : 'With Deals')}
          iconBg={isDarkMode ? 'rgba(22, 163, 74, 0.12)' : '#dcfce7'}
          iconColor="#16a34a"
        />

        {/* Card 3: Total Cash Collected */}
        <MoneyCard
          icon={ArrowUpRight}
          label="TOTAL CASH COLLECTED"
          value={metrics.totalCollected}
          variant="positive"
          caption="Paid by clients on deals"
          isActive={false}
          iconBg={isDarkMode ? 'rgba(37, 99, 235, 0.12)' : '#dbeafe'}
          iconColor="#2563eb"
        />

        {/* Card 4: Outstanding Client Balance / Commission */}
        <MoneyCard
          icon={Coins}
          label="PENDING COLLECTION / DUE"
          value={metrics.totalPending}
          variant={metrics.totalPending > 0 ? 'danger' : 'neutral'}
          caption={`Earned comm: SAR ${formatCompactKpi(metrics.totalCommission)}`}
          isActive={activeFilter === 'Pending Balance'}
          onClick={() => setActiveFilter(activeFilter === 'Pending Balance' ? 'All' : 'Pending Balance')}
          iconBg={isDarkMode ? 'rgba(220, 38, 38, 0.12)' : '#fee2e2'}
          iconColor="#dc2626"
        />
      </CredCardCarousel>

      {/* ── 3. TOOLBAR: TABS FILTER + GOOEY SELECTOR + SEARCH ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: isMobile ? 'wrap' : 'nowrap',
        gap: '10px',
        marginBottom: '16px',
        position: 'relative',
        zIndex: 25
      }}>
        {/* Animated Filter Tabs */}
        <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
          <CredAnimatedTabs
            tabs={[
              { id: 'All', label: 'All', count: metrics.totalSalesmenCount },
              { id: 'Active', label: 'Active', count: metrics.activeCount },
              { id: 'With Deals', label: 'With Deals', count: metrics.withDealsCount },
              { id: 'Pending Balance', label: 'Pending Due', count: metrics.withPendingCount },
              { id: 'Inactive', label: 'Inactive', count: metrics.inactiveCount }
            ]}
            value={activeFilter}
            onChange={(tab) => setActiveFilter(tab)}
            className="case-preserve"
            layoutId="cred-salesmen-filter-tabs"
          />
        </div>

        {/* Right Controls: Gooey Filter + Search Bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flex: isMobile ? 1 : 'none',
          minWidth: isMobile ? '100%' : 'auto',
          justifyContent: isMobile ? 'space-between' : 'flex-end'
        }}>
          {/* Gooey Dropdown Selector */}
          <div style={{ position: 'relative', zIndex: 30 }}>
            <GooeyMenu
              id="cred-salesmen-selector-dropdown"
              options={salesmanDropdownOptions}
              value={selectedSalesmanId}
              onSelect={(raw) => {
                if (raw?.value || raw?.id) setSelectedSalesmanId(raw.value || raw.id);
              }}
              width={isMobile ? 220 : 250}
              pillHeight={38}
              rowHeight={42}
              className="case-preserve"
              ariaLabel="Filter Salesman"
            />
          </div>

          {/* Search Box */}
          <div style={{
            position: 'relative',
            width: isMobile ? '100%' : '240px',
            flexShrink: 0
          }}>
            <Search size={14} style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted, #8C8C8C)',
              pointerEvents: 'none'
            }} />
            <input
              type="text"
              placeholder="Search name, phone, email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 28px 0 32px',
                borderRadius: '10px',
                border: isDarkMode ? '1px solid #2e323a' : '1px solid #e2e8f0',
                background: isDarkMode ? '#16181b' : '#f8fafc',
                color: 'var(--text, #0A0A0A)',
                fontSize: '12px',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  padding: '2px',
                  color: 'var(--text-muted, #8C8C8C)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── 4. TABLE OR CARDS (LOADING / EMPTY / ROWS) ── */}
      {isLoading ? (
        <div style={{
          background: 'var(--bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          borderRadius: '16px',
          padding: '48px 24px',
          textAlign: 'center',
          color: 'var(--text-muted, #8C8C8C)'
        }}>
          <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
          <div style={{ fontSize: '14px', fontWeight: 600 }}>Loading salesmen records...</div>
        </div>
      ) : sortedSalesmen.length === 0 ? (
        <div style={{
          background: 'var(--bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          borderRadius: '16px',
          padding: '54px 24px',
          textAlign: 'center'
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            background: 'var(--bg-panel, #f1f5f9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 14px',
            color: 'var(--text-muted, #8C8C8C)'
          }}>
            <UserCheck size={24} />
          </div>
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text, #0A0A0A)', margin: '0 0 6px' }}>
            No Salesmen Found
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--text-muted, #8C8C8C)', margin: '0 0 16px' }}>
            {searchQuery || activeFilter !== 'All' 
              ? 'No salesmen match your search query or selected filter.' 
              : 'No sales representatives have been added yet.'}
          </p>
          <button
            type="button"
            onClick={() => onAddSalesman && onAddSalesman()}
            style={{
              background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
              color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              padding: '8px 16px',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Plus size={14} />
            <span>Add First Salesman</span>
          </button>
        </div>
      ) : isMobile ? (
        /* ── MOBILE VIEW: COMPACT TILES MATCHING CUSTOMERS / VENDORS ── */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
          {pagedSalesmen.map((s, idx) => {
            const sales = parseFloat(s.total_sales) || 0;
            const collected = parseFloat(s.paid_amount) || 0;
            const due = parseFloat(s.pending_balance) || Math.max(0, sales - collected);
            const rate = parseFloat(s.commission_rate) || 0;
            const comm = parseFloat(s.commission_earned) || 0;
            const hasDue = due > 0.01;
            const initialLetter = (s.name || 'S').charAt(0).toUpperCase();

            return (
              <div
                key={s.id || idx}
                style={{
                  background: isDarkMode ? '#141414' : '#F7F7F7',
                  border: isDarkMode ? '1px solid #222222' : '1px solid #ECECEC',
                  borderRadius: '14px',
                  padding: '12px 14px',
                  boxSizing: 'border-box'
                }}
              >
                {/* Header line: Avatar, Name, Phone & Status dot */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: isDarkMode ? '#222' : '#e2e8f0',
                      color: isDarkMode ? '#fff' : '#0f172a',
                      fontWeight: 700,
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      {initialLetter}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text, #0A0A0A)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '1px' }}>
                        {s.phone || s.email || 'Representative'}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: s.is_active !== false ? '#16a34a' : '#94a3b8'
                    }} />
                    <span style={{ fontSize: '11px', fontWeight: 500, color: s.is_active !== false ? '#16a34a' : '#94a3b8' }}>
                      {s.is_active !== false ? 'active' : 'inactive'}
                    </span>
                  </div>
                </div>

                {/* 3 figures inline */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '8px',
                  padding: '6px 0',
                  borderTop: isDarkMode ? '1px dashed #262626' : '1px dashed #e5e5e5',
                  borderBottom: isDarkMode ? '1px dashed #262626' : '1px dashed #e5e5e5',
                  margin: '6px 0 8px'
                }}>
                  <div>
                    <div style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Orders / Clients</div>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                      {s.job_orders_count || 0} deals{s.customers_count ? ` · ${s.customers_count} clients` : ''}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Sales (SAR)</div>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}><Money value={sales.toFixed(2)} /></div>
                  </div>
                  <div>
                    <div style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Collected</div>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#16a34a' }}><Money value={collected.toFixed(2)} /></div>
                  </div>
                </div>

                {/* Actions row: Commission & buttons */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>
                    <span>Comm: <strong>{rate}%</strong></span>
                    {comm > 0 && <span> (SAR {comm.toFixed(2)})</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <VoucherPrintBtn
                      title="Print Salesman Performance Statement"
                      onClick={(e) => {
                        e.stopPropagation();
                        printPaymentVoucher(mapSalesmanToVoucher(s));
                      }}
                    />
                    <button
                      type="button"
                      title="Edit Salesman"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditSalesman && onEditSalesman(s);
                      }}
                      style={{ background: 'none', border: 'none', padding: '4px', cursor: 'pointer', color: 'var(--text-muted, #8C8C8C)' }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="Delete Salesman"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSalesman && onDeleteSalesman(s.id, s.name);
                      }}
                      style={{ background: 'none', border: 'none', padding: '4px', cursor: 'pointer', color: '#dc2626' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ── DESKTOP TABLE VIEW ── */
        <div style={{
          background: 'var(--bg, #FFFFFF)',
          border: '1px solid var(--border, #E4E4E4)',
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: isDarkMode ? 'none' : '0 2px 10px rgba(0,0,0,0.02)',
          width: '100%',
          boxSizing: 'border-box'
        }}>
          {/* Table Top Action Bar (Matching Bank Accounts) */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.75rem 1rem',
            background: isDarkMode ? '#141517' : '#f8fafc',
            borderBottom: '1px solid var(--border, #E4E4E4)',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}>
            <span style={{
              fontSize: '0.74rem',
              fontWeight: '800',
              color: 'var(--text-muted, #8C8C8C)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em'
            }}>
              SALESMEN STATEMENT TRANSACTIONS
            </span>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
              <button
                type="button"
                className="cred-quiet-btn"
                onClick={handleExportCSV}
                title="Export CSV"
              >
                <Download size={16} />
                <span>export csv</span>
              </button>
              <button
                type="button"
                id="btn-add-salesman"
                onClick={() => onAddSalesman && onAddSalesman()}
                style={{
                  background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                  color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                  boxShadow: isDarkMode ? '0 2px 8px rgba(255,255,255,0.08)' : '0 2px 6px rgba(15,23,42,0.1)',
                  transition: 'transform 0.15s ease, opacity 0.15s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-1px)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
              >
                <Plus size={14} strokeWidth={2.4} />
                <span>Add Salesman</span>
              </button>
            </div>
          </div>

          <div style={{ width: '100%', overflowX: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
              <thead>
                <tr style={{
                  borderBottom: '1px solid var(--border, #E4E4E4)',
                  background: isDarkMode ? '#141517' : '#f8fafc'
                }}>
                  <th style={{ ...headerCellStyle, width: '22%' }}>SALESMAN NAME</th>
                  <th style={{ ...headerCellStyle, width: '18%' }}>CONTACT INFO</th>
                  <th style={{ ...headerCellStyle, width: '10%', textAlign: 'center' }}>ORDERS / DEALS</th>
                  <th style={{ ...headerCellStyle, width: '13%' }}>TOTAL SALES</th>
                  <th style={{ ...headerCellStyle, width: '12%' }}>CASH COLLECTED</th>
                  <th style={{ ...headerCellStyle, width: '11%' }}>PENDING DUE</th>
                  <th style={{ ...headerCellStyle, width: '11%' }}>COMMISSION</th>
                  <th style={{ ...headerCellStyle, width: '7%' }}>STATUS</th>
                  <th style={{ ...headerCellStyle, width: '6%', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {pagedSalesmen.map((s, idx) => {
                  const sales = parseFloat(s.total_sales) || 0;
                  const collected = parseFloat(s.paid_amount) || 0;
                  const due = parseFloat(s.pending_balance) || Math.max(0, sales - collected);
                  const rate = parseFloat(s.commission_rate) || 0;
                  const comm = parseFloat(s.commission_earned) || 0;
                  const hasDue = due > 0.01;
                  const initialLetter = (s.name || 'S').charAt(0).toUpperCase();

                  return (
                    <tr
                      key={s.id || idx}
                      className="cred-table-row"
                      style={{ borderBottom: '1px solid var(--border, #E4E4E4)' }}
                    >
                      {/* SALESMAN NAME */}
                      <td style={bodyCellStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: isDarkMode ? '#1e2024' : '#e2e8f0',
                            color: isDarkMode ? '#ffffff' : '#0f172a',
                            fontWeight: 700,
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            {initialLetter}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{
                              fontWeight: 600,
                              fontSize: '13px',
                              color: 'var(--text, #0A0A0A)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '190px'
                            }} title={s.name}>
                              {s.name || '—'}
                            </div>
                            <div style={{
                              fontSize: '11px',
                              color: 'var(--text-muted, #8C8C8C)',
                              marginTop: '1px'
                            }}>
                              Sales Representative · ID #{s.id}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* CONTACT INFO */}
                      <td style={{ ...bodyCellStyle, fontSize: '12px', color: 'var(--text-muted, #8C8C8C)' }}>
                        {s.phone ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text, #0A0A0A)', fontWeight: 600 }}>
                            <Phone size={11} style={{ color: 'var(--text-muted, #8C8C8C)', flexShrink: 0 }} />
                            <span>{s.phone}</span>
                          </div>
                        ) : null}
                        {s.email ? (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            color: 'var(--text-muted, #8C8C8C)',
                            marginTop: '2px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '170px'
                          }} title={s.email}>
                            <Mail size={11} style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.email}</span>
                          </div>
                        ) : null}
                        {!s.phone && !s.email && (
                          <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                        )}
                      </td>

                      {/* ORDERS / DEALS */}
                      <td style={{ ...bodyCellStyle, textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 8px',
                            borderRadius: '999px',
                            background: isDarkMode ? '#1e2024' : '#f1f5f9',
                            color: 'var(--text, #0A0A0A)',
                            fontSize: '11.5px',
                            fontWeight: 700
                          }}>
                            {s.job_orders_count || 0} orders
                          </span>
                          {(s.customers_count || 0) > 0 && (
                            <span style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '999px',
                              background: isDarkMode ? '#1e2024' : '#eff6ff',
                              color: isDarkMode ? '#93c5fd' : '#1d4ed8',
                              fontSize: '11px',
                              fontWeight: 600
                            }}>
                              {s.customers_count} {s.customers_count === 1 ? 'client' : 'clients'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* TOTAL SALES */}
                      <td style={{ ...bodyCellStyle, fontSize: '13px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                        <Money value={sales.toFixed(2)} />
                      </td>

                      {/* CASH COLLECTED */}
                      <td style={{ ...bodyCellStyle, fontSize: '13px', fontWeight: 600, color: '#16a34a' }}>
                        <Money value={collected.toFixed(2)} />
                      </td>

                      {/* PENDING DUE */}
                      <td style={{
                        ...bodyCellStyle,
                        fontSize: '13px',
                        fontWeight: 700,
                        color: hasDue ? 'var(--dot-danger, #E5482E)' : 'var(--text, #0A0A0A)'
                      }}>
                        <Money value={due.toFixed(2)} />
                      </td>

                      {/* COMMISSION */}
                      <td style={{ ...bodyCellStyle }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                          {rate > 0 ? `${rate}%` : '0%'}
                        </div>
                        {comm > 0 && (
                          <div style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600, marginTop: '1px' }}>
                            Earned: SAR {comm.toFixed(2)}
                          </div>
                        )}
                      </td>

                      {/* STATUS */}
                      <td style={bodyCellStyle}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <span style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            background: s.is_active !== false ? '#16a34a' : '#94a3b8'
                          }} />
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: s.is_active !== false ? '#16a34a' : '#94a3b8',
                            textTransform: 'lowercase'
                          }}>
                            {s.is_active !== false ? 'active' : 'inactive'}
                          </span>
                        </div>
                      </td>

                      {/* ACTIONS */}
                      <td style={{ ...bodyCellStyle, textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                          <VoucherPrintBtn
                            title="Salesman Performance Statement & Voucher"
                            onClick={(e) => {
                              e.stopPropagation();
                              printPaymentVoucher(mapSalesmanToVoucher(s));
                            }}
                          />
                          <button
                            type="button"
                            title="Edit Salesman"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditSalesman && onEditSalesman(s);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: 'var(--text-muted, #8C8C8C)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            title="Delete Salesman"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSalesman && onDeleteSalesman(s.id, s.name);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: '#dc2626',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 5. PAGINATION (MATCHING CRED SYSTEM) ── */}
      {totalSalesmenPages > 1 && (
        <div style={{ marginTop: '16px' }}>
          <CredPagination
            page={salesmenPage}
            totalPages={totalSalesmenPages}
            rangeStart={salesmenRangeStart}
            rangeEnd={salesmenRangeEnd}
            total={totalSalesmenCount}
            onPageChange={setSalesmenPage}
            isMobile={isMobile}
          />
        </div>
      )}
    </div>
  );
};

export default CredSalesmenView;
