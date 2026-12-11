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
  ChevronRight,
  Calendar,
  X,
  ArrowLeft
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
  edits_deletions: { label: 'edits & deletions', icon: Trash2, bg: '#FEFCE8', color: '#A16207', darkBg: 'rgba(234, 179, 8, 0.2)', darkColor: '#FDE047' },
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
  'edits_deletions',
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
    if (!item?.route) return;
    navigate(item.route);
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

            return (
              <div
                key={item.id}
                onClick={() => handleRowClick(item)}
                role={item.route ? 'button' : undefined}
                tabIndex={item.route ? 0 : undefined}
                style={{
                  background: surfaceBg,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '16px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  cursor: item.route ? 'pointer' : 'default',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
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
                    {item.route && <ChevronRight size={15} color={mutedText} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Desktop Table */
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
                  {['DATE & TIME', 'CATEGORY', 'ACTION', 'TITLE / ENTITY', 'DETAILS', 'AMOUNT (SAR)', ''].map((col) => (
                    <th
                      key={col}
                      style={{
                        padding: '12px 16px',
                        fontSize: '11px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        color: mutedText,
                        whiteSpace: 'nowrap',
                        textAlign: col === 'AMOUNT (SAR)' ? 'right' : 'left',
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

                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleRowClick(item)}
                      style={{
                        borderBottom: `1px solid ${borderColor}`,
                        cursor: item.route ? 'pointer' : 'default',
                        transition: 'background 0.12s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (item.route) e.currentTarget.style.background = subtleBg;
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
                        {item.action}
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
                      <td style={{ padding: '13px 12px', textAlign: 'right', width: '32px' }}>
                        {item.route && <ChevronRight size={15} color={mutedText} />}
                      </td>
                    </tr>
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
