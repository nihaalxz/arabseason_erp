import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { 
  Bell, Sun, Moon, LogOut, Check, X, Banknote, User, History
} from 'lucide-react';
import api from '../../../api';
import { resolveNotificationRoute } from '../../../utils/notificationRoute';

const TopBar = ({
  currentUser = null,
  onSearchClick = null,
  onNotificationClick = null,
  onProfileClick = null,
  onOpenMyHistory = null,
  onLogout = null,
  isDarkMode = false,
  onToggleTheme = null,
  unreadCount: propUnreadCount = 0,
  avatarUrl = null,
  className = '',
  style = {}
}) => {
  const navigate = useNavigate();
  const [showProfile, setShowProfile] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [approvingId, setApprovingId] = useState(null);

  const profileRef = useRef(null);
  const notifRef = useRef(null);
  const profileDropdownRef = useRef(null);
  const notifDropdownRef = useRef(null);
  const [profilePos, setProfilePos] = useState({ top: 64, left: 16 });
  const [notifPos, setNotifPos] = useState({ top: 64, right: 16 });

  const userInitials = (currentUser?.username || currentUser?.email || 'AS').slice(0, 2).toUpperCase();
  const displayName = currentUser?.first_name
    ? `${currentUser.first_name} ${currentUser.last_name || ''}`.trim()
    : (currentUser?.username ? (currentUser.username.charAt(0).toUpperCase() + currentUser.username.slice(1)) : 'User');
  const displayRole = (currentUser?.role === 'Admin' || currentUser?.is_admin || currentUser?.is_superuser)
    ? 'Super User'
    : (currentUser?.role || 'Staff User');

  const fetchNotifications = useCallback(async () => {
    try {
      setNotifLoading(true);
      const res = await api.get('notifications/', { params: { page_size: 20 } });
      const data = res.data?.results || res.data || [];
      setNotifications(Array.isArray(data) ? data : []);
    } catch (err) {
      // non-critical
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target) &&
        (!profileDropdownRef.current || !profileDropdownRef.current.contains(event.target))
      ) {
        setShowProfile(false);
      }
      if (
        notifRef.current &&
        !notifRef.current.contains(event.target) &&
        (!notifDropdownRef.current || !notifDropdownRef.current.contains(event.target))
      ) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const unreadCount = notifications.length > 0
    ? notifications.filter(n => !n.is_read).length
    : propUnreadCount;

  const handleMarkAllRead = async () => {
    try {
      await api.post('notifications/mark_all_read/');
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    } catch (err) {}
  };

  const handleApproveEntry = async (notification) => {
    const entryId = notification.action_data?.entry_id;
    if (!entryId) return;
    setApprovingId(notification.id);
    try {
      await api.post(`cashbook-entries/${entryId}/approve/`);
      await api.post(`notifications/${notification.id}/mark_read/`);
      setNotifications(prev => prev.map(n =>
        n.id === notification.id ? { ...n, is_read: true, action_taken: 'approved' } : n
      ));
      window.dispatchEvent(new CustomEvent('petty-cash-updated'));
    } catch (err) {
      console.error('Approve failed:', err);
      alert(err.response?.data?.detail || 'Failed to approve petty cash entry.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleRejectEntry = async (notification) => {
    const entryId = notification.action_data?.entry_id;
    if (!entryId) return;
    setApprovingId(notification.id);
    try {
      await api.post(`cashbook-entries/${entryId}/reject/`);
      await api.post(`notifications/${notification.id}/mark_read/`);
      setNotifications(prev => prev.map(n =>
        n.id === notification.id ? { ...n, is_read: true, action_taken: 'rejected' } : n
      ));
      window.dispatchEvent(new CustomEvent('petty-cash-updated'));
    } catch (err) {
      console.error('Reject failed:', err);
      alert(err.response?.data?.detail || 'Failed to reject petty cash entry.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleJobCancelResponse = async (notification, action) => {
    const jobId = notification.action_data?.job_order_id || notification.action_data?.job_id;
    if (!jobId) return;
    setApprovingId(notification.id);
    try {
      const endpoint = action === 'approve' ? 'approve-cancellation' : 'reject-cancellation';
      await api.post(`job-orders/${jobId}/${endpoint}/`);
      await api.post(`notifications/${notification.id}/mark_read/`).catch(() => {});
      setNotifications(prev => prev.map(n =>
        n.id === notification.id ? { ...n, is_read: true, action_taken: action === 'approve' ? 'approved' : 'rejected' } : n
      ));
      window.dispatchEvent(new CustomEvent('app:refresh'));
      window.dispatchEvent(new CustomEvent('refresh-cash-ledger'));
    } catch (err) {
      console.error('Job cancellation response failed:', err);
      alert(err.response?.data?.error || err.response?.data?.detail || 'Failed to respond to cancellation request.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleNotificationNavigate = (notif) => {
    if (!notif) return;
    if (!notif.is_read) {
      setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, is_read: true } : n));
      api.post(`notifications/${notif.id}/mark_read/`).catch(() => {});
    }
    setShowNotifications(false);
    const targetRoute = resolveNotificationRoute(notif, true);
    navigate(targetRoute);
  };

  const formatNotifTime = (timestamp) => {
    if (!timestamp) return '';
    const diff = (Date.now() - new Date(timestamp)) / 1000;
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const handleAvatarClick = (e) => {
    if (typeof onProfileClick === 'function' && onProfileClick.length > 0) {
      onProfileClick(e);
    } else {
      if (profileRef.current) {
        const rect = profileRef.current.getBoundingClientRect();
        setProfilePos({
          top: rect.bottom + 8,
          left: Math.max(12, rect.left)
        });
      }
      setShowProfile(prev => !prev);
      setShowNotifications(false);
    }
  };

  const handleBellClick = (e) => {
    if (typeof onNotificationClick === 'function' && onNotificationClick.length > 0) {
      onNotificationClick(e);
    } else {
      if (notifRef.current) {
        const rect = notifRef.current.getBoundingClientRect();
        setNotifPos({
          top: rect.bottom + 8,
          right: Math.max(12, window.innerWidth - rect.right)
        });
      }
      setShowNotifications(prev => {
        const next = !prev;
        if (next) fetchNotifications();
        return next;
      });
      setShowProfile(false);
    }
  };

  const handleLogoutClick = () => {
    setShowProfile(false);
    if (typeof onLogout === 'function') {
      onLogout();
    } else {
      localStorage.clear();
      window.location.href = '/login';
    }
  };

  return (
    <header 
      className={`cred-topbar ${className} ${(showProfile || showNotifications) ? 'has-open-dropdown' : ''}`} 
      style={{ 
        position: 'relative',
        zIndex: (showProfile || showNotifications) ? 1050 : 70,
        background: 'var(--bg)',
        ...style 
      }}
    >
      {/* Dimmed Underlay Backdrop for Profile & Notification dropdowns (Portaled to body to never distort layout) */}
      {(showProfile || showNotifications) && typeof document !== 'undefined' && createPortal(
        <div 
          className="cred-topbar-underlay"
          onClick={(e) => {
            e.stopPropagation();
            setShowProfile(false);
            setShowNotifications(false);
          }}
          onTouchStart={(e) => {
            e.stopPropagation();
            setShowProfile(false);
            setShowNotifications(false);
          }}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100%',
            height: '100%',
            zIndex: 9990,
            background: isDarkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.2)',
            animation: 'credUnderlayFadeIn 0.15s ease-out',
            cursor: 'pointer'
          }}
        />,
        document.body
      )}

      {/* 1. Left Avatar with Thin Ring and Red Dot */}
      <div ref={profileRef} style={{ position: 'relative', zIndex: showProfile ? 9999 : 1 }}>
        <div 
          className="cred-avatar-wrap" 
          onClick={handleAvatarClick}
          role="button"
          tabIndex={0}
          aria-label="Profile"
          style={{ cursor: 'pointer' }}
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt="User Avatar" className="cred-avatar" />
          ) : (
            <div className="cred-avatar">{userInitials}</div>
          )}
          <span className="cred-avatar-dot" />
        </div>

        {/* User Profile Dropdown / Card (Portaled above underlay so Sign Out is always clickable on mobile) */}
        {showProfile && typeof document !== 'undefined' && createPortal(
          <div 
            ref={profileDropdownRef}
            className="cred-profile-dropdown"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${profilePos.top}px`,
              left: `${profilePos.left}px`,
              width: '260px',
              maxWidth: '85vw',
              background: isDarkMode ? '#121417' : '#FFFFFF',
              border: isDarkMode ? '1px solid #232528' : '1px solid #E5E7EB',
              borderRadius: '16px',
              boxShadow: isDarkMode ? '0 16px 40px rgba(0,0,0,0.8)' : '0 12px 32px rgba(0,0,0,0.12)',
              padding: '12px',
              zIndex: 10000,
              animation: 'credTopBarFadeDown 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            {/* Header / Info */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              paddingBottom: '10px',
              marginBottom: '8px',
              borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #F1F5F9'
            }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: isDarkMode ? '#232528' : '#0A0A0A',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '13px',
                flexShrink: 0
              }}>
                {userInitials}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: isDarkMode ? '#F4F4F5' : '#0A0A0A',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {displayName}
                </div>
                <div style={{
                  fontSize: '11px',
                  color: 'var(--text-muted, #8C8C8C)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {currentUser?.email || displayRole}
                </div>
              </div>
            </div>

            {/* My History & Sign Out */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <button
                type="button"
                onClick={() => {
                  setShowProfile(false);
                  if (onOpenMyHistory) {
                    onOpenMyHistory();
                  } else {
                    navigate('/officebook?tab=my_history');
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'none',
                  border: 'none',
                  color: isDarkMode ? '#F4F4F5' : '#0A0A0A',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  transition: 'background-color 0.15s ease'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? 'rgba(255, 255, 255, 0.08)' : '#F5F5F5'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <History size={15} />
                <span>My History</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutClick}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'none',
                  border: 'none',
                  color: '#DC2626',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  transition: 'background-color 0.15s ease'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isDarkMode ? 'rgba(220, 38, 38, 0.1)' : '#FEF2F2'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <LogOut size={15} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>

      {/* 2. Theme Toggle, Search and Notifications */}
      <div className="cred-topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {onToggleTheme && (
          <button
            type="button"
            className="cred-icon-btn"
            id="cred-mobile-theme-toggle"
            data-testid="cred-theme-toggle"
            onClick={onToggleTheme}
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label="Toggle theme"
          >
            {isDarkMode ? <Sun size={18} strokeWidth={1.5} /> : <Moon size={18} strokeWidth={1.5} />}
          </button>
        )}



        {/* Notifications Button & Dropdown */}
        <div ref={notifRef} style={{ position: 'relative', zIndex: showNotifications ? 9999 : 1 }}>
          <button
            type="button"
            className="cred-icon-btn"
            onClick={handleBellClick}
            aria-label="Notifications"
          >
            <Bell size={18} strokeWidth={1.5} />
            {unreadCount > 0 && (
              <span className="cred-badge-num">{unreadCount > 99 ? '99+' : unreadCount}</span>
            )}
          </button>

          {showNotifications && typeof document !== 'undefined' && createPortal(
            <div 
              ref={notifDropdownRef}
              className="cred-notifications-dropdown"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: `${notifPos.top}px`,
                right: `${notifPos.right}px`,
                width: '320px',
                maxWidth: '90vw',
                maxHeight: '440px',
                overflowY: 'auto',
                background: isDarkMode ? '#121417' : '#FFFFFF',
                border: isDarkMode ? '1px solid #232528' : '1px solid #E5E7EB',
                borderRadius: '16px',
                boxShadow: isDarkMode ? '0 16px 40px rgba(0,0,0,0.8)' : '0 12px 32px rgba(0,0,0,0.12)',
                zIndex: 10000,
                animation: 'credTopBarFadeDown 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {/* Header */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px 10px',
                borderBottom: isDarkMode ? '1px solid #232528' : '1px solid #F1F5F9',
                position: 'sticky',
                top: 0,
                background: isDarkMode ? '#121417' : '#FFFFFF',
                zIndex: 1
              }}>
                <span style={{ fontWeight: 700, fontSize: '13px', color: isDarkMode ? '#F4F4F5' : '#0A0A0A' }}>
                  Notifications
                  {unreadCount > 0 && (
                    <span style={{
                      background: '#EF4444',
                      color: '#FFFFFF',
                      borderRadius: '999px',
                      fontSize: '10.5px',
                      padding: '1px 6px',
                      marginLeft: '6px',
                      fontWeight: 700
                    }}>
                      {unreadCount}
                    </span>
                  )}
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '11.5px',
                      color: 'var(--primary, #5B4BDB)',
                      cursor: 'pointer',
                      fontWeight: 600,
                      padding: 0
                    }}
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {/* Items List */}
              <div style={{ overflowY: 'auto', flex: 1 }}>
                {notifLoading && notifications.length === 0 ? (
                  <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: '12.5px', color: 'var(--text-muted, #8C8C8C)' }}>
                    Loading notifications…
                  </div>
                ) : notifications.length === 0 ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', fontSize: '12.5px', color: 'var(--text-muted, #8C8C8C)' }}>
                    <Bell size={24} style={{ display: 'block', margin: '0 auto 8px', opacity: 0.4 }} />
                    No notifications yet
                  </div>
                ) : (
                  notifications.map(notif => {
                    const isPettyCash = notif.notification_type === 'petty_cash_approval';
                    const isJobCancelRequest = notif.notification_type === 'job_order_cancel_request' || notif.action_type === 'approve_job_cancel';
                    const isPending = !notif.action_taken || notif.action_taken === 'pending';
                    const isApproving = approvingId === notif.id;

                    return (
                      <div 
                        key={notif.id}
                        onClick={() => handleNotificationNavigate(notif)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNotificationNavigate(notif); } }}
                        style={{
                          padding: '10px 14px',
                          borderBottom: isDarkMode ? '1px solid #1A1C20' : '1px solid #F1F5F9',
                          background: notif.is_read ? 'transparent' : (isDarkMode ? 'rgba(59, 130, 246, 0.08)' : 'rgba(59, 130, 246, 0.05)'),
                          transition: 'background-color 0.15s ease',
                          cursor: 'pointer'
                        }}
                      >
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                          <div style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: isPettyCash ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                            color: isPettyCash ? '#F59E0B' : '#3B82F6'
                          }}>
                            {isPettyCash ? <Banknote size={14} /> : <Bell size={14} />}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{
                              fontWeight: 600,
                              fontSize: '12px',
                              color: isDarkMode ? '#F4F4F5' : '#0A0A0A',
                              marginBottom: '2px'
                            }}>
                              {notif.title}
                            </div>
                            <div style={{
                              fontSize: '11.5px',
                              lineHeight: 1.4,
                              color: 'var(--text-muted, #8C8C8C)',
                              marginBottom: '4px'
                            }}>
                              {notif.message}
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted, #8C8C8C)' }}>
                              {formatNotifTime(notif.created_at)}
                            </div>

                            {/* Approval actions if petty cash request */}
                            {isPettyCash && isPending && (
                              <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={isApproving}
                                  onClick={(e) => { e.stopPropagation(); handleApproveEntry(notif); }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#10B981',
                                    color: '#FFFFFF',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: isApproving ? 'wait' : 'pointer'
                                  }}
                                >
                                  <Check size={11} /> OK
                                </button>
                                <button
                                  type="button"
                                  disabled={isApproving}
                                  onClick={(e) => { e.stopPropagation(); handleRejectEntry(notif); }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid #FECACA',
                                    background: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                                    color: '#EF4444',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: isApproving ? 'wait' : 'pointer'
                                  }}
                                >
                                  <X size={11} /> Reject
                                </button>
                              </div>
                            )}
                            {isJobCancelRequest && isPending && (
                              <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={isApproving}
                                  onClick={(e) => { e.stopPropagation(); handleJobCancelResponse(notif, 'approve'); }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#10B981',
                                    color: '#FFFFFF',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: isApproving ? 'wait' : 'pointer'
                                  }}
                                >
                                  <Check size={11} /> Accept Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isApproving}
                                  onClick={(e) => { e.stopPropagation(); handleJobCancelResponse(notif, 'reject'); }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid #FECACA',
                                    background: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                                    color: '#EF4444',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: isApproving ? 'wait' : 'pointer'
                                  }}
                                >
                                  <X size={11} /> Reject
                                </button>
                              </div>
                            )}
                            {(isPettyCash || isJobCancelRequest) && notif.action_taken === 'approved' && (
                              <span style={{ fontSize: '11px', color: '#10B981', fontWeight: 600, marginTop: '4px', display: 'block' }}>
                                {isJobCancelRequest ? '✓ Cancellation Accepted' : '✓ Approved'}
                              </span>
                            )}
                            {(isPettyCash || isJobCancelRequest) && notif.action_taken === 'rejected' && (
                              <span style={{ fontSize: '11px', color: '#EF4444', fontWeight: 600, marginTop: '4px', display: 'block' }}>
                                {isJobCancelRequest ? '✗ Cancellation Rejected' : '✗ Rejected'}
                              </span>
                            )}
                          </div>
                          {!notif.is_read && (
                            <div style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: '#3B82F6',
                              flexShrink: 0,
                              marginTop: '4px'
                            }} />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>,
            document.body
          )}
        </div>
      </div>

      <style>{`
        @keyframes credTopBarFadeDown {
          from {
            opacity: 0;
            transform: translateY(-6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes credUnderlayFadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
      `}</style>
    </header>
  );
};

export default TopBar;
