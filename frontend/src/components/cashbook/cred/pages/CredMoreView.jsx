import React, { useState } from 'react';
import IconTile from '../IconTile';
import SectionLabel from '../SectionLabel';
import { 
  Search, 
  SlidersHorizontal, 
  Receipt, 
  Users, 
  UserCheck,
  Building2, 
  HardHat, 
  Briefcase, 
  Landmark, 
  Trash2, 
  FileText,
  Settings,
  ArrowRight,
  LineChart,
  TrendingUp,
  BarChart3,
  MessageSquareQuote,
  Layers,
  History
} from 'lucide-react';
import { isUserAdmin, isUserCashStaff, canAccessPermission } from '../../../../constants/permissions';

const CredMoreView = ({
  isMobile = false,
  counts = {},
  onNavigateTab,
  onSearch = null
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  const quickSearchTags = [
    'petty cash',
    'bank transfers',
    'pending credit',
    'salary advances',
    'job orders',
    'vendor dues'
  ];

  // 1. General Menu Section
  const menuSectionItems = [
    { id: 'expenses', label: 'expenses', icon: Receipt, count: counts.expenses || 0 },
    { id: 'job_orders', label: 'job orders', icon: Briefcase, count: counts.jobOrders || 0 },
    { id: 'assigned_job_orders', label: 'assigned jobs', icon: History },
    { id: 'enquiries', label: 'enquiries', icon: MessageSquareQuote, count: counts.enquiries || 0 },
    { id: 'planning', label: 'planning', icon: Layers },
    { id: 'bank_accounts', label: 'accounts', icon: Landmark, count: counts.accounts || 0 },
    { id: 'my_history', label: 'my history', icon: History },
    { id: 'recycle_bin', label: 'recycle bin', icon: Trash2, count: counts.recycleBin || 0 },
  ];

  // 2. Customer Section
  const customerSectionItems = [
    { id: 'customers', label: 'customers', icon: Users, count: counts.customers || 0 },
    { id: 'customer_chart', label: 'customer chart', icon: LineChart },
  ];

  // 3. Vendors Section
  const vendorSectionItems = [
    { id: 'vendors', label: 'vendors', icon: Building2, count: counts.vendors || 0 },
    { id: 'vendor_price_chart', label: 'vendor chart', icon: TrendingUp },
  ];

  // 4. Labour Section
  const labourSectionItems = [
    { id: 'labour', label: 'labourers', icon: HardHat, count: counts.labour || 0 },
    { id: 'labour_chart', label: 'labour chart', icon: BarChart3 },
  ];

  // 5. Salesmen Section
  const salesmenSectionItems = [
    { id: 'salesmen', label: 'salesmen', icon: UserCheck, count: counts.salesmen || 0 },
  ];

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch (e) {
      return {};
    }
  })();
  const isAdmin = isUserAdmin(user);

  const canAccess = (id) => {
    if (id === 'my_history') return true;
    if (isAdmin) return true;
    if (id === 'expenses') return canAccessPermission(user, 'expenses');
    if (id === 'job_orders' || id === 'assigned_job_orders') return canAccessPermission(user, 'jobs');
    if (id === 'enquiries') return canAccessPermission(user, 'enquiries');
    if (id === 'planning') return canAccessPermission(user, 'planning');
    if (id === 'bank_accounts') return canAccessPermission(user, 'banks');
    if (id === 'recycle_bin') return canAccessPermission(user, 'recycle_bin');
    if (id === 'customers' || id === 'customer_chart') return canAccessPermission(user, 'customers');
    if (id === 'vendors' || id === 'vendor_price_chart') return canAccessPermission(user, 'vendors');
    if (id === 'labour' || id === 'labour_chart') return canAccessPermission(user, 'labour');
    if (id === 'salesmen') return canAccessPermission(user, 'salesmen');
    return false;
  };

  const filteredMenuItems = menuSectionItems.filter(item => canAccess(item.id));
  const filteredCustomerItems = customerSectionItems.filter(item => canAccess(item.id));
  const filteredVendorItems = vendorSectionItems.filter(item => canAccess(item.id));
  const filteredLabourItems = labourSectionItems.filter(item => canAccess(item.id));
  const filteredSalesmenItems = salesmenSectionItems.filter(item => canAccess(item.id));

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (onSearch) onSearch(searchTerm);
  };

  const renderSectionGrid = (items) => (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? 'repeat(3, 1fr)' : 'repeat(6, 1fr)',
        gap: isMobile ? '16px 8px' : '20px 14px',
        padding: isMobile ? '8px 0 20px' : '10px 0 24px'
      }}
    >
      {items.map(item => (
        <IconTile
          key={item.id}
          icon={item.icon}
          label={item.label}
          count={item.count}
          onClick={() => onNavigateTab && onNavigateTab(item.id)}
        />
      ))}
    </div>
  );

  if (isMobile) {
    return (
      <div className="cred-more-page cred-more-mobile" style={{ paddingTop: '10px', paddingBottom: '80px' }}>
        {/* SECTION 1: MENU */}
        {filteredMenuItems.length > 0 && (
          <>
            <SectionLabel label="MENU" />
            {renderSectionGrid(filteredMenuItems)}
          </>
        )}

        {/* SECTION 2: CUSTOMER */}
        {filteredCustomerItems.length > 0 && (
          <>
            <SectionLabel label="CUSTOMER" />
            {renderSectionGrid(filteredCustomerItems)}
          </>
        )}

        {/* SECTION 3: VENDORS */}
        {filteredVendorItems.length > 0 && (
          <>
            <SectionLabel label="VENDORS" />
            {renderSectionGrid(filteredVendorItems)}
          </>
        )}

        {/* SECTION 4: LABOUR */}
        {filteredLabourItems.length > 0 && (
          <>
            <SectionLabel label="LABOUR" />
            {renderSectionGrid(filteredLabourItems)}
          </>
        )}

        {/* SECTION 5: SALESMEN */}
        {filteredSalesmenItems.length > 0 && (
          <>
            <SectionLabel label="SALESMEN" />
            {renderSectionGrid(filteredSalesmenItems)}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="cred-more-page" style={{ paddingBottom: '80px' }}>
      {/* 1. LARGE ROUNDED SEARCH PILL WITH CIRCULAR ICON BUTTON BESIDE IT */}
      <form onSubmit={handleSearchSubmit} style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '14px 0 20px' }}>
        <div
          style={{
            flex: 1,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-pill)',
            padding: '10px 18px',
            transition: 'border-color var(--transition-fast)'
          }}
        >
          <Search size={18} strokeWidth={1.5} color="var(--text-muted)" style={{ marginRight: '10px', flexShrink: 0 }} />
          <input
            type="text"
            placeholder="search transactions, parties, bills..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '14px',
              fontFamily: 'var(--font-ui)',
              color: 'var(--text)',
              width: '100%'
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => onSearch && onSearch(searchTerm)}
          aria-label="Filter"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            color: 'var(--text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'all var(--transition-fast)'
          }}
        >
          <SlidersHorizontal size={18} strokeWidth={1.5} />
        </button>
      </form>

      {/* 2. "TRY SEARCHING FOR" BAND WITH WHITE CHIPS */}
      <div style={{ margin: '0 0 28px' }}>
        <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'var(--text-muted)', marginBottom: '10px' }}>
          TRY SEARCHING FOR
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {quickSearchTags.map(tag => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setSearchTerm(tag);
                if (onSearch) onSearch(tag);
              }}
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-pill)',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 500,
                color: 'var(--text)',
                cursor: 'pointer',
                transition: 'all var(--transition-fast)'
              }}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* 3. GROUPED SECTIONS */}
      {filteredMenuItems.length > 0 && (
        <>
          <SectionLabel label="MENU" />
          {renderSectionGrid(filteredMenuItems)}
        </>
      )}

      {filteredCustomerItems.length > 0 && (
        <>
          <SectionLabel label="CUSTOMER" />
          {renderSectionGrid(filteredCustomerItems)}
        </>
      )}

      {filteredVendorItems.length > 0 && (
        <>
          <SectionLabel label="VENDORS" />
          {renderSectionGrid(filteredVendorItems)}
        </>
      )}

      {filteredLabourItems.length > 0 && (
        <>
          <SectionLabel label="LABOUR" />
          {renderSectionGrid(filteredLabourItems)}
        </>
      )}

      {filteredSalesmenItems.length > 0 && (
        <>
          <SectionLabel label="SALESMEN" />
          {renderSectionGrid(filteredSalesmenItems)}
        </>
      )}
    </div>
  );
};

export default CredMoreView;
