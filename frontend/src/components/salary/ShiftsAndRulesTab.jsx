import React, { useState, useEffect } from 'react'
import {
  Clock, Plus, Trash2, Edit2, Calendar, Settings2,
  Calculator, Check, AlertCircle, Save, Layers, ArrowRight,
  ShieldAlert, RefreshCw
} from 'lucide-react'
import api from '../../api'
import { showToast, showError, showConfirm } from '../../utils/swal'
import { isCurrentUserAdmin } from '../../constants/permissions'

const DAYS_OF_WEEK = [
  { id: 0, name: 'Monday' },
  { id: 1, name: 'Tuesday' },
  { id: 2, name: 'Wednesday' },
  { id: 3, name: 'Thursday' },
  { id: 4, name: 'Friday' },
  { id: 5, name: 'Saturday' },
  { id: 6, name: 'Sunday' }
]

const formatApiError = (err, fallback = 'Operation failed.') => {
  if (!err) return fallback
  const data = err.response?.data
  if (!data) return err.message || fallback
  if (typeof data === 'string') return data
  if (Array.isArray(data)) return data.join(', ')
  if (typeof data === 'object') {
    const messages = []
    for (const [key, val] of Object.entries(data)) {
      const field = (key === 'detail' || key === 'error' || key === 'non_field_errors') ? '' : `${key}: `
      if (Array.isArray(val)) {
        messages.push(`${field}${val.join(', ')}`)
      } else if (typeof val === 'object' && val !== null) {
        messages.push(`${field}${JSON.stringify(val)}`)
      } else {
        messages.push(`${field}${val}`)
      }
    }
    if (messages.length > 0) return messages.join('\n')
  }
  return fallback
}

const toArray = (val) => {
  if (!val) return []
  if (Array.isArray(val)) return val
  if (Array.isArray(val.results)) return val.results
  if (Array.isArray(val.data)) return val.data
  return []
}

