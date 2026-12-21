import { useCallback } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import AppShell from './AppShell'
import { useTheme } from '../../../contexts/ThemeContext'

/**
 * Shared Office Book AppShell wrapper for inner detail pages
 * (JobOrderDetail, VendorDetail, CustomerDetail) opened within Office Book.
 */
export default function OfficebookDetailShell({
  currentUser = null,
  isMobile = false,
  activeTab = 'ledger',
  onRefresh = () => {},
  isRefreshing = false,
  children,
}) {
  const navigate = useNavigate()
  const outletCtx = useOutletContext() || {}
  const { isDarkMode } = useTheme()
  const resolvedUser = outletCtx.currentUser || currentUser

  const handleOfficebookNav = useCallback((dest, extraParams = {}) => {
    if (dest === 'HOME' || dest === 'home' || dest === 'ledger') {
      navigate('/officebook?tab=ledger')
    } else if (dest === 'BOOKS' || dest === 'books') {
      const bId = extraParams?.book || extraParams?.bookId
      navigate(bId ? `/officebook?tab=books&book=${encodeURIComponent(bId)}` : '/officebook?tab=books')
    } else if (dest === 'OVERVIEW' || dest === 'bank_dashboard') {
      navigate('/officebook?tab=bank_dashboard')
    } else if (dest === 'MORE' || dest === 'more') {
      navigate(isMobile ? '/officebook?tab=more' : '/officebook?tab=ledger')
    } else {
      navigate(`/officebook?tab=${encodeURIComponent(dest)}`)
    }
  }, [navigate, isMobile])

  return (
    <AppShell
      currentUser={resolvedUser}
      isMobile={isMobile}
      activeDestination="MORE"
      activeTab={activeTab}
      onSelectDestination={handleOfficebookNav}
      onNavigate={handleOfficebookNav}
      onQuickAdd={() => navigate('/officebook?tab=ledger')}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
      isDarkMode={outletCtx.isDarkMode ?? isDarkMode}
      onToggleTheme={outletCtx.onToggleTheme || (() => {})}
      onOpenMembers={() => navigate('/accounting/users')}
      onOpenRecycleBin={() => navigate('/officebook?tab=recycle_bin')}
      topBarProps={{
        currentUser: resolvedUser,
        isDarkMode: outletCtx.isDarkMode ?? isDarkMode,
        onToggleTheme: outletCtx.onToggleTheme,
        onLogout: outletCtx.onLogout,
      }}
    >
      {children}
    </AppShell>
  )
}
