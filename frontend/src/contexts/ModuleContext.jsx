import { createContext, useContext, useState, useEffect } from 'react'

const ModuleContext = createContext(null)

export const MODULES = {
  ACCOUNTING: {
    id: 'accounting',
    name: 'Accounting',
    shortName: 'Accounting',
    icon: 'Receipt',
    color: '#059669',
    description: 'Accounts, Job Orders, Delivery Notes & Financials',
    defaultRoute: '/accounting'
  },
  OFFICEBOOK: {
    id: 'officebook',
    name: 'Office Book',
    shortName: 'Office Book',
    icon: 'BookOpen',
    color: '#f59e0b',
    description: 'Office Ledger, Petty Cash, Enquiries & Planning',
    defaultRoute: '/officebook'
  },
  HR: {
    id: 'hr',
    name: 'HR',
    shortName: 'HR',
    icon: 'Users',
    color: '#7c3aed',
    description: 'Employees, Salary, Payroll & Timesheets',
    defaultRoute: '/salary'
  }
}

export const ModuleProvider = ({ children }) => {
  const [activeModule, setActiveModuleState] = useState(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth <= 768) {
        return 'officebook'
      }
      if (window.location) {
        if (window.location.pathname === '/officebook' || window.location.pathname.startsWith('/officebook/')) {
          return 'officebook'
        }
        if (window.location.pathname.startsWith('/jobs/') && new URLSearchParams(window.location.search).get('from') === 'officebook') {
          return 'officebook'
        }
        if (window.location.pathname === '/salary' || window.location.pathname.startsWith('/salary/') || window.location.pathname === '/hr' || window.location.pathname.startsWith('/hr/')) {
          return 'hr'
        }
        if (
          window.location.pathname === '/accounting' ||
          window.location.pathname.startsWith('/accounting/') ||
          window.location.pathname === '/jobs' ||
          window.location.pathname.startsWith('/jobs/') ||
          window.location.pathname === '/delivery-notes' ||
          window.location.pathname.startsWith('/delivery-notes/') ||
          window.location.pathname === '/invoices' ||
          window.location.pathname.startsWith('/invoices/') ||
          window.location.pathname === '/credit-notes' ||
          window.location.pathname.startsWith('/credit-notes/') ||
          window.location.pathname === '/reports'
        ) {
          return 'accounting'
        }
      }
    }
    const saved = localStorage.getItem('arab_season_active_module')
    return (saved && saved !== 'erp' && saved !== 'cashbook') ? saved : 'officebook'
  })

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 768) {
        setActiveModuleState('officebook')
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const setActiveModule = (moduleId) => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setActiveModuleState('officebook')
      return
    }
    setActiveModuleState(moduleId)
    try {
      localStorage.setItem('arab_season_active_module', moduleId)
    } catch (e) {}
  }

  const currentModuleInfo = MODULES[activeModule.toUpperCase()] || MODULES.OFFICEBOOK

  return (
    <ModuleContext.Provider value={{
      activeModule,
      setActiveModule,
      currentModuleInfo,
      MODULES
    }}>
      {children}
    </ModuleContext.Provider>
  )
}

export const useModule = () => {
  const ctx = useContext(ModuleContext)
  if (!ctx) {
    return {
      activeModule: 'officebook',
      setActiveModule: () => {},
      currentModuleInfo: MODULES.OFFICEBOOK,
      MODULES
    }
  }
  return ctx
}
