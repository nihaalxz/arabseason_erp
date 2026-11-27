import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Printer, Loader2, AlertCircle, RotateCw } from 'lucide-react';
import {
  fetchPaymentVoucherPdf,
  printPaymentVoucher,
  openPaymentVoucherPrint
} from '../../../utils/cashbookPdfGenerator';

/**
 * In-app Exact PDF Preview Modal for Cashbook Ledger & Dashboard vouchers/statements.
 * Fetches the exact server-generated ReportLab PDF from POST /api/cashbook/voucher-pdf/
 * and renders it inline beneath the CRED floating pill toolbar.
 */
export default function VoucherPreviewModal({
  isOpen,
  onClose,
  voucherData,
  isDarkMode = false
}) {
  const [pdfUrl, setPdfUrl] = useState(null);
  const [pdfFilename, setPdfFilename] = useState('voucher.pdf');
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const activeUrlRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    let cancelled = false;

    const cleanupUrl = () => {
      if (activeUrlRef.current) {
        try {
          window.URL.revokeObjectURL(activeUrlRef.current);
        } catch (_) {}
        activeUrlRef.current = null;
      }
    };

    if (!isOpen || !voucherData) {
      cleanupUrl();
      setPdfUrl(null);
      setPdfError('');
      setLoadingPdf(false);
      return;
    }

    const loadPdf = async () => {
      cleanupUrl();
      setPdfUrl(null);
      setPdfError('');
      setLoadingPdf(true);
      try {
        const { url, filename } = await fetchPaymentVoucherPdf(voucherData);
        if (cancelled) {
          try { window.URL.revokeObjectURL(url); } catch (_) {}
          return;
        }
        activeUrlRef.current = url;
        setPdfUrl(url);
        setPdfFilename(filename);
      } catch (err) {
        if (!cancelled) {
          setPdfError(err?.message || 'Failed to generate PDF preview.');
        }
      } finally {
        if (!cancelled) {
          setLoadingPdf(false);
        }
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      cleanupUrl();
    };
  }, [isOpen, voucherData, retryCount]);

  if (!isOpen || !voucherData) return null;

  const vType = voucherData.voucherType || 'PAYMENT VOUCHER';
  const vTypeUpper = vType.toUpperCase();
  const isReceipt = vTypeUpper.includes('RECEIPT');
  const isTransfer = vTypeUpper.includes('TRANSFER');

  const statusBadge = isReceipt
    ? { bg: '#dcfce7', text: '#15803d', border: '#bbf7d0', label: 'Receipt' }
    : isTransfer
      ? { bg: '#dbeafe', text: '#1d4ed8', border: '#bfdbfe', label: 'Transfer' }
      : { bg: '#fee2e2', text: '#b91c1c', border: '#fecaca', label: 'Payment' };

  const handleDownloadPdf = async () => {
    if (pdfUrl) {
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = pdfUrl;
      a.download = pdfFilename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { document.body.removeChild(a); } catch (_) {}
      }, 1000);
      return;
    }
    await printPaymentVoucher(voucherData);
  };

  const handlePrint = async () => {
    if (pdfUrl) {
      const prevTitle = document.title;
      if (pdfFilename) document.title = pdfFilename.replace(/\.pdf$/i, '');
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.title = pdfFilename;
      iframe.src = pdfUrl;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch (_) {
          window.open(pdfUrl, '_blank');
        }
        setTimeout(() => {
          document.title = prevTitle;
          try { document.body.removeChild(iframe); } catch (_) {}
        }, 60000);
      };
      return;
    }
    await openPaymentVoucherPrint(voucherData);
  };

  const modalContent = (
    <div
      className="cred-modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(10, 10, 12, 0.78)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        overflowY: 'auto',
        padding: '16px 12px',
        boxSizing: 'border-box'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        style={{
          margin: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: 'min(94vw, 720px)',
          flexShrink: 0
        }}
      >
        {/* TOP FLOATING ACTION BAR */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '10px',
            background: isDarkMode ? '#18181b' : '#ffffff',
            border: isDarkMode ? '1px solid rgba(255, 255, 255, 0.12)' : '1px solid #e2e8f0',
            borderRadius: '24px',
            padding: '6px 14px',
            boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
            boxSizing: 'border-box',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 auto' }}>
            <span style={{ fontWeight: 700, fontSize: '13px', color: isDarkMode ? '#ffffff' : '#0f172a', whiteSpace: 'nowrap' }}>
              Voucher #{voucherData.voucherNo || 'VCH'}
            </span>
            <span
              style={{
                fontSize: '10px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '9999px',
                backgroundColor: statusBadge.bg,
                color: statusBadge.text,
                border: `1px solid ${statusBadge.border}`,
                whiteSpace: 'nowrap'
              }}
            >
              {statusBadge.label}
            </span>
            {pdfFilename && (
              <span
                title={pdfFilename}
                style={{
                  fontSize: '11px',
                  fontFamily: 'monospace',
                  color: isDarkMode ? '#94a3b8' : '#64748b',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0
                }}
              >
                {pdfFilename}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={loadingPdf}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                height: '32px',
                padding: '0 14px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '9999px',
                border: isDarkMode ? 'none' : '1px solid rgba(255,255,255,0.1)',
                backgroundColor: isDarkMode ? '#ffffff' : '#0A0A0A',
                color: isDarkMode ? '#0A0A0A' : '#ffffff',
                cursor: loadingPdf ? 'not-allowed' : 'pointer',
                opacity: loadingPdf ? 0.6 : 1,
                transition: 'all 0.15s ease',
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                whiteSpace: 'nowrap'
              }}
              title="Download Official PDF"
            >
              <Download size={13} strokeWidth={2.2} />
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={loadingPdf}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                height: '32px',
                padding: '0 13px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '9999px',
                border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                color: isDarkMode ? '#ffffff' : '#0A0A0A',
                cursor: loadingPdf ? 'not-allowed' : 'pointer',
                opacity: loadingPdf ? 0.6 : 1,
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap'
              }}
              title="Print PDF"
            >
              <Printer size={13} strokeWidth={2} />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9999px',
                border: isDarkMode ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e2e8f0',
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#ffffff',
                color: isDarkMode ? '#ffffff' : '#0A0A0A',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                marginLeft: '2px'
              }}
              aria-label="Close"
            >
              <X size={15} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* EXACT SERVER-GENERATED PDF VIEWER */}
        <div
          style={{
            width: '100%',
            height: 'min(calc(94vh - 64px), 840px)',
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.08)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative'
          }}
        >
          {loadingPdf ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: '#475569' }}>
              <Loader2 size={28} style={{ animation: 'spin 1s linear infinite' }} />
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Generating exact PDF preview...</span>
            </div>
          ) : pdfError ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '24px', textAlign: 'center', color: '#dc2626' }}>
              <AlertCircle size={28} />
              <div style={{ fontSize: '13px', fontWeight: 600 }}>{pdfError}</div>
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: '9999px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#0A0A0A',
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                <RotateCw size={13} />
                <span>Retry</span>
              </button>
            </div>
          ) : pdfUrl ? (
            <iframe
              src={`${pdfUrl}#toolbar=0&navpanes=0&view=FitH`}
              title={`PDF Preview - Voucher ${voucherData.voucherNo || ''}`}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                backgroundColor: '#ffffff'
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
