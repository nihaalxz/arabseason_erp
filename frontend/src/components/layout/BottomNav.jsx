import React, { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { 
  LayoutDashboard, Briefcase, Users, Layers, MoreHorizontal, 
  CreditCard, Receipt, Banknote, BookOpen, Settings, FileText, FileBarChart
} from '../icons'
import { MessageSquareQuote } from 'lucide-react'
import { useModule } from '../../contexts/ModuleContext'
import { useWorkspace } from '../../contexts/WorkspaceContext'
import api from '../../api'

const BottomNav = ({ onOpenMore, currentUser }) => {
  const location = useLocation()
  const searchParams = new URLSearchParams(location.search)
  const currentTab = searchParams.get('tab')
  const { activeModule } = useModule()
  const { isFeatureVisible, isMinimalist } = useWorkspace()

  // Cashbook module uses native full-screen app views without bottom navigation
  // Also hide on document builder / editor pages so bottom action toolbars are never obscured
  const isBuilderPage = 
    location.pathname.endsWith('/new') || 
    location.pathname.includes('/edit') ||
    location.pathname.startsWith('/invoices/new') ||
    location.pathname.startsWith('/quotations/new') ||
    location.pathname.startsWith('/accounting/quotations/new') ||
    location.pathname.startsWith('/credit-notes/new') ||
    location.pathname.startsWith('/delivery-notes/new') ||
    location.pathname.startsWith('/estimations/new') ||
    location.pathname.startsWith('/accounting/estimations/new') ||
    location.pathname.startsWith('/jobs/new')

  if (location.pathname === '/officebook' || location.pathname.startsWith('/officebook/') || isBuilderPage) {
    return null
  }

  const checkIsActive = (itemPath) => {
    if (itemPath === '/accounting') {
      return location.pathname === '/accounting'
    }
    if (itemPath === '/reports') {
      return location.pathname === '/reports'
    }
    if (itemPath.startsWith('/officebook')) {
      return location.pathname === '/officebook'
    }
    return location.pathname === itemPath || location.pathname.startsWith(itemPath + '/')
  }

  let navItems = []

  if (activeModule === 'officebook') {
    navItems = [
      { name: 'Office Books', path: '/officebook?view=books', icon: BookOpen },
      { name: 'Enquiries', path: '/officebook?tab=enquiries', icon: MessageSquareQuote },
      { name: 'Planning', path: '/officebook?tab=planning', icon: Layers },
      { name: 'Reports', path: '/reports', icon: Receipt },
    ]
  } else if (activeModule === 'hr') {
    navItems = [
      { name: 'Salary', path: '/salary', icon: Banknote },
    ]
  } else {
    navItems = [
      { name: 'Dashboard', path: '/accounting', icon: LayoutDashboard },
      { name: 'Jobs', path: '/jobs', icon: Briefcase },
      { name: 'Invoices', path: '/invoices', icon: Receipt },
      { name: 'Reports', path: '/reports', icon: FileBarChart },
    ]
  }

  const MODULE_PATH_KEY = {
    '/accounting': 'accounting',
    '/accounting/customers': 'customers',
    '/accounting/vendors': 'vendors',
    '/accounting/estimations': 'estimations',
    '/accounting/quotations': 'quotations',
    '/officebook?tab=enquiries': 'enquiries',
    '/officebook?tab=planning': 'planning',
    '/jobs': 'jobs',
    '/invoices': 'invoices',
    '/officebook': 'cashbook',
    '/officebook?view=books': 'cashbook',
    '/reports': 'reports',
  }

  const visibleNavItems = navItems.filter(item => {
    if (item.path === '/accounting') return true
    const k = MODULE_PATH_KEY[item.path]
    return k ? isFeatureVisible(k) : true
  })

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile Bottom Navigation">
      <div className="mobile-bottom-nav-inner">
        {visibleNavItems.map((item) => {
          const isActive = checkIsActive(item.path)
          const Icon = item.icon

          return (
            <Link
              key={item.path}
              to={item.path}
              className={`mobile-nav-tab ${isActive ? 'active' : ''}`}
            >
              <div className="mobile-nav-icon-wrap" style={{ position: 'relative' }}>
                <Icon size={20} strokeWidth={isActive ? 2.3 : 1.8} />
              </div>
              <span className="mobile-nav-label">{item.name}</span>
            </Link>
          )
        })}

        {/* 5th Action: More Options / Drawer */}
        <button
          type="button"
          onClick={onOpenMore}
          className="mobile-nav-tab mobile-nav-more-btn"
          aria-label="More navigation options"
        >
          <div className="mobile-nav-icon-wrap">
            <MoreHorizontal size={20} strokeWidth={1.8} />
          </div>
          <span className="mobile-nav-label">More</span>
        </button>
      </div>
    </nav>
  )
}

export default BottomNav
