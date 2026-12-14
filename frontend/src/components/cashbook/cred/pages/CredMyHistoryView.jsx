import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  History,
  RefreshCw,
  Users,
  Building2,
  HardHat,
  ArrowLeftRight,
  CreditCard,
  Receipt,
  Briefcase,
  Trash2,
  Pencil,
  ChevronRight,
  ChevronDown,
  Calendar,
  X,
  ArrowLeft,
  ExternalLink
} from 'lucide-react';
import api from '../../../../api';
import CredPageHeader from '../CredPageHeader';
import CredAnimatedTabs from '../CredAnimatedTabs';
import CredSearchInput from '../CredSearchInput';
import CredPagination from '../CredPagination';

const CATEGORY_META = {
  all: { label: 'all', icon: History, bg: 'rgba(10, 10, 10, 0.08)', color: '#0A0A0A', darkBg: 'rgba(255,255,255,0.12)', darkColor: '#FFFFFF' },
  customers: { label: 'customers', icon: Users, bg: '#EEF2FF', color: '#3730A3', darkBg: 'rgba(99, 102, 241, 0.2)', darkColor: '#A5B4FC' },
  vendors: { label: 'vendors', icon: Building2, bg: '#FFF7ED', color: '#9A3412', darkBg: 'rgba(249, 115, 22, 0.2)', darkColor: '#FDBA74' },
  labour: { label: 'labour', icon: HardHat, bg: '#F0FDF4', color: '#166534', darkBg: 'rgba(34, 197, 94, 0.2)', darkColor: '#86EFAC' },
  transactions: { label: 'transactions', icon: ArrowLeftRight, bg: '#EFF6FF', color: '#1D4ED8', darkBg: 'rgba(59, 130, 246, 0.2)', darkColor: '#93C5FD' },
  payments: { label: 'payments', icon: CreditCard, bg: '#ECFEFF', color: '#0E7490', darkBg: 'rgba(6, 182, 212, 0.2)', darkColor: '#67E8F9' },
  expenses: { label: 'expenses', icon: Receipt, bg: '#FEF2F2', color: '#B91C1C', darkBg: 'rgba(239, 68, 68, 0.2)', darkColor: '#FCA5A5' },
  jobs: { label: 'jobs', icon: Briefcase, bg: '#F5F3FF', color: '#6D28D9', darkBg: 'rgba(139, 92, 246, 0.2)', darkColor: '#C4B5FD' },
  edits: { label: 'edits', icon: Pencil, bg: '#FEFCE8', color: '#A16207', darkBg: 'rgba(234, 179, 8, 0.2)', darkColor: '#FDE047' },
  deletions: { label: 'deletions', icon: Trash2, bg: '#FEF2F2', color: '#DC2626', darkBg: 'rgba(239, 68, 68, 0.2)', darkColor: '#FCA5A5' },
};

const TAB_KEYS = [
  'all',
  'customers',
  'vendors',
  'labour',
  'transactions',
  'payments',
  'expenses',
  'jobs',
  'edits',
  'deletions',
];

