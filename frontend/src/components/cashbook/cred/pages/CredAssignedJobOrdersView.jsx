import React, { useState, useEffect, useMemo, useCallback, Children } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  RefreshCw,
  Briefcase,
  History,
  Search,
  X,
  Eye
} from 'lucide-react';
import api from '../../../../api';
import CredAnimatedTabs from '../CredAnimatedTabs';
import GooeyMenu from '../GooeyMenu';
import CredStatus from '../CredStatus';
import CredPagination from '../CredPagination';
import PlainFilterDropdown from '../../../common/PlainFilterDropdown';
import ExportTablePdfBtn from '../../common/ExportTablePdfBtn';
import JobOrderEditHistoryModal from '../../../jobs/JobOrderEditHistoryModal';
import { exportTableToPdf, formatCurrency } from '../../../../utils/cashbookPdfGenerator';
import { showConfirm, showError, showSuccess, showWarning } from '../../../../utils/swal';
import {
  isCancellationPending,
  canRespondToCancellation,
  getCancelConfirmConfig
} from '../../../../utils/jobCancellation';
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, formatJobRef } from '../usePagination';

const SORT_OPTIONS = [
  { value: 'created_at:desc', label: 'Newest first' },
  { value: 'created_at:asc', label: 'Oldest first' },
  { value: 'order_id:asc', label: 'Contract ID: A-Z' },
  { value: 'order_id:desc', label: 'Contract ID: Z-A' },
  { value: 'total_amount:desc', label: 'Total: High to Low' },
  { value: 'total_amount:asc', label: 'Total: Low to High' },
  { value: 'title:asc', label: 'Title: A to Z' },
  { value: 'title:desc', label: 'Title: Z to A' },
  { value: 'customer:asc', label: 'Client: A to Z' },
  { value: 'customer:desc', label: 'Client: Z to A' },
  { value: 'status:asc', label: 'Status: A to Z' }
];

const STATUS_TONE_MAP = {
  accepted: 'success',
  completed: 'success',
  'in progress': 'warning',
  pending: 'muted',
  cancelled: 'danger',
  rejected: 'danger'
};

const formatDate = (value) => {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value).slice(0, 10);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const safeAmount = (val) => {
  const num = parseFloat(val || 0);
  return num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

const KpiGridOrCarousel = ({ children, isMobile }) => {
  const items = Children.toArray(children).filter(Boolean);
  if (!isMobile) {
    return (
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '0.65rem',
        marginBottom: '1.25rem'
      }}>
        {items}
      </div>
    );
  }
  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div
        className="cb-mobile-carousel-scroll"
        style={{
          display: 'flex',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x pan-y',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          gap: '0.65rem',
          paddingBottom: '4px',
          paddingLeft: '0.1rem',
          paddingRight: '1.25rem',
          boxSizing: 'border-box'
        }}
      >
        {items.map((child, idx) => (
          <div
            key={idx}
            style={{
              flex: '0 0 78%',
              minWidth: '78%',
              maxWidth: '78%',
              scrollSnapAlign: 'start',
              scrollSnapStop: 'always',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {child}
          </div>
        ))}
      </div>
    </div>
  );
};

