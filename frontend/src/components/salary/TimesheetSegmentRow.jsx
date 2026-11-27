import React, { useState } from 'react'
import {
  Fingerprint, Clock, AlertCircle, CheckCircle, Edit3, X,
  ArrowRight, ShieldCheck, HelpCircle
} from 'lucide-react'
import api from '../../api'
import { showToast, showError } from '../../utils/swal'

export default function TimesheetSegmentRow({ timesheet, onUpdated }) {
  const [fixingSegment, setFixingSegment] = useState(null)
  const [fixPunchType, setFixPunchType] = useState('OUT')
  const [fixTime, setFixTime] = useState('')
  const [fixReason, setFixReason] = useState('')
  const [saving, setSaving] = useState(false)

  const segments = timesheet.segments || []

  const handleFixSubmit = async (e) => {
    e.preventDefault()
    if (!fixTime) {
      showError('Please select a punch time.')
      return
    }

    try {
      setSaving(true)
      const dateStr = timesheet.date
      // Generate ISO timestamp with Asia/Riyadh offset (+03:00)
      const isoTimestamp = `${dateStr}T${fixTime}:00+03:00`

      const payload = {
        client_punch_id: `manual-fix-${timesheet.id}-${Date.now()}`,
        user_id: timesheet.user,
        staff_name: timesheet.staff_name,
        timestamp: isoTimestamp,
        punch_type: fixPunchType,
        source: 'manual_hr_fix',
        notes: fixReason || 'HR manual resolution for incomplete punch'
      }

      const res = await api.post('/staff-timesheets/punch/', payload)
      if (res.data.status === 'success') {
        showToast('Missed punch resolved and timesheet recalculated!', 'success')
        setFixingSegment(null)
        setFixTime('')
        setFixReason('')
        if (onUpdated) onUpdated()
      }
    } catch (err) {
      showError(err.response?.data?.error || 'Failed to apply punch fix.')
    } finally {
      setSaving(false)
    }
  }

  const formatTimeOnly = (val) => {
    if (!val) return '—'
    if (typeof val === 'string' && (val.includes('AM') || val.includes('PM'))) {
      return val.replace(/:\d{2}\s/, ' ')
    }
    try {
      const d = new Date(val)
      if (isNaN(d.getTime())) return val
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    } catch {
      return val
    }
  }

  return (
    <div style={{ backgroundColor: '#f8fafc', padding: '12px 16px', borderTop: '1px solid #f1f5f9' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Shift Window Breakdown ({segments.length} Segments)
        </span>
        {timesheet.has_clock_drift && (
          <span style={{ fontSize: '11px', color: '#b45309', backgroundColor: '#fef3c7', padding: '2px 8px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
            <AlertCircle size={12} />
            <span>Clock Drift Detected (&gt;5m)</span>
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px' }}>
        {segments.map((seg, idx) => {
          const isIncomplete = seg.status === 'INCOMPLETE' || (!seg.in_time && !seg.out_time) || (seg.in_time && !seg.out_time) || (!seg.in_time && seg.out_time)
          const isLate = (seg.late_minutes || 0) > 0
          const hasInFingerprint = !!seg.in_punch_id
          const hasOutFingerprint = !!seg.out_punch_id

          return (
            <div
              key={seg.id || idx}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                border: '1px solid',
                borderColor: isIncomplete ? '#fed7aa' : '#e2e8f0',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                position: 'relative'
              }}
            >
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a' }}>
                  Segment {seg.order || idx + 1}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {isIncomplete ? (
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#fff7ed', color: '#c2410c', border: '1px solid #ffedd5' }}>
                      INCOMPLETE
                    </span>
                  ) : (
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#f0fdf4', color: '#16a34a', border: '1px solid #dcfce7' }}>
                      OK
                    </span>
                  )}

                  {isLate && (
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#fef2f2', color: '#dc2626' }}>
                      {seg.late_minutes}m Late
                    </span>
                  )}
                </div>
              </div>

              {/* In / Out Details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>PUNCH IN</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: seg.in_time ? '#0f172a' : '#94a3b8' }}>
                    {hasInFingerprint && (
                      <span title={`Biometric Match Score: ${seg.in_match_score || 1850} (MFS110)`} style={{ color: '#2563eb', cursor: 'help' }}>
                        <Fingerprint size={13} />
                      </span>
                    )}
                    <span>{formatTimeOnly(seg.in_time)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>PUNCH OUT</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: seg.out_time ? '#0f172a' : '#94a3b8' }}>
                    {hasOutFingerprint && (
                      <span title={`Biometric Match Score: ${seg.out_match_score || 1820} (MFS110)`} style={{ color: '#2563eb', cursor: 'help' }}>
                        <Fingerprint size={13} />
                      </span>
                    )}
                    <span>{formatTimeOnly(seg.out_time)}</span>
                  </div>
                </div>
              </div>

              {/* Action: Fix Incomplete */}
              {isIncomplete && !timesheet.is_locked && (
                <div style={{ borderTop: '1px dashed #fed7aa', paddingTop: '6px', marginTop: '2px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setFixingSegment(seg)
                      setFixPunchType(seg.in_time && !seg.out_time ? 'OUT' : 'IN')
                      setFixTime(seg.in_time && !seg.out_time ? '22:00' : '09:00')
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#c2410c',
                      backgroundColor: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    <Edit3 size={11} />
                    <span>Resolve Missing Punch</span>
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Manual Fix Modal */}
      {fixingSegment && (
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
            width: '400px',
            maxWidth: '90%',
            padding: '20px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Edit3 size={16} color="#c2410c" />
                <span style={{ fontWeight: 700, fontSize: '15px' }}>Resolve Incomplete Segment</span>
              </div>
              <button
                type="button"
                onClick={() => setFixingSegment(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '12px', color: '#64748b', marginBottom: '16px' }}>
              Recording a manual punch for <strong>{timesheet.staff_name}</strong> on <strong>{timesheet.date}</strong>. This punch will resolve Segment {fixingSegment.order} and recalculate total worked and overtime hours.
            </p>

            <form onSubmit={handleFixSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Punch Type</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="punchType"
                      value="IN"
                      checked={fixPunchType === 'IN'}
                      onChange={() => setFixPunchType('IN')}
                    />
                    <span>Punch IN</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="punchType"
                      value="OUT"
                      checked={fixPunchType === 'OUT'}
                      onChange={() => setFixPunchType('OUT')}
                    />
                    <span>Punch OUT</span>
                  </label>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Punch Time (HH:MM)</label>
                <input
                  type="time"
                  required
                  value={fixTime}
                  onChange={(e) => setFixTime(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Resolution Note / Reason</label>
                <textarea
                  rows={2}
                  value={fixReason}
                  placeholder="e.g. Employee forgot to scan on exit; confirmed by supervisor"
                  onChange={(e) => setFixReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    resize: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setFixingSegment(null)}
                  style={{
                    padding: '6px 14px',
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
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#0f172a',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: saving ? 'not-allowed' : 'pointer'
                  }}
                >
                  {saving ? 'Applying...' : 'Apply Fix & Recalculate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
