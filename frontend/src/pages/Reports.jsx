import { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSettings } from '../contexts/SettingsContext'
import { isCurrentUserAdmin } from '../constants/permissions'
import {
  Users,
  Download,
  FileSpreadsheet,
  Briefcase,
  AlertCircle,
  CreditCard,
  Search
} from '../components/icons'
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Layers, History } from 'lucide-react'
import * as XLSX from 'xlsx'
import api from '../api'
import SkeletonLoader from '../components/common/SkeletonLoader'
import { handlePdfResponse } from '../utils/pdfDownload'
import { showError } from '../utils/swal'

// Assets
import logo from '../assets/logo.png'

const CASHBOOK_TAB_IDS = ['all', 'cash_in', 'cash_out', 'expenses', 'fund_transfers', 'edited_entries']
const VALID_TABS = [...CASHBOOK_TAB_IDS, 'customers', 'vendors', 'jobs']

const ReportKpiStrip = ({ cards }) => (
  <div
    className="glass-panel"
    style={{
      padding: '1.35rem 1.5rem',
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
      gap: '1rem',
      border: '1px solid #e2e8f0',
      marginBottom: '1.25rem'
    }}
  >
    {cards.map((card, idx) => (
      <div
        key={idx}
        style={{
          textAlign: 'center',
          padding: '0.25rem 0.5rem',
          borderRight: idx < cards.length - 1 ? '1px solid #e2e8f0' : 'none'
        }}
      >
        <div style={{ fontSize: '0.72rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {card.label}
        </div>
        <div style={{ fontSize: '1.4rem', fontWeight: '900', color: card.color || '#0f172a', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
          {card.value}
        </div>
      </div>
    ))}
  </div>
)

const Reports = () => {
  const isAdmin = isCurrentUserAdmin()
  const { formatCurrency } = useSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabFromUrl = searchParams.get('tab')
  const normalizedInitialTab = VALID_TABS.includes(tabFromUrl) ? tabFromUrl : 'cash_in'
  const [activeTab, setActiveTab] = useState(normalizedInitialTab)

  useEffect(() => {
    if (tabFromUrl && VALID_TABS.includes(tabFromUrl) && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl)
    } else if (tabFromUrl === 'overview') {
      setActiveTab('cash_in')
      setSearchParams({}, { replace: true })
    }
  }, [tabFromUrl])

  const handleTabChange = (tabId) => {
    setActiveTab(tabId)
    if (tabId === 'cash_in') {
      setSearchParams({})
    } else {
      setSearchParams({ tab: tabId })
    }
  }

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingPL, setLoadingPL] = useState(false)
  const [error, setError] = useState('')
  const [dateRange, setDateRange] = useState({ start: '', end: '' })
  const [searchQuery, setSearchQuery] = useState('')
  const [modeFilter, setModeFilter] = useState('All')
  const [selectedJobId, setSelectedJobId] = useState('')
  const [jobPL, setJobPL] = useState(null)
  const [pdfLoading, setPdfLoading] = useState(false)

  useEffect(() => {
    fetchReports()
  }, [])

  const fetchReports = async (start = '', end = '') => {
    try {
      setLoading(true)
      const params = {}
      if (start) params.start_date = start
      if (end) params.end_date = end
      const res = await api.get('reports/', { params })
      setData(res.data)
      setError('')
    } catch (err) {
      setError('System: Reports synchronization failed. Check backend connectivity.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleExportPDF = async () => {
    try {
      setPdfLoading(true)
      const params = {
        format: 'pdf',
        export_format: 'pdf',
        tab: activeTab
      }
      if (dateRange.start) params.start_date = dateRange.start
      if (dateRange.end) params.end_date = dateRange.end
      if (selectedJobId) params.job_id = selectedJobId

      const res = await api.get('reports/', {
        params,
        responseType: 'blob'
      })
      handlePdfResponse(res, `financial_report_${activeTab}_${new Date().toISOString().slice(0, 10)}.pdf`)
    } catch (err) {
      console.error('Failed to generate PDF:', err)
      showError('Export Failed', 'Failed to generate PDF report from server. Please try again.')
    } finally {
      setPdfLoading(false)
    }
  }

  const handleJobChange = async (e) => {
    const jobId = e.target.value
    setSelectedJobId(jobId)
    if (!jobId) {
      setJobPL(null)
      return
    }
    try {
      setLoadingPL(true)
      const res = await api.get(`reports/?job_id=${jobId}`)
      setJobPL(res.data.job_pl)
    } catch (err) {
      console.error('System: Job P&L fetch error.')
    } finally {
      setLoadingPL(false)
    }
  }

  const handleDateFilter = () => {
    fetchReports(dateRange.start, dateRange.end)
  }

  const handleResetFilters = () => {
    setDateRange({ start: '', end: '' })
    setSearchQuery('')
    setModeFilter('All')
    fetchReports('', '')
  }

  const fmt = (val) => formatCurrency(Number(val) || 0)

  const matchesSearch = (fields) => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return fields.some((val) => String(val || '').toLowerCase().includes(q))
  }

  const matchesMode = (paymentMode) => {
    if (modeFilter === 'All') return true
    const m = String(paymentMode || '').toLowerCase()
    if (modeFilter === 'Petty Cash') return m.includes('petty') || m === 'cash' || !m
    if (modeFilter === 'Bank Transfer') return m.includes('bank') || m.includes('transfer') || m.includes('card')
    return true
  }

  // Filtered datasets for the 4 Cashbook Report sections
  const cashInRows = useMemo(() => {
    return (data?.cash_in_entries || []).filter(
      (r) =>
        matchesMode(r.payment_mode) &&
        matchesSearch([r.date, r.party_name, r.category, r.account_name, r.job_order_number, r.job_order_title, r.remark, r.reference_number, r.payment_mode])
    )
  }, [data, searchQuery, modeFilter])

  const cashOutRows = useMemo(() => {
    return (data?.cash_out_entries || []).filter(
      (r) =>
        matchesMode(r.payment_mode) &&
        matchesSearch([r.date, r.party_name, r.debit_type, r.category, r.account_name, r.job_order_number, r.job_order_title, r.remark, r.reference_number, r.payment_mode])
    )
  }, [data, searchQuery, modeFilter])

  const expenseRows = useMemo(() => {
    return (data?.expense_report?.expenses || []).filter((r) =>
      matchesSearch([r.date, r.description, r.category, r.type, r.vendor_name, r.job_order_number, r.job_order_title, r.created_by_name])
    )
  }, [data, searchQuery])

  const fundTransferRows = useMemo(() => {
    return (data?.fund_transfer_entries || []).filter((r) =>
      matchesSearch([r.date, r.from_account, r.to_account, r.transfer_type, r.reference_number, r.remark, r.created_by_name])
    )
  }, [data, searchQuery])

  const allRows = useMemo(() => {
    return (data?.all_entries || []).filter(
      (r) =>
        matchesMode(r.payment_mode) &&
        matchesSearch([
          r.date,
          r.type_label,
          r.party_or_desc,
          r.category,
          r.account_label,
          r.job_order_number,
          r.remark,
          r.reference_number,
          r.created_by_name,
        ])
    )
  }, [data, searchQuery, modeFilter])

  const editedRows = useMemo(() => {
    return (data?.edited_entries || []).filter(
      (r) =>
        matchesMode(r.payment_mode) &&
        matchesSearch([
          r.edited_at,
          r.entry_date,
          r.edit_type_label,
          r.account_label,
          r.party_or_desc,
          r.changes_summary,
          r.edited_by_name,
          r.reference_number,
        ])
    )
  }, [data, searchQuery, modeFilter])

  const exportToExcel = () => {
    if (!data) return
    const wb = XLSX.utils.book_new()

    const allSheet = allRows.map((r) => ({
      Date: r.date,
      Time: r.time || '',
      Type: r.type_label,
      'Party / Description': r.party_or_desc,
      Category: r.category || '-',
      'Account / Route': r.account_label,
      'Job Order': r.job_order_number || '-',
      'Reference #': r.reference_number || '-',
      'Remark / Notes': r.remark || '-',
      Edited: r.is_edited ? 'Yes' : 'No',
      'Recorded By': r.created_by_name || '-',
      'Amount (SAR)': r.amount,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allSheet), 'All Entries')

    const editedSheet = editedRows.map((r) => ({
      'Edited At': r.edited_at || '-',
      'Edit Type': r.edit_type_label,
      'Entry Date': r.entry_date || '-',
      'Account / Route': r.account_label || '-',
      'Party / Remark': r.party_or_desc || '-',
      'Changes (Old -> New)': r.changes_summary || '-',
      'Old Amount (SAR)': r.old_amount,
      'New Amount (SAR)': r.new_amount,
      'Edited By': r.edited_by_name || '-',
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(editedSheet), 'Edited Entries')

    const cashInSheet = cashInRows.map((r) => ({
      Date: r.date,
      Time: r.time || '',
      'Party / Payer': r.party_name,
      Category: r.category,
      'Job Order': r.job_order_number || '-',
      'Payment Mode': r.payment_mode,
      Account: r.account_name,
      'Description / Remark': r.remark || '-',
      'Reference #': r.reference_number || '-',
      'Amount (SAR)': r.amount
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cashInSheet), 'Cash In')

    const cashOutSheet = cashOutRows.map((r) => ({
      Date: r.date,
      Time: r.time || '',
      'Payee / Entity': r.party_name,
      'Debit Type': r.debit_type || 'Expense',
      Category: r.category,
      'Job Order': r.job_order_number || '-',
      'Payment Mode': r.payment_mode,
      Account: r.account_name,
      'Description / Remark': r.remark || '-',
      'Amount (SAR)': r.amount
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cashOutSheet), 'Cash Out')

    const expSheet = expenseRows.map((e) => ({
      Date: e.date,
      Description: e.description,
      Category: e.category,
      Type: e.type,
      Vendor: e.vendor_name || '-',
      'Job Order': e.job_order_number || '-',
      'Created By': e.created_by_name || '-',
      'Amount (SAR)': e.amount
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expSheet), 'Expenses')

    const transferSheet = fundTransferRows.map((t) => ({
      Date: t.date,
      Time: t.time || '',
      'From Account': t.from_account,
      'To Account': t.to_account,
      Type: t.transfer_type,
      'Reference #': t.reference_number || '-',
      'Remark / Notes': t.remark || '-',
      'Recorded By': t.created_by_name || '-',
      'Amount (SAR)': t.amount
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(transferSheet), 'Fund Transfers')

    const customerRows = (data.customers || []).map((c) => ({
      'Customer ID': `#ID${c.id}`,
      Name: c.name,
      Email: c.email,
      Phone: c.phone,
      'Total Jobs': c.total_jobs,
      'Total Revenue': c.total_revenue,
      Balance: c.balance
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(customerRows), 'Customer Report')

    const vendorRows = (data.vendors || []).map((v) => ({
      'Vendor ID': `#VET${v.id}`,
      Name: v.name,
      'Business Group': v.business_group,
      Email: v.email,
      Phone: v.phone,
      'Total Paid': v.total_paid,
      Balance: v.balance
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(vendorRows), 'Vendor Report')

    const jobRows = (data.jobs || []).map((j) => ({
      'Job ID': j.order_id || j.id,
      Title: j.title,
      Client: j.customer__name,
      Status: j.status,
      'Total Value': j.total_amount,
      Paid: j.paid,
      Balance: j.balance
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(jobRows), 'Job Order Report')

    XLSX.writeFile(wb, `ArabSeason_Cashbook_Reports_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  if (loading && !data) {
    return (
      <div style={{ padding: '2rem', maxWidth: '1450px', margin: '0 auto' }}>
        <SkeletonLoader type="cards" />
        <div style={{ marginTop: '2rem' }}>
          <SkeletonLoader type="table" />
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="error-screen" style={{ textAlign: 'center', padding: '5rem' }}>
        <AlertCircle size={50} color="var(--danger)" />
        <h2 style={{ marginTop: '1rem' }}>{error}</h2>
        <button className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => fetchReports()}>
          Try Again
        </button>
      </div>
    )
  }

  if (!data) return <div style={{ textAlign: 'center', padding: '5rem' }}>No report data found.</div>

  const PrintHeader = ({ title }) => (
    <div className="print-only" style={{ display: 'none' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2.5px solid #334155', paddingBottom: '1rem', marginBottom: '1rem' }}>
        <img src={logo} alt="arabSeason Logo" style={{ height: '60px', width: 'auto' }} />
        <div style={{ textAlign: 'right', fontSize: '9px', lineHeight: '1.6' }}>
          <div style={{ fontWeight: '900', fontSize: '13px', color: '#000' }}>arabSeason™</div>
          <div style={{ fontWeight: '700', color: '#334155' }}>RIYADH, KSA</div>
          <div style={{ color: '#3b82f6', fontWeight: '700' }}>ad@arabseason.net &nbsp;•&nbsp; Published: {new Date().toLocaleString()}</div>
        </div>
      </div>
      <div style={{ textAlign: 'center', marginBottom: '1.5rem', paddingTop: '0.5rem' }}>
        <h2 style={{ fontSize: '16px', fontWeight: '900', textDecoration: 'underline', margin: 0, color: '#1e293b' }}>{title}</h2>
      </div>
    </div>
  )

  const PrintFooter = () => (
    <div className="print-only" style={{ display: 'none', marginTop: '3rem', borderTop: '2px solid #334155', paddingTop: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: '#64748b', fontWeight: '800' }}>
        <div>CORPORATE ARCHIVE • ARABSEASON • VALIDATED</div>
        <div>VALIDATED DOCUMENT - Page 1 of 1</div>
      </div>
    </div>
  )

  const statusColor = (s) => (s === 'Completed' ? '#27ae60' : s === 'In Progress' ? '#e67e22' : s === 'Cancelled' ? '#dc2626' : '#64748b')

  const cashInTotal = cashInRows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
  const cashInPetty = cashInRows.filter((r) => !String(r.payment_mode || '').toLowerCase().includes('bank')).reduce((s, r) => s + Number(r.amount || 0), 0)
  const cashInBank = cashInRows.filter((r) => String(r.payment_mode || '').toLowerCase().includes('bank')).reduce((s, r) => s + Number(r.amount || 0), 0)

  const cashOutTotal = cashOutRows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
  const cashOutPetty = cashOutRows.filter((r) => !String(r.payment_mode || '').toLowerCase().includes('bank')).reduce((s, r) => s + Number(r.amount || 0), 0)
  const cashOutBank = cashOutRows.filter((r) => String(r.payment_mode || '').toLowerCase().includes('bank')).reduce((s, r) => s + Number(r.amount || 0), 0)

  const expensesTotal = expenseRows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
  const expensesDirectTotal = expenseRows.filter((r) => !r.vendor_name).reduce((sum, r) => sum + Number(r.amount || 0), 0)
  const expensesVendorTotal = expenseRows.filter((r) => Boolean(r.vendor_name)).reduce((sum, r) => sum + Number(r.amount || 0), 0)

  const transfersTotal = fundTransferRows.reduce((sum, r) => sum + Number(r.amount || 0), 0)
  const transfersBankToCash = fundTransferRows.filter((r) => r.transfer_category === 'bank_to_cash').reduce((s, r) => s + Number(r.amount || 0), 0)
  const transfersCashToBank = fundTransferRows.filter((r) => r.transfer_category === 'cash_to_bank').reduce((s, r) => s + Number(r.amount || 0), 0)
  const transfersCashToCash = fundTransferRows.filter((r) => r.transfer_category === 'cash_to_cash').reduce((s, r) => s + Number(r.amount || 0), 0)
  const transfersBankToBank = fundTransferRows.filter((r) => r.transfer_category === 'bank_to_bank').reduce((s, r) => s + Number(r.amount || 0), 0)

  const allInflowTotal = allRows.filter((r) => r.flow === 'in').reduce((s, r) => s + Number(r.amount || 0), 0)
  const allOutflowTotal = allRows.filter((r) => r.flow === 'out').reduce((s, r) => s + Number(r.amount || 0), 0)
  const allTransferTotal = allRows.filter((r) => r.flow === 'transfer').reduce((s, r) => s + Number(r.amount || 0), 0)

  const EditedEntriesTable = ({ rows, title = 'Edited Entries (Cashbook & Bank Accounts)' }) => (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 className="no-print" style={{ fontWeight: '900', margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <History size={18} color="#d97706" /> {title}
          </h3>
          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.15rem' }}>
            Audit trail of edits made to bank account transactions, internal transfers, and cashbook entries.
          </div>
        </div>
        <span style={{ fontSize: '0.75rem', fontWeight: '800', padding: '4px 10px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
          {rows.length} Edited {rows.length === 1 ? 'Entry' : 'Entries'}
        </span>
      </div>
      <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
        <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '960px' }}>
          <thead>
            <tr>
              <th style={{ width: '135px', textAlign: 'center' }}>EDITED AT</th>
              <th style={{ width: '120px', textAlign: 'center' }}>ACTION</th>
              <th style={{ width: '100px', textAlign: 'center' }}>ENTRY DATE</th>
              <th style={{ textAlign: 'left' }}>ACCOUNT / ROUTE</th>
              <th style={{ textAlign: 'left' }}>PARTY / REMARK</th>
              <th style={{ textAlign: 'left' }}>CHANGES (OLD -&gt; NEW)</th>
              <th style={{ width: '105px', textAlign: 'center' }}>EDITED BY</th>
              <th style={{ textAlign: 'right', width: '175px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
            </tr>
          </thead>
          <tbody>
            {rows.length > 0 ? (
              rows.map((row, i) => {
                const isTransfer = row.action === 'TRANSFER_EDIT'
                const hasDiffAmt = row.old_amount !== null && row.old_amount !== undefined && Number(row.old_amount) !== Number(row.new_amount)
                return (
                  <tr key={row.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                    <td style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '700', color: '#475569', whiteSpace: 'nowrap' }}>
                      {row.edited_at || '-'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: '800',
                          padding: '3px 8px',
                          borderRadius: '999px',
                          background: isTransfer ? '#fef3c7' : '#eef2ff',
                          color: isTransfer ? '#b45309' : '#4338ca',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.edit_type_label || (isTransfer ? 'Transfer Edit' : 'Entry Edit')}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{row.entry_date || '-'}</td>
                    <td style={{ textAlign: 'left', fontWeight: '700', fontSize: '0.84rem', color: '#0f172a' }}>{row.account_label || '-'}</td>
                    <td style={{ textAlign: 'left', fontSize: '0.83rem', color: '#334155' }}>
                      <div style={{ fontWeight: '700', color: '#0f172a' }}>{row.party_or_desc || '-'}</div>
                      {row.reference_number ? (
                        <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#64748b' }}>Ref: {row.reference_number}</div>
                      ) : null}
                    </td>
                    <td style={{ textAlign: 'left', fontSize: '0.81rem', color: '#1e293b', maxWidth: '300px' }}>
                      <span style={{ display: 'inline-block', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '3px 8px', fontWeight: '600' }}>
                        {row.changes_summary || 'Modified'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '700', color: '#475569' }}>{row.edited_by_name || 'System'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {hasDiffAmt ? (
                        <div>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8', textDecoration: 'line-through' }}>{fmt(row.old_amount)}</div>
                          <div style={{ fontWeight: '900', color: '#d97706' }}>{fmt(row.new_amount)}</div>
                        </div>
                      ) : (
                        <span style={{ fontWeight: '900', color: '#0f172a' }}>{fmt(row.new_amount)}</span>
                      )}
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8', fontStyle: 'italic' }}>
                  No edited entries recorded for the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )

  const tabsConfig = [
    { id: 'all', label: `All (${allRows.length})`, icon: Layers },
    { id: 'cash_in', label: `Cash In (${cashInRows.length})`, icon: ArrowDownLeft },
    { id: 'cash_out', label: `Cash Out (${cashOutRows.length})`, icon: ArrowUpRight },
    { id: 'expenses', label: `Expenses (${expenseRows.length})`, icon: CreditCard },
    { id: 'fund_transfers', label: `Fund Transfers (${fundTransferRows.length})`, icon: ArrowLeftRight },
    { id: 'edited_entries', label: `Edited Entries (${editedRows.length})`, icon: History },
    { id: 'customers', label: 'Customer Report', icon: Users },
    { id: 'vendors', label: 'Vendor Report', icon: Users },
    { id: 'jobs', label: 'Job Order Report', icon: Briefcase }
  ]

  return (
    <div className="reports-page academy-style erp-page-container" style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', boxSizing: 'border-box' }}>
      {/* TOP BAR */}
      <div className="no-print">
        <div className="page-header reports-header-row" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: '700', margin: 0, letterSpacing: '-0.01em', color: 'var(--text-main)' }}>
              Reports &amp; Cashbook Statements
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: '0.2rem 0 0' }}>
              Detailed Cash In, Cash Out, Expenses, Fund Transfers, and Account statements
            </p>
          </div>
          <div className="reports-top-actions" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button className="btn btn-secondary" onClick={exportToExcel} style={{ borderRadius: 'var(--radius-sm)' }}>
              <FileSpreadsheet size={15} style={{ color: 'var(--success)' }} /> Export Excel
            </button>
            <button
              className="btn btn-primary"
              onClick={handleExportPDF}
              disabled={pdfLoading}
              style={{ borderRadius: 'var(--radius-sm)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Download size={15} /> {pdfLoading ? 'Generating PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>

        {/* 4 CASHBOOK REPORT SECTIONS + ACCOUNT REPORTS TABS */}
        <div className="glass-panel tabs-scrollable reports-tabs-bar" style={{ display: 'flex', marginBottom: '1rem', padding: '0.35rem', background: '#ffffff', gap: '0.35rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {tabsConfig.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                flexShrink: 0,
                fontWeight: activeTab === tab.id ? '700' : '500',
                whiteSpace: 'nowrap',
                fontSize: '0.8rem',
                padding: '0.45rem 0.85rem',
                borderRadius: 'var(--radius-sm)',
                border: activeTab === tab.id ? 'none' : '1px solid transparent',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem'
              }}
            >
              <tab.icon size={14} /> {tab.label}
            </button>
          ))}
        </div>

        {/* UNIFIED FILTER BAR FOR CASHBOOK REPORTS */}
        {CASHBOOK_TAB_IDS.includes(activeTab) && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              marginBottom: '1.25rem',
              background: '#ffffff',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid #e2e8f0'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                type="date"
                className="input-field"
                value={dateRange.start}
                onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
                aria-label="Start Date"
                style={{ width: 'auto', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
              />
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600' }}>to</span>
              <input
                type="date"
                className="input-field"
                value={dateRange.end}
                onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
                aria-label="End Date"
                style={{ width: 'auto', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
              />
              <button type="button" className="btn btn-primary" onClick={handleDateFilter} style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}>
                Apply
              </button>
              {(dateRange.start || dateRange.end || searchQuery || modeFilter !== 'All') && (
                <button type="button" className="btn btn-secondary" onClick={handleResetFilters} style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}>
                  Reset
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
              {(activeTab === 'all' || activeTab === 'cash_in' || activeTab === 'cash_out' || activeTab === 'edited_entries') && (
                <select
                  className="input-field"
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  aria-label="Payment Mode"
                  style={{ width: 'auto', minWidth: '140px', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                >
                  <option value="All">All Channels</option>
                  <option value="Petty Cash">Petty Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              )}
              <div style={{ position: 'relative', minWidth: '220px', flex: '0 1 280px' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  className="input-field"
                  placeholder="Search party, remark, category, ref..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ width: '100%', paddingLeft: '30px', fontSize: '0.8rem' }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════
          TAB 0 — ALL TRANSACTIONS + SEPARATE EDITED ENTRIES
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'all' && (
        <div className="animate-fade-in">
          <PrintHeader title="All Cashbook & Bank Transactions Report" />
          <ReportKpiStrip
            cards={[
              { label: 'All Transactions', value: allRows.length, color: '#0f172a' },
              { label: 'Total Inflows', value: isAdmin ? fmt(allInflowTotal) : '****', color: '#059669' },
              { label: 'Total Outflows', value: isAdmin ? fmt(allOutflowTotal) : '****', color: '#dc2626' },
              { label: 'Fund Transfers', value: isAdmin ? fmt(allTransferTotal) : '****', color: '#2563eb' },
              { label: 'Edited Entries', value: editedRows.length, color: '#d97706' }
            ]}
          />

          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1rem' }}>All Cashbook &amp; Bank Transactions</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '940px' }}>
              <thead>
                <tr>
                  <th style={{ width: '105px', textAlign: 'center' }}>DATE</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>TYPE</th>
                  <th style={{ textAlign: 'left' }}>PARTY / DESCRIPTION</th>
                  <th style={{ textAlign: 'left' }}>CATEGORY</th>
                  <th style={{ textAlign: 'left' }}>ACCOUNT / ROUTE</th>
                  <th style={{ textAlign: 'left' }}>JOB ORDER</th>
                  <th style={{ textAlign: 'left' }}>REMARK / REF</th>
                  <th style={{ textAlign: 'right', width: '150px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {allRows.length > 0 ? (
                  allRows.map((row, i) => {
                    const isTransfer = row.flow === 'transfer'
                    const isIn = row.flow === 'in'
                    const badgeBg = isTransfer ? '#dbeafe' : isIn ? '#dcfce7' : '#fee2e2'
                    const badgeColor = isTransfer ? '#1d4ed8' : isIn ? '#15803d' : '#b91c1c'
                    const amtColor = isTransfer ? '#2563eb' : isIn ? '#059669' : '#dc2626'
                    const amtPrefix = isIn ? '+' : isTransfer ? '' : '-'
                    return (
                      <tr key={`${row.entry_type}-${row.id || i}`} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                        <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{row.date}</td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: '800', padding: '2px 8px', borderRadius: '999px', background: badgeBg, color: badgeColor, whiteSpace: 'nowrap' }}>
                              {row.type_label}
                            </span>
                            {row.is_edited && (
                              <span style={{ fontSize: '0.66rem', fontWeight: '800', padding: '2px 6px', borderRadius: '999px', background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', whiteSpace: 'nowrap' }}>
                                Edited
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'left', fontWeight: '800', color: '#0f172a' }}>{row.party_or_desc || '-'}</td>
                        <td style={{ textAlign: 'left', fontSize: '0.84rem' }}>{row.category || '-'}</td>
                        <td style={{ textAlign: 'left', fontSize: '0.83rem', fontWeight: '700', color: '#334155' }}>{row.account_label || '-'}</td>
                        <td style={{ textAlign: 'left', fontSize: '0.8rem', fontFamily: 'monospace' }}>{row.job_order_number || '-'}</td>
                        <td style={{ textAlign: 'left', fontSize: '0.83rem', color: '#475569' }}>
                          <div>{row.remark || '-'}</div>
                          {row.reference_number ? (
                            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#64748b' }}>Ref: {row.reference_number}</div>
                          ) : null}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '900', color: amtColor, whiteSpace: 'nowrap' }}>
                          {amtPrefix}{fmt(row.amount)}
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No transactions found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '2.25rem', paddingTop: '1.75rem', borderTop: '2px dashed #cbd5e1' }}>
            <EditedEntriesTable rows={editedRows} title="Edited Entries (Cashbook & Bank Accounts)" />
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB — EDITED ENTRIES (STANDALONE)
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'edited_entries' && (
        <div className="animate-fade-in">
          <PrintHeader title="Edited Cashbook & Bank Entries Report" />
          <ReportKpiStrip
            cards={[
              { label: 'Total Edits Logged', value: editedRows.length, color: '#d97706' },
              { label: 'Transfer Edits', value: editedRows.filter((r) => r.action === 'TRANSFER_EDIT').length, color: '#b45309' },
              { label: 'Entry Edits', value: editedRows.filter((r) => r.action !== 'TRANSFER_EDIT').length, color: '#4338ca' }
            ]}
          />
          <EditedEntriesTable rows={editedRows} title="Edited Entries (Cashbook & Bank Accounts)" />
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 1 — CASH IN REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'cash_in' && (
        <div className="animate-fade-in">
          <PrintHeader title="Cashbook Cash In Report" />
          <ReportKpiStrip
            cards={[
              { label: 'Total Cash In', value: isAdmin ? fmt(cashInTotal) : '****', color: '#059669' },
              { label: 'Petty Cash Inflows', value: isAdmin ? fmt(cashInPetty) : '****', color: '#0f172a' },
              { label: 'Bank Inflows', value: isAdmin ? fmt(cashInBank) : '****', color: '#2563eb' },
              { label: 'Cash In Entries', value: cashInRows.length, color: '#334155' }
            ]}
          />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1rem' }}>Detailed Cash In Report</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px' }}>
              <thead>
                <tr>
                  <th style={{ width: '105px', textAlign: 'center' }}>DATE</th>
                  <th style={{ textAlign: 'left' }}>PARTY / PAYER</th>
                  <th style={{ textAlign: 'left' }}>CATEGORY</th>
                  <th style={{ textAlign: 'left' }}>JOB ORDER</th>
                  <th style={{ textAlign: 'left' }}>PAYMENT CHANNEL</th>
                  <th style={{ textAlign: 'left' }}>DESCRIPTION / REMARK</th>
                  <th style={{ textAlign: 'center', width: '110px' }}>REF #</th>
                  <th style={{ textAlign: 'right', width: '145px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {cashInRows.length > 0 ? (
                  cashInRows.map((row, i) => (
                    <tr key={row.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                      <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{row.date}</td>
                      <td style={{ textAlign: 'left', fontWeight: '800', color: '#0f172a' }}>{row.party_name}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem' }}>{row.category || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.82rem', fontFamily: 'monospace' }}>{row.job_order_number || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.83rem' }}>
                        <span style={{ fontWeight: '700' }}>{row.payment_mode}</span>
                        {row.account_name ? <span style={{ color: '#64748b' }}> ({row.account_name})</span> : null}
                      </td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem', color: '#334155' }}>{row.remark || '-'}</td>
                      <td style={{ textAlign: 'center', fontSize: '0.8rem', fontFamily: 'monospace', color: '#64748b' }}>{row.reference_number || '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: '900', color: '#059669', whiteSpace: 'nowrap' }}>+{fmt(row.amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No Cash In entries found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {cashInRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1' }}>
                    <td colSpan="7" style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#0f172a' }}>
                      TOTAL CASH IN ({cashInRows.length} entries)
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#059669', whiteSpace: 'nowrap' }}>
                      {fmt(cashInTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 2 — CASH OUT REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'cash_out' && (
        <div className="animate-fade-in">
          <PrintHeader title="Cashbook Cash Out Report" />
          <ReportKpiStrip
            cards={[
              { label: 'Total Cash Out', value: isAdmin ? fmt(cashOutTotal) : '****', color: '#dc2626' },
              { label: 'Petty Cash Outflows', value: isAdmin ? fmt(cashOutPetty) : '****', color: '#0f172a' },
              { label: 'Bank Outflows', value: isAdmin ? fmt(cashOutBank) : '****', color: '#2563eb' },
              { label: 'Cash Out Entries', value: cashOutRows.length, color: '#334155' }
            ]}
          />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1rem' }}>Detailed Cash Out Report</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '900px' }}>
              <thead>
                <tr>
                  <th style={{ width: '105px', textAlign: 'center' }}>DATE</th>
                  <th style={{ textAlign: 'left' }}>PAYEE / ENTITY</th>
                  <th style={{ textAlign: 'left', width: '120px' }}>TYPE</th>
                  <th style={{ textAlign: 'left' }}>CATEGORY</th>
                  <th style={{ textAlign: 'left' }}>JOB ORDER</th>
                  <th style={{ textAlign: 'left' }}>PAYMENT CHANNEL</th>
                  <th style={{ textAlign: 'left' }}>DESCRIPTION / REMARK</th>
                  <th style={{ textAlign: 'right', width: '145px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {cashOutRows.length > 0 ? (
                  cashOutRows.map((row, i) => (
                    <tr key={row.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                      <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{row.date}</td>
                      <td style={{ textAlign: 'left', fontWeight: '800', color: '#0f172a' }}>{row.party_name}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.8rem', fontWeight: '700', color: '#6366f1' }}>{row.debit_type || 'Expense'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem' }}>{row.category || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.82rem', fontFamily: 'monospace' }}>{row.job_order_number || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.83rem' }}>
                        <span style={{ fontWeight: '700' }}>{row.payment_mode}</span>
                        {row.account_name ? <span style={{ color: '#64748b' }}> ({row.account_name})</span> : null}
                      </td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem', color: '#334155' }}>{row.remark || '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: '900', color: '#dc2626', whiteSpace: 'nowrap' }}>-{fmt(row.amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No Cash Out entries found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {cashOutRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1' }}>
                    <td colSpan="7" style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#0f172a' }}>
                      TOTAL CASH OUT ({cashOutRows.length} entries)
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#dc2626', whiteSpace: 'nowrap' }}>
                      {fmt(cashOutTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 3 — EXPENSES REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'expenses' && data.expense_report && (
        <div className="animate-fade-in">
          <PrintHeader title="Cashbook Expenses Report" />
          <ReportKpiStrip
            cards={[
              { label: 'Total Expenses (Period)', value: isAdmin ? fmt(expensesTotal) : '****', color: '#dc2626' },
              { label: 'Company / Direct Expenses', value: isAdmin ? fmt(expensesDirectTotal) : '****', color: '#0f172a' },
              { label: 'Vendor Expenses', value: isAdmin ? fmt(expensesVendorTotal) : '****', color: '#6366f1' },
              { label: 'Expense Records', value: expenseRows.length, color: '#334155' }
            ]}
          />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1rem' }}>Detailed Expenses Report</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px' }}>
              <thead>
                <tr>
                  <th style={{ width: '105px', textAlign: 'center' }}>DATE</th>
                  <th style={{ textAlign: 'left' }}>DESCRIPTION</th>
                  <th style={{ textAlign: 'left' }}>CATEGORY</th>
                  <th style={{ textAlign: 'left' }}>TYPE</th>
                  <th style={{ textAlign: 'left' }}>VENDOR</th>
                  <th style={{ textAlign: 'left' }}>JOB ORDER</th>
                  <th style={{ textAlign: 'left', width: '110px' }}>RECORDED BY</th>
                  <th style={{ textAlign: 'right', width: '145px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {expenseRows.length > 0 ? (
                  expenseRows.map((exp, i) => (
                    <tr key={exp.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                      <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{exp.date}</td>
                      <td style={{ textAlign: 'left', fontWeight: '800', color: '#0f172a' }}>{exp.description}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem' }}>{exp.category || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.83rem', fontWeight: '700', color: '#6366f1' }}>{exp.type || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem' }}>{exp.vendor_name || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.82rem', fontFamily: 'monospace' }}>{exp.job_order_number || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.82rem', color: '#64748b' }}>{exp.created_by_name || '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: '900', color: '#dc2626', whiteSpace: 'nowrap' }}>{fmt(exp.amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No expenses found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {expenseRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1' }}>
                    <td colSpan="7" style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#0f172a' }}>
                      TOTAL EXPENSES ({expenseRows.length} entries)
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#dc2626', whiteSpace: 'nowrap' }}>
                      {fmt(expensesTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 4 — FUND TRANSFERS REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'fund_transfers' && (
        <div className="animate-fade-in">
          <PrintHeader title="Cashbook Fund Transfers Report" />
          <ReportKpiStrip
            cards={[
              { label: 'Total Transfer Volume', value: isAdmin ? fmt(transfersTotal) : '****', color: '#2563eb' },
              { label: 'Bank ➔ Cash', value: isAdmin ? fmt(transfersBankToCash) : '****', color: '#059669' },
              { label: 'Cash ➔ Bank', value: isAdmin ? fmt(transfersCashToBank) : '****', color: '#0f172a' },
              { label: 'Petty Cash ➔ Petty Cash', value: isAdmin ? fmt(transfersCashToCash) : '****', color: '#7c3aed' },
              { label: 'Bank ➔ Bank', value: isAdmin ? fmt(transfersBankToBank) : '****', color: '#0284c7' }
            ]}
          />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1rem' }}>Detailed Fund Transfers Report</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflowX: 'auto', background: '#ffffff' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px' }}>
              <thead>
                <tr>
                  <th style={{ width: '105px', textAlign: 'center' }}>DATE</th>
                  <th style={{ textAlign: 'left' }}>FROM ACCOUNT</th>
                  <th style={{ textAlign: 'left' }}>TO ACCOUNT</th>
                  <th style={{ textAlign: 'left', width: '140px' }}>TRANSFER TYPE</th>
                  <th style={{ textAlign: 'center', width: '115px' }}>REF #</th>
                  <th style={{ textAlign: 'left' }}>DESCRIPTION / NOTES</th>
                  <th style={{ textAlign: 'left', width: '110px' }}>RECORDED BY</th>
                  <th style={{ textAlign: 'right', width: '145px', whiteSpace: 'nowrap' }}>AMOUNT (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {fundTransferRows.length > 0 ? (
                  fundTransferRows.map((row, i) => (
                    <tr key={row.id || i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                      <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>{row.date}</td>
                      <td style={{ textAlign: 'left', fontWeight: '800', color: '#dc2626' }}>{row.from_account}</td>
                      <td style={{ textAlign: 'left', fontWeight: '800', color: '#059669' }}>{row.to_account}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.83rem', fontWeight: '700', color: '#2563eb' }}>{row.transfer_type || 'Internal Transfer'}</td>
                      <td style={{ textAlign: 'center', fontSize: '0.8rem', fontFamily: 'monospace', color: '#64748b' }}>{row.reference_number || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.85rem', color: '#334155' }}>{row.remark || '-'}</td>
                      <td style={{ textAlign: 'left', fontSize: '0.82rem', color: '#64748b' }}>{row.created_by_name || '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: '900', color: '#0f172a', whiteSpace: 'nowrap' }}>{fmt(row.amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No Fund Transfers found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {fundTransferRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1' }}>
                    <td colSpan="7" style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#0f172a' }}>
                      TOTAL TRANSFERRED ({fundTransferRows.length} transfers)
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '900', padding: '0.85rem 1rem', color: '#2563eb', whiteSpace: 'nowrap' }}>
                      {fmt(transfersTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 5 — CUSTOMER REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'customers' && (
        <div className="animate-fade-in">
          <PrintHeader title="Customer Account Statement" />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1.5rem' }}>Detailed Customer List</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ width: '55px', textAlign: 'center' }}>ID</th>
                  <th style={{ textAlign: 'left', width: '18%' }}>NAME</th>
                  <th style={{ textAlign: 'left', width: '22%' }}>EMAIL</th>
                  <th style={{ textAlign: 'center', width: '110px' }}>PHONE</th>
                  <th style={{ textAlign: 'center', width: '50px' }}>JOBS</th>
                  <th style={{ textAlign: 'right', width: '18%', whiteSpace: 'nowrap' }}>TOTAL REVENUE</th>
                  <th style={{ textAlign: 'right', width: '18%', whiteSpace: 'nowrap' }}>BALANCE</th>
                </tr>
              </thead>
              <tbody>
                {(data.customers || []).length > 0 ? (data.customers || []).map((c, i) => (
                  <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                    <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b' }}>#ID{c.id}</td>
                    <td style={{ textAlign: 'left', fontWeight: '800' }}>{c.name}</td>
                    <td style={{ textAlign: 'left', fontSize: '0.8rem', color: '#3b82f6', overflowWrap: 'break-word', wordBreak: 'break-word' }}>{c.email || '-'}</td>
                    <td style={{ textAlign: 'center', fontWeight: '600' }}>{c.phone || '-'}</td>
                    <td style={{ textAlign: 'center', fontWeight: '800' }}>{c.total_jobs || 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: '900', color: '#059669', whiteSpace: 'nowrap' }}>{fmt(c.total_revenue || c.rev_sum)}</td>
                    <td style={{ textAlign: 'right', fontWeight: '900', color: (Number(c.balance) || 0) > 0 ? '#dc2626' : '#059669', whiteSpace: 'nowrap' }}>{fmt(c.balance)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>No customer records found matching the current criteria.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 6 — VENDOR REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'vendors' && (
        <div className="animate-fade-in">
          <PrintHeader title="Vendor Ledger Statement" />
          <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1.5rem' }}>Vendor Ledger Breakdown</h3>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
            <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ width: '55px', textAlign: 'center' }}>ID</th>
                  <th style={{ textAlign: 'left', width: '18%' }}>NAME</th>
                  <th style={{ textAlign: 'left', width: '15%' }}>BUSINESS GROUP</th>
                  <th style={{ textAlign: 'left', width: '20%' }}>EMAIL</th>
                  <th style={{ textAlign: 'center', width: '110px' }}>PHONE</th>
                  <th style={{ textAlign: 'right', width: '18%', whiteSpace: 'nowrap' }}>TOTAL AMOUNT</th>
                  <th style={{ textAlign: 'right', width: '18%', whiteSpace: 'nowrap' }}>BALANCE</th>
                </tr>
              </thead>
              <tbody>
                {(data.vendors || []).length > 0 ? (data.vendors || []).map((v, i) => (
                  <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                    <td style={{ textAlign: 'center', fontWeight: '700', color: '#64748b' }}>#VET{v.id}</td>
                    <td style={{ textAlign: 'left', fontWeight: '800' }}>{v.name}</td>
                    <td style={{ textAlign: 'left', fontSize: '0.85rem' }}>{v.business_group || 'Standard'}</td>
                    <td style={{ textAlign: 'left', fontSize: '0.8rem', color: '#6366f1', overflowWrap: 'break-word', wordBreak: 'break-word' }}>{v.email || '-'}</td>
                    <td style={{ textAlign: 'center', fontWeight: '600' }}>{v.phone || '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: '900', color: '#dc2626', whiteSpace: 'nowrap' }}>{fmt(v.total_paid || v.purch_sum)}</td>
                    <td style={{ textAlign: 'right', fontWeight: '900', color: (Number(v.balance) || 0) > 0 ? '#ef4444' : '#059669', whiteSpace: 'nowrap' }}>{fmt(v.balance)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>No vendor records found matching the current criteria.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PrintFooter />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          TAB 7 — JOB ORDER REPORT
      ══════════════════════════════════════════════════════ */}
      {activeTab === 'jobs' && (
        <div className="animate-fade-in">
          <PrintHeader title={selectedJobId && jobPL ? `Project P&L: ${jobPL.title}` : 'Job Order Performance Record'} />

          <div className="no-print" style={{ marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ fontWeight: '800' }}>Single Project:</div>
            <select className="input-field" style={{ width: '380px', maxWidth: '100%' }} value={selectedJobId} onChange={handleJobChange}>
              <option value="">-- ALL PROJECTS --</option>
              {(data.jobs || []).map((j) => <option key={j.id} value={j.id}>{j.order_id} • {j.title}</option>)}
            </select>
            {loadingPL && <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading…</span>}
          </div>

          {jobPL ? (
            <>
              <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                {[
                  { label: 'Project ID', val: jobPL.job_id ? `#JOB${jobPL.job_id}` : '—' },
                  { label: 'Title', val: jobPL.title },
                  { label: 'Client', val: jobPL.client_name || '—' },
                  { label: 'Status', val: jobPL.status || '—', color: statusColor(jobPL.status) }
                ].map((x, i) => (
                  <div key={i} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.75rem 1.25rem' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase' }}>{x.label}</div>
                    <div style={{ fontWeight: '800', color: x.color || '#1e293b', fontSize: '0.95rem' }}>{x.val}</div>
                  </div>
                ))}
              </div>

              <ReportKpiStrip
                cards={[
                  { label: 'Contract Value', value: isAdmin ? fmt(jobPL.contract_total || 0) : '****', color: '#1e293b' },
                  { label: 'Revenue Received', value: isAdmin ? fmt(jobPL.revenue || 0) : '****', color: '#059669' },
                  { label: 'Total Expenses', value: isAdmin ? fmt(jobPL.expenses || 0) : '****', color: '#dc2626' },
                  { label: 'Net Profit', value: isAdmin ? fmt(jobPL.profit || 0) : '****', color: jobPL.profit >= 0 ? '#3b82f6' : '#ef4444' }
                ]}
              />
            </>
          ) : (
            <>
              <h3 className="no-print" style={{ fontWeight: '900', marginBottom: '1.5rem' }}>Master Project List</h3>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
                <table className="corporate-statement-table" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '75px', textAlign: 'center' }}>JOB ID</th>
                      <th style={{ textAlign: 'left', width: '22%' }}>TITLE</th>
                      <th style={{ textAlign: 'left', width: '20%' }}>CLIENT</th>
                      <th style={{ width: '90px', textAlign: 'center' }}>STATUS</th>
                      <th style={{ textAlign: 'right', width: '16%', whiteSpace: 'nowrap' }}>CONTRACT (SAR)</th>
                      <th style={{ textAlign: 'right', width: '15%', whiteSpace: 'nowrap' }}>PAID (SAR)</th>
                      <th style={{ textAlign: 'right', width: '15%', whiteSpace: 'nowrap' }}>BALANCE (SAR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.jobs || []).length > 0 ? (data.jobs || []).map((j, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #eee' }}>
                        <td style={{ textAlign: 'center', fontWeight: '800' }}>{j.order_id || `#JOB${j.id}`}</td>
                        <td style={{ textAlign: 'left', fontWeight: '700' }}>{j.title}</td>
                        <td style={{ textAlign: 'left', fontWeight: '600' }}>{j.customer__name}</td>
                        <td style={{ textAlign: 'center' }}>
                          <b style={{ color: statusColor(j.status), fontSize: '0.75rem' }}>{(j.status || '').toUpperCase()}</b>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>{fmt(j.total_amount)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: '700', whiteSpace: 'nowrap' }}>{fmt(j.paid)}</td>
                        <td style={{ textAlign: 'right', color: (Number(j.balance) || 0) > 0 ? '#dc2626' : '#059669', fontWeight: '900', whiteSpace: 'nowrap' }}>{fmt(j.balance)}</td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontStyle: 'italic' }}>No job orders found matching the current criteria.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <PrintFooter />
        </div>
      )}
    </div>
  )
}

export default Reports