export default function CredAssignedJobOrdersView({
  isMobile = false,
  isDarkMode = false,
  currentUser = null,
  onBack = null,
  onNavigate = null
}) {
  const navigate = useNavigate();
  const resolvedUser = currentUser || (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); }
    catch { return {}; }
  })();

  const [jobs, setJobs] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [salespersons, setSalespersons] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [historyJob, setHistoryJob] = useState(null);

  // Filters matching CashbookJobOrders.jsx & Accounting JobOrders.jsx
  const [assignmentFilter, setAssignmentFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClient, setFilterClient] = useState('all');
  const [filterCreatedBy, setFilterCreatedBy] = useState('all');
  const [filterSalesperson, setFilterSalesperson] = useState('all');
  const [filterPayment, setFilterPayment] = useState('');
  const [sortValue, setSortValue] = useState('created_at:desc');

  // Theme colors matching CashbookJobOrders.jsx exactly
  const cardBg = isDarkMode ? '#121417' : '#ffffff';
  const borderColor = isDarkMode ? '#232528' : '#e2e8f0';
  const textPrimary = isDarkMode ? '#ffffff' : '#0f172a';
  const textMuted = isDarkMode ? '#8b9096' : '#64748b';
  const inputBg = isDarkMode ? '#17191d' : '#f8fafc';
  const inputBorder = isDarkMode ? '#282b32' : '#cbd5e1';

  const fetchLookups = useCallback(async () => {
    try {
      const [custRes, staffRes, spRes] = await Promise.all([
        api.get('customers/', { params: { nopage: 'true', lookup: 'true' } }).catch(() => ({ data: [] })),
        api.get('job-orders/staff-options/').catch(() => ({ data: [] })),
        api.get('salespersons/', { params: { nopage: 'true' } }).catch(() => ({ data: [] }))
      ]);
      const custData = custRes.data?.results || custRes.data || [];
      const spData = spRes.data?.results || spRes.data || [];
      setCustomers(Array.isArray(custData) ? custData : []);
      setStaffOptions(Array.isArray(staffRes.data) ? staffRes.data : []);
      setSalespersons(Array.isArray(spData) ? spData : []);
    } catch {
      // Non-blocking lookups
    }
  }, []);

  const fetchAssignedJobs = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const res = await api.get('job-orders/', {
        params: {
          view_scope: 'assigned_history',
          page_size: 200
        }
      });
      const data = res.data?.results || res.data || [];
      setJobs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load assigned job orders:', err);
      showError('Load Failed', 'Could not load assigned job orders history.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchLookups();
    fetchAssignedJobs(true);
  }, [fetchLookups, fetchAssignedJobs]);

  useEffect(() => {
    const onRefresh = () => fetchAssignedJobs(false);
    window.addEventListener('app:refresh', onRefresh);
    window.addEventListener('refresh-cash-ledger', onRefresh);
    return () => {
      window.removeEventListener('app:refresh', onRefresh);
      window.removeEventListener('refresh-cash-ledger', onRefresh);
    };
  }, [fetchAssignedJobs]);

  const clientOptions = useMemo(() => [
    { value: 'all', label: 'All clients' },
    ...customers.map((c) => ({ value: String(c.id), label: c.name }))
  ], [customers]);

  const createdByOptions = useMemo(() => {
    const list = [{ value: 'all', label: 'All created by' }];
    const seen = new Set();
    staffOptions.forEach((st) => {
      const val = String(st.id ?? st.username);
      const label = st.name || st.username;
      if (!seen.has(val) && label && !seen.has(label.toLowerCase())) {
        seen.add(val);
        seen.add(label.toLowerCase());
        list.push({ value: val, label });
      }
    });
    return list;
  }, [staffOptions]);

  const salespersonOptions = useMemo(() => [
    { value: 'all', label: 'All salespersons' },
    ...salespersons.map((sp) => ({ value: String(sp.id), label: sp.name }))
  ], [salespersons]);

  const paymentOptions = useMemo(() => [
    { value: '', label: 'All payments' },
    { value: 'paid', label: 'Fully Settled' },
    { value: 'unpaid', label: 'Has Balance' }
  ], []);

  const kpis = useMemo(() => {
    let pending = 0;
    let accepted = 0;
    let cancelled = 0;
    let rejected = 0;
    jobs.forEach((j) => {
      const as = String(j.assignment_status || '').toLowerCase();
      const js = String(j.status || '').toLowerCase();
      if (as === 'pending') pending += 1;
      else if (as === 'accepted') accepted += 1;
      else if (as === 'rejected') rejected += 1;
      if (as === 'cancelled' || js === 'cancelled') cancelled += 1;
    });
    return { total: jobs.length, pending, accepted, cancelled, rejected };
  }, [jobs]);

  const filterPills = useMemo(() => [
    { id: 'all', label: 'All', count: kpis.total },
    { id: 'pending', label: 'Pending Acceptance', count: kpis.pending },
    { id: 'accepted', label: 'Accepted', count: kpis.accepted },
    { id: 'cancelled', label: 'Cancelled', count: kpis.cancelled },
    { id: 'rejected', label: 'Rejected', count: kpis.rejected }
  ], [kpis]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = jobs.filter((j) => {
      const as = String(j.assignment_status || '').toLowerCase();
      const js = String(j.status || '').toLowerCase();
      if (assignmentFilter !== 'all') {
        if (assignmentFilter === 'cancelled') {
          if (as !== 'cancelled' && js !== 'cancelled') return false;
        } else if (as !== assignmentFilter) {
          return false;
        }
      }
      if (filterClient !== 'all' && String(j.customer || j.customer_id || '') !== filterClient) {
        return false;
      }
      if (filterCreatedBy !== 'all') {
        const matchedStaff = staffOptions.find((st) => String(st.id ?? st.username) === filterCreatedBy);
        const matchId = [j.created_by, j.assigned_by, j.original_creator]
          .filter(Boolean)
          .some((idVal) => String(idVal) === filterCreatedBy);
        const matchName = matchedStaff && [
          j.created_by_name,
          j.assigned_by_name,
          j.original_creator_name,
          j.created_by_staff
        ]
          .filter(Boolean)
          .some((n) => {
            const lower = String(n).toLowerCase();
            return lower === String(matchedStaff.username || '').toLowerCase() ||
              lower === String(matchedStaff.name || '').toLowerCase();
          });
        if (!matchId && !matchName) return false;
      }
      if (filterSalesperson !== 'all') {
        if (String(j.salesperson || j.salesperson_id || '') !== filterSalesperson) return false;
      }
      if (filterPayment) {
        const total = parseFloat(j.total_amount || 0);
        const paid = parseFloat(j.paid_amount || 0);
        const bal = parseFloat(j.balance);
        const due = !Number.isNaN(bal) ? bal : Math.max(0, total - paid);
        if (filterPayment === 'paid' && due > 0.01) return false;
        if (filterPayment === 'unpaid' && due <= 0.01) return false;
      }
      if (q) {
        const hay = [
          j.order_id,
          j.title,
          j.customer_name,
          j.assigned_by_name,
          j.assigned_to_name,
          j.created_by_name,
          j.created_by_staff,
          j.salesperson_name,
          j.project_name
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const [sf, sd] = sortValue.split(':');
    const dir = sd === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sf === 'created_at') {
        const da = new Date(a.assigned_at || a.created_at || 0).getTime();
        const db = new Date(b.assigned_at || b.created_at || 0).getTime();
        return (da - db) * dir;
      }
      if (sf === 'total_amount') {
        return ((parseFloat(a.total_amount || 0)) - (parseFloat(b.total_amount || 0))) * dir;
      }
      if (sf === 'customer') {
        return String(a.customer_name || '').localeCompare(String(b.customer_name || '')) * dir;
      }
      return String(a[sf] || '').localeCompare(String(b[sf] || '')) * dir;
    });
  }, [jobs, assignmentFilter, filterClient, filterCreatedBy, filterSalesperson, filterPayment, searchQuery, sortValue, staffOptions]);

  const resetKey = `${assignmentFilter}_${filterClient}_${filterCreatedBy}_${filterSalesperson}_${filterPayment}_${searchQuery}_${sortValue}`;
  const {
    pageItems,
    page,
    setPage,
    totalPages,
    rangeStart,
    rangeEnd,
    total
  } = usePagination(filteredAndSorted, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, resetKey);

  const handleAcceptJob = async (job) => {
    const orderRef = job.order_id || `#${job.id}`;
    const confirmed = await showConfirm({
      title: 'Accept Job Order?',
      text: `Accept Job Order ${orderRef} (${job.title}) and take primary ownership?`,
      confirmButtonText: 'Yes, Accept'
    });
    if (!confirmed) return;
    try {
      setActionBusyId(job.id);
      await api.post(`job-orders/${job.id}/accept/`);
      showSuccess(`Job Order ${orderRef} accepted!`);
      fetchAssignedJobs(false);
    } catch (err) {
      showError('Acceptance Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to accept job order.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelJob = async (job) => {
    if (isCancellationPending(job)) {
      showWarning(`Cancellation request is already awaiting approval from ${job.assigned_by_name || 'the assigner'}.`);
      return;
    }
    const cfg = getCancelConfirmConfig(job, resolvedUser);
    const confirmed = await showConfirm({
      title: cfg.title,
      text: cfg.text,
      confirmButtonText: cfg.confirmButtonText,
      isDangerous: true
    });
    if (!confirmed) return;
    try {
      setActionBusyId(job.id);
      const res = await api.post(`job-orders/${job.id}/cancel-job/`);
      showSuccess(res.data?.message || `Job Order ${job.order_id || `#${job.id}`} updated.`);
      fetchAssignedJobs(false);
    } catch (err) {
      showError('Cancellation Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to cancel job order.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleApproveCancellation = async (job) => {
    const orderRef = job.order_id || `#${job.id}`;
    const confirmed = await showConfirm({
      title: 'Accept Cancellation Request?',
      text: `Accept the cancellation request for Job Order ${orderRef}?`,
      confirmButtonText: 'Yes, Accept Cancellation',
      isDangerous: true
    });
    if (!confirmed) return;
    try {
      setActionBusyId(job.id);
      await api.post(`job-orders/${job.id}/approve-cancellation/`);
      showSuccess(`Cancellation accepted for ${orderRef}.`);
      fetchAssignedJobs(false);
    } catch (err) {
      showError('Approval Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to approve cancellation.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectCancellation = async (job) => {
    const orderRef = job.order_id || `#${job.id}`;
    const confirmed = await showConfirm({
      title: 'Reject Cancellation Request?',
      text: `Reject the cancellation request for Job Order ${orderRef} and keep it active?`,
      confirmButtonText: 'Yes, Reject Request'
    });
    if (!confirmed) return;
    try {
      setActionBusyId(job.id);
      await api.post(`job-orders/${job.id}/reject-cancellation/`);
      showSuccess(`Cancellation request rejected for ${orderRef}.`);
      fetchAssignedJobs(false);
    } catch (err) {
      showError('Rejection Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to reject cancellation.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRestoreJob = async (job) => {
    const orderRef = job.order_id || `#${job.id}`;
    const confirmed = await showConfirm({
      title: 'Restore Job Order?',
      text: `Restore Job Order ${orderRef} back to active status?`,
      confirmButtonText: 'Yes, Restore'
    });
    if (!confirmed) return;
    try {
      setActionBusyId(job.id);
      await api.post(`job-orders/${job.id}/restore-job/`);
      showSuccess(`Job Order ${orderRef} restored.`);
      fetchAssignedJobs(false);
    } catch (err) {
      showError('Restore Failed', err.response?.data?.error || err.response?.data?.detail || 'Failed to restore job order.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExportPDF = () => {
    const columns = [
      { header: 'JOB #', dataKey: 'order_id' },
      { header: 'TITLE', dataKey: 'title' },
      { header: 'CLIENT', dataKey: 'customer' },
      { header: 'ASSIGNED BY → TO', dataKey: 'flow' },
      { header: 'ASSIGNMENT', dataKey: 'assignment_status' },
      { header: 'STATUS', dataKey: 'status' },
      { header: 'DATE', dataKey: 'date' },
      { header: 'TOTAL', dataKey: 'total', align: 'right' }
    ];
    const rows = filteredAndSorted.map((j) => ({
      order_id: j.order_id || `JOB${j.id}`,
      title: j.title || '—',
      customer: j.customer_name || '—',
      flow: `${j.assigned_by_name || j.created_by_name || '—'} → ${j.assigned_to_name || '—'}`,
      assignment_status: (j.assignment_status || '—').toUpperCase(),
      status: (j.status || '—').toUpperCase(),
      date: formatDate(j.assigned_at || j.created_at),
      total: formatCurrency(parseFloat(j.total_amount || 0))
    }));
    exportTableToPdf({
      title: 'Assigned Job Orders History',
      subtitle: `Filter: ${assignmentFilter} | Records: ${rows.length}`,
      columns,
      rows,
      fileName: `assigned_job_orders_${new Date().toISOString().split('T')[0]}.pdf`
    });
  };

  const renderAssignmentBadge = (status) => {
    const s = String(status || 'pending').toLowerCase();
    const map = {
      accepted: { bg: isDarkMode ? 'rgba(16,185,129,0.16)' : '#dcfce7', color: '#15803d', label: 'Accepted' },
      pending: { bg: isDarkMode ? 'rgba(245,158,11,0.16)' : '#fef3c7', color: '#b45309', label: 'Pending Acceptance' },
      cancelled: { bg: isDarkMode ? 'rgba(239,68,68,0.16)' : '#fee2e2', color: '#dc2626', label: 'Cancelled' },
      rejected: { bg: isDarkMode ? 'rgba(239,68,68,0.16)' : '#fee2e2', color: '#dc2626', label: 'Rejected' }
    };
    const cfg = map[s] || map.pending;
    return (
      <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: 600,
        background: cfg.bg,
        color: cfg.color,
        whiteSpace: 'nowrap'
      }}>
        {cfg.label}
      </span>
    );
  };

  const kpiCardBase = {
    background: cardBg,
    border: `1px solid ${borderColor}`,
    borderRadius: '16px',
    padding: isMobile ? '0.75rem 0.95rem' : '1.15rem 1.25rem',
    minHeight: isMobile ? '84px' : 'auto',
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    cursor: 'pointer',
    transition: 'all 0.15s ease'
  };

  return (
    <div style={{
      padding: isMobile ? '0.75rem 0.75rem 5rem' : '1.25rem 0.75rem 3rem',
      maxWidth: '100%',
      width: '100%',
      margin: '0 auto',
      boxSizing: 'border-box'
    }}>
      {/* ========================================================= */}
      {/* COMMAND HEADER (matching tab=job_orders)                  */}
      {/* ========================================================= */}
      {isMobile ? (
        <div style={{ marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => (onBack ? onBack() : onNavigate && onNavigate('more'))}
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
              assigned jobs
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
              <button
                type="button"
                onClick={() => fetchAssignedJobs(false)}
                disabled={isRefreshing}
                aria-label="Refresh"
                style={{
                  background: isDarkMode ? '#FFFFFF' : '#0A0A0A',
                  color: isDarkMode ? '#0A0A0A' : '#FFFFFF',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.25rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <h2 style={{
              fontSize: '1.55rem',
              fontWeight: '600',
              color: textPrimary,
              margin: 0,
              letterSpacing: '-0.02em'
            }}>
              Assigned Job Orders
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('job_orders')}
                style={{
                  background: isDarkMode ? '#17191d' : '#f8fafc',
                  color: textPrimary,
                  border: `1px solid ${borderColor}`,
                  borderRadius: '12px',
                  padding: '0.6rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap'
                }}
              >
                <Briefcase size={15} />
                <span>All Job Orders</span>
              </button>
            )}
            <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
            <button
              type="button"
              onClick={() => fetchAssignedJobs(false)}
              disabled={isRefreshing}
              style={{
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '12px',
                padding: '0.65rem 1.2rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                whiteSpace: 'nowrap'
              }}
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* KPI CARDS ROW (matching tab=job_orders)                   */}
      {/* ========================================================= */}
      <KpiGridOrCarousel isMobile={isMobile}>
        {/* Card 1: Total Assigned */}
        <div
          onClick={() => setAssignmentFilter('all')}
          style={kpiCardBase}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Assigned
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: textPrimary
            }}>
              <Briefcase size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobile ? '1.2rem' : '1.45rem', fontWeight: '800', color: textPrimary, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {kpis.total}
          </div>
        </div>

        {/* Card 2: Pending Acceptance */}
        <div
          onClick={() => setAssignmentFilter(assignmentFilter === 'pending' ? 'all' : 'pending')}
          style={kpiCardBase}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Pending Acceptance
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(245, 158, 11, 0.15)' : '#fef3c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#fbbf24' : '#d97706'
            }}>
              <Clock size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobile ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#fbbf24' : '#d97706', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {kpis.pending}
          </div>
        </div>

        {/* Card 3: Accepted */}
        <div
          onClick={() => setAssignmentFilter(assignmentFilter === 'accepted' ? 'all' : 'accepted')}
          style={kpiCardBase}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Accepted
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(59, 130, 246, 0.15)' : '#dbeafe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#60a5fa' : '#2563eb'
            }}>
              <CheckCircle2 size={15} strokeWidth={2.3} />
            </div>
          </div>
          <div style={{ fontSize: isMobile ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#60a5fa' : '#2563eb', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {kpis.accepted}
          </div>
        </div>

        {/* Card 4: Cancelled */}
        <div
          onClick={() => setAssignmentFilter(assignmentFilter === 'cancelled' ? 'all' : 'cancelled')}
          style={kpiCardBase}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Cancelled
            </span>
            <div style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              background: isDarkMode ? 'rgba(220, 38, 38, 0.15)' : '#fee2e2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDarkMode ? '#f87171' : '#dc2626'
            }}>
              <XCircle size={15} strokeWidth={2.2} />
            </div>
          </div>
          <div style={{ fontSize: isMobile ? '1.2rem' : '1.45rem', fontWeight: '800', color: isDarkMode ? '#f87171' : '#dc2626', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {kpis.cancelled}
          </div>
        </div>
      </KpiGridOrCarousel>

      {/* ========================================================= */}
      {/* FILTER PILLS & SEARCH BAR ROW (matching tab=job_orders)   */}
      {/* ========================================================= */}
      <div style={{
        display: 'flex',
        flexDirection: isMobile ? 'column' : 'row',
        alignItems: isMobile ? 'stretch' : 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 40,
        overflow: 'visible'
      }}>
        {isMobile ? (
          <div style={{ position: 'relative', zIndex: 40, overflow: 'visible', width: '100%' }}>
            <GooeyMenu
              id="cred-assigned-jobs-filter-dropdown"
              value={assignmentFilter}
              onSelect={(opt) => setAssignmentFilter(opt.value || opt.id || opt)}
              options={filterPills.map((tab) => ({
                value: tab.id,
                label: `${tab.label} (${tab.count})`
              }))}
              width="100%"
              pillHeight={40}
              ariaLabel="Filter assigned job orders"
            />
          </div>
        ) : (
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            overflow: 'visible',
            flexShrink: 0
          }}>
            <CredAnimatedTabs
              tabs={filterPills}
              value={assignmentFilter}
              onChange={setAssignmentFilter}
              className="case-preserve"
              layoutId="officebook-assigned-jobs-tabs-pill"
            />
          </div>
        )}

        {/* Search Bar */}
        <div style={{
          position: 'relative',
          width: isMobile ? '100%' : '320px'
        }}>
          <Search size={15} style={{
            position: 'absolute',
            left: '0.85rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: textMuted
          }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search contract, client, staff..."
            style={{
              width: '100%',
              height: '38px',
              padding: '0 2rem 0 2.35rem',
              borderRadius: '10px',
              border: `1px solid ${inputBorder}`,
              background: inputBg,
              color: textPrimary,
              fontSize: '0.825rem',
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
                right: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: textMuted,
                cursor: 'pointer',
                padding: 0
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* ACCOUNTING FILTERS ROW (desktop only, matching tab=job_orders) */}
      {!isMobile && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          marginBottom: '1rem',
          position: 'relative',
          zIndex: 35
        }}>
          <PlainFilterDropdown
            value={filterPayment}
            onChange={setFilterPayment}
            options={paymentOptions}
            minWidth={115}
            ariaLabel="Filter payment"
          />
          <PlainFilterDropdown
            value={filterClient}
            onChange={setFilterClient}
            options={clientOptions}
            minWidth={110}
            ariaLabel="Filter client"
          />
          <PlainFilterDropdown
            value={filterCreatedBy}
            onChange={setFilterCreatedBy}
            options={createdByOptions}
            minWidth={125}
            ariaLabel="Filter created by"
          />
          <PlainFilterDropdown
            value={filterSalesperson}
            onChange={setFilterSalesperson}
            options={salespersonOptions}
            minWidth={125}
            ariaLabel="Filter salesperson"
          />
          <PlainFilterDropdown
            value={sortValue}
            onChange={setSortValue}
            options={SORT_OPTIONS}
            minWidth={120}
            align="right"
            ariaLabel="Sort assigned jobs"
          />
        </div>
      )}

      {/* ========================================================= */}
      {/* DATA TABLE / MOBILE CARDS (matching tab=job_orders)       */}
      {/* ========================================================= */}
      {isLoading && jobs.length === 0 ? (
        <div style={{
          background: cardBg,
          border: `1px solid ${borderColor}`,
          borderRadius: '16px',
          padding: '2.5rem',
          textAlign: 'center',
          color: textMuted
        }}>
          <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
          <div style={{ fontSize: '0.875rem', fontWeight: '600' }}>Loading assigned job orders...</div>
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div style={{
          background: isMobile ? 'transparent' : cardBg,
          border: '1px solid var(--border, #E4E4E4)',
          borderRadius: '16px',
          padding: isMobile ? '2.5rem 1rem' : '3rem 1.5rem',
          textAlign: 'center'
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            background: isDarkMode ? '#1a1c20' : '#f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem',
            color: textMuted
          }}>
            <Briefcase size={24} strokeWidth={1.8} />
          </div>
          <h4 style={{ fontSize: '1rem', fontWeight: '700', color: textPrimary, margin: '0 0 0.25rem' }}>
            No assigned job orders found
          </h4>
          <p style={{ fontSize: '0.825rem', color: textMuted, margin: 0, maxWidth: '360px', marginLeft: 'auto', marginRight: 'auto' }}>
            {searchQuery
              ? `No assigned job orders match "${searchQuery}". Try adjusting your search.`
              : `No assigned job orders in "${assignmentFilter}".`}
          </p>
        </div>
      ) : isMobile ? (
        /* Mobile Cards View: CRED two-tier row layout with inset dashed separator */
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: '20px' }}>
          {pageItems.map((job) => {
            const totalAmt = parseFloat(job.total_amount) || 0;
            const paidAmt = parseFloat(job.paid_amount) || 0;
            const balAmt = parseFloat(job.balance);
            const dueAmt = !Number.isNaN(balAmt) ? balAmt : Math.max(0, totalAmt - paidAmt);
            const hasDue = dueAmt > 0.01;
            const initialLetter = (job.title || 'J').charAt(0).toUpperCase();
            const refCode = formatJobRef(job.order_id || job.id);
            const assigner = job.assigned_by_name || job.original_creator_name || job.created_by_name || '—';
            const assignee = job.assigned_to_name || '—';
            const statusLower = String(job.status || 'pending').toLowerCase();
            const isBusy = actionBusyId === job.id;
            const isPendingAcceptance = String(job.assignment_status || '').toLowerCase() === 'pending';

            return (
              <div
                key={job.id}
                onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
                style={{
                  position: 'relative',
                  padding: '14px 4px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: isDarkMode ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                    color: textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '15px',
                    fontWeight: 700,
                    flexShrink: 0
                  }}>
                    {initialLetter}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {job.title}
                    </div>
                    <div style={{ fontSize: '12px', color: textMuted, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {refCode} · {job.customer_name || '—'} · {formatDate(job.assigned_at || job.created_at)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: textPrimary }}>
                      SAR {safeAmount(totalAmt)}
                    </div>
                    <div style={{ fontSize: '11px', color: hasDue ? '#dc2626' : '#16a34a', fontWeight: 600 }}>
                      {hasDue ? `Due ${safeAmount(dueAmt)}` : 'Settled'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: '52px', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {renderAssignmentBadge(job.assignment_status)}
                    <span style={{ fontSize: '11.5px', color: textMuted }}>
                      {assigner} → {assignee}
                    </span>
                  </div>
                  <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: '6px' }}>
                    {isPendingAcceptance && String(job.assigned_to || '') === String(resolvedUser?.id || '') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAcceptJob(job)}
                        style={{
                          height: '26px',
                          padding: '0 10px',
                          borderRadius: '999px',
                          border: 'none',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Accept
                      </button>
                    )}
                    {canRespondToCancellation(job, resolvedUser) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApproveCancellation(job)}
                        style={{
                          height: '26px',
                          padding: '0 9px',
                          borderRadius: '999px',
                          border: '1px solid rgba(220,38,38,0.35)',
                          background: '#fef2f2',
                          color: '#dc2626',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Accept Cancel
                      </button>
                    )}
                    {statusLower === 'cancelled' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRestoreJob(job)}
                        style={{
                          height: '26px',
                          padding: '0 9px',
                          borderRadius: '999px',
                          border: '1px solid rgba(16,185,129,0.35)',
                          background: '#f0fdf4',
                          color: '#15803d',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>

                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  left: '52px',
                  right: 0,
                  borderBottom: `1px dashed ${isDarkMode ? '#232528' : '#e2e8f0'}`
                }} />
              </div>
            );
          })}
        </div>
      ) : (
        /* Desktop Table matching CashbookJobOrders.jsx */
        <div style={{
          background: cardBg,
          border: `1px solid ${borderColor}`,
          borderRadius: '16px',
          overflow: 'hidden',
          marginBottom: '1rem'
        }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{
                  borderBottom: `1px solid ${borderColor}`,
                  background: isDarkMode ? 'rgba(255,255,255,0.02)' : '#f8fafc'
                }}>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Job #</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Title / Client</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Assigned By → To</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Created By</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Assignment</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Status</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Contract Val</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Paid</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Balance</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'right', fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: textMuted, whiteSpace: 'nowrap' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((job) => {
                  const refCode = formatJobRef(job.order_id || job.id);
                  const assigner = job.assigned_by_name || job.original_creator_name || job.created_by_name || '—';
                  const assignee = job.assigned_to_name || '—';
                  const totalAmt = parseFloat(job.total_amount || 0);
                  const paidAmt = parseFloat(job.paid_amount || 0);
                  const balAmt = parseFloat(job.balance);
                  const dueAmt = !Number.isNaN(balAmt) ? balAmt : Math.max(0, totalAmt - paidAmt);
                  const isBusy = actionBusyId === job.id;
                  const statusLower = String(job.status || 'pending').toLowerCase();
                  const isPendingAcceptance = String(job.assignment_status || '').toLowerCase() === 'pending';

                  return (
                    <tr
                      key={job.id}
                      onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
                      style={{ borderBottom: `1px solid ${borderColor}`, cursor: 'pointer' }}
                    >
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.825rem', color: textPrimary, fontVariantNumeric: 'tabular-nums' }}>
                            {refCode}
                          </span>
                          {(job.is_edited || Number(job.edit_count || 0) > 0) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setHistoryJob(job);
                              }}
                              title="View edit history"
                              style={{
                                border: 'none',
                                background: isDarkMode ? 'rgba(245,158,11,0.2)' : '#fef3c7',
                                color: '#b45309',
                                borderRadius: '6px',
                                padding: '2px 5px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                            >
                              <History size={11} />
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: textMuted, marginTop: '2px' }}>
                          {formatDate(job.assigned_at || job.created_at)}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', maxWidth: '220px' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.825rem', color: textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={job.title}>
                          {job.title}
                        </div>
                        <div style={{ fontSize: '0.725rem', color: textMuted, marginTop: '2px' }}>
                          {job.customer_name || '—'}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: '0.8rem', color: textPrimary }}>
                          <span style={{ fontWeight: 600 }}>{assigner}</span>
                          <span style={{ color: textMuted, margin: '0 5px' }}>→</span>
                          <span>{assignee}</span>
                        </div>
                        {job.accepted_at && (
                          <div style={{ fontSize: '0.7rem', color: textMuted, marginTop: '2px' }}>
                            Accepted {formatDate(job.accepted_at)}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: '0.8rem', color: textPrimary }}>{job.created_by_name || job.created_by_staff || '—'}</div>
                        {job.salesperson_name && (
                          <div style={{ fontSize: '0.7rem', color: textMuted, marginTop: '2px' }}>Sales: {job.salesperson_name}</div>
                        )}
                      </td>

                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                          {renderAssignmentBadge(job.assignment_status)}
                          {isCancellationPending(job) && (
                            <span style={{ fontSize: '10.5px', fontWeight: 600, padding: '1px 6px', borderRadius: '999px', background: '#fef3c7', color: '#b45309' }}>
                              Cancel Requested
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <CredStatus tone={STATUS_TONE_MAP[statusLower] || 'muted'} label={job.status || 'Pending'} />
                      </td>

                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap', fontWeight: 700, fontSize: '0.825rem', color: textPrimary, fontVariantNumeric: 'tabular-nums' }}>
                        SAR {safeAmount(totalAmt)}
                      </td>

                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap', fontWeight: 600, fontSize: '0.825rem', color: isDarkMode ? '#60a5fa' : '#2563eb', fontVariantNumeric: 'tabular-nums' }}>
                        SAR {safeAmount(paidAmt)}
                      </td>

                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap', fontWeight: 600, fontSize: '0.825rem', color: dueAmt > 0.01 ? (isDarkMode ? '#f87171' : '#dc2626') : textMuted, fontVariantNumeric: 'tabular-nums' }}>
                        SAR {safeAmount(dueAmt)}
                      </td>

                      <td
                        onClick={(e) => e.stopPropagation()}
                        style={{ padding: '0.85rem 1rem', textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                      >
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {isPendingAcceptance && String(job.assigned_to || '') === String(resolvedUser?.id || '') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAcceptJob(job)}
                              style={{ height: '28px', padding: '0 10px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                            >
                              Accept
                            </button>
                          )}
                          {canRespondToCancellation(job, resolvedUser) && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApproveCancellation(job)}
                                style={{ height: '28px', padding: '0 8px', borderRadius: '8px', border: '1px solid rgba(220,38,38,0.35)', background: '#fef2f2', color: '#dc2626', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                              >
                                Accept Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRejectCancellation(job)}
                                style={{ height: '28px', padding: '0 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, background: cardBg, color: textPrimary, fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/jobs/${job.id}?from=officebook`)}
                            title="Open Job Order Detail"
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '8px',
                              border: `1px solid ${borderColor}`,
                              background: cardBg,
                              color: textPrimary,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer'
                            }}
                          >
                            <Eye size={13} />
                          </button>
                          {statusLower !== 'cancelled' && !isCancellationPending(job) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCancelJob(job)}
                              title="Cancel Job Order"
                              style={{ height: '28px', padding: '0 8px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.3)', background: 'transparent', color: '#ef4444', fontSize: '11.5px', fontWeight: 500, cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                          )}
                          {statusLower === 'cancelled' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRestoreJob(job)}
                              title="Restore Job Order"
                              style={{ height: '28px', padding: '0 8px', borderRadius: '8px', border: '1px solid rgba(16,185,129,0.35)', background: 'transparent', color: '#10b981', fontSize: '11.5px', fontWeight: 500, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <RotateCcw size={11} />
                              <span>Restore</span>
                            </button>
                          )}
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

      {filteredAndSorted.length > 0 && (
        <div style={{ marginTop: '14px' }}>
          <CredPagination
            page={page}
            totalPages={totalPages}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            total={total}
            onPageChange={setPage}
          />
        </div>
      )}

      {historyJob && (
        <JobOrderEditHistoryModal
          job={historyJob}
          isOpen={true}
          onClose={() => setHistoryJob(null)}
          isDarkMode={isDarkMode}
        />
      )}
    </div>
  );
}
