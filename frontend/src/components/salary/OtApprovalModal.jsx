import React, { useState } from 'react'
import { CheckCircle2, XCircle, AlertTriangle, Clock, X, DollarSign, ShieldAlert } from 'lucide-react'
import api from '../../api'
import { showToast, showError } from '../../utils/swal'
import { isCurrentUserAdmin } from '../../constants/permissions'

export default function OtApprovalModal({ timesheets, onClose, onApproved }) {
  const isOwner = isCurrentUserAdmin()
  const [approving, setApproving] = useState(false)
  const [note, setNote] = useState('')

  const items = Array.isArray(timesheets) ? timesheets : [timesheets]
  const hasRateMissing = items.some(t => t.ot_status === 'RATE_MISSING' || (!t.ot_approved_rate && !t.hourly_rate && isOwner && (t.overtime_hours > 0)))

  const totalOtHours = items.reduce((sum, t) => sum + Number(t.overtime_hours || 0), 0)

  const handleAction = async (actionType) => {
    try {
      setApproving(true)
      const ids = items.map(t => t.id)
      const payload = {
        timesheet_ids: ids,
        action: actionType,
        note: note || `OT ${actionType.toLowerCase()}d via Attendance Portal`
      }

      const res = await api.post('/staff-timesheets/ot/approve/', payload)
      showToast(`Successfully ${actionType.toLowerCase()}d ${res.data.approved_count || res.data.rejected_count || ids.length} timesheet OT records!`, 'success')
      if (onApproved) onApproved()
      onClose()
    } catch (err) {
      showError(err.response?.data?.error || `Failed to ${actionType.toLowerCase()} overtime.`)
    } finally {
      setApproving(false)
    }
  }

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(0,0,0,0.5)',
      zIndex: 1000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
      <div style={{
        backgroundColor: '#ffffff',
        borderRadius: '12px',
        width: '560px',
        maxWidth: '95%',
        padding: '24px',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} color="#2563eb" />
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
              Review Overtime Hours ({items.length} {items.length === 1 ? 'Record' : 'Records'})
            </h3>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        {/* Warning if Rate Missing */}
        {hasRateMissing && (
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fee2e2',
            borderRadius: '8px',
            padding: '12px',
            marginBottom: '16px'
          }}>
            <ShieldAlert size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#991b1b', display: 'block' }}>
                Approval Blocked: Overtime Rate Missing
              </span>
              <span style={{ fontSize: '12px', color: '#b91c1c' }}>
                One or more selected employees do not have an active overtime hourly rate set. The business owner must assign a rate in the OT Rates tab before approval can proceed.
              </span>
            </div>
          </div>
        )}

        {/* List of items */}
        <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '16px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                <th style={{ padding: '8px 10px' }}>Staff</th>
                <th style={{ padding: '8px 10px' }}>Date</th>
                <th style={{ padding: '8px 10px' }}>Day Type</th>
                <th style={{ padding: '8px 10px' }}>OT Hours</th>
                {isOwner && <th style={{ padding: '8px 10px' }}>Rate &amp; Amount</th>}
              </tr>
            </thead>
            <tbody>
              {items.map(t => (
                <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 600 }}>{t.staff_name}</td>
                  <td style={{ padding: '8px 10px', color: '#64748b' }}>{t.date}</td>
                  <td style={{ padding: '8px 10px' }}>
                    <span style={{
                      padding: '1px 6px',
                      borderRadius: '4px',
                      fontSize: '10px',
                      fontWeight: 700,
                      backgroundColor: t.day_type === 'HOLIDAY' ? '#fef3c7' : t.day_type === 'REST_DAY' ? '#ede9fe' : '#f1f5f9',
                      color: t.day_type === 'HOLIDAY' ? '#92400e' : t.day_type === 'REST_DAY' ? '#6d28d9' : '#475569'
                    }}>
                      {t.day_type || 'NORMAL'}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', fontWeight: 700, color: '#1d4ed8' }}>
                    {Number(t.overtime_hours || 0).toFixed(2)} hrs
                  </td>
                  {isOwner && (
                    <td style={{ padding: '8px 10px', fontWeight: 600, color: '#16a34a' }}>
                      {t.ot_approved_rate ? (
                        <span>{Number(t.ot_approved_rate).toFixed(2)} SAR/hr</span>
                      ) : t.ot_status === 'RATE_MISSING' ? (
                        <span style={{ color: '#dc2626', fontSize: '11px', fontWeight: 700 }}>MISSING</span>
                      ) : (
                        <span>Will Resolve on Approval</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary Pill */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f8fafc', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px' }}>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Total Overtime to Review:</span>
          <span style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>{totalOtHours.toFixed(2)} Hours</span>
        </div>

        {/* Note input */}
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Approval / Rejection Note</label>
          <input
            type="text"
            placeholder="e.g. Approved by Branch Supervisor"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
          />
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <button
            type="button"
            onClick={() => handleAction('REJECT')}
            disabled={approving}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 16px',
              borderRadius: '6px',
              border: '1px solid #fca5a5',
              backgroundColor: '#fff',
              color: '#dc2626',
              fontSize: '12px',
              fontWeight: 600,
              cursor: approving ? 'not-allowed' : 'pointer'
            }}
          >
            <XCircle size={14} />
            <span>Reject Overtime</span>
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 14px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#fff',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleAction('APPROVE')}
              disabled={approving || hasRateMissing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 18px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: hasRateMissing ? '#94a3b8' : '#16a34a',
                color: '#fff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: (approving || hasRateMissing) ? 'not-allowed' : 'pointer'
              }}
            >
              <CheckCircle2 size={14} />
              <span>{approving ? 'Processing...' : 'Approve Overtime'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
