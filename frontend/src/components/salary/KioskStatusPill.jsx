import React, { useState, useEffect, useCallback } from 'react'
import { Wifi, WifiOff, RefreshCw, Cpu, Fingerprint, Clock, AlertTriangle, Layers } from 'lucide-react'
import api from '../../api'

export default function KioskStatusPill({ autoRefresh = true, onToggleAutoRefresh }) {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)
  const [showTooltip, setShowTooltip] = useState(false)
  const [lastRefreshed, setLastRefreshed] = useState(Date.now())

  const fetchStatus = useCallback(async () => {
    try {
      setLoading(true)
      const res = await api.get('/staff-timesheets/kiosk-status/')
      setStatus(res.data)
      setLastRefreshed(Date.now())
    } catch (err) {
      console.error('Failed to fetch kiosk status', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStatus()
    if (!autoRefresh) return
    const interval = setInterval(fetchStatus, 30000)
    return () => clearInterval(interval)
  }, [fetchStatus, autoRefresh])

  const isOnline = status?.is_online || false
  const lastSeenSec = status?.seconds_since_last_seen

  const formatLastSeen = (sec) => {
    if (sec == null) return 'Never'
    if (sec < 60) return `${sec}s ago`
    const mins = Math.floor(sec / 60)
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    return `${hrs}h ago`
  }

  const formatTime = (iso) => {
    if (!iso) return 'None'
    try {
      const d = new Date(iso)
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    } catch {
      return iso
    }
  }

  return (
    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
      {/* Main Pill */}
      <button
        type="button"
        onClick={() => setShowTooltip(!showTooltip)}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          borderRadius: '9999px',
          fontSize: '12px',
          fontWeight: 600,
          border: '1px solid',
          borderColor: isOnline ? '#bbf7d0' : '#fecaca',
          backgroundColor: isOnline ? '#f0fdf4' : '#fef2f2',
          color: isOnline ? '#166534' : '#991b1b',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
        }}
      >
        {/* Pulsing indicator */}
        <span style={{ position: 'relative', display: 'flex', height: '8px', width: '8px' }}>
          {isOnline && (
            <span
              style={{
                position: 'absolute',
                display: 'inline-flex',
                height: '100%',
                width: '100%',
                borderRadius: '9999px',
                backgroundColor: '#22c55e',
                opacity: 0.75,
                animation: 'ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite'
              }}
            />
          )}
          <span
            style={{
              position: 'relative',
              display: 'inline-flex',
              borderRadius: '9999px',
              height: '8px',
              width: '8px',
              backgroundColor: isOnline ? '#16a34a' : '#dc2626'
            }}
          />
        </span>

        {isOnline ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Wifi size={13} />
            <span>Kiosk Online</span>
          </span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <WifiOff size={13} />
            <span>Kiosk Offline</span>
          </span>
        )}

        {status?.pending_sync_count > 0 && (
          <span
            style={{
              padding: '1px 6px',
              borderRadius: '9999px',
              backgroundColor: '#fef3c7',
              color: '#92400e',
              fontSize: '10px',
              fontWeight: 700
            }}
          >
            {status.pending_sync_count} pending
          </span>
        )}
      </button>

      {/* Manual refresh button */}
      <button
        type="button"
        title="Refresh Kiosk Status"
        onClick={fetchStatus}
        disabled={loading}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '28px',
          height: '28px',
          borderRadius: '9999px',
          border: '1px solid #e2e8f0',
          backgroundColor: '#fff',
          color: '#64748b',
          cursor: loading ? 'not-allowed' : 'pointer'
        }}
      >
        <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
      </button>

      {/* Auto-refresh toggle */}
      {onToggleAutoRefresh && (
        <button
          type="button"
          onClick={onToggleAutoRefresh}
          title={autoRefresh ? 'Auto-refresh active (30s)' : 'Auto-refresh paused'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '4px 8px',
            borderRadius: '6px',
            fontSize: '11px',
            border: '1px solid',
            borderColor: autoRefresh ? '#cbd5e1' : '#e2e8f0',
            backgroundColor: autoRefresh ? '#f1f5f9' : '#fff',
            color: autoRefresh ? '#0f172a' : '#94a3b8',
            cursor: 'pointer'
          }}
        >
          <Clock size={11} />
          <span>{autoRefresh ? '30s sync' : 'Manual'}</span>
        </button>
      )}

      {/* Tooltip Card */}
      {showTooltip && status && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 100,
            width: '280px',
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            border: '1px solid #e2e8f0',
            padding: '12px 14px',
            fontSize: '12px',
            color: '#1e293b'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', paddingBottom: '8px', borderBottom: '1px solid #f1f5f9' }}>
            <span style={{ fontWeight: 700, fontSize: '12px' }}>Biometric Kiosk Hardware</span>
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: '4px',
                backgroundColor: isOnline ? '#dcfce7' : '#fee2e2',
                color: isOnline ? '#15803d' : '#b91c1c'
              }}
            >
              {isOnline ? 'HEALTHY' : 'UNREACHABLE'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Device Model:</span>
              <span style={{ fontWeight: 600 }}>{status.device_model || 'MFS110'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>App Version:</span>
              <span style={{ fontWeight: 600 }}>v{status.app_version || '2.0.0'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Scanner Prism:</span>
              <span style={{ fontWeight: 600, color: status.scanner_connected ? '#16a34a' : '#dc2626' }}>
                {status.scanner_connected ? 'Connected (MFS110)' : 'Disconnected'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Last Punch:</span>
              <span style={{ fontWeight: 600 }}>{formatTime(status.last_punch_at)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Last Heartbeat:</span>
              <span style={{ fontWeight: 600 }}>{formatLastSeen(lastSeenSec)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>Offline Queue:</span>
              <span style={{ fontWeight: 600 }}>{status.pending_sync_count || 0} punches</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