export default function ShiftsAndRulesTab() {
  const isOwner = isCurrentUserAdmin()
  const [activeSubTab, setActiveSubTab] = useState('shifts') // 'shifts', 'assignments', 'holidays', 'overrides', 'settings', 'tester'

  // Data states
  const [shifts, setShifts] = useState([])
  const [assignments, setAssignments] = useState([])
  const [holidays, setHolidays] = useState([])
  const [overrides, setOverrides] = useState([])
  const [payrollSettings, setPayrollSettings] = useState(null)
  const [staffUsers, setStaffUsers] = useState([])
  const [loading, setLoading] = useState(false)

  // Safe array guards
  const safeShifts = toArray(shifts)
  const safeAssignments = toArray(assignments)
  const safeHolidays = toArray(holidays)
  const safeOverrides = toArray(overrides)
  const safeStaffUsers = toArray(staffUsers)

  // Shift Modal State
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [editingShift, setEditingShift] = useState(null)
  const [shiftForm, setShiftForm] = useState({
    code: 'SPLIT',
    name: 'Standard Split Shift',
    description: '',
    weekly_off: [4],
    grace_in: 15,
    grace_out: 15,
    gap_paid: false,
    ot_mode: 'BEYOND_TOTAL',
    ot_threshold_mode: 'ALL_OR_NOTHING',
    late_count_mode: 'FULL_AFTER_GRACE',
    ot_after_minutes: 30,
    ot_rounding: 15,
    segments: [
      { order: 1, name: 'Morning Window', start_time: '09:00', end_time: '14:00', crosses_midnight: false },
      { order: 2, name: 'Evening Window', start_time: '17:00', end_time: '22:00', crosses_midnight: false }
    ]
  })

  // Bulk Assignment Form
  const [assignForm, setAssignForm] = useState({
    user_ids: [],
    shift_id: '',
    effective_from: new Date().toISOString().split('T')[0],
    effective_to: ''
  })

  // Holiday Modal State
  const [showHolidayModal, setShowHolidayModal] = useState(false)
  const [editingHolidayId, setEditingHolidayId] = useState(null)
  const [holidayForm, setHolidayForm] = useState({
    date: new Date().toISOString().split('T')[0],
    name: '',
    is_paid: true,
    ot_multiplier: 1.5
  })

  // Special Override Modal State
  const [showOverrideModal, setShowOverrideModal] = useState(false)
  const [overrideForm, setOverrideForm] = useState({
    scope: 'ALL',
    shift: '',
    date_from: new Date().toISOString().split('T')[0],
    date_to: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    reason: 'Ramadan Special Hours'
  })

  // Tester State
  const [testerForm, setTesterForm] = useState({
    shift_id: '',
    is_rest_day: false,
    is_holiday: false,
    in1: '09:16',
    out1: '14:00',
    in2: '17:00',
    out2: '22:45'
  })
  const [testResult, setTestResult] = useState(null)

  // Fetch Data
  const loadAll = async () => {
    try {
      setLoading(true)
      const results = await Promise.allSettled([
        api.get('/shifts/?nopage=true'),
        api.get('/shift-assignments/?nopage=true'),
        api.get('/holidays/?nopage=true'),
        api.get('/shift-overrides/?nopage=true'),
        api.get('/payroll-settings/current/'),
        api.get('/staff-timesheets/staff-users/?nopage=true')
      ])

      const [sRes, aRes, hRes, oRes, setRes, uRes] = results

      const shiftsData = toArray(sRes.status === 'fulfilled' ? sRes.value?.data : null)
      const assignsData = toArray(aRes.status === 'fulfilled' ? aRes.value?.data : null)
      const holidaysData = toArray(hRes.status === 'fulfilled' ? hRes.value?.data : null)
      const overridesData = toArray(oRes.status === 'fulfilled' ? oRes.value?.data : null)
      const settingsData = setRes.status === 'fulfilled' ? (setRes.value?.data || null) : null
      const staffUsersData = toArray(uRes.status === 'fulfilled' ? uRes.value?.data : null)

      setShifts(shiftsData)
      setAssignments(assignsData)
      setHolidays(holidaysData)
      setOverrides(overridesData)
      setPayrollSettings(settingsData)
      setStaffUsers(staffUsersData)

      if (shiftsData.length > 0 && !assignForm.shift_id) {
        setAssignForm(prev => ({ ...prev, shift_id: shiftsData[0].id }))
        setOverrideForm(prev => ({ ...prev, shift: shiftsData[0].id }))
        setTesterForm(prev => ({ ...prev, shift_id: shiftsData[0].id }))
      }
    } catch (err) {
      console.error('Error loading shifts & rules:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Shift Management Handlers
  const handleOpenShiftModal = (shift = null) => {
    if (shift) {
      setEditingShift(shift)
      setShiftForm({
        code: shift.code,
        name: shift.name,
        description: shift.description || '',
        weekly_off: shift.weekly_off || [4],
        grace_in: shift.grace_in,
        grace_out: shift.grace_out,
        gap_paid: shift.gap_paid,
        ot_mode: shift.ot_mode,
        ot_threshold_mode: shift.ot_threshold_mode || 'ALL_OR_NOTHING',
        late_count_mode: shift.late_count_mode || 'FULL_AFTER_GRACE',
        ot_after_minutes: shift.ot_after_minutes,
        ot_rounding: shift.ot_rounding,
        segments: shift.segments && shift.segments.length > 0
          ? shift.segments.map(seg => ({
              order: seg.order,
              name: seg.name || `Segment ${seg.order}`,
              start_time: seg.start_time?.slice(0, 5) || '09:00',
              end_time: seg.end_time?.slice(0, 5) || '14:00',
              crosses_midnight: seg.crosses_midnight || false
            }))
          : [{ order: 1, name: 'Morning Window', start_time: '09:00', end_time: '14:00', crosses_midnight: false }]
      })
    } else {
      setEditingShift(null)
      setShiftForm({
        code: '',
        name: '',
        description: '',
        weekly_off: [4],
        grace_in: 15,
        grace_out: 15,
        gap_paid: false,
        ot_mode: 'BEYOND_TOTAL',
        ot_threshold_mode: 'ALL_OR_NOTHING',
        late_count_mode: 'FULL_AFTER_GRACE',
        ot_after_minutes: 30,
        ot_rounding: 15,
        segments: [
          { order: 1, name: 'Morning Window', start_time: '09:00', end_time: '14:00', crosses_midnight: false },
          { order: 2, name: 'Evening Window', start_time: '17:00', end_time: '22:00', crosses_midnight: false }
        ]
      })
    }
    setShowShiftModal(true)
  }

  const handleAddSegment = () => {
    const nextOrder = shiftForm.segments.length + 1
    setShiftForm({
      ...shiftForm,
      segments: [
        ...shiftForm.segments,
        { order: nextOrder, name: `Window ${nextOrder}`, start_time: '17:00', end_time: '22:00', crosses_midnight: false }
      ]
    })
  }

  const handleRemoveSegment = (idx) => {
    if (shiftForm.segments.length <= 1) {
      showError('A shift must have at least one time window.')
      return
    }
    const updated = shiftForm.segments.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 }))
    setShiftForm({ ...shiftForm, segments: updated })
  }

  const handleSaveShift = async (e) => {
    e.preventDefault()
    try {
      if (editingShift) {
        await api.put(`/shifts/${editingShift.id}/`, shiftForm)
        showToast('Shift updated successfully!', 'success')
      } else {
        await api.post('/shifts/', shiftForm)
        showToast('New shift created successfully!', 'success')
      }
      setShowShiftModal(false)
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to save shift.'))
    }
  }

  // Bulk Assignment Handler
  const handleAssignSubmit = async (e) => {
    e.preventDefault()
    if (assignForm.user_ids.length === 0) {
      showError('Please select at least one staff member.')
      return
    }
    try {
      let count = 0
      for (const uid of assignForm.user_ids) {
        await api.post('/shift-assignments/', {
          user: uid,
          shift: assignForm.shift_id,
          effective_from: assignForm.effective_from,
          effective_to: assignForm.effective_to || null
        })
        count++
      }
      showToast(`Assigned shift to ${count} employee(s)!`, 'success')
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to assign shifts.'))
    }
  }

  // Holiday Handlers
  const handleOpenAddHoliday = () => {
    setEditingHolidayId(null)
    let candidate = new Date()
    let candidateStr = candidate.toISOString().split('T')[0]
    const existingDates = new Set(safeHolidays.map(h => h.date))
    while (existingDates.has(candidateStr)) {
      candidate.setDate(candidate.getDate() + 1)
      candidateStr = candidate.toISOString().split('T')[0]
    }
    setHolidayForm({
      date: candidateStr,
      name: '',
      is_paid: true,
      ot_multiplier: 1.5
    })
    setShowHolidayModal(true)
  }

  const handleEditHoliday = (h) => {
    setEditingHolidayId(h.id)
    setHolidayForm({
      date: h.date,
      name: h.name,
      is_paid: !!h.is_paid,
      ot_multiplier: parseFloat(h.ot_multiplier || 1.5)
    })
    setShowHolidayModal(true)
  }

  const handleSaveHoliday = async (e) => {
    e.preventDefault()
    const isDup = safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId)
    if (isDup) {
      showError(`A holiday on ${holidayForm.date} already exists. Please choose another date or edit the existing holiday.`)
      return
    }
    try {
      if (editingHolidayId) {
        await api.put(`/holidays/${editingHolidayId}/`, holidayForm)
        showToast('Holiday updated successfully!', 'success')
      } else {
        await api.post('/holidays/', holidayForm)
        showToast('Holiday added successfully!', 'success')
      }
      setShowHolidayModal(false)
      setEditingHolidayId(null)
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to save holiday.'))
    }
  }

  const handleDeleteHoliday = async (id) => {
    const ok = await showConfirm('Delete this holiday?', 'This will affect overtime calculations on this date.')
    if (!ok) return
    try {
      await api.delete(`/holidays/${id}/`)
      showToast('Holiday deleted.', 'info')
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to delete holiday.'))
    }
  }

  // Override Handler
  const handleSaveOverride = async (e) => {
    e.preventDefault()
    try {
      await api.post('/shift-overrides/', overrideForm)
      showToast('Special period override activated!', 'success')
      setShowOverrideModal(false)
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to save override.'))
    }
  }

  // Save Payroll Settings
  const handleSaveSettings = async (e) => {
    e.preventDefault()
    try {
      await api.patch('/payroll-settings/current/', payrollSettings)
      showToast('Payroll & attendance settings saved!', 'success')
      loadAll()
    } catch (err) {
      showError(formatApiError(err, 'Failed to update settings.'))
    }
  }

  // Rules Tester Simulation
  const handleRunTest = () => {
    const selectedShift = safeShifts.find(s => s.id === Number(testerForm.shift_id))
    if (!selectedShift) return

    let totalWorkedMinutes = 0
    let totalLateMinutes = 0

    // Parse segments
    const simSegments = []
    const segs = selectedShift.segments || []

    // Segment 1
    if (testerForm.in1 && testerForm.out1) {
      const [hIn, mIn] = testerForm.in1.split(':').map(Number)
      const [hOut, mOut] = testerForm.out1.split(':').map(Number)
      const inMins = hIn * 60 + mIn
      const outMins = hOut * 60 + mOut
      const worked = Math.max(0, outMins - inMins)
      totalWorkedMinutes += worked

      // Lateness
      const seg1Start = segs[0]?.start_time ? Number(segs[0].start_time.split(':')[0]) * 60 + Number(segs[0].start_time.split(':')[1]) : 540
      const grace = selectedShift.grace_in || 15
      let late = 0
      if (inMins > seg1Start + grace) {
        late = selectedShift.late_count_mode === 'BEYOND_GRACE' ? (inMins - (seg1Start + grace)) : (inMins - seg1Start)
      }
      totalLateMinutes += late

      simSegments.push({
        order: 1,
        in: testerForm.in1,
        out: testerForm.out1,
        workedMinutes: worked,
        lateMinutes: late,
        status: late > 0 ? 'LATE' : 'OK'
      })
    }

    // Segment 2
    if (testerForm.in2 && testerForm.out2) {
      const [hIn, mIn] = testerForm.in2.split(':').map(Number)
      const [hOut, mOut] = testerForm.out2.split(':').map(Number)
      const inMins = hIn * 60 + mIn
      const outMins = hOut * 60 + mOut
      const worked = Math.max(0, outMins - inMins)
      totalWorkedMinutes += worked

      const seg2Start = segs[1]?.start_time ? Number(segs[1].start_time.split(':')[0]) * 60 + Number(segs[1].start_time.split(':')[1]) : 1020
      const grace = selectedShift.grace_in || 15
      let late = 0
      if (inMins > seg2Start + grace) {
        late = selectedShift.late_count_mode === 'BEYOND_GRACE' ? (inMins - (seg2Start + grace)) : (inMins - seg2Start)
      }
      totalLateMinutes += late

      simSegments.push({
        order: 2,
        in: testerForm.in2,
        out: testerForm.out2,
        workedMinutes: worked,
        lateMinutes: late,
        status: late > 0 ? 'LATE' : 'OK'
      })
    }

    // Scheduled minutes
    let scheduledMinutes = 0
    if (!testerForm.is_rest_day && !testerForm.is_holiday) {
      segs.forEach(s => {
        const [sh, sm] = (s.start_time || '09:00').split(':').map(Number)
        const [eh, em] = (s.end_time || '14:00').split(':').map(Number)
        scheduledMinutes += (eh * 60 + em) - (sh * 60 + sm)
      })
    }

    // Overtime calculation
    let extraMinutes = Math.max(0, totalWorkedMinutes - scheduledMinutes)
    let otHours = 0

    if (testerForm.is_rest_day || testerForm.is_holiday) {
      extraMinutes = totalWorkedMinutes
    }

    const otThreshold = selectedShift.ot_after_minutes || 30
    const otRounding = selectedShift.ot_rounding || 15
    const thresholdMode = selectedShift.ot_threshold_mode || 'ALL_OR_NOTHING'

    let qualExtra = 0
    if (thresholdMode === 'DEDUCT_BUFFER') {
      qualExtra = Math.max(0, extraMinutes - otThreshold)
    } else {
      qualExtra = extraMinutes >= otThreshold ? extraMinutes : 0
    }

    if (qualExtra > 0) {
      const roundedMins = Math.round(qualExtra / otRounding) * otRounding
      otHours = roundedMins / 60.0
    }

    setTestResult({
      totalWorkedHours: (totalWorkedMinutes / 60).toFixed(2),
      scheduledHours: (scheduledMinutes / 60).toFixed(2),
      totalLateMinutes,
      overtimeHours: otHours.toFixed(2),
      segments: simSegments,
      dayType: testerForm.is_holiday ? 'HOLIDAY' : testerForm.is_rest_day ? 'REST_DAY' : 'NORMAL'
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Sub-Tabs Nav */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
        {[
          { id: 'shifts', label: 'Shift Definitions', count: safeShifts.length },
          { id: 'assignments', label: 'Shift Roster & Bulk Assign', count: safeAssignments.length },
          { id: 'holidays', label: 'Holiday Calendar', count: safeHolidays.length },
          { id: 'overrides', label: 'Special Overrides (Ramadan)', count: safeOverrides.length },
          { id: 'settings', label: 'Attendance & Pay Rules' },
          { id: 'tester', label: 'Interactive Rules Tester' }
        ].map(st => (
          <button
            key={st.id}
            type="button"
            onClick={() => setActiveSubTab(st.id)}
            style={{
              padding: '8px 14px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              cursor: 'pointer',
              backgroundColor: activeSubTab === st.id ? '#0f172a' : '#f1f5f9',
              color: activeSubTab === st.id ? '#ffffff' : '#64748b',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <span>{st.label}</span>
            {st.count != null && (
              <span
                style={{
                  fontSize: '11px',
                  padding: '1px 6px',
                  borderRadius: '9999px',
                  backgroundColor: activeSubTab === st.id ? '#334155' : '#e2e8f0',
                  color: activeSubTab === st.id ? '#ffffff' : '#475569'
                }}
              >
                {st.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 1: SHIFTS
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'shifts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Shift Configurations</h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0' }}>
                Define split shifts, single shifts, tolerances, weekly off days, and overtime qualification thresholds.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleOpenShiftModal()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '6px',
                backgroundColor: '#0f172a',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <Plus size={14} />
              <span>Create New Shift</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px' }}>
            {safeShifts.map(shift => {
              const weeklyOffNames = (shift.weekly_off || []).map(dayIdx => {
                const found = DAYS_OF_WEEK.find(d => d.id === dayIdx)
                return found ? found.name : dayIdx
              }).join(', ')

              const segs = shift.segments || []
              let totalScheduledMins = 0
              segs.forEach(s => {
                const [sh, sm] = (s.start_time || '09:00').split(':').map(Number)
                const [eh, em] = (s.end_time || '14:00').split(':').map(Number)
                totalScheduledMins += (eh * 60 + em) - (sh * 60 + sm)
              })
              const scheduledHours = (totalScheduledMins / 60).toFixed(1)

              return (
                <div
                  key={shift.id}
                  style={{
                    backgroundColor: '#fff',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>{shift.name}</span>
                        <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#f1f5f9', color: '#475569' }}>
                          {shift.code}
                        </span>
                      </div>
                      {shift.description && (
                        <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0' }}>{shift.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenShiftModal(shift)}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#fff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        color: '#475569'
                      }}
                    >
                      <Edit2 size={12} />
                      <span>Edit</span>
                    </button>
                  </div>

                  {/* Day Preview Strip */}
                  <div style={{ backgroundColor: '#f8fafc', borderRadius: '8px', padding: '10px', border: '1px solid #f1f5f9' }}>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '6px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>Schedule Visualizer:</span>
                      <span style={{ color: '#0f172a', fontWeight: 700 }}>{scheduledHours} Scheduled Hours</span>
                    </div>

                    <div style={{ display: 'flex', height: '24px', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                      {segs.map((seg, i) => (
                        <React.Fragment key={seg.id || i}>
                          <div
                            style={{
                              flex: 1,
                              backgroundColor: '#3b82f6',
                              color: '#fff',
                              fontSize: '10px',
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            title={`${seg.name}: ${seg.start_time} - ${seg.end_time}`}
                          >
                            {seg.start_time?.slice(0, 5)} - {seg.end_time?.slice(0, 5)}
                          </div>
                          {i < segs.length - 1 && (
                            <div
                              style={{
                                width: '28px',
                                backgroundColor: shift.gap_paid ? '#86efac' : '#e2e8f0',
                                color: '#475569',
                                fontSize: '9px',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                              title={shift.gap_paid ? 'Paid Gap' : 'Unpaid Break'}
                            >
                              Gap
                            </div>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>

                  {/* Configuration Badges */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '11px' }}>Weekly Rest Day:</span>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{weeklyOffNames || 'None'}</div>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '11px' }}>Lateness Grace:</span>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{shift.grace_in} mins ({shift.late_count_mode})</div>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '11px' }}>OT Qualification:</span>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>After {shift.ot_after_minutes}m ({shift.ot_threshold_mode})</div>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '11px' }}>OT Rounding:</span>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>Nearest {shift.ot_rounding} mins</div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 2: BULK ASSIGNMENTS
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'assignments' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) 2fr', gap: '20px' }}>
          {/* Assignment Form */}
          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px' }}>Bulk Shift Assignment</h4>
            <form onSubmit={handleAssignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Target Shift</label>
                <select
                  value={assignForm.shift_id}
                  onChange={(e) => setAssignForm({ ...assignForm, shift_id: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                >
                  {safeShifts.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Effective From</label>
                <input
                  type="date"
                  required
                  value={assignForm.effective_from}
                  onChange={(e) => setAssignForm({ ...assignForm, effective_from: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Effective To (Optional)</label>
                <input
                  type="date"
                  value={assignForm.effective_to}
                  onChange={(e) => setAssignForm({ ...assignForm, effective_to: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600 }}>Select Staff Members ({assignForm.user_ids.length})</label>
                  <button
                    type="button"
                    onClick={() => setAssignForm({ ...assignForm, user_ids: safeStaffUsers.map(u => u.id) })}
                    style={{ fontSize: '11px', color: '#2563eb', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 600 }}
                  >
                    Select All
                  </button>
                </div>

                <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '6px' }}>
                  {safeStaffUsers.map(u => {
                    const isChecked = assignForm.user_ids.includes(u.id)
                    return (
                      <label
                        key={u.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 6px',
                          fontSize: '12px',
                          cursor: 'pointer',
                          borderRadius: '4px',
                          backgroundColor: isChecked ? '#eff6ff' : 'transparent'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAssignForm({ ...assignForm, user_ids: [...assignForm.user_ids, u.id] })
                            } else {
                              setAssignForm({ ...assignForm, user_ids: assignForm.user_ids.filter(id => id !== u.id) })
                            }
                          }}
                        />
                        <span>{u.full_name || u.username} ({u.role || 'Staff'})</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <button
                type="submit"
                style={{
                  padding: '9px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: '#0f172a',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  marginTop: '6px'
                }}
              >
                Apply Shift Assignments
              </button>
            </form>
          </div>

          {/* Assignments Table */}
          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px', overflowX: 'auto' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px' }}>Active Shift Roster</h4>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                  <th style={{ padding: '8px' }}>Staff Member</th>
                  <th style={{ padding: '8px' }}>Shift</th>
                  <th style={{ padding: '8px' }}>Effective From</th>
                  <th style={{ padding: '8px' }}>Effective To</th>
                </tr>
              </thead>
              <tbody>
                {safeAssignments.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px', fontWeight: 600 }}>{a.user_username || `User #${a.user}`}</td>
                    <td style={{ padding: '8px' }}>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 600 }}>
                        {a.shift_name || `Shift #${a.shift}`}
                      </span>
                    </td>
                    <td style={{ padding: '8px' }}>{a.effective_from}</td>
                    <td style={{ padding: '8px', color: a.effective_to ? '#0f172a' : '#94a3b8' }}>{a.effective_to || 'Ongoing'}</td>
                  </tr>
                ))}
                {safeAssignments.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: '16px', textAlign: 'center', color: '#94a3b8' }}>
                      No manual assignments. All employees default to the Standard Split Shift.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 3: HOLIDAYS
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'holidays' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>National & Company Holidays</h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0' }}>
                Any punches occurring on configured holidays are treated entirely as Overtime (Day Type: HOLIDAY).
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenAddHoliday}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '6px',
                backgroundColor: '#0f172a',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <Plus size={14} />
              <span>Add Holiday</span>
            </button>
          </div>

          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                  <th style={{ padding: '10px' }}>Date</th>
                  <th style={{ padding: '10px' }}>Holiday Name</th>
                  <th style={{ padding: '10px' }}>Type</th>
                  <th style={{ padding: '10px' }}>OT Multiplier</th>
                  <th style={{ padding: '10px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {safeHolidays.map(h => (
                  <tr key={h.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{h.date}</td>
                    <td style={{ padding: '10px', fontWeight: 600, color: '#0f172a' }}>{h.name}</td>
                    <td style={{ padding: '10px' }}>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: h.is_paid ? '#f0fdf4' : '#f1f5f9', color: h.is_paid ? '#16a34a' : '#64748b', fontWeight: 600 }}>
                        {h.is_paid ? 'Paid Holiday' : 'Unpaid'}
                      </span>
                    </td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{h.ot_multiplier}×</td>
                    <td style={{ padding: '10px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleEditHoliday(h)}
                          title="Edit Holiday"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0284c7', padding: '2px', display: 'inline-flex', alignItems: 'center' }}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(h.id)}
                          title="Delete Holiday"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', padding: '2px', display: 'inline-flex', alignItems: 'center' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {safeHolidays.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>
                      No holidays scheduled yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 4: SPECIAL OVERRIDES (RAMADAN)
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'overrides' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Special Period Overrides (e.g. Ramadan)</h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0' }}>
                Temporarily override shifts for a date range across all employees or specific roles without editing individual rosters.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOverrideModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '6px',
                backgroundColor: '#0f172a',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <Plus size={14} />
              <span>Create Period Override</span>
            </button>
          </div>

          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                  <th style={{ padding: '10px' }}>Reason</th>
                  <th style={{ padding: '10px' }}>Scope</th>
                  <th style={{ padding: '10px' }}>Assigned Shift</th>
                  <th style={{ padding: '10px' }}>Date From</th>
                  <th style={{ padding: '10px' }}>Date To</th>
                </tr>
              </thead>
              <tbody>
                {safeOverrides.map(o => (
                  <tr key={o.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px', fontWeight: 700, color: '#0f172a' }}>{o.reason}</td>
                    <td style={{ padding: '10px' }}>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e', fontWeight: 600 }}>
                        {o.scope === 'ALL' ? 'All Employees' : o.target_role || o.scope}
                      </span>
                    </td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{o.shift_name || `Shift #${o.shift}`}</td>
                    <td style={{ padding: '10px' }}>{o.date_from}</td>
                    <td style={{ padding: '10px' }}>{o.date_to}</td>
                  </tr>
                ))}
                {safeOverrides.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: '20px', textAlign: 'center', color: '#94a3b8' }}>
                      No special period overrides active.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 5: SETTINGS
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'settings' && payrollSettings && (
        <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '20px', maxWidth: '650px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 16px' }}>Attendance & Overtime Rules Settings</h3>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Overtime Threshold Mode
              </label>
              <select
                value={payrollSettings.ot_threshold_mode || 'ALL_OR_NOTHING'}
                onChange={(e) => setPayrollSettings({ ...payrollSettings, ot_threshold_mode: e.target.value })}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              >
                <option value="ALL_OR_NOTHING">ALL_OR_NOTHING (Default: Extra &lt; 30m = 0; Extra &gt;= 30m = ALL extra counts &amp; rounds)</option>
                <option value="DEDUCT_BUFFER">DEDUCT_BUFFER (Deduct 30m buffer; only minutes beyond 30m count towards OT)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Lateness Counting Mode
              </label>
              <select
                value={payrollSettings.late_count_mode || 'FULL_AFTER_GRACE'}
                onChange={(e) => setPayrollSettings({ ...payrollSettings, late_count_mode: e.target.value })}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              >
                <option value="FULL_AFTER_GRACE">FULL_AFTER_GRACE (Default: Arriving at 09:16 counts full 16 mins late)</option>
                <option value="BEYOND_GRACE">BEYOND_GRACE (Arriving at 09:16 counts 1 min late after grace)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Overtime Calculation Mode
              </label>
              <select
                value={payrollSettings.ot_mode || 'BEYOND_TOTAL'}
                onChange={(e) => setPayrollSettings({ ...payrollSettings, ot_mode: e.target.value })}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              >
                <option value="BEYOND_TOTAL">BEYOND_TOTAL (Default: worked minutes minus total scheduled shift minutes)</option>
                <option value="OUTSIDE_SEGMENTS">OUTSIDE_SEGMENTS (Time worked strictly before shift start or after shift end)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Hardware Clock Drift Alert Threshold (Minutes)
              </label>
              <input
                type="number"
                min="1"
                max="60"
                value={payrollSettings.drift_threshold_minutes || 5}
                onChange={(e) => setPayrollSettings({ ...payrollSettings, drift_threshold_minutes: Number(e.target.value) })}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b' }}>
                Flags punches when client biometric device clock differs from server time by more than this threshold.
              </span>
            </div>

            <button
              type="submit"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '10px 16px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#0f172a',
                color: '#fff',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
                marginTop: '8px'
              }}
            >
              <Save size={14} />
              <span>Save System Settings</span>
            </button>
          </form>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 6: RULES TESTER
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'tester' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) 1.5fr', gap: '20px' }}>
          {/* Inputs */}
          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Calculator size={16} />
              <span>Simulate Shift Punches</span>
            </h4>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Shift Pattern</label>
                <select
                  value={testerForm.shift_id}
                  onChange={(e) => setTesterForm({ ...testerForm, shift_id: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                >
                  {safeShifts.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={testerForm.is_rest_day}
                    onChange={(e) => setTesterForm({ ...testerForm, is_rest_day: e.target.checked })}
                  />
                  <span>Weekly Rest Day</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={testerForm.is_holiday}
                    onChange={(e) => setTesterForm({ ...testerForm, is_holiday: e.target.checked })}
                  />
                  <span>National Holiday</span>
                </label>
              </div>

              <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Segment 1 (Morning)</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#64748b' }}>Punch IN</label>
                    <input
                      type="time"
                      value={testerForm.in1}
                      onChange={(e) => setTesterForm({ ...testerForm, in1: e.target.value })}
                      style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: '#64748b' }}>Punch OUT</label>
                    <input
                      type="time"
                      value={testerForm.out1}
                      onChange={(e) => setTesterForm({ ...testerForm, out1: e.target.value })}
                      style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Segment 2 (Evening)</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#64748b' }}>Punch IN</label>
                    <input
                      type="time"
                      value={testerForm.in2}
                      onChange={(e) => setTesterForm({ ...testerForm, in2: e.target.value })}
                      style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: '#64748b' }}>Punch OUT</label>
                    <input
                      type="time"
                      value={testerForm.out2}
                      onChange={(e) => setTesterForm({ ...testerForm, out2: e.target.value })}
                      style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRunTest}
                style={{
                  padding: '9px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: '#0f172a',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  marginTop: '8px'
                }}
              >
                Run Rule Resolution Simulation
              </button>
            </div>
          </div>

          {/* Test Results Output */}
          <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', padding: '16px' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px' }}>Simulation Results</h4>

            {testResult ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  <div style={{ backgroundColor: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>DAY TYPE</span>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{testResult.dayType}</div>
                  </div>
                  <div style={{ backgroundColor: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>WORKED HOURS</span>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{testResult.totalWorkedHours} hrs</div>
                  </div>
                  <div style={{ backgroundColor: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '10px', color: '#64748b', fontWeight: 600 }}>LATENESS</span>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: testResult.totalLateMinutes > 0 ? '#dc2626' : '#16a34a' }}>
                      {testResult.totalLateMinutes} mins
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#eff6ff', padding: '10px', borderRadius: '6px', border: '1px solid #bfdbfe' }}>
                    <span style={{ fontSize: '10px', color: '#1e40af', fontWeight: 600 }}>CALCULATED OT</span>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#1d4ed8' }}>{testResult.overtimeHours} hrs</div>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Segment Breakdown</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                    {testResult.segments.map(seg => (
                      <div
                        key={seg.order}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px'
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>Window #{seg.order} ({seg.in} to {seg.out})</span>
                        <div style={{ display: 'flex', gap: '12px' }}>
                          <span>Worked: {(seg.workedMinutes / 60).toFixed(2)}h</span>
                          {seg.lateMinutes > 0 && (
                            <span style={{ color: '#dc2626', fontWeight: 600 }}>Late: {seg.lateMinutes}m</span>
                          )}
                          <span style={{ fontWeight: 700, color: seg.status === 'OK' ? '#16a34a' : '#ea580c' }}>
                            {seg.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ padding: '30px', textAlign: 'center', color: '#94a3b8', fontSize: '12px' }}>
                Enter punch times on the left and click "Run Rule Resolution Simulation" to preview lateness and overtime calculation.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SHIFT EDITOR MODAL
          ───────────────────────────────────────────────────────────── */}
      {showShiftModal && (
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
            width: '600px',
            maxWidth: '95%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '24px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
          }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 16px' }}>
              {editingShift ? 'Edit Shift Configuration' : 'Create New Shift'}
            </h3>

            <form onSubmit={handleSaveShift} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Shift Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SPLIT"
                    value={shiftForm.code}
                    onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value.toUpperCase() })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Shift Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Standard Split Shift"
                    value={shiftForm.name}
                    onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              {/* Time Windows (Segments) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700 }}>Time Windows / Segments</label>
                  <button
                    type="button"
                    onClick={handleAddSegment}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#2563eb',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <Plus size={12} />
                    <span>Add Time Window</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {shiftForm.segments.map((seg, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1.2fr 1fr 1fr auto',
                        gap: '8px',
                        alignItems: 'center',
                        backgroundColor: '#f8fafc',
                        padding: '8px',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0'
                      }}
                    >
                      <input
                        type="text"
                        placeholder="Window Name"
                        value={seg.name}
                        onChange={(e) => {
                          const updated = [...shiftForm.segments]
                          updated[idx].name = e.target.value
                          setShiftForm({ ...shiftForm, segments: updated })
                        }}
                        style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                      />
                      <input
                        type="time"
                        required
                        value={seg.start_time}
                        onChange={(e) => {
                          const updated = [...shiftForm.segments]
                          updated[idx].start_time = e.target.value
                          setShiftForm({ ...shiftForm, segments: updated })
                        }}
                        style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                      />
                      <input
                        type="time"
                        required
                        value={seg.end_time}
                        onChange={(e) => {
                          const updated = [...shiftForm.segments]
                          updated[idx].end_time = e.target.value
                          setShiftForm({ ...shiftForm, segments: updated })
                        }}
                        style={{ padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSegment(idx)}
                        disabled={shiftForm.segments.length <= 1}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: shiftForm.segments.length <= 1 ? 'not-allowed' : 'pointer',
                          color: '#ef4444'
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Weekly Off Days */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
                  Weekly Rest Days (Off Days)
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {DAYS_OF_WEEK.map(d => {
                    const isOff = (shiftForm.weekly_off || []).includes(d.id)
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          const current = shiftForm.weekly_off || []
                          const updated = isOff ? current.filter(id => id !== d.id) : [...current, d.id]
                          setShiftForm({ ...shiftForm, weekly_off: updated })
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 600,
                          border: '1px solid',
                          borderColor: isOff ? '#3b82f6' : '#cbd5e1',
                          backgroundColor: isOff ? '#eff6ff' : '#fff',
                          color: isOff ? '#1d4ed8' : '#475569',
                          cursor: 'pointer'
                        }}
                      >
                        {d.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Grace and OT config */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>Grace In (mins)</label>
                  <input
                    type="number"
                    min="0"
                    value={shiftForm.grace_in}
                    onChange={(e) => setShiftForm({ ...shiftForm, grace_in: Number(e.target.value) })}
                    style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>OT After (mins)</label>
                  <input
                    type="number"
                    min="0"
                    value={shiftForm.ot_after_minutes}
                    onChange={(e) => setShiftForm({ ...shiftForm, ot_after_minutes: Number(e.target.value) })}
                    style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>OT Rounding (mins)</label>
                  <input
                    type="number"
                    min="1"
                    value={shiftForm.ot_rounding}
                    onChange={(e) => setShiftForm({ ...shiftForm, ot_rounding: Number(e.target.value) })}
                    style={{ width: '100%', padding: '6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowShiftModal(false)}
                  style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '12px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Save Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          ADD / EDIT HOLIDAY MODAL
          ───────────────────────────────────────────────────────────── */}
      {showHolidayModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', width: '400px', padding: '20px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 14px' }}>
              {editingHolidayId ? 'Edit Holiday' : 'Add Holiday'}
            </h3>
            <form onSubmit={handleSaveHoliday} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Date</label>
                <input
                  type="date"
                  required
                  value={holidayForm.date}
                  onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '6px',
                    border: safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId) ? '1px solid #ef4444' : '1px solid #cbd5e1',
                    fontSize: '12px'
                  }}
                />
                {safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId) && (
                  <div style={{ marginTop: '4px', fontSize: '11px', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <AlertCircle size={12} />
                    <span>A holiday on this date already exists ({safeHolidays.find(h => h.date === holidayForm.date)?.name || 'registered'}).</span>
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Holiday Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Saudi National Day"
                  value={holidayForm.name}
                  onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>OT Multiplier</label>
                <input
                  type="number"
                  step="0.05"
                  min="1.0"
                  max="3.0"
                  required
                  value={holidayForm.ot_multiplier}
                  onChange={(e) => setHolidayForm({ ...holidayForm, ot_multiplier: parseFloat(e.target.value) || 1.5 })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={holidayForm.is_paid}
                    onChange={(e) => setHolidayForm({ ...holidayForm, is_paid: e.target.checked })}
                  />
                  <span>Paid Holiday</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowHolidayModal(false)
                    setEditingHolidayId(null)
                  }}
                  style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '12px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId) ? '#94a3b8' : '#0f172a',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: safeHolidays.some(h => h.date === holidayForm.date && h.id !== editingHolidayId) ? 'not-allowed' : 'pointer'
                  }}
                >
                  {editingHolidayId ? 'Update Holiday' : 'Save Holiday'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SPECIAL OVERRIDE MODAL
          ───────────────────────────────────────────────────────────── */}
      {showOverrideModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', width: '420px', padding: '20px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 14px' }}>Create Special Period Override</h3>
            <form onSubmit={handleSaveOverride} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Reason / Occasion</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramadan Working Hours"
                  value={overrideForm.reason}
                  onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Target Shift</label>
                <select
                  value={overrideForm.shift}
                  onChange={(e) => setOverrideForm({ ...overrideForm, shift: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                >
                  {safeShifts.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>Start Date</label>
                  <input
                    type="date"
                    required
                    value={overrideForm.date_from}
                    onChange={(e) => setOverrideForm({ ...overrideForm, date_from: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>End Date</label>
                  <input
                    type="date"
                    required
                    value={overrideForm.date_to}
                    onChange={(e) => setOverrideForm({ ...overrideForm, date_to: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowOverrideModal(false)}
                  style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '12px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '6px 14px', borderRadius: '6px', border: 'none', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
