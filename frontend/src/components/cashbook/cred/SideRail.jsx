import React, { useState, useEffect } from 'react';
import { 
  BookText, 
  LayoutDashboard, 
  Receipt, 
  Users, 
  UserCheck,
  Building2, 
  HardHat, 
  Briefcase, 
  Landmark, 
  Library, 
  PanelLeftClose, 
  PanelLeftOpen,
  ChevronDown,
  LineChart,
  TrendingUp,
  BarChart3,
  MessageSquareQuote,
  Layers,
  History
} from 'lucide-react';
import { isUserAdmin, isUserCashStaff, canAccessPermission } from '../../../constants/permissions';

/**
 * SideRail
 * Fixed black sidebar for desktop Cashbook with expandable submenus.
 * - Starts with section MENU: items in exact order:
 *   cash ledger, dashboard, expenses, customers, vendors, labour, job orders, accounts, books
 * - Submenus for:
 *   - Customers -> customers, customer chart
 *   - Vendors -> vendors, vendor price chart
 *   - Labour -> labour, labour chart
 * - Bottom: 36px rounded 12px icon-only collapse toggle (PanelLeftClose / PanelLeftOpen)
 * - Collapsed mode: icons with tooltips
 */
const SideRail = ({
  currentUser = null,
  activeTab = 'ledger',
  onNavigate = () => {},
  onCreateBook = () => {},
  books = [],
  selectedBook = null,
  selectedBookId = null,
  counts = {},
  isCollapsed = false,
  onToggleCollapse = () => {},
  className = '',
  style = {}
}) => {
  const user = currentUser || (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch (e) {
      return {};
    }
  })();
  const isAdmin = isUserAdmin(user);
  const isCashStaff = isUserCashStaff(user);
  const accessList = (user?.access_list || []).map(x => String(x).toLowerCase());

  const canAccessMenuItem = (key) => {
    if (isAdmin) return true;
    if (key === 'ledger') {
      return canAccessPermission(user, 'cashbook');
    }
    if (key === 'bank_dashboard' || key === 'books') {
      return !isCashStaff && accessList.includes('cashbook');
    }
    if (key === 'expenses') {
      return canAccessPermission(user, 'expenses');
    }
    if (key === 'customers') {
      return canAccessPermission(user, 'customers');
    }
    if (key === 'vendors') {
      return canAccessPermission(user, 'vendors');
    }
    if (key === 'labour') {
      return canAccessPermission(user, 'labour');
    }
    if (key === 'salesmen') {
      return canAccessPermission(user, 'salesmen');
    }
    if (key === 'job_orders') {
      return canAccessPermission(user, 'jobs');
    }
    if (key === 'enquiries') {
      return canAccessPermission(user, 'enquiries');
    }
    if (key === 'planning') {
      return canAccessPermission(user, 'planning');
    }
    if (key === 'bank_accounts') {
      return canAccessPermission(user, 'banks');
    }
    return false;
  };

  const [expandedKeys, setExpandedKeys] = useState(() => {
    const initial = {};
    if (activeTab === 'customers' || activeTab === 'customer_chart') initial['customers'] = true;
    if (activeTab === 'vendors' || activeTab === 'vendor_price_chart') initial['vendors'] = true;
    if (activeTab === 'labour' || activeTab === 'labour_chart') initial['labour'] = true;
    if (activeTab === 'job_orders' || activeTab === 'jobs' || activeTab === 'assigned_job_orders') initial['job_orders'] = true;
    return initial;
  });

  // Automatically keep parent submenu expanded when its child is active
  useEffect(() => {
    if (activeTab === 'customers' || activeTab === 'customer_chart') {
      setExpandedKeys(prev => ({ ...prev, customers: true }));
    } else if (activeTab === 'vendors' || activeTab === 'vendor_price_chart') {
      setExpandedKeys(prev => ({ ...prev, vendors: true }));
    } else if (activeTab === 'labour' || activeTab === 'labour_chart') {
      setExpandedKeys(prev => ({ ...prev, labour: true }));
    } else if (activeTab === 'job_orders' || activeTab === 'jobs' || activeTab === 'assigned_job_orders') {
      setExpandedKeys(prev => ({ ...prev, job_orders: true }));
    }
  }, [activeTab]);

  const toggleExpand = (key, e) => {
    if (e) e.stopPropagation();
    setExpandedKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const allMenuItems = [
    { 
      key: 'ledger', 
      label: 'Office Ledger', 
      icon: BookText, 
      isActive: activeTab === 'ledger' || activeTab === 'home' || activeTab === 'cash_ledger',
      isExactActive: activeTab === 'ledger' || activeTab === 'cash_ledger'
    },
    { 
      key: 'bank_dashboard', 
      label: 'Dashboard', 
      icon: LayoutDashboard, 
      isActive: activeTab === 'bank_dashboard' || activeTab === 'overview',
      isExactActive: activeTab === 'bank_dashboard' || activeTab === 'overview'
    },
    { 
      key: 'expenses', 
      label: 'Expenses', 
      icon: Receipt, 
      count: counts.expenses ?? null, 
      isActive: activeTab === 'expenses',
      isExactActive: activeTab === 'expenses'
    },
    { 
      key: 'customers', 
      label: 'Customers', 
      icon: Users, 
      count: counts.customers ?? null, 
      isActive: activeTab === 'customers' || activeTab === 'customer_chart',
      isExactActive: activeTab === 'customers',
      children: [
        { key: 'customer_chart', label: 'Customer Chart', icon: LineChart, isActive: activeTab === 'customer_chart' }
      ]
    },
    { 
      key: 'vendors', 
      label: 'Vendors', 
      icon: Building2, 
      count: counts.vendors ?? null, 
      isActive: activeTab === 'vendors' || activeTab === 'vendor_price_chart' || activeTab === 'vendor_chart',
      isExactActive: activeTab === 'vendors',
      children: [
        { key: 'vendor_price_chart', label: 'Vendor Chart', icon: TrendingUp, isActive: activeTab === 'vendor_price_chart' || activeTab === 'vendor_chart' }
      ]
    },
    { 
      key: 'labour', 
      label: 'Labour', 
      icon: HardHat, 
      count: counts.labour ?? null, 
      isActive: activeTab === 'labour' || activeTab === 'labour_chart',
      isExactActive: activeTab === 'labour',
      children: [
        { key: 'labour_chart', label: 'Labour Chart', icon: BarChart3, isActive: activeTab === 'labour_chart' }
      ]
    },
    { 
      key: 'salesmen', 
      label: 'Salesmen', 
      icon: UserCheck, 
      count: counts.salesmen ?? null, 
      isActive: activeTab === 'salesmen',
      isExactActive: activeTab === 'salesmen'
    },
    { 
      key: 'job_orders', 
      label: 'Job Orders', 
      icon: Briefcase, 
      count: counts.jobOrders ?? null, 
      isActive: activeTab === 'job_orders' || activeTab === 'jobs' || activeTab === 'assigned_job_orders',
      isExactActive: activeTab === 'job_orders' || activeTab === 'jobs',
      children: [
        { key: 'assigned_job_orders', label: 'Assigned Job Orders', icon: History, isActive: activeTab === 'assigned_job_orders' }
      ]
    },
    { 
      key: 'enquiries', 
      label: 'Enquiries', 
      icon: MessageSquareQuote, 
      count: counts.enquiries ?? null, 
      isActive: activeTab === 'enquiries',
      isExactActive: activeTab === 'enquiries'
    },
    { 
      key: 'planning', 
      label: 'Project Planning', 
      icon: Layers, 
      isActive: activeTab === 'planning',
      isExactActive: activeTab === 'planning'
    },
    { 
      key: 'bank_accounts', 
      label: 'Accounts', 
      icon: Landmark, 
      count: counts.accounts ?? null, 
      isActive: activeTab === 'bank_accounts' || activeTab === 'accounts',
      isExactActive: activeTab === 'bank_accounts' || activeTab === 'accounts'
    },
    { 
      key: 'books', 
      label: 'Office Books', 
      icon: Library, 
      count: books.length, 
      isActive: activeTab === 'books' || activeTab === 'book',
      isExactActive: activeTab === 'books' || activeTab === 'book'
    },
  ];

  const menuItems = allMenuItems.filter(item => canAccessMenuItem(item.key));

  return (
    <aside 
      className={`cred-desktop-sidebar ${isCollapsed ? 'is-collapsed' : ''} ${className}`}
      style={{
        width: isCollapsed ? '76px' : '240px',
        minWidth: isCollapsed ? '76px' : '240px',
        background: 'var(--black, #0A0A0A)',
        borderRight: '1px solid rgba(255, 255, 255, 0.08)',
        position: 'fixed',
        top: '50px',
        bottom: 0,
        left: 0,
        zIndex: 900,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        overflow: 'hidden',
        transition: 'width 0.2s cubic-bezier(0.16, 1, 0.3, 1), min-width 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        userSelect: 'none',
        ...style
      }}
      aria-label="Office Book Navigation"
    >
      {/* Top Header: simple "MENU" title matching Accounts sidebar */}
      {!isCollapsed ? (
        <div
          className="sidebar-menu-header"
          style={{
            fontSize: '11px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.14em',
            color: '#8C8C8C',
            padding: '16px 14px 6px',
            flexShrink: 0
          }}
        >
          MENU
        </div>
      ) : (
        <div style={{ height: '14px', flexShrink: 0 }} />
      )}

      {/* MIDDLE NAVIGATION */}
      <div 
        className="sidebar-nav"
        style={{ 
          flex: '1 1 0%', 
          overflowY: 'auto', 
          overflowX: 'hidden',
          padding: isCollapsed ? '8px 6px 60px' : '8px 8px 60px',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          scrollbarWidth: 'none',
          msOverflowStyle: 'none'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            {menuItems.map((item) => {
              const Icon = item.icon;
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const isExpanded = Boolean(expandedKeys[item.key]);

              return (
                <div key={item.key} style={{ display: 'flex', flexDirection: 'column' }}>
                  <button
                    type="button"
                    className={`cred-side-nav-item ${item.isExactActive ? 'is-active' : ''}`}
                    onClick={() => {
                      onNavigate(item.key);
                      if (hasChildren && !isCollapsed) {
                        setExpandedKeys(prev => ({ ...prev, [item.key]: true }));
                      }
                    }}
                    title={item.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: isCollapsed ? 'center' : 'space-between',
                      gap: isCollapsed ? 0 : '10px',
                      padding: isCollapsed ? '10px 0' : '9px 12px',
                      borderRadius: '12px',
                      background: item.isExactActive ? '#1A1A1A' : 'transparent',
                      color: item.isActive ? '#FFFFFF' : '#9A9A9A',
                      border: 'none',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      fontSize: '13px',
                      fontWeight: item.isExactActive ? 500 : item.isActive ? 500 : 400,
                      whiteSpace: 'nowrap',
                      textDecoration: 'none',
                      transition: 'all 0.15s ease',
                      position: 'relative',
                      width: '100%',
                      boxSizing: 'border-box',
                      zIndex: 1
                    }}
                    onMouseEnter={(e) => {
                      if (!item.isExactActive) {
                        e.currentTarget.style.background = '#141414';
                        e.currentTarget.style.color = '#FFFFFF';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!item.isExactActive) {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.color = item.isActive ? '#FFFFFF' : '#9A9A9A';
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: isCollapsed ? 'none' : 1 }}>
                      <Icon
                        size={17}
                        strokeWidth={item.isActive ? 2.2 : 1.6}
                        style={{
                          minWidth: '17px',
                          flexShrink: 0,
                          color: '#FFFFFF',
                          stroke: '#FFFFFF',
                          position: 'relative',
                          zIndex: 2
                        }}
                      />
                      {!isCollapsed && (
                        <span style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          position: 'relative',
                          zIndex: 2,
                          color: item.isActive ? '#FFFFFF' : 'inherit'
                        }}>
                          {item.label}
                        </span>
                      )}
                    </div>

                    {!isCollapsed && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        {item.count !== null && item.count !== undefined && item.count > 0 && (
                          <span 
                            style={{ 
                              fontSize: '11px', 
                              fontWeight: 600, 
                              background: '#222222', 
                              color: '#E4E4E4', 
                              padding: '1px 7px', 
                              borderRadius: '999px',
                              minWidth: '18px',
                              textAlign: 'center'
                            }}
                          >
                            {item.count}
                          </span>
                        )}

                        {hasChildren && (
                          <span
                            role="button"
                            aria-label={`Toggle ${item.label} submenu`}
                            onClick={(e) => toggleExpand(item.key, e)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#8C8C8C',
                              padding: '2px',
                              transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                              transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)'
                            }}
                          >
                            <ChevronDown size={14} />
                          </span>
                        )}
                      </div>
                    )}
                  </button>

                  {/* SUBMENU ITEMS */}
                  {!isCollapsed && hasChildren && isExpanded && (
                    <div 
                      style={{ 
                        display: 'flex', 
                        flexDirection: 'column', 
                        gap: '2px', 
                        margin: '2px 0 4px',
                        paddingLeft: '14px',
                        borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                        marginLeft: '18px'
                      }}
                    >
                      {item.children.map(child => (
                        <button
                          key={child.key}
                          type="button"
                          onClick={() => onNavigate(child.key)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            background: child.isActive ? '#1E1E1E' : 'transparent',
                            color: child.isActive ? '#FFFFFF' : '#8C8C8C',
                            border: 'none',
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            fontSize: '12.5px',
                            fontWeight: child.isActive ? 500 : 400,
                            transition: 'all 0.15s ease',
                            width: '100%',
                            textAlign: 'left'
                          }}
                          onMouseEnter={(e) => {
                            if (!child.isActive) {
                              e.currentTarget.style.background = '#141414';
                              e.currentTarget.style.color = '#FFFFFF';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!child.isActive) {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = '#8C8C8C';
                            }
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                            <span 
                              style={{
                                width: '4px',
                                height: '4px',
                                borderRadius: '50%',
                                background: child.isActive ? '#FFFFFF' : '#555555',
                                flexShrink: 0
                              }} 
                            />
                            <span>{child.label}</span>
                          </div>

                          {child.count !== null && child.count !== undefined && child.count > 0 && (
                            <span 
                              style={{ 
                                fontSize: '10px', 
                                fontWeight: 600, 
                                background: '#222222', 
                                color: '#A0A0A0', 
                                padding: '1px 6px', 
                                borderRadius: '999px',
                                minWidth: '16px',
                                textAlign: 'center'
                              }}
                            >
                              {child.count}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
      </div>

      {/* 3. BOTTOM COLLAPSE / EXPAND TOGGLE */}
      <div 
        style={{ 
          padding: '12px 14px', 
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          justifyContent: isCollapsed ? 'center' : 'flex-end',
          alignItems: 'center'
        }}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title={isCollapsed ? "expand sidebar" : "collapse sidebar"}
          aria-label={isCollapsed ? "expand sidebar" : "collapse sidebar"}
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '12px',
            background: 'transparent',
            border: 'none',
            color: '#8C8C8C',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
            transition: 'background-color 0.15s, color 0.15s'
          }}
          onMouseEnter={(e) => { 
            e.currentTarget.style.color = '#FFFFFF'; 
            e.currentTarget.style.background = '#1A1A1A';
          }}
          onMouseLeave={(e) => { 
            e.currentTarget.style.color = '#8C8C8C'; 
            e.currentTarget.style.background = 'transparent';
          }}
        >
          {isCollapsed ? (
            <PanelLeftOpen size={18} strokeWidth={1.8} />
          ) : (
            <PanelLeftClose size={18} strokeWidth={1.8} />
          )}
        </button>
      </div>
    </aside>
  );
};

export default SideRail;
