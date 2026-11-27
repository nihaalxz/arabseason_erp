import React, { useState, useEffect } from 'react'
import {
  DollarSign, Plus, Edit2, History, AlertTriangle,
  Upload, Download, CheckCircle, Clock, X, Search
} from 'lucide-react'
import api from '../../api'
import { showToast, showError, showConfirm } from '../../utils/swal'
import { isCurrentUserAdmin } from '../../constants/permissions'

export default function OwnerOtRatesTab() {
  const isOwner = isCurrentUserAdmin()
  const [rates, setRates] = useState([])
  const [staffUsers, setStaffUsers] = useState([])
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  // Modal State for setting a rate
  const [showModal, setShowModal] = useState(false)
  const [selectedUser, setSelectedUser] = useState(null)
  const [rateForm, setRateForm] = useState({
    user_id: '',
    hourly_rate: '',
    rest_day_rate: '',
    holiday_rate: '',
    effective_from: new Date().toISOString().split('T')[0],
    note: ''
  })

  // History Drawer State
  const [showHistory, setShowHistory] = useState(false)
  const [historyStaff, setHistoryStaff] = useState(null)
  const [staffHistoryList, setStaffHistoryList] = useState([])

  const loadData = async () => {
    try {
      setLoading(true)
      const [rRes, uRes] = await Promise.all([
        api.get('/employee-ot-rates/'),
        api.get('/staff-timesheets/staff-users/')
      ])
      const rateData = Array.isArray(rRes.data) ? rRes.data : (rRes.data?.results || [])
      const userData = Array.isArray(uRes.data) ? uRes.data : (uRes.data?.results || [])
      setRates(rateData)
      setStaffUsers(userData)
    } catch (err) {
      console.error('Failed to load OT rates', err)
      if (err.response?.status === 403) {
        showError('Access Denied: Owner or Admin role is required to manage OT rates.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isOwner) {
      loadData()
    }
  }, [isOwner])

  if (!isOwner) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        <AlertTriangle size={36} color="#eab308" style={{ margin: '0 auto 12px' }} />
        <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px' }}>Owner Access Restricted</h3>
        <p style={{ fontSize: '13px', color: '#64748b', maxWidth: '400px', margin: '0 auto' }}>
          Overtime pay rates and monetary configurations are strictly restricted to the business owner.
        </p>
      </div>
    )
  }

  const safeRates = Array.isArray(rates) ? rates : []

  const handleOpenSetRate = (user) => {
    setSelectedUser(user)
    const existing = safeRates.find(r => r.user === user.id)
    setRateForm({
      user_id: user.id,
      hourly_rate: existing?.hourly_rate || '',
      rest_day_rate: existing?.rest_day_rate || '',
      holiday_rate: existing?.holiday_rate || '',
      effective_from: new Date().toISOString().split('T')[0],
      note: 'Updated by Owner'
    })
    setShowModal(true)
  }

  const handleSaveRate = async (e) => {
    e.preventDefault()
    if (!rateForm.hourly_rate || Number(rateForm.hourly_rate) <= 0) {
      showError('Please provide a valid hourly rate greater than 0.')
      return
    }

    try {
      // POST creates an immutable effective-dated row without altering past approved timesheets
      await api.post('/employee-ot-rates/', {
        user: rateForm.user_id,
        hourly_rate: rateForm.hourly_rate,
        rest_day_rate: rateForm.rest_day_rate || null,
        holiday_rate: rateForm.holiday_rate || null,
        effective_from: rateForm.effective_from,
        note: rateForm.note
      })

      showToast(`Overtime rate updated for ${selectedUser?.full_name || selectedUser?.username}!`, 'success')
      setShowModal(false)
      loadData()
    } catch (err) {
      showError(err.response?.data?.error || err.response?.data?.hourly_rate?.[0] || 'Failed to save rate.')
    }
  }

  const handleOpenHistory = async (user) => {
    setHistoryStaff(user)
    try {
      const res = await api.get(`/employee-ot-rates/?user=${user.id}`)
      setStaffHistoryList(res.data || [])
      setShowHistory(true)
    } catch (err) {
      showError('Failed to load rate history.')
    }
  }

  // CSV Export
  const handleExportCsv = () => {
    const headers = ['Employee ID', 'Username', 'Full Name', 'Role', 'Current OT Rate (SAR/hr)', 'Effective Date']
    const rows = staffUsers.map(u => {
      const r = safeRates.find(rate => rate.user === u.id)
      return [
        u.id,
        u.username,
        `"${u.full_name || ''}"`,
        u.role || '',
        r?.hourly_rate || 'MISSING',
        r?.effective_from || 'N/A'
      ]
    })
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `ot_rates_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Filtered staff
  const filteredStaff = staffUsers.filter(u => {
    const q = searchTerm.toLowerCase()
    return (u.username?.toLowerCase().includes(q) || u.full_name?.toLowerCase().includes(q) || u.role?.toLowerCase().includes(q))
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Owner Overtime Rates Management</h3>
            <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#eff6ff', color: '#1d4ed8' }}>
              OWNER CONFIDENTIAL
            </span>
          </div>
          <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0' }}>
            Set employee-specific overtime hourly rates (SAR/hr). Rates are effective-dated and snapshot on approval to guarantee pay history immutability.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={handleExportCsv}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#fff',
              fontSize: '12px',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer'
            }}
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', maxWidth: '340px' }}>
        <div style={{ position: 'relative', width: '100%' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search employees..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '7px 10px 7px 32px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '12px'
            }}
          />
        </div>
      </div>

      {/* Staff Rates Table */}
      <div style={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', overflowX: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', backgroundColor: '#f8fafc', color: '#64748b' }}>
              <th style={{ padding: '10px 14px' }}>Employee</th>
              <th style={{ padding: '10px 14px' }}>Role</th>
              <th style={{ padding: '10px 14px' }}>Standard OT Rate (SAR/hr)</th>
              <th style={{ padding: '10px 14px' }}>Rest Day Rate</th>
              <th style={{ padding: '10px 14px' }}>Holiday Rate</th>
              <th style={{ padding: '10px 14px' }}>Effective Date</th>
              <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredStaff.map(u => {
              const currentRate = safeRates.find(r => r.user === u.id)
              const hasRate = !!currentRate && Number(currentRate.hourly_rate) > 0

              return (
                <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{u.full_name || u.username}</span>
                      <span style={{ fontSize: '11px', color: '#64748b' }}>EMP{String(u.id).padStart(3, '0')}</span>
                    </div>
                  </td>

                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#f1f5f9', color: '#475569', fontSize: '11px', fontWeight: 600 }}>
                      {u.role || 'Staff'}
                    </span>
                  </td>

                  <td style={{ padding: '10px 14px' }}>
                    {hasRate ? (
                      <span style={{ fontWeight: 700, color: '#16a34a', fontSize: '13px' }}>
                        {Number(currentRate.hourly_rate).toFixed(2)} SAR/hr
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '4px', backgroundColor: '#fef2f2', color: '#dc2626', fontSize: '11px', fontWeight: 700 }}>
                        <AlertTriangle size={11} />
                        <span>RATE MISSING</span>
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '10px 14px', color: '#475569' }}>
                    {currentRate?.rest_day_rate ? `${Number(currentRate.rest_day_rate).toFixed(2)} SAR` : (hasRate ? `${Number(currentRate.hourly_rate).toFixed(2)} SAR (Default)` : '—')}
                  </td>

                  <td style={{ padding: '10px 14px', color: '#475569' }}>
                    {currentRate?.holiday_rate ? `${Number(currentRate.holiday_rate).toFixed(2)} SAR` : (hasRate ? `${Number(currentRate.hourly_rate).toFixed(2)} SAR (Default)` : '—')}
                  </td>

                  <td style={{ padding: '10px 14px', color: '#64748b', fontSize: '11px' }}>
                    {currentRate?.effective_from || '—'}
                  </td>

                  <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenSetRate(u)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                          backgroundColor: '#fff',
                          color: '#0f172a',
                          fontWeight: 600,
                          fontSize: '11px',
                          cursor: 'pointer'
                        }}
                      >
                        <Edit2 size={11} />
                        <span>{hasRate ? 'Update Rate' : 'Set Rate'}</span>
                      </button>

                      <button
                        type="button"
                        title="View Rate History"
                        onClick={() => handleOpenHistory(u)}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '4px',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#f8fafc',
                          color: '#475569',
                          cursor: 'pointer'
                        }}
                      >
                        <History size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Set Rate Modal */}
      {showModal && selectedUser && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', width: '420px', padding: '22px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <DollarSign size={18} color="#16a34a" />
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                  Set Overtime Rate: {selectedUser.full_name || selectedUser.username}
                </h3>
              </div>
              <button type="button" onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '12px', color: '#64748b', marginBottom: '14px' }}>
              This creates a new effective-dated row. Past approved timesheets remain locked to their historical snapshot.
            </p>

            <form onSubmit={handleSaveRate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Standard Overtime Rate (SAR per Hour) *
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="1"
                  required
                  placeholder="e.g. 15.00"
                  value={rateForm.hourly_rate}
                  onChange={(e) => setRateForm({ ...rateForm, hourly_rate: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>
                    Rest Day Rate (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    placeholder="Leave empty for standard"
                    value={rateForm.rest_day_rate}
                    onChange={(e) => setRateForm({ ...rateForm, rest_day_rate: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>
                    Holiday Rate (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    placeholder="Leave empty for standard"
                    value={rateForm.holiday_rate}
                    onChange={(e) => setRateForm({ ...rateForm, holiday_rate: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Effective From Date
                </label>
                <input
                  type="date"
                  required
                  value={rateForm.effective_from}
                  onChange={(e) => setRateForm({ ...rateForm, effective_from: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Audit Note / Remarks
                </label>
                <input
                  type="text"
                  placeholder="e.g. Annual rate adjustment approved by Owner"
                  value={rateForm.note}
                  onChange={(e) => setRateForm({ ...rateForm, note: e.target.value })}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '12px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '6px 16px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#0f172a',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  Save Effective Rate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Drawer */}
      {showHistory && historyStaff && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', width: '500px', maxHeight: '80vh', overflowY: 'auto', padding: '20px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <History size={16} />
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                  Rate Audit History: {historyStaff.full_name || historyStaff.username}
                </h3>
              </div>
              <button type="button" onClick={() => setShowHistory(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {staffHistoryList.map(h => (
                <div key={h.id} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px', backgroundColor: '#f8fafc', fontSize: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontWeight: 700, color: '#16a34a', fontSize: '13px' }}>
                      {Number(h.hourly_rate).toFixed(2)} SAR/hr
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>
                      Effective: {h.effective_from} {h.effective_to ? `to ${h.effective_to}` : '(Current)'}
                    </span>
                  </div>
                  {h.note && <div style={{ color: '#475569', fontSize: '11px' }}>{h.note}</div>}
                  <div style={{ color: '#94a3b8', fontSize: '10px', marginTop: '4px' }}>
                    Set by: {h.set_by_username || 'Admin'} on {h.set_at ? new Date(h.set_at).toLocaleDateString() : ''}
                  </div>
                </div>
              ))}
              {staffHistoryList.length === 0 && (
                <div style={{ textAlign: 'center', padding: '20px', color: '#94a3b8' }}>
                  No historical rate changes recorded.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
