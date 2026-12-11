import React, { useState, useEffect } from 'react';
import { History, ArrowRight, RefreshCw, ExternalLink } from 'lucide-react';
import api from '../../api';
import Modal from '../common/Modal';

/**
 * Displays reverse-chronological field-level edit history for an edited Job Order.
 */
const JobOrderEditHistoryModal = ({
  job = null,
  isOpen = false,
  onClose = () => {},
  isDarkMode = false,
  onOpenJobDetail = null,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!isOpen || !job?.id) {
      setData(null);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get(`job-orders/${job.id}/edit-history/`)
      .then((res) => {
        if (!cancelled) setData(res.data || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.response?.data?.detail || err?.response?.data?.error || 'Could not load edit history.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, job?.id]);

  if (!isOpen || !job) return null;

  const orderCode = data?.order_id || job.order_id || `JOB${String(job.id).padStart(4, '0')}`;
  const history = Array.isArray(data?.history) ? data.history : [];
  const totalEdits = data?.edit_count ?? history.length ?? (job.edit_count || 0);

  const borderCol = isDarkMode ? '#2b2e36' : '#e2e8f0';
  const cardBg = isDarkMode ? '#141519' : '#ffffff';
  const subtleBg = isDarkMode ? '#1b1d23' : '#f8fafc';
  const primaryText = isDarkMode ? '#f8fafc' : '#0f172a';
  const mutedText = isDarkMode ? '#94a3b8' : '#64748b';

  return (
    <Modal
      className="cred-modal-shell"
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="720px"
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#fef3c7',
              color: isDarkMode ? '#fbbf24' : '#b45309',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <History size={17} />
          </span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 700, color: primaryText }}>
                Edit History · {orderCode}
              </span>
              {!loading && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#fef3c7',
                    color: isDarkMode ? '#fbbf24' : '#b45309',
                    border: isDarkMode ? '1px solid rgba(251, 191, 36, 0.3)' : '1px solid #fde68a',
                  }}
                >
                  {totalEdits} {totalEdits === 1 ? 'edit' : 'edits'}
                </span>
              )}
            </div>
            <div style={{ fontSize: '12.5px', color: mutedText, marginTop: '2px' }}>
              {data?.title || job.title || 'Job Order'}
            </div>
          </div>
        </div>
      }
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', width: '100%', flexWrap: 'wrap' }}>
          {onOpenJobDetail ? (
            <button
              type="button"
              onClick={() => {
                const target = job;
                onClose();
                onOpenJobDetail(target);
              }}
              style={{
                height: '38px',
                padding: '0 14px',
                borderRadius: '10px',
                border: `1px solid ${borderCol}`,
                background: subtleBg,
                color: primaryText,
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <ExternalLink size={13} />
              <span>Open Job Details</span>
            </button>
          ) : <div />}

          <button
            type="button"
            onClick={onClose}
            style={{
              height: '38px',
              padding: '0 18px',
              borderRadius: '10px',
              border: 'none',
              background: isDarkMode ? '#ffffff' : '#0f172a',
              color: isDarkMode ? '#0f172a' : '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      }
    >
      {loading ? (
        <div style={{ padding: '42px 20px', textAlign: 'center', color: mutedText, fontSize: '13.5px' }}>
          <RefreshCw size={20} className="animate-spin" style={{ display: 'block', margin: '0 auto 10px' }} />
          Loading edit history...
        </div>
      ) : error ? (
        <div
          style={{
            padding: '20px',
            borderRadius: '12px',
            background: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            fontSize: '13px',
            fontWeight: 600,
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      ) : history.length === 0 ? (
        <div style={{ padding: '36px 20px', textAlign: 'center', color: mutedText, fontSize: '13.5px' }}>
          No edits recorded for this job order yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {history.map((rev, idx) => (
            <div
              key={rev.id || idx}
              style={{
                borderRadius: '14px',
                border: `1.5px solid ${borderCol}`,
                background: cardBg,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '10px 14px',
                  background: subtleBg,
                  borderBottom: `1px solid ${borderCol}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: isDarkMode ? '#272a33' : '#e2e8f0',
                      color: primaryText,
                    }}
                  >
                    Edit #{history.length - idx}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: primaryText }}>
                    {rev.edited_by || 'User'}
                  </span>
                </div>
                <span style={{ fontSize: '12px', color: mutedText, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                  {rev.edited_at_display}
                </span>
              </div>

              {Array.isArray(rev.changes) && rev.changes.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${borderCol}`, color: mutedText, fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <th style={{ padding: '8px 14px', width: '26%' }}>Field</th>
                        <th style={{ padding: '8px 14px', width: '35%' }}>Before</th>
                        <th style={{ padding: '8px 6px', width: '4%', textAlign: 'center' }} />
                        <th style={{ padding: '8px 14px', width: '35%' }}>After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rev.changes.map((chg, cIdx) => (
                        <tr
                          key={`${chg.field}-${cIdx}`}
                          style={{
                            borderBottom: cIdx === rev.changes.length - 1 ? 'none' : `1px solid ${borderCol}`,
                          }}
                        >
                          <td style={{ padding: '9px 14px', fontWeight: 700, color: primaryText }}>
                            {chg.label}
                          </td>
                          <td style={{ padding: '9px 14px', color: isDarkMode ? '#fca5a5' : '#b91c1c', wordBreak: 'break-word' }}>
                            {chg.old}
                          </td>
                          <td style={{ padding: '9px 6px', textAlign: 'center', color: mutedText }}>
                            <ArrowRight size={13} />
                          </td>
                          <td style={{ padding: '9px 14px', fontWeight: 700, color: isDarkMode ? '#6ee7b7' : '#047857', wordBreak: 'break-word' }}>
                            {chg.new}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ padding: '12px 14px', fontSize: '12.5px', color: mutedText }}>
                  {rev.note || 'Updated job order details'}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
};

export default JobOrderEditHistoryModal;
