import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import Money from './Money';

/**
 * NetBalanceBreakdownCard
 * Displays a concise Net Balance calculation card matching the reference:
 *   Net Balance
 *   Total In (+)
 *   Total Out (-)
 *   (Optional Opening Balance row only when explicitly provided and non-zero)
 */
const NetBalanceBreakdownCard = ({
  isOpen = false,
  title = 'Net Balance',
  netBalance = 0,
  totalIn = 0,
  totalOut = 0,
  openingBalance = null,
  onClose = null,
  style = {}
}) => {
  const parseNum = (v) => {
    if (typeof v === 'number') return isNaN(v) ? 0 : v;
    const n = parseFloat(String(v || '0').replace(/,/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const netVal = parseNum(netBalance);
  const inVal = parseNum(totalIn);
  const outVal = parseNum(totalOut);
  const openVal = openingBalance !== null && openingBalance !== undefined ? parseNum(openingBalance) : 0;
  const showOpening = openingBalance !== null && openingBalance !== undefined && Math.abs(openVal) >= 0.01;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          style={{
            background: 'var(--card-bg, #FFFFFF)',
            border: '1px solid var(--border, #E4E4E4)',
            borderRadius: '16px',
            padding: '14px 18px',
            marginBottom: '20px',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
            boxSizing: 'border-box',
            ...style
          }}
        >
          {/* Top Row: Net Balance */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              paddingBottom: '12px',
              borderBottom: '1px solid var(--border, #EAEAEA)'
            }}
          >
            <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text, #0A0A0A)' }}>
              {title}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                style={{
                  fontSize: '16px',
                  fontWeight: 700,
                  color: netVal < 0 ? 'var(--danger, #E5482E)' : 'var(--text, #0A0A0A)',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {netVal < 0 ? '-' : ''}
                <Money value={Math.abs(netVal)} />
              </span>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close net balance calculation"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: '4px',
                    borderRadius: '8px',
                    color: 'var(--text-muted, #8C8C8C)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Calculation Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '12px' }}>
            {showOpening && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px' }}>
                <span style={{ fontWeight: 500, color: 'var(--text-muted, #52525B)' }}>
                  Opening Balance
                </span>
                <span style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)', fontVariantNumeric: 'tabular-nums' }}>
                  {openVal < 0 ? '-' : ''}
                  <Money value={Math.abs(openVal)} />
                </span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px' }}>
              <span style={{ fontWeight: 500, color: 'var(--text, #0A0A0A)' }}>
                Total In (+)
              </span>
              <span style={{ fontWeight: 700, color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>
                <Money value={inVal} />
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '14px' }}>
              <span style={{ fontWeight: 500, color: 'var(--text, #0A0A0A)' }}>
                Total Out (−)
              </span>
              <span style={{ fontWeight: 700, color: '#dc2626', fontVariantNumeric: 'tabular-nums' }}>
                <Money value={outVal} />
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default NetBalanceBreakdownCard;