const formatSar = (val) => {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return '—';
  return `SAR ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const getFlowColor = (flow, isDarkMode) => {
  if (flow === 'in') return isDarkMode ? '#34D399' : '#059669';
  if (flow === 'out') return isDarkMode ? '#F87171' : '#DC2626';
  if (flow === 'transfer') return isDarkMode ? '#60A5FA' : '#2563EB';
  return isDarkMode ? '#E5E7EB' : '#111111';
};

const CredMyHistoryView = ({
  isDarkMode = false,
  isMobile = false,
  currentUser = null,
  onBack = null,
  embedded = false,
  externalSearch = undefined,
  externalDuration = undefined,
  refreshTick = 0,
  onCountChange = null,
}) => {
  const navigate = useNavigate();
  const tableTopRef = useRef(null);

  const [category, setCategory] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const pageSize = isMobile ? 15 : 25;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [total, setTotal] = useState(0);
  const [expandedRowIds, setExpandedRowIds] = useState(() => new Set());

  const toggleExpandRow = (rowId) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!embedded) return;
    setPage(1);
  }, [embedded, externalSearch, externalDuration]);

  const effectiveSearch = embedded && externalSearch !== undefined ? String(externalSearch).trim() : debouncedSearch;

  const getEffectiveDates = () => {
    if (embedded && externalDuration) {
      if (externalDuration === 'all') return { start: '', end: '' };
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      if (externalDuration === 'today') return { start: todayStr, end: todayStr };
      if (externalDuration === 'this_month') {
        return { start: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, end: todayStr };
      }
    }
    return { start: startDate, end: endDate };
  };

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { start, end } = getEffectiveDates();
      const params = {
        category,
        page,
        page_size: pageSize,
      };
      if (effectiveSearch) params.search = effectiveSearch;
      if (start) params.start_date = start;
      if (end) params.end_date = end;

      const res = await api.get('my-history/', { params });
      const data = res?.data || {};
      const nextTotal = Number(data.total || 0);
      setItems(Array.isArray(data.results) ? data.results : []);
      setCounts(data.counts || {});
      setTotal(nextTotal);
      if (onCountChange) onCountChange(nextTotal);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load activity history.');
      setItems([]);
      if (onCountChange) onCountChange(0);
    } finally {
      setLoading(false);
    }
  }, [category, effectiveSearch, startDate, endDate, embedded, externalDuration, page, pageSize]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory, refreshTick]);

  const handleCategoryChange = (nextCat) => {
    setCategory(nextCat);
    setPage(1);
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStartDate('');
    setEndDate('');
    setCategory('all');
    setPage(1);
  };

  const handleRowClick = (item) => {
    const canExpand = Boolean(
      (Array.isArray(item?.sub_records) && item.sub_records.length > 0) ||
      (Array.isArray(item?.changes) && item.changes.length > 0) ||
      item?.category === 'edits' ||
      item?.category === 'deletions'
    );
    if (canExpand) {
      toggleExpandRow(item.id);
      return;
    }
    if (item?.route) {
      navigate(item.route);
    }
  };

  const renderEditedBadge = () => (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        padding: '2px 7px',
        borderRadius: '999px',
        background: isDarkMode ? 'rgba(234, 179, 8, 0.2)' : '#FEF3C7',
        color: isDarkMode ? '#FDE047' : '#B45309',
        fontSize: '10px',
        fontWeight: 700,
        letterSpacing: '0.02em',
        textTransform: 'lowercase',
        flexShrink: 0,
      }}
    >
      <Pencil size={9} />
      <span>edited</span>
    </span>
  );

  const renderExpandedAudit = (item) => {
    const subs = Array.isArray(item.sub_records) ? item.sub_records : [];
    const changes = Array.isArray(item.changes) ? item.changes : [];
    return (
      <div
        style={{
          padding: '12px 16px',
          background: isDarkMode ? '#18181B' : '#F8FAFC',
          borderTop: `1px solid ${borderColor}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Summary Metadata Strip */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '11.5px', color: mutedText }}>
            {item.ref_no && (
              <span style={{ padding: '2px 8px', borderRadius: '6px', background: surfaceBg, border: `1px solid ${borderColor}`, fontFamily: 'monospace', color: primaryText }}>
                Ref: {item.ref_no}
              </span>
            )}
            {item.account_label && (
              <span style={{ padding: '2px 8px', borderRadius: '6px', background: surfaceBg, border: `1px solid ${borderColor}`, color: primaryText }}>
                Account: {item.account_label}
              </span>
            )}
            {item.expense_category && (
              <span style={{ padding: '2px 8px', borderRadius: '6px', background: surfaceBg, border: `1px solid ${borderColor}`, color: primaryText }}>
                Category: {item.expense_category}
              </span>
            )}
            {item.done_by && (
              <span style={{ padding: '2px 8px', borderRadius: '6px', background: surfaceBg, border: `1px solid ${borderColor}`, color: primaryText }}>
                Done by: {item.done_by}
              </span>
            )}
          </div>
          {item.route && (
            <button
              type="button"
              onClick={() => navigate(item.route)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '999px',
                border: `1px solid ${borderColor}`,
                background: surfaceBg,
                color: primaryText,
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span>Open module</span>
              <ExternalLink size={11} />
            </button>
          )}
        </div>

        {/* Field Diffs for Edits */}
        {changes.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: mutedText, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Field Changes
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: '6px' }}>
              {changes.map((ch, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '10px',
                    background: surfaceBg,
                    border: `1px solid ${borderColor}`,
                    fontSize: '12px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: primaryText, marginBottom: '2px' }}>{ch.field}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ color: isDarkMode ? '#F87171' : '#DC2626', textDecoration: 'line-through' }}>{ch.old}</span>
                    <span style={{ color: mutedText }}>→</span>
                    <span style={{ color: isDarkMode ? '#34D399' : '#059669', fontWeight: 600 }}>{ch.new}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Deletion Read-Only Summary */}
        {item.category === 'deletions' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '12px', color: primaryText }}>
            <span><strong>Record:</strong> {item.record_label || item.title}</span>
            <span><strong>Vendor / Party:</strong> {item.party_name || '—'}</span>
            <span><strong>Reason:</strong> {item.reason || '—'}</span>
            {item.is_restored && (
              <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#DCFCE7', color: '#166534', fontSize: '11px', fontWeight: 700 }}>
                restored later (trail preserved)
              </span>
            )}
          </div>
        )}

        {/* Linked Sub-Records Audit Trail */}
        {subs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: mutedText, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Linked Sub-Records ({subs.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {subs.map((sub, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '7px 10px',
                    borderRadius: '10px',
                    background: surfaceBg,
                    border: `1px solid ${borderColor}`,
                    fontSize: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                    <span style={{ fontWeight: 700, color: primaryText, whiteSpace: 'nowrap' }}>{sub.kind}</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '11px', color: mutedText, whiteSpace: 'nowrap' }}>{sub.ref}</span>
                    <span style={{ color: mutedText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub.summary}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    {sub.amount !== null && sub.amount !== undefined && (
                      <span style={{ fontWeight: 700, color: getFlowColor(sub.flow, isDarkMode), fontVariantNumeric: 'tabular-nums' }}>
                        {formatSar(sub.amount)}
                      </span>
                    )}
                    {sub.route && (
                      <button
                        type="button"
                        onClick={() => navigate(sub.route)}
                        style={{ background: 'none', border: 'none', color: '#2563EB', cursor: 'pointer', fontSize: '11.5px', fontWeight: 600, padding: 0 }}
                      >
                        View
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, page * pageSize);

  const tabs = TAB_KEYS.map((key) => ({
    id: key,
    label: CATEGORY_META[key].label,
    count: counts[key] !== undefined ? counts[key] : undefined,
  }));

  const displayName =
    currentUser?.full_name ||
    [currentUser?.first_name, currentUser?.last_name].filter(Boolean).join(' ') ||
    currentUser?.username ||
    'your account';

  const borderColor = isDarkMode ? '#242424' : '#EBEBEB';
  const surfaceBg = isDarkMode ? '#141414' : '#FFFFFF';
  const subtleBg = isDarkMode ? '#1C1C1C' : '#F8F9FA';
  const mutedText = isDarkMode ? '#9CA3AF' : '#6B7280';
  const primaryText = isDarkMode ? '#F9FAFB' : '#0A0A0A';

  return (
    <div style={{ padding: embedded ? '0 0 24px' : (isMobile ? '0 0 88px' : '0 0 56px') }}>
      {!embedded && (
        <CredPageHeader
          title="my history"
          caption={`activity log for ${displayName}`}
          dateHeadline="personal activity feed"
          isDarkMode={isDarkMode}
          isMobile={isMobile}
          actions={
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  style={{
                    height: '40px',
                    padding: '0 14px',
                    borderRadius: '999px',
                    border: `1px solid ${isDarkMode ? '#3A3A3A' : '#E4E4E4'}`,
                    background: surfaceBg,
                    color: primaryText,
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={14} strokeWidth={2} />
                  <span>ledger</span>
                </button>
              )}
              <button
                type="button"
                onClick={fetchHistory}
                disabled={loading}
                style={{
                  height: '40px',
                  padding: '0 16px',
                  borderRadius: '999px',
                  border: `1px solid ${isDarkMode ? '#3A3A3A' : '#E4E4E4'}`,
                  background: surfaceBg,
                  color: primaryText,
                  fontSize: '13px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: loading ? 'wait' : 'pointer',
                  opacity: loading ? 0.7 : 1,
                }}
              >
                <RefreshCw
                  size={14}
                  strokeWidth={2}
                  style={loading ? { animation: 'spin 0.9s linear infinite' } : undefined}
                />
                <span>refresh</span>
              </button>
            </div>
          }
        />
      )}

      {/* Category Tabs */}
      <div
        ref={embedded ? tableTopRef : undefined}
        style={{
          marginBottom: '14px',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: '4px',
        }}
      >
        <CredAnimatedTabs
          tabs={tabs}
          value={category}
          onChange={handleCategoryChange}
          ariaLabel="Activity category filter"
          layoutId={embedded ? 'cred-inline-my-history-tabs' : 'cred-my-history-tabs'}
        />
      </div>

      {/* Filters Toolbar (shown in standalone page mode; embedded mode uses shared CredHomeView toolbar) */}
      {!embedded && (
        <div
          ref={tableTopRef}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '16px',
          }}
        >
        <CredSearchInput
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onClear={() => setSearchInput('')}
          placeholder="Search customer, vendor, particulars, job..."
          style={{
            flex: isMobile ? '1 1 100%' : '1 1 280px',
            maxWidth: isMobile ? '100%' : '380px',
          }}
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            width: isMobile ? '100%' : 'auto',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '40px',
              padding: '0 12px',
              borderRadius: '12px',
              border: `1px solid ${borderColor}`,
              background: surfaceBg,
              color: mutedText,
              fontSize: '12px',
              flex: isMobile ? '1 1 130px' : '0 0 auto',
            }}
          >
            <Calendar size={14} strokeWidth={1.8} />
            <input
              type="date"
              aria-label="Start date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: primaryText,
                fontSize: '12.5px',
                fontWeight: 500,
                width: '100%',
                colorScheme: isDarkMode ? 'dark' : 'light',
              }}
            />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '40px',
              padding: '0 12px',
              borderRadius: '12px',
              border: `1px solid ${borderColor}`,
              background: surfaceBg,
              color: mutedText,
              fontSize: '12px',
              flex: isMobile ? '1 1 130px' : '0 0 auto',
            }}
          >
            <Calendar size={14} strokeWidth={1.8} />
            <input
              type="date"
              aria-label="End date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: primaryText,
                fontSize: '12.5px',
                fontWeight: 500,
                width: '100%',
                colorScheme: isDarkMode ? 'dark' : 'light',
              }}
            />
          </div>

          {(searchInput || startDate || endDate || category !== 'all') && (
            <button
              type="button"
              onClick={handleClearFilters}
              style={{
                height: '40px',
                padding: '0 12px',
                borderRadius: '12px',
                border: `1px solid ${borderColor}`,
                background: subtleBg,
                color: primaryText,
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              <X size={13} />
              <span>clear</span>
            </button>
          )}
        </div>
      </div>
      )}

      {/* Content */}
      {error ? (
        <div
          style={{
            padding: '28px',
            borderRadius: '16px',
            border: `1px solid ${borderColor}`,
            background: surfaceBg,
            textAlign: 'center',
            color: isDarkMode ? '#F87171' : '#DC2626',
            fontSize: '14px',
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      ) : loading && items.length === 0 ? (
        <div
          style={{
            padding: '48px 20px',
            borderRadius: '16px',
            border: `1px solid ${borderColor}`,
            background: surfaceBg,
            textAlign: 'center',
            color: mutedText,
            fontSize: '14px',
          }}
        >
          Loading your activity history...
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: '56px 24px',
            borderRadius: '18px',
            border: `1px solid ${borderColor}`,
            background: surfaceBg,
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: subtleBg,
              color: mutedText,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '12px',
            }}
          >
            <History size={22} />
          </div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: primaryText, marginBottom: '4px' }}>
            no matching activities found
          </div>
          <div style={{ fontSize: '13px', color: mutedText }}>
            Activities recorded under your account will appear here.
          </div>
        </div>
      ) : isMobile ? (
        /* Mobile Card List */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {items.map((item) => {
            const meta = CATEGORY_META[item.category] || CATEGORY_META.all;
            const IconComp = meta.icon;
            const pillBg = isDarkMode ? meta.darkBg : meta.bg;
            const pillColor = isDarkMode ? meta.darkColor : meta.color;
            const hasAmount = item.amount !== null && item.amount !== undefined;
            const isExpanded = expandedRowIds.has(item.id);
            const hasExpandable = Boolean(
              (Array.isArray(item.sub_records) && item.sub_records.length > 0) ||
              (Array.isArray(item.changes) && item.changes.length > 0) ||
              item.category === 'edits' ||
              item.category === 'deletions'
            );

            return (
              <div
                key={item.id}
                onClick={() => handleRowClick(item)}
                role={hasExpandable || item.route ? 'button' : undefined}
                tabIndex={hasExpandable || item.route ? 0 : undefined}
                style={{
                  background: surfaceBg,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '16px',
                  overflow: 'hidden',
                  cursor: hasExpandable || item.route ? 'pointer' : 'default',
                }}
              >
                <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          background: pillBg,
                          color: pillColor,
                          fontSize: '11px',
                          fontWeight: 700,
                          textTransform: 'capitalize',
                        }}
                      >
                        <IconComp size={12} />
                        <span>{item.action || meta.label}</span>
                      </span>
                      {item.is_edited && renderEditedBadge()}
                    </div>
                    <span style={{ fontSize: '11px', color: mutedText, fontWeight: 500 }}>
                      {item.date_display || item.timestamp}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 700,
                          color: primaryText,
                          lineHeight: 1.35,
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.title}
                      </div>
                      {item.details && (
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: mutedText,
                            marginTop: '3px',
                            lineHeight: 1.4,
                            wordBreak: 'break-word',
                          }}
                        >
                          {item.details}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {hasAmount && (
                        <span
                          style={{
                            fontSize: '13.5px',
                            fontWeight: 700,
                            color: getFlowColor(item.flow, isDarkMode),
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatSar(item.amount)}
                        </span>
                      )}
                      {hasExpandable ? (
                        isExpanded ? <ChevronDown size={15} color={mutedText} /> : <ChevronRight size={15} color={mutedText} />
                      ) : (
                        item.route && <ChevronRight size={15} color={mutedText} />
                      )}
                    </div>
                  </div>
                </div>
                {isExpanded && renderExpandedAudit(item)}
              </div>
            );
          })}
        </div>
      ) : (
        /* Desktop Table (adapts columns cleanly for Edits and Deletions tabs) */
        <div
          style={{
            background: surfaceBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '18px',
            overflow: 'hidden',
          }}
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr
                  style={{
                    background: subtleBg,
                    borderBottom: `1px solid ${borderColor}`,
                  }}
                >
                  {(category === 'edits'
                    ? ['DATE & TIME', 'EDITED BY', 'RECORD', 'CHANGES (OLD → NEW)', 'AMOUNT (SAR)', '']
                    : category === 'deletions'
                    ? ['DATE & TIME', 'DELETED BY', 'RECORD', 'VENDOR / PARTY', 'REASON', 'ORIGINAL AMOUNT', '']
                    : ['DATE & TIME', 'CATEGORY', 'ACTION', 'TITLE / ENTITY', 'DETAILS', 'AMOUNT (SAR)', '']
                  ).map((col) => (
                    <th
                      key={col}
                      style={{
                        padding: '12px 16px',
                        fontSize: '11px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        color: mutedText,
                        whiteSpace: 'nowrap',
                        textAlign: (col === 'AMOUNT (SAR)' || col === 'ORIGINAL AMOUNT') ? 'right' : 'left',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const meta = CATEGORY_META[item.category] || CATEGORY_META.all;
                  const IconComp = meta.icon;
                  const pillBg = isDarkMode ? meta.darkBg : meta.bg;
                  const pillColor = isDarkMode ? meta.darkColor : meta.color;
                  const isExpanded = expandedRowIds.has(item.id);
                  const hasExpandable = Boolean(
                    (Array.isArray(item.sub_records) && item.sub_records.length > 0) ||
                    (Array.isArray(item.changes) && item.changes.length > 0) ||
                    item.category === 'edits' ||
                    item.category === 'deletions'
                  );
                  const colCount = category === 'edits' ? 6 : 7;

                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={() => handleRowClick(item)}
                        style={{
                          borderBottom: isExpanded ? 'none' : `1px solid ${borderColor}`,
                          cursor: hasExpandable || item.route ? 'pointer' : 'default',
                          transition: 'background 0.12s ease',
                        }}
                        onMouseEnter={(e) => {
                          if (hasExpandable || item.route) e.currentTarget.style.background = subtleBg;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <td
                          style={{
                            padding: '13px 16px',
                            fontSize: '12.5px',
                            color: mutedText,
                            whiteSpace: 'nowrap',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {item.date_display || item.timestamp}
                        </td>

                        {category === 'edits' ? (
                          <>
                            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600, color: primaryText, whiteSpace: 'nowrap' }}>
                              {item.edited_by || item.done_by || '—'}
                            </td>
                            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 700, color: primaryText, maxWidth: '240px' }}>
                              {item.record_label || item.title}
                            </td>
                            <td style={{ padding: '13px 16px', fontSize: '12.5px', color: mutedText, maxWidth: '380px' }}>
                              {Array.isArray(item.changes) && item.changes.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                  {item.changes.slice(0, 2).map((ch, idx) => (
                                    <div key={idx}>
                                      <strong style={{ color: primaryText }}>{ch.field}:</strong>{' '}
                                      <span style={{ color: isDarkMode ? '#F87171' : '#DC2626' }}>{ch.old}</span>{' '}
                                      <span>→</span>{' '}
                                      <span style={{ color: isDarkMode ? '#34D399' : '#059669', fontWeight: 600 }}>{ch.new}</span>
                                    </div>
                                  ))}
                                  {item.changes.length > 2 && (
                                    <span style={{ fontSize: '11px', color: mutedText }}>+{item.changes.length - 2} more field(s)</span>
                                  )}
                                </div>
                              ) : (
                                item.details || '—'
                              )}
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '13.5px',
                                fontWeight: 700,
                                color: primaryText,
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {formatSar(item.amount)}
                            </td>
                          </>
                        ) : category === 'deletions' ? (
                          <>
                            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600, color: primaryText, whiteSpace: 'nowrap' }}>
                              {item.deleted_by || item.done_by || '—'}
                            </td>
                            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 700, color: primaryText, maxWidth: '240px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span>{item.record_label || item.title}</span>
                                {item.is_restored && (
                                  <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#DCFCE7', color: '#166534', fontSize: '10px', fontWeight: 700 }}>
                                    restored
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '13px 16px', fontSize: '13px', fontWeight: 600, color: primaryText, maxWidth: '200px' }}>
                              {item.party_name || '—'}
                            </td>
                            <td style={{ padding: '13px 16px', fontSize: '12.5px', color: mutedText, maxWidth: '280px' }}>
                              {item.reason || '—'}
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '13.5px',
                                fontWeight: 700,
                                color: getFlowColor(item.flow, isDarkMode),
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {formatSar(item.amount)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td style={{ padding: '13px 16px', whiteSpace: 'nowrap' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  background: pillBg,
                                  color: pillColor,
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  textTransform: 'capitalize',
                                }}
                              >
                                <IconComp size={12} />
                                <span>{meta.label}</span>
                              </span>
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '13px',
                                fontWeight: 600,
                                color: primaryText,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span>{item.action}</span>
                                {item.is_edited && renderEditedBadge()}
                              </div>
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '13.5px',
                                fontWeight: 700,
                                color: primaryText,
                                maxWidth: '280px',
                              }}
                            >
                              {item.title}
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '12.5px',
                                color: mutedText,
                                maxWidth: '340px',
                              }}
                            >
                              {item.details || '—'}
                            </td>
                            <td
                              style={{
                                padding: '13px 16px',
                                fontSize: '13.5px',
                                fontWeight: 700,
                                color: getFlowColor(item.flow, isDarkMode),
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {formatSar(item.amount)}
                            </td>
                          </>
                        )}

                        <td style={{ padding: '13px 12px', textAlign: 'right', width: '32px' }}>
                          {hasExpandable ? (
                            isExpanded ? <ChevronDown size={15} color={mutedText} /> : <ChevronRight size={15} color={mutedText} />
                          ) : (
                            item.route && <ChevronRight size={15} color={mutedText} />
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ borderBottom: `1px solid ${borderColor}` }}>
                          <td colSpan={colCount} style={{ padding: 0 }}>
                            {renderExpandedAudit(item)}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CredPagination
        page={page}
        totalPages={totalPages}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        total={total}
        onPageChange={setPage}
        scrollTargetRef={tableTopRef}
        isMobile={isMobile}
      />
    </div>
  );
};

export default CredMyHistoryView;
