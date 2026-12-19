import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  Download, Edit, Trash2, Plus, Search, RefreshCw,
  Calendar, Clock, UserCheck, Banknote, Printer,
  FileSpreadsheet, CreditCard, ChevronLeft, ChevronRight,
  TrendingUp, Layers, CheckCircle2, AlertCircle, AlertTriangle, X,
  Fingerprint, ChevronDown, ChevronUp, ShieldAlert, CheckCircle, ShieldCheck
} from 'lucide-react'
import KioskStatusPill from '../components/salary/KioskStatusPill'
import TimesheetSegmentRow from '../components/salary/TimesheetSegmentRow'
import ShiftsAndRulesTab from '../components/salary/ShiftsAndRulesTab'
import OwnerOtRatesTab from '../components/salary/OwnerOtRatesTab'
import OtApprovalModal from '../components/salary/OtApprovalModal'
import api from '../api'
import { useSettings } from '../contexts/SettingsContext'
import PageHeaderButton from '../components/common/PageHeaderButton'
import { CredAnimatedTabs } from '../components/cashbook/cred/CredAnimatedTabs'
import CredSearchInput from '../components/cashbook/cred/CredSearchInput'
import PlainFilterDropdown from '../components/common/PlainFilterDropdown'
import CredPagination from '../components/cashbook/cred/CredPagination'
import SkeletonLoader from '../components/common/SkeletonLoader'
import {
  ModalShell,
  Field,
  TextInput,
  NumberInput,
  Select,
  Textarea
} from '../components/common/FormPrimitives'
import { showConfirm, showError, showToast } from '../utils/swal'
import { handlePdfResponse } from '../utils/pdfDownload'
import { exportTableToPdf, formatCurrency, printPaymentVoucher } from '../utils/cashbookPdfGenerator'
import { isCurrentUserAdmin } from '../constants/permissions'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

const getCurrentMonthDisplay = () => {
  const d = new Date()
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}

const displayToMonthValue = (val) => {
  if (!val || val === 'All') return ''
  const parts = String(val).trim().split(' ')
  if (parts.length === 2) {
    const mIdx = MONTH_NAMES.indexOf(parts[0])
    if (mIdx !== -1) {
      const mm = String(mIdx + 1).padStart(2, '0')
      return `${parts[1]}-${mm}`
    }
  }
  return ''
}

const monthValueToDisplay = (val) => {
  if (!val) return 'All'
  const [yStr, mStr] = String(val).split('-')
  const y = parseInt(yStr, 10)
  const mIdx = parseInt(mStr, 10) - 1
  if (!isNaN(y) && mIdx >= 0 && mIdx < 12) {
    return `${MONTH_NAMES[mIdx]} ${y}`
  }
  return 'All'
}

const shiftMonthDisplay = (currentDisplay, delta) => {
  let date = new Date()
  if (currentDisplay && currentDisplay !== 'All') {
    const parts = currentDisplay.split(' ')
    if (parts.length === 2) {
      const mIdx = MONTH_NAMES.indexOf(parts[0])
      const yr = parseInt(parts[1], 10)
      if (mIdx !== -1 && !isNaN(yr)) {
        date = new Date(yr, mIdx, 1)
      }
    }
  }
  date.setMonth(date.getMonth() + delta)
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`
}

const formatDateDisplay = (d) => {
  if (!d) return '—'
  try {
    const date = new Date(d)
    if (isNaN(date.getTime())) return d
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return d
  }
}

const getDayName = (dateStr) => {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', { weekday: 'short' })
  } catch {
    return ''
  }
}

const formatTabular = (num) => {
  const val = parseFloat(num) || 0
  const parts = val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split('.')
  return (
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
      {parts[0]}<span style={{ opacity: 0.55, fontSize: '0.85em' }}>.{parts[1]}</span>
    </span>
  )
}

const cleanStaffName = (name) => {
  if (!name) return 'Employee'
  // Remove any concatenated email address from the name
  return name.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '').trim() || name
}

const formatPunchTimeClean = (val) => {
  if (!val) return null
  let str = String(val).trim()
  // Strip seconds ":ss" before AM/PM
  str = str.replace(/:[0-9]{2}(\s*[AaPp][Mm])/, '$1')
  // Strip seconds ":ss" if at the end of 24h time string
  str = str.replace(/:\d{2}$/, '')
  // Strip leading 0 from single digit hours: "09:00 AM" -> "9:00 AM"
  str = str.replace(/^0(\d:)/, '$1')
  return str
}

const Salary = () => {
  const isAdmin = isCurrentUserAdmin()
  const { settings } = useSettings()
  const currency = settings?.currency || 'SAR'
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const tabParam = searchParams.get('tab')
  const allowedTabs = useMemo(() => (
    isAdmin
      ? ['vouchers', 'timesheets', 'ledgers', 'shifts_rules', 'ot_rates']
      : ['timesheets', 'shifts_rules']
  ), [isAdmin])
  const defaultTab = isAdmin ? 'vouchers' : 'timesheets'

  const [activeTab, setActiveTab] = useState(() => (
    allowedTabs.includes(tabParam) ? tabParam : defaultTab
  ))
  const [kioskAutoRefresh, setKioskAutoRefresh] = useState(true)
  const [expandedRowIds, setExpandedRowIds] = useState({})
  const [showOtApprovalModal, setShowOtApprovalModal] = useState(false)
  const [selectedOtTimesheets, setSelectedOtTimesheets] = useState([])
  const isOwnerUser = isCurrentUserAdmin()

  // Keep state synchronized with URL (e.g. browser back/forward or direct navigation)
  useEffect(() => {
    const currentParam = searchParams.get('tab')
    if (currentParam && allowedTabs.includes(currentParam)) {
      if (currentParam !== activeTab) {
        setActiveTab(currentParam)
      }
    } else if (!currentParam) {
      if (activeTab !== defaultTab) {
        setActiveTab(defaultTab)
      }
    } else {
      // Invalid or non-admin tab in URL: redirect to default
      setActiveTab(defaultTab)
      setSearchParams({ tab: defaultTab }, { replace: true })
    }
  }, [searchParams, allowedTabs, defaultTab, activeTab, setSearchParams])

  const handleTabChange = useCallback((newTab) => {
    if (!allowedTabs.includes(newTab)) return
    setActiveTab(newTab)
    setSearchParams({ tab: newTab }, { replace: true })
  }, [allowedTabs, setSearchParams])

  // ═══════════════════════════════════════════════════════════════════════════
  // DATA STATES
  // ═══════════════════════════════════════════════════════════════════════════
  const [salaries, setSalaries] = useState([])
  const [timesheets, setTimesheets] = useState([])
  const [ledgers, setLedgers] = useState([])
  const [staffUsers, setStaffUsers] = useState([])

  const [loadingSalaries, setLoadingSalaries] = useState(true)
  const [loadingTimesheets, setLoadingTimesheets] = useState(false)
  const [loadingLedgers, setLoadingLedgers] = useState(false)

  // ── Fetch Staff Users ──
  const fetchStaffUsers = useCallback(async () => {
    try {
      let list = []
      try {
        const res = await api.get('timesheets/staff-users/')
        const data = res.data?.results || res.data || []
        if (Array.isArray(data) && data.length > 0) list = data
      } catch (e1) {
        console.warn('timesheets/staff-users/ fallback')
      }
      if (list.length === 0) {
        try {
          const res = await api.get('staff-timesheets/staff-users/')
          const data = res.data?.results || res.data || []
          if (Array.isArray(data) && data.length > 0) list = data
        } catch (e2) {}
      }
      if (list.length === 0) {
        try {
          const res = await api.get('accounts/users/')
          const data = res.data?.results || res.data || []
          if (Array.isArray(data) && data.length > 0) {
            list = data.map(u => ({
              id: u.id,
              username: u.username,
              full_name: (u.first_name || u.last_name) ? `${u.first_name} ${u.last_name}`.trim() : u.username,
              role: u.role || 'Staff'
            }))
          }
        } catch (e3) {}
      }
      setStaffUsers(list)
    } catch (err) {
      console.error('Failed to fetch staff users:', err)
    }
  }, [])

  // ── Fetch Salaries ──
  const fetchSalaries = useCallback(async () => {
    if (!isAdmin) return
    try {
      setLoadingSalaries(true)
      const res = await api.get('salaries/')
      setSalaries(res.data?.results || res.data || [])
    } catch (err) {
      console.error('Failed to fetch salaries:', err)
      showError('Fetch Error', 'Unable to retrieve salary payment records.')
    } finally {
      setLoadingSalaries(false)
    }
  }, [isAdmin])

  // ── Fetch Timesheets ──
  const fetchTimesheets = useCallback(async () => {
    try {
      setLoadingTimesheets(true)
      const res = await api.get('timesheets/')
      setTimesheets(res.data?.results || res.data || [])
    } catch (err) {
      console.error('Failed to fetch timesheets:', err)
    } finally {
      setLoadingTimesheets(false)
    }
  }, [])

  // ── Fetch Ledgers ──
  const fetchLedgers = useCallback(async () => {
    if (!isAdmin) return
    try {
      setLoadingLedgers(true)
      const res = await api.get('salaries/ledger/')
      setLedgers(res.data || [])
    } catch (err) {
      console.error('Failed to fetch employee ledgers:', err)
    } finally {
      setLoadingLedgers(false)
    }
  }, [isAdmin])

  useEffect(() => {
    fetchStaffUsers()
    if (isAdmin) {
      fetchSalaries()
      fetchLedgers()
    }
    fetchTimesheets()
  }, [fetchStaffUsers, fetchSalaries, fetchTimesheets, fetchLedgers, isAdmin])

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 1: SALARY PAYMENTS (VOUCHERS) STATE & LOGIC
  // ═══════════════════════════════════════════════════════════════════════════
  const [voucherSearch, setVoucherSearch] = useState('')
  const [voucherMonth, setVoucherMonth] = useState('All')
  const [voucherPage, setVoucherPage] = useState(1)
  const PAGE_SIZE_VOUCHERS = 25

  // Salary Modal State
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false)
  const [editingSalary, setEditingSalary] = useState(null)
  const [salarySaving, setSalarySaving] = useState(false)
  const [salaryFormData, setSalaryFormData] = useState({
    user_id: '',
    staff_name: '',
    paid_month: getCurrentMonthDisplay(),
    payment_date: new Date().toISOString().split('T')[0],
    base_salary: '',
    overtime_hours: '',
    overtime_amount: '',
    amount: '',
    description: ''
  })

  // Selected Staff Attendance Summary for Salary Modal
  const selectedStaffAttendanceSummary = useMemo(() => {
    if (!salaryFormData.user_id && !salaryFormData.staff_name) return null
    const monthStr = displayToMonthValue(salaryFormData.paid_month)
    const staffTs = timesheets.filter(t => {
      const match = (salaryFormData.user_id && String(t.user) === String(salaryFormData.user_id)) ||
        (salaryFormData.staff_name && t.staff_name?.toLowerCase().trim() === salaryFormData.staff_name.toLowerCase().trim())
      const mMatch = !monthStr || (t.date && t.date.startsWith(monthStr))
      return match && mMatch
    })
    const shiftsWorked = staffTs.filter(t => t.status === 'PRESENT').length
    const lateDays = staffTs.filter(t => (t.total_late_minutes || 0) > 0).length
    const approvedOtItems = staffTs.filter(t => t.ot_status === 'APPROVED')
    const approvedOtHours = approvedOtItems.reduce((sum, t) => sum + Number(t.overtime_hours || 0), 0)
    const approvedOtAmount = approvedOtItems.reduce((sum, t) => sum + Number(t.ot_approved_amount || 0), 0)
    const sampleRate = approvedOtHours > 0 ? (approvedOtAmount / approvedOtHours) : 0
    const sampleSource = approvedOtItems[0]?.ot_rate_source || 'Owner Rate'
    return { shiftsWorked, lateDays, approvedOtHours, approvedOtAmount, sampleRate, sampleSource }
  }, [timesheets, salaryFormData.user_id, salaryFormData.staff_name, salaryFormData.paid_month])

  const hasExistingSalaryVoucher = useMemo(() => {
    if (!salaryFormData.staff_name && !salaryFormData.user_id) return false
    return salaries.some(s => {
      const matchStaff = (salaryFormData.user_id && s.staff && String(s.staff) === String(salaryFormData.user_id)) ||
        (salaryFormData.staff_name && s.staff_name?.toLowerCase().trim() === salaryFormData.staff_name?.toLowerCase().trim())
      const matchMonth = s.paid_month === salaryFormData.paid_month
      const notEditing = !editingSalary || s.id !== editingSalary.id
      return matchStaff && matchMonth && notEditing
    })
  }, [salaries, salaryFormData.user_id, salaryFormData.staff_name, salaryFormData.paid_month, editingSalary])

  // Filtered Salaries
  const filteredSalaries = useMemo(() => {
    let list = salaries || []
    if (voucherMonth && voucherMonth !== 'All') {
      const vm = voucherMonth.trim().toLowerCase()
      list = list.filter(s => (s.paid_month || '').trim().toLowerCase() === vm)
    }
    if (voucherSearch.trim()) {
      const q = voucherSearch.trim().toLowerCase()
      list = list.filter(s =>
        (s.staff_name || '').toLowerCase().includes(q) ||
        (s.paid_month || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
      )
    }
    return list
  }, [salaries, voucherMonth, voucherSearch])

  // KPIs for Salaries
  const salaryMetrics = useMemo(() => {
    const curMonth = getCurrentMonthDisplay().trim().toLowerCase()
    let totalPaid = 0
    let totalOvertime = 0
    let curMonthPaid = 0
    let totalPending = 0

    ;(salaries || []).forEach(s => {
      const paid = parseFloat(s.amount) || 0
      const ot = parseFloat(s.overtime_amount) || 0
      const base = parseFloat(s.base_salary) || 0
      const owed = parseFloat(s.total_salary) || (base + ot)
      totalPaid += paid
      totalOvertime += ot
      if ((s.paid_month || '').trim().toLowerCase() === curMonth) {
        curMonthPaid += paid
      }
      totalPending += Math.max(0, owed - paid)
    })

    return { totalPaid, totalOvertime, curMonthPaid, totalPending }
  }, [salaries])

  const paginatedSalaries = useMemo(() => {
    const start = (voucherPage - 1) * PAGE_SIZE_VOUCHERS
    return filteredSalaries.slice(start, start + PAGE_SIZE_VOUCHERS)
  }, [filteredSalaries, voucherPage])

  const totalVoucherPages = Math.ceil(filteredSalaries.length / PAGE_SIZE_VOUCHERS) || 1

  const handleOpenSalaryModal = (salary = null) => {
    setEditingSalary(salary)
    if (salary) {
      const base = parseFloat(salary.base_salary) > 0 ? salary.base_salary : (salary.amount || '')
      const sName = salary.staff_name || ''
      const matched = staffUsers.find(u =>
        (u.full_name && u.full_name.trim().toLowerCase() === sName.trim().toLowerCase()) ||
        (u.username && u.username.trim().toLowerCase() === sName.trim().toLowerCase())
      )
      setSalaryFormData({
        user_id: matched ? String(matched.id) : '',
        staff_name: sName,
        paid_month: salary.paid_month || getCurrentMonthDisplay(),
        payment_date: salary.payment_date || new Date().toISOString().split('T')[0],
        base_salary: base,
        overtime_hours: salary.overtime_hours || '',
        overtime_amount: salary.overtime_amount || '',
        amount: salary.amount || '',
        description: salary.description || ''
      })
    } else {
      setSalaryFormData({
        user_id: '',
        staff_name: '',
        paid_month: voucherMonth !== 'All' ? voucherMonth : getCurrentMonthDisplay(),
        payment_date: new Date().toISOString().split('T')[0],
        base_salary: '',
        overtime_hours: '',
        overtime_amount: '',
        amount: '',
        description: ''
      })
    }
    setIsSalaryModalOpen(true)
  }

  const handleSalaryStaffSelect = (val) => {
    if (!val) {
      setSalaryFormData(prev => ({ ...prev, user_id: '', staff_name: '' }))
      return
    }
    const found = staffUsers.find(u => String(u.id) === String(val))
    let displayName = found ? (found.full_name || found.username) : val
    if (found && found.email && displayName.includes(found.email)) {
      displayName = displayName.replace(found.email, '').trim()
    }
    const mStr = displayToMonthValue(salaryFormData.paid_month)
    const staffTs = timesheets.filter(t => {
      const match = String(t.user) === String(found ? found.id : '') || t.staff_name?.toLowerCase().trim() === displayName.toLowerCase().trim()
      const mMatch = !mStr || (t.date && t.date.startsWith(mStr))
      return match && mMatch
    })
    const approvedOt = staffTs.filter(t => t.ot_status === 'APPROVED')
    const otHrs = approvedOt.reduce((s, t) => s + Number(t.overtime_hours || 0), 0)
    const otAmt = approvedOt.reduce((s, t) => s + Number(t.ot_approved_amount || 0), 0)
    setSalaryFormData(prev => ({
      ...prev,
      user_id: String(found ? found.id : ''),
      staff_name: displayName,
      base_salary: prev.base_salary || (found && found.base_salary ? String(found.base_salary) : ''),
      overtime_hours: otHrs > 0 ? String(otHrs) : prev.overtime_hours,
      overtime_amount: (isOwnerUser && otAmt > 0) ? String(otAmt.toFixed(2)) : prev.overtime_amount
    }))
  }

  const handleSubmitSalary = async (e) => {
    e.preventDefault()
    if (!salaryFormData.user_id && staffUsers.length > 0) {
      showError('Employee Required', 'Please select an employee before saving the voucher.')
      return
    }
    if (!salaryFormData.staff_name.trim()) {
      showError('Staff Required', 'Please specify the staff member name.')
      return
    }

    if (hasExistingSalaryVoucher) {
      showError('Duplicate Voucher', `A salary voucher already exists for ${salaryFormData.staff_name} in ${salaryFormData.paid_month}. Please edit the existing voucher instead.`)
      return
    }

    const baseVal = parseFloat(salaryFormData.base_salary) || 0
    const otVal = parseFloat(salaryFormData.overtime_amount) || 0
    const paidVal = parseFloat(salaryFormData.amount) || 0
    const totalOwed = baseVal + otVal

    if (totalOwed <= 0 && paidVal <= 0) {
      showError('Amount Required', 'Please specify base salary, overtime, or amount paid.')
      return
    }

    const totalSalary = totalOwed > 0 ? totalOwed : paidVal
    const amountPaid = paidVal > 0 ? paidVal : totalOwed
    if (amountPaid > totalSalary) {
      showError('Invalid Amount', `Amount paid (${amountPaid}) cannot exceed total salary entitlement (${totalSalary}).`)
      return
    }

    try {
      setSalarySaving(true)
      const payload = {
        staff: salaryFormData.user_id ? parseInt(salaryFormData.user_id, 10) : null,
        staff_name: salaryFormData.staff_name.trim(),
        paid_month: salaryFormData.paid_month.trim() || getCurrentMonthDisplay(),
        payment_date: salaryFormData.payment_date || new Date().toISOString().split('T')[0],
        base_salary: baseVal,
        overtime_hours: parseFloat(salaryFormData.overtime_hours) || 0,
        overtime_amount: otVal,
        total_salary: totalSalary,
        amount: amountPaid,
        description: (salaryFormData.description || '').trim()
      }

      if (editingSalary) {
        await api.put(`salaries/${editingSalary.id}/`, payload)
        showToast('Salary payment updated successfully')
      } else {
        await api.post('salaries/', payload)
        showToast('Salary payment recorded successfully')
      }

      setIsSalaryModalOpen(false)
      fetchSalaries()
      fetchLedgers()
    } catch (err) {
      console.error('Failed to save salary payment:', err)
      const msg = err.response?.data?.detail 
        || (typeof err.response?.data === 'string' ? err.response.data : JSON.stringify(err.response?.data))
        || 'Failed to save salary payment.'
      showError('Save Error', msg)
    } finally {
      setSalarySaving(false)
    }
  }

  const handleDeleteSalary = async (salary) => {
    const confirmed = await showConfirm(
      'Delete Salary Payment?',
      `Are you sure you want to delete the salary record for "${salary.staff_name}" (${salary.paid_month})?`
    )
    if (!confirmed) return

    try {
      await api.delete(`salaries/${salary.id}/`)
      showToast('Salary payment deleted')
      fetchSalaries()
      fetchLedgers()
    } catch (err) {
      console.error('Failed to delete salary:', err)
      showError('Delete Failed', 'Could not delete salary payment.')
    }
  }

  const handlePrintSalaryVoucher = async (item) => {
    try {
      const res = await api.get(`salaries/${item.id}/voucher-pdf/`, { responseType: 'blob' })
      handlePdfResponse(res, `Salary_Voucher_${(item.staff_name || 'Staff').replace(/[^a-zA-Z0-9]/g, '_')}_${item.paid_month || 'voucher'}.pdf`)
    } catch (err) {
      console.warn('Backend voucher-pdf fallback:', err)
      const base = parseFloat(item.base_salary) || 0
      const ot = parseFloat(item.overtime_amount) || 0
      const paid = parseFloat(item.amount) || 0
      printPaymentVoucher({
        voucherType: 'PAYMENT VOUCHER - SALARY DISBURSEMENT',
        voucherNo: `SAL-${item.id}`,
        date: item.payment_date || new Date().toISOString().split('T')[0],
        amount: paid,
        payeeName: item.staff_name || 'Staff Member',
        payeeRole: 'Staff / Employee',
        paymentMode: 'Cash / Bank Transfer',
        category: 'Staff Salary',
        description: `Salary disbursement for ${item.paid_month || 'period'}.`,
        particulars: [
          { item: `Base Salary - ${item.paid_month || 'Monthly'}`, qty: '1', rate: formatCurrency(base || paid), amount: formatCurrency(base || paid) },
          ...(ot > 0 ? [{ item: `Overtime (${item.overtime_hours || 0} hrs)`, qty: '1', rate: formatCurrency(ot), amount: formatCurrency(ot) }] : [])
        ],
        notes: item.description || ''
      })
    }
  }

  const handleExportSalariesPdf = () => {
    const columns = [
      { header: 'STAFF NAME', dataKey: 'staff' },
      { header: 'MONTH', dataKey: 'month' },
      { header: 'PAYMENT DATE', dataKey: 'date' },
      { header: 'BASE SALARY', dataKey: 'base' },
      { header: 'OVERTIME', dataKey: 'ot' },
      { header: 'TOTAL OWED', dataKey: 'total' },
      { header: 'AMOUNT PAID', dataKey: 'paid' },
      { header: 'PENDING', dataKey: 'pending' }
    ]
    const rows = filteredSalaries.map(s => {
      const base = parseFloat(s.base_salary) || 0
      const ot = parseFloat(s.overtime_amount) || 0
      const tot = parseFloat(s.total_salary) || (base + ot)
      const paid = parseFloat(s.amount) || 0
      const pend = tot - paid
      return {
        staff: s.staff_name || '—',
        month: s.paid_month || '—',
        date: formatDateDisplay(s.payment_date),
        base: formatCurrency(base),
        ot: ot > 0 ? `${s.overtime_hours ? `${s.overtime_hours}h / ` : ''}${formatCurrency(ot)}` : '—',
        total: formatCurrency(tot),
        paid: formatCurrency(paid),
        pending: pend > 0 ? formatCurrency(pend) : '0.00 SAR'
      }
    })
    exportTableToPdf({
      title: 'Salary Payments & Disbursements Ledger',
      subtitle: `Filter Month: ${voucherMonth} | Total Records: ${filteredSalaries.length}`,
      columns,
      rows,
      totals: {
        paid: formatCurrency(salaryMetrics.totalPaid),
        pending: formatCurrency(salaryMetrics.totalPending)
      },
      fileName: `salary_payments_${new Date().toISOString().split('T')[0]}.pdf`
    })
  }

  const handleExportSalariesCsv = () => {
    const headers = ['Staff Name', 'Month', 'Payment Date', 'Base Salary (SAR)', 'Overtime Hours', 'Overtime Amount (SAR)', 'Total Owed (SAR)', 'Amount Paid (SAR)', 'Pending Balance (SAR)', 'Description']
    const rows = filteredSalaries.map(s => {
      const base = parseFloat(s.base_salary) || 0
      const otAmt = parseFloat(s.overtime_amount) || 0
      const tot = parseFloat(s.total_salary) || (base + otAmt)
      const paid = parseFloat(s.amount) || 0
      const pend = tot - paid
      return [
        `"${(s.staff_name || '').replace(/"/g, '""')}"`,
        `"${(s.paid_month || '').replace(/"/g, '""')}"`,
        `"${s.payment_date || ''}"`,
        base.toFixed(2),
        s.overtime_hours || 0,
        otAmt.toFixed(2),
        tot.toFixed(2),
        paid.toFixed(2),
        pend.toFixed(2),
        `"${(s.description || '').replace(/"/g, '""')}"`
      ].join(',')
    })
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `salary_payments_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 2: STAFF TIMESHEETS STATE & LOGIC
  // ═══════════════════════════════════════════════════════════════════════════
  const [timesheetSearch, setTimesheetSearch] = useState('')
  const [timesheetStaffFilter, setTimesheetStaffFilter] = useState('All')
  const [timesheetMonth, setTimesheetMonth] = useState(() => getCurrentMonthDisplay())
  const [timesheetStatusFilter, setTimesheetStatusFilter] = useState('ALL')
  const [timesheetPage, setTimesheetPage] = useState(1)
  const PAGE_SIZE_TIMESHEETS = 25

  // Daily Timesheet Modal State
  const [isTimesheetModalOpen, setIsTimesheetModalOpen] = useState(false)
  const [editingTimesheet, setEditingTimesheet] = useState(null)
  const [timesheetSaving, setTimesheetSaving] = useState(false)
  const [timesheetFormData, setTimesheetFormData] = useState({
    user_id: '',
    staff_name: '',
    date: new Date().toISOString().split('T')[0],
    in_time: '09:00:00 AM',
    lunch_time: '01:00:00 PM',
    out_time: '10:00:00 PM',
    debit: '',
    credit: '',
    overtime_hours: '',
    overtime_text: '',
    ot_details: '',
    is_off_day: false
  })

  // Bulk Month Generator Modal State
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false)
  const [generateSaving, setGenerateSaving] = useState(false)
  const [generateFormData, setGenerateFormData] = useState({
    user_id: '',
    staff_name: '',
    month: getCurrentMonthDisplay(),
    in_time: '09:00:00 AM',
    lunch_time: '01:00:00 PM',
    out_time: '10:00:00 PM',
    off_days: 'friday',
    overwrite_existing: false
  })

  // Filtered Timesheets with quick status chips
  const filteredTimesheets = useMemo(() => {
    let list = timesheets || []
    if (timesheetStaffFilter && timesheetStaffFilter !== 'All') {
      const sf = timesheetStaffFilter.trim().toLowerCase()
      list = list.filter(t => (t.staff_name || '').trim().toLowerCase() === sf)
    }
    if (timesheetMonth && timesheetMonth !== 'All') {
      const [mName, yStr] = timesheetMonth.split(' ')
      const mIdx = MONTH_NAMES.indexOf(mName)
      if (mIdx !== -1 && yStr) {
        const prefix = `${yStr}-${String(mIdx + 1).padStart(2, '0')}`
        list = list.filter(t => (t.date || '').startsWith(prefix))
      }
    }
    if (timesheetSearch.trim()) {
      const q = timesheetSearch.trim().toLowerCase()
      list = list.filter(t =>
        (t.staff_name || '').toLowerCase().includes(q) ||
        (t.date || '').toLowerCase().includes(q) ||
        (t.overtime_text || '').toLowerCase().includes(q) ||
        (t.ot_details || '').toLowerCase().includes(q)
      )
    }
    if (timesheetStatusFilter === 'PRESENT') {
      list = list.filter(t => t.status === 'PRESENT' && !t.is_off_day && !(t.total_late_minutes > 0))
    } else if (timesheetStatusFilter === 'LATE') {
      list = list.filter(t => (t.total_late_minutes || 0) > 0)
    } else if (timesheetStatusFilter === 'PENDING_OT') {
      list = list.filter(t => Number(t.overtime_hours || 0) > 0 && t.ot_status !== 'APPROVED')
    } else if (timesheetStatusFilter === 'REST_DAY') {
      list = list.filter(t => Boolean(t.is_off_day))
    } else if (timesheetStatusFilter === 'INCOMPLETE') {
      list = list.filter(t => t.status === 'INCOMPLETE' || t.segments?.some(s => s.status === 'INCOMPLETE'))
    }
    return list
  }, [timesheets, timesheetStaffFilter, timesheetMonth, timesheetSearch, timesheetStatusFilter])

  // Status Filter Counts for Quick Chips
  const statusFilterCounts = useMemo(() => {
    let base = timesheets || []
    if (timesheetStaffFilter && timesheetStaffFilter !== 'All') {
      const sf = timesheetStaffFilter.trim().toLowerCase()
      base = base.filter(t => (t.staff_name || '').trim().toLowerCase() === sf)
    }
    if (timesheetMonth && timesheetMonth !== 'All') {
      const [mName, yStr] = timesheetMonth.split(' ')
      const mIdx = MONTH_NAMES.indexOf(mName)
      if (mIdx !== -1 && yStr) {
        const prefix = `${yStr}-${String(mIdx + 1).padStart(2, '0')}`
        base = base.filter(t => (t.date || '').startsWith(prefix))
      }
    }
    return {
      all: base.length,
      present: base.filter(t => t.status === 'PRESENT' && !t.is_off_day && !(t.total_late_minutes > 0)).length,
      late: base.filter(t => (t.total_late_minutes || 0) > 0).length,
      pendingOt: base.filter(t => Number(t.overtime_hours || 0) > 0 && t.ot_status !== 'APPROVED').length,
      restDay: base.filter(t => Boolean(t.is_off_day)).length,
      incomplete: base.filter(t => t.status === 'INCOMPLETE' || t.segments?.some(s => s.status === 'INCOMPLETE')).length
    }
  }, [timesheets, timesheetStaffFilter, timesheetMonth])

  // KPIs for Timesheets
  const timesheetMetrics = useMemo(() => {
    let totalOvertimeHours = 0
    let pendingOtCount = 0
    let presentCount = 0
    let lateCount = 0
    let totalLateMinutes = 0
    let offDays = 0

    filteredTimesheets.forEach(t => {
      const ot = parseFloat(t.overtime_hours) || 0
      totalOvertimeHours += ot
      if (ot > 0 && t.ot_status !== 'APPROVED') {
        pendingOtCount++
      }
      if (t.is_off_day) {
        offDays++
      } else {
        if (t.status === 'PRESENT') presentCount++
        const late = parseInt(t.total_late_minutes, 10) || 0
        if (late > 0) {
          lateCount++
          totalLateMinutes += late
        }
      }
    })

    return {
      totalLogged: filteredTimesheets.length,
      presentCount,
      lateCount,
      totalLateMinutes,
      pendingOtCount,
      totalOvertimeHours,
      offDays
    }
  }, [filteredTimesheets])

  const paginatedTimesheets = useMemo(() => {
    const start = (timesheetPage - 1) * PAGE_SIZE_TIMESHEETS
    return filteredTimesheets.slice(start, start + PAGE_SIZE_TIMESHEETS)
  }, [filteredTimesheets, timesheetPage])

  const totalTimesheetPages = Math.ceil(filteredTimesheets.length / PAGE_SIZE_TIMESHEETS) || 1

  const handleOpenTimesheetModal = (entry = null) => {
    setEditingTimesheet(entry)
    if (entry) {
      setTimesheetFormData({
        user_id: entry.user ? String(entry.user) : '',
        staff_name: entry.staff_name || '',
        date: entry.date || new Date().toISOString().split('T')[0],
        in_time: entry.in_time || '09:00:00 AM',
        lunch_time: entry.lunch_time || '01:00:00 PM',
        out_time: entry.out_time || '10:00:00 PM',
        debit: entry.debit ? String(entry.debit) : '',
        credit: entry.credit ? String(entry.credit) : '',
        overtime_hours: entry.overtime_hours ? String(entry.overtime_hours) : '',
        overtime_text: entry.overtime_text || '',
        ot_details: entry.ot_details || '',
        is_off_day: Boolean(entry.is_off_day)
      })
    } else {
      setTimesheetFormData({
        user_id: staffUsers[0] ? String(staffUsers[0].id) : '',
        staff_name: staffUsers[0] ? (staffUsers[0].full_name || staffUsers[0].username) : '',
        date: new Date().toISOString().split('T')[0],
        in_time: '09:00:00 AM',
        lunch_time: '01:00:00 PM',
        out_time: '10:00:00 PM',
        debit: '',
        credit: '',
        overtime_hours: '',
        overtime_text: '',
        ot_details: '',
        is_off_day: false
      })
    }
    setIsTimesheetModalOpen(true)
  }

  const handleSubmitTimesheet = async (e) => {
    e.preventDefault()
    if (!timesheetFormData.staff_name.trim()) {
      showError('Staff Required', 'Please select or specify the staff member.')
      return
    }

    try {
      setTimesheetSaving(true)
      const rawUserId = timesheetFormData.user_id ? parseInt(timesheetFormData.user_id, 10) : null
      const payload = {
        user: !isNaN(rawUserId) ? rawUserId : null,
        staff_name: timesheetFormData.staff_name.trim(),
        date: timesheetFormData.date,
        in_time: timesheetFormData.is_off_day ? '' : (timesheetFormData.in_time || ''),
        lunch_time: timesheetFormData.is_off_day ? '' : (timesheetFormData.lunch_time || ''),
        out_time: timesheetFormData.is_off_day ? '' : (timesheetFormData.out_time || ''),
        debit: parseFloat(timesheetFormData.debit) || 0,
        credit: parseFloat(timesheetFormData.credit) || 0,
        overtime_hours: parseFloat(timesheetFormData.overtime_hours) || 0,
        overtime_text: timesheetFormData.overtime_text || '',
        ot_details: timesheetFormData.ot_details || '',
        is_off_day: Boolean(timesheetFormData.is_off_day)
      }

      if (editingTimesheet) {
        await api.put(`timesheets/${editingTimesheet.id}/`, payload)
        showToast('Timesheet updated')
      } else {
        await api.post('timesheets/', payload)
        showToast('Timesheet entry recorded')
      }

      setIsTimesheetModalOpen(false)
      fetchTimesheets()
    } catch (err) {
      console.error('Failed to save timesheet entry:', err)
      showError('Save Error', 'Could not save timesheet entry.')
    } finally {
      setTimesheetSaving(false)
    }
  }

  const handleDeleteTimesheet = async (entry) => {
    const confirmed = await showConfirm(
      'Delete Timesheet Entry?',
      `Are you sure you want to delete the timesheet for ${entry.staff_name} on ${entry.date}?`
    )
    if (!confirmed) return

    try {
      await api.delete(`timesheets/${entry.id}/`)
      showToast('Timesheet entry deleted')
      fetchTimesheets()
    } catch (err) {
      console.error('Failed to delete timesheet:', err)
      showError('Delete Failed', 'Could not delete timesheet record.')
    }
  }

  const handleOpenGenerateModal = () => {
    setGenerateFormData({
      user_id: staffUsers[0] ? String(staffUsers[0].id) : '',
      staff_name: staffUsers[0] ? (staffUsers[0].full_name || staffUsers[0].username) : '',
      month: timesheetMonth !== 'All' ? timesheetMonth : getCurrentMonthDisplay(),
      in_time: '09:00:00 AM',
      lunch_time: '01:00:00 PM',
      out_time: '10:00:00 PM',
      off_days: 'friday',
      overwrite_existing: false
    })
    setIsGenerateModalOpen(true)
  }

  const handleGenerateMonthSubmit = async (e) => {
    e.preventDefault()
    if (!generateFormData.staff_name.trim()) {
      showError('Staff Required', 'Please select a staff member.')
      return
    }

    try {
      setGenerateSaving(true)
      let offDaysList = [4] // Friday
      if (generateFormData.off_days === 'none') offDaysList = []
      else if (generateFormData.off_days === 'friday_saturday') offDaysList = [4, 5]
      else if (generateFormData.off_days === 'sunday') offDaysList = [6]

      const payload = {
        staff_name: generateFormData.staff_name.trim(),
        user_id: generateFormData.user_id ? parseInt(generateFormData.user_id, 10) : null,
        month: generateFormData.month,
        in_time: generateFormData.in_time,
        lunch_time: generateFormData.lunch_time,
        out_time: generateFormData.out_time,
        off_days: offDaysList,
        overwrite_existing: generateFormData.overwrite_existing
      }

      const res = await api.post('timesheets/generate-month/', payload)
      showToast(res.data?.message || 'Monthly timesheet generated successfully')
      setIsGenerateModalOpen(false)
      fetchTimesheets()
    } catch (err) {
      console.error('Failed to generate monthly timesheet:', err)
      showError('Generation Failed', 'Could not generate timesheet for month.')
    } finally {
      setGenerateSaving(false)
    }
  }

  const handleExportTimesheetPdf = async () => {
    try {
      const params = {}
      if (timesheetStaffFilter && timesheetStaffFilter !== 'All') params.staff_name = timesheetStaffFilter
      if (timesheetMonth && timesheetMonth !== 'All') params.month = timesheetMonth

      const res = await api.get('timesheets/pdf/', { params, responseType: 'blob' })
      handlePdfResponse(res, `Timesheet_Report_${timesheetStaffFilter}_${timesheetMonth}.pdf`)
    } catch (err) {
      console.error('Failed to export timesheet PDF:', err)
      showError('Export Failed', 'Could not generate timesheet PDF report.')
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TAB 3: EMPLOYEE RUNNING LEDGERS STATE & LOGIC
  // ═══════════════════════════════════════════════════════════════════════════
  const [ledgerSearch, setLedgerSearch] = useState('')
  const [ledgerStaffFilter, setLedgerStaffFilter] = useState('All')

  const filteredLedgers = useMemo(() => {
    let list = ledgers || []
    if (ledgerStaffFilter && ledgerStaffFilter !== 'All') {
      const sf = ledgerStaffFilter.trim().toLowerCase()
      list = list.filter(l => (l.staff_name || '').trim().toLowerCase() === sf)
    }
    if (ledgerSearch.trim()) {
      const q = ledgerSearch.trim().toLowerCase()
      list = list.filter(l =>
        (l.staff_name || '').toLowerCase().includes(q) ||
        (l.entries || []).some(e => (e.paid_month || '').toLowerCase().includes(q) || (e.description || '').toLowerCase().includes(q))
      )
    }
    return list
  }, [ledgers, ledgerStaffFilter, ledgerSearch])

  // KPIs for Ledgers
  const ledgerMetrics = useMemo(() => {
    let totalAccrued = 0
    let totalPaid = 0
    let netPending = 0

    filteredLedgers.forEach(l => {
      totalAccrued += parseFloat(l.total_salary_owed ?? l.total_salary_accumulated) || 0
      totalPaid += parseFloat(l.total_amount_paid ?? l.total_paid_accumulated) || 0
      netPending += parseFloat(l.current_pending_balance ?? l.net_running_balance) || 0
    })

    return {
      staffCount: filteredLedgers.length,
      totalAccrued,
      totalPaid,
      netPending
    }
  }, [filteredLedgers])

  const handleExportLedgerPdf = async (staffName = null) => {
    try {
      const targetStaff = staffName || (ledgerStaffFilter !== 'All' ? ledgerStaffFilter : (filteredLedgers[0]?.staff_name || ''))
      if (!targetStaff) {
        showError('Selection Required', 'Please select a staff member to export their ledger.')
        return
      }

      const res = await api.get('salaries/ledger-pdf/', {
        params: { staff_name: targetStaff },
        responseType: 'blob'
      })
      handlePdfResponse(res, `Employee_Ledger_${targetStaff.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`)
    } catch (err) {
      console.error('Failed to export employee ledger PDF:', err)
      showError('Export Failed', 'Unable to generate employee ledger PDF.')
    }
  }

  // Staff options for dropdowns
  const staffDropdownOptions = useMemo(() => [
    { value: 'All', label: 'All Employees' },
    ...staffUsers.map(u => ({
      value: u.username || u.full_name,
      label: `${u.full_name || u.username} ${u.role ? `(${u.role})` : ''}`
    }))
  ], [staffUsers])

  return (
    <div className="salary-page erp-page-container" style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', boxSizing: 'border-box', paddingBottom: '3rem' }}>
      
      {/* ── 1. PAGE HEADER (Matching Invoices & Estimations style) ── */}
      <div className="page-header" style={{
        marginBottom: '20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div>
          <h1 style={{
            margin: 0,
            fontSize: '24px',
            fontWeight: 600,
            color: 'var(--text, #0A0A0A)',
            letterSpacing: '-0.02em'
          }}>
            Salary & Payroll
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '38px' }}>
          {activeTab === 'vouchers' && (
            <PageHeaderButton onClick={() => handleOpenSalaryModal()}>
              Record Salary Payment
            </PageHeaderButton>
          )}

          {activeTab === 'timesheets' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleOpenGenerateModal}
                style={{
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  fontSize: '13px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Layers size={15} />
                <span>Generate Month</span>
              </button>

              <PageHeaderButton onClick={() => handleOpenTimesheetModal()}>
                Add Timesheet
              </PageHeaderButton>
            </>
          )}

          {activeTab === 'ledgers' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleExportLedgerPdf()}
              style={{
                height: '38px',
                padding: '0 14px',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Download size={15} />
              <span>Export Ledger PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 2. SEGMENTED TABS (CredAnimatedTabs matching Estimations) ── */}
      <div style={{ marginBottom: '20px', display: 'flex', alignItems: 'center' }}>
        <CredAnimatedTabs
          tabs={[
            ...(isAdmin ? [{ id: 'vouchers', label: 'Salary Payments', count: salaries.length }] : []),
            { id: 'timesheets', label: 'Staff Timesheets', count: timesheets.length },
            ...(isAdmin ? [{ id: 'ledgers', label: 'Employee Ledgers', count: ledgers.length }] : []),
            { id: 'shifts_rules', label: 'Shifts & Rules' },
            ...(isAdmin ? [{ id: 'ot_rates', label: 'OT Rates' }] : [])
          ]}
          value={activeTab}
          onChange={handleTabChange}
          className="case-preserve"
          layoutId="salary-subpage-tab-pill"
        />
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 1: SALARY PAYMENTS (VOUCHERS)
          ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'vouchers' && isAdmin && (
        <div>
          {/* 4 KPI CARDS (Matching Invoices style) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
            marginBottom: '20px'
          }}>
            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Total salaries paid
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(salaryMetrics.totalPaid).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Total overtime
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(salaryMetrics.totalOvertime).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Current month payout
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(salaryMetrics.curMonthPaid).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Outstanding balance owed
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: salaryMetrics.totalPending > 0 ? '#DC2626' : 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(salaryMetrics.totalPending).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>
          </div>

          {/* TOOLBAR */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '16px',
            flexWrap: 'wrap'
          }}>
            <CredSearchInput
              value={voucherSearch}
              onChange={(e) => { setVoucherSearch(e.target.value); setVoucherPage(1); }}
              onClear={() => { setVoucherSearch(''); setVoucherPage(1); }}
              placeholder="Search staff, month, remarks…"
              style={{ flex: '1 1 240px', minWidth: '200px', height: '38px' }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {/* Month carousel switcher */}
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                height: '38px',
                padding: '2px 4px',
                borderRadius: '8px',
                border: '1px solid var(--border, #E4E4E4)',
                background: 'var(--card-bg, #FFFFFF)'
              }}>
                <button
                  type="button"
                  onClick={() => setVoucherMonth(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, -1))}
                  title="Previous Month"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text, #0A0A0A)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <ChevronLeft size={16} />
                </button>

                <span style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--text, #0A0A0A)',
                  padding: '0 8px',
                  minWidth: '110px',
                  textAlign: 'center',
                  userSelect: 'none'
                }}>
                  {voucherMonth === 'All' ? 'All Months' : voucherMonth}
                </span>

                <button
                  type="button"
                  onClick={() => setVoucherMonth(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, 1))}
                  title="Next Month"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text, #0A0A0A)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setVoucherMonth(prev => prev === getCurrentMonthDisplay() ? 'All' : getCurrentMonthDisplay())}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #E4E4E4)',
                  background: voucherMonth === getCurrentMonthDisplay() ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                  color: voucherMonth === getCurrentMonthDisplay() ? '#FFFFFF' : 'var(--text, #0A0A0A)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                {voucherMonth === getCurrentMonthDisplay() ? 'Showing Current' : 'This Month'}
              </button>

              <button
                type="button"
                onClick={() => setVoucherMonth('All')}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #E4E4E4)',
                  background: voucherMonth === 'All' ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                  color: voucherMonth === 'All' ? '#FFFFFF' : 'var(--text, #0A0A0A)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                All
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportSalariesPdf}
                title="Export PDF Report"
                style={{ height: '38px', padding: '0 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              >
                <Download size={15} />
                <span>PDF</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportSalariesCsv}
                title="Export CSV"
                style={{ height: '38px', padding: '0 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              >
                <FileSpreadsheet size={15} />
                <span>CSV</span>
              </button>


            </div>
          </div>

          {/* TABLE VIEW */}
          {loadingSalaries && salaries.length === 0 ? (
            <div style={{ padding: '24px 0' }}><SkeletonLoader count={5} /></div>
          ) : filteredSalaries.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '60px 20px',
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '16px',
              border: '1px solid var(--border, #E4E4E4)',
              color: 'var(--text-muted, #8C8C8C)'
            }}>
              <p style={{ margin: '0 0 16px 0', fontSize: '14px' }}>No salary payment records match your criteria.</p>
              <PageHeaderButton onClick={() => handleOpenSalaryModal()}>
                Record Salary Payment
              </PageHeaderButton>
            </div>
          ) : (
            <div className="table-responsive-wrapper desktop-only" style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '12px',
              border: '1px solid var(--border, #E4E4E4)',
              overflowX: 'auto',
              marginBottom: '16px'
            }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '13px'
              }}>
                <thead>
                  <tr style={{
                    borderBottom: '1px solid var(--border, #E4E4E4)',
                    background: 'var(--bg-subtle, #F7F7F7)'
                  }}>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '20%' }}>Staff Name</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '13%' }}>Salary Month</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '11%' }}>Payment Date</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '11%' }}>Base Salary</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '11%' }}>Overtime</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '11%' }}>Total Owed</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '11%' }}>Amount Paid</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '10%' }}>Pending</th>
                    <th style={{ padding: '10px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'center', width: '90px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedSalaries.map((s, idx) => {
                    const base = parseFloat(s.base_salary) || 0
                    const ot = parseFloat(s.overtime_amount) || 0
                    const owed = parseFloat(s.total_salary) || (base + ot)
                    const paid = parseFloat(s.amount) || 0
                    const pending = owed - paid

                    return (
                      <tr
                        key={s.id || idx}
                        style={{
                          borderBottom: '1px solid var(--border, #E4E4E4)',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-subtle, #F7F7F7)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              background: 'var(--bg-subtle, #F1F5F9)',
                              color: 'var(--text, #0A0A0A)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}>
                              <UserCheck size={14} />
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                                {s.staff_name}
                              </div>
                              {s.description && (
                                <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {s.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '12px 14px', color: 'var(--text, #0A0A0A)', fontWeight: 500 }}>
                          {s.paid_month || '—'}
                        </td>
                        <td style={{ padding: '12px 14px', color: 'var(--text-muted, #8C8C8C)', fontSize: '12px' }}>
                          {formatDateDisplay(s.payment_date)}
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 500 }}>
                          {formatTabular(base)} <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                          {ot > 0 ? (
                            <div>
                              <div style={{ fontWeight: 500, color: '#D97706' }}>+{formatTabular(ot)} <span style={{ fontSize: '11px' }}>SAR</span></div>
                              {parseFloat(s.overtime_hours) > 0 && (
                                <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>{s.overtime_hours} hrs</div>
                              )}
                            </div>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 600 }}>
                          {formatTabular(owed)} <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700, color: '#16A34A' }}>
                          {formatTabular(paid)} <span style={{ fontSize: '11px' }}>SAR</span>
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 600, color: pending > 0 ? '#DC2626' : 'var(--text-muted, #8C8C8C)' }}>
                          {pending > 0 ? (
                            <span style={{ color: '#DC2626' }}>{formatTabular(pending)} SAR</span>
                          ) : (
                            <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '12px', background: 'rgba(22, 163, 74, 0.1)', color: '#16A34A', fontWeight: 600 }}>
                              Settled
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handlePrintSalaryVoucher(s)}
                              title="Print Voucher"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--text-muted, #8C8C8C)',
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px'
                              }}
                            >
                              <Printer size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenSalaryModal(s)}
                              title="Edit"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--text-muted, #8C8C8C)',
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px'
                              }}
                            >
                              <Edit size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSalary(s)}
                              title="Delete"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#DC2626',
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px'
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* PAGINATION */}
          <CredPagination
            page={voucherPage}
            totalPages={totalVoucherPages}
            rangeStart={(voucherPage - 1) * PAGE_SIZE_VOUCHERS + 1}
            rangeEnd={Math.min(voucherPage * PAGE_SIZE_VOUCHERS, filteredSalaries.length)}
            total={filteredSalaries.length}
            onPageChange={setVoucherPage}
          />
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 2: STAFF TIMESHEETS
          ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'timesheets' && (
        <div>
          {/* 4 ACTIONABLE KPI CARDS FOR TIMESHEETS */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
            marginBottom: '20px'
          }}>
            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Present Shifts
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: '#16A34A', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {timesheetMetrics.presentCount}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '4px' }}>
                {timesheetMetrics.totalLogged > 0 ? `${Math.round((timesheetMetrics.presentCount / timesheetMetrics.totalLogged) * 100)}% attendance rate` : 'Logged shifts'}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Late Check-ins
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: '#D97706', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{timesheetMetrics.lateCount}</span>
                <span style={{ fontSize: '13px', fontWeight: 500, color: '#D97706' }}>days</span>
              </div>
              <div style={{ fontSize: '11px', color: timesheetMetrics.totalLateMinutes > 0 ? '#B45309' : 'var(--text-muted, #8C8C8C)', marginTop: '4px', fontWeight: timesheetMetrics.totalLateMinutes > 0 ? 600 : 400 }}>
                {timesheetMetrics.totalLateMinutes > 0 ? `${timesheetMetrics.totalLateMinutes}m total lateness recorded` : 'All punches on time'}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Overtime Hours
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: '#2563EB', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{timesheetMetrics.totalOvertimeHours.toFixed(1)}</span>
                <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>hrs</span>
              </div>
              <div style={{ fontSize: '11px', color: timesheetMetrics.pendingOtCount > 0 ? '#1D4ED8' : 'var(--text-muted, #8C8C8C)', marginTop: '4px', fontWeight: timesheetMetrics.pendingOtCount > 0 ? 600 : 400 }}>
                {timesheetMetrics.pendingOtCount > 0 ? `${timesheetMetrics.pendingOtCount} request(s) awaiting approval` : 'All overtime approved'}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Off Days Recorded
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {timesheetMetrics.offDays}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', marginTop: '4px' }}>
                Scheduled Friday & weekend rest
              </div>
            </div>
          </div>

          {/* QUICK STATUS FILTER CHIPS */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {[
              { id: 'ALL', label: 'All Entries', count: statusFilterCounts.all },
              { id: 'PRESENT', label: 'Present & On Time', count: statusFilterCounts.present },
              { id: 'LATE', label: 'Late Check-ins', count: statusFilterCounts.late, color: '#D97706' },
              { id: 'PENDING_OT', label: 'Overtime to Review', count: statusFilterCounts.pendingOt, color: '#2563EB' },
              { id: 'REST_DAY', label: 'Rest Days', count: statusFilterCounts.restDay },
              { id: 'INCOMPLETE', label: 'Incomplete Punches', count: statusFilterCounts.incomplete, color: '#DC2626' }
            ].map(chip => (
              <button
                key={chip.id}
                type="button"
                onClick={() => { setTimesheetStatusFilter(chip.id); setTimesheetPage(1); }}
                style={{
                  padding: '6px 14px',
                  borderRadius: '20px',
                  border: timesheetStatusFilter === chip.id ? '1px solid var(--text, #0A0A0A)' : '1px solid var(--border, #E4E4E4)',
                  background: timesheetStatusFilter === chip.id ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                  color: timesheetStatusFilter === chip.id ? '#FFFFFF' : 'var(--text, #0A0A0A)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>{chip.label}</span>
                <span style={{
                  fontSize: '11px',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  background: timesheetStatusFilter === chip.id ? 'rgba(255,255,255,0.2)' : 'var(--bg-subtle, #F1F5F9)',
                  color: timesheetStatusFilter === chip.id ? '#FFFFFF' : (chip.color || 'var(--text-muted, #64748B)'),
                  fontWeight: 700
                }}>
                  {chip.count}
                </span>
              </button>
            ))}
          </div>

          {/* TOOLBAR FOR TIMESHEETS */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '16px',
            flexWrap: 'wrap'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <KioskStatusPill autoRefresh={kioskAutoRefresh} onToggleAutoRefresh={() => setKioskAutoRefresh(p => !p)} />
              {timesheets.some(t => Number(t.overtime_hours || 0) > 0 && t.ot_status !== 'APPROVED') && (
                <button
                  type="button"
                  onClick={() => {
                    const pendingOt = filteredTimesheets.filter(t => Number(t.overtime_hours || 0) > 0 && t.ot_status !== 'APPROVED')
                    if (pendingOt.length === 0) {
                      showToast('No pending overtime records match current filter.', 'info')
                      return
                    }
                    setSelectedOtTimesheets(pendingOt)
                    setShowOtApprovalModal(true)
                  }}
                  style={{
                    height: '38px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: '1px solid #bfdbfe',
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                    fontSize: '12px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer'
                  }}
                >
                  <CheckCircle size={14} />
                  <span>Review & Approve OT ({filteredTimesheets.filter(t => Number(t.overtime_hours || 0) > 0 && t.ot_status !== 'APPROVED').length})</span>
                </button>
              )}
            </div>
            <CredSearchInput
              value={timesheetSearch}
              onChange={(e) => { setTimesheetSearch(e.target.value); setTimesheetPage(1); }}
              onClear={() => { setTimesheetSearch(''); setTimesheetPage(1); }}
              placeholder="Search by staff, date, or notes…"
              style={{ flex: '1 1 240px', minWidth: '200px', height: '38px' }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <PlainFilterDropdown
                id="timesheet-staff-filter"
                value={timesheetStaffFilter}
                onChange={(val) => { setTimesheetStaffFilter(val); setTimesheetPage(1); }}
                options={staffDropdownOptions}
                minWidth={170}
                ariaLabel="Filter Staff Member"
              />

              {/* Month carousel */}
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                height: '38px',
                padding: '2px 4px',
                borderRadius: '8px',
                border: '1px solid var(--border, #E4E4E4)',
                background: 'var(--card-bg, #FFFFFF)'
              }}>
                <button
                  type="button"
                  onClick={() => setTimesheetMonth(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, -1))}
                  title="Previous Month"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text, #0A0A0A)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <ChevronLeft size={16} />
                </button>

                <span style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--text, #0A0A0A)',
                  padding: '0 8px',
                  minWidth: '110px',
                  textAlign: 'center',
                  userSelect: 'none'
                }}>
                  {timesheetMonth === 'All' ? 'All Months' : timesheetMonth}
                </span>

                <button
                  type="button"
                  onClick={() => setTimesheetMonth(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, 1))}
                  title="Next Month"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text, #0A0A0A)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setTimesheetMonth(prev => prev === getCurrentMonthDisplay() ? 'All' : getCurrentMonthDisplay())}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #E4E4E4)',
                  background: timesheetMonth === getCurrentMonthDisplay() ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                  color: timesheetMonth === getCurrentMonthDisplay() ? '#FFFFFF' : 'var(--text, #0A0A0A)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {timesheetMonth === getCurrentMonthDisplay() ? 'Showing Current' : 'This Month'}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportTimesheetPdf}
                title="Export Timesheet PDF"
                style={{ height: '38px', padding: '0 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              >
                <Download size={15} />
                <span>PDF</span>
              </button>
            </div>
          </div>

          {/* TIMESHEET TABLE */}
          {loadingTimesheets && timesheets.length === 0 ? (
            <div style={{ padding: '24px 0' }}><SkeletonLoader count={5} /></div>
          ) : filteredTimesheets.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '60px 20px',
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '16px',
              border: '1px solid var(--border, #E4E4E4)',
              color: 'var(--text-muted, #8C8C8C)'
            }}>
              <p style={{ margin: '0 0 16px 0', fontSize: '14px' }}>No timesheet records match your criteria.</p>
              <PageHeaderButton onClick={() => handleOpenTimesheetModal()}>
                Add Timesheet
              </PageHeaderButton>
            </div>
          ) : (
            <div className="table-responsive-wrapper desktop-only" style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '12px',
              border: '1px solid var(--border, #E4E4E4)',
              overflowX: 'auto',
              marginBottom: '16px'
            }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '13px'
              }}>
                <thead>
                  <tr style={{
                    borderBottom: '1px solid var(--border, #E4E4E4)',
                    background: 'var(--bg-subtle, #F7F7F7)'
                  }}>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '22%' }}>Employee</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '13%' }}>Date</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '24%' }}>Punches</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '11%' }}>Hours</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '12%' }}>Status</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '10%' }}>Overtime</th>
                    <th style={{ padding: '12px 14px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'center', width: '8%' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTimesheets.map((t, idx) => {
                    const isOff = Boolean(t.is_off_day)
                    const otHrs = parseFloat(t.overtime_hours) || 0
                    const lateMins = parseInt(t.total_late_minutes, 10) || 0
                    const workedMins = parseInt(t.total_worked_minutes, 10) || 0
                    const foundStaff = staffUsers.find(u => (u.full_name || u.username)?.toLowerCase() === t.staff_name?.toLowerCase())
                    const cleanName = cleanStaffName(t.staff_name)
                    const initials = cleanName.split(' ').map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'EM'

                    return (
                      <React.Fragment key={t.id || idx}>
                        <tr
                          style={{
                            borderBottom: '1px solid var(--border, #E4E4E4)',
                            transition: 'background 0.15s ease'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-subtle, #F7F7F7)'}
                          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        >
                          {/* 1. EMPLOYEE */}
                          <td style={{ padding: '12px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                background: isOff ? '#E2E8F0' : '#EFF6FF',
                                color: isOff ? '#64748B' : '#2563EB',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                flexShrink: 0
                              }}>
                                {initials}
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)', fontSize: '13px' }}>
                                  {cleanName}
                                </span>
                                {foundStaff?.role && (
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', textTransform: 'capitalize' }}>
                                    {foundStaff.role.toLowerCase()}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 2. DATE */}
                          <td style={{ padding: '12px 14px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                              <span style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)', fontSize: '13px' }}>
                                {formatDateDisplay(t.date)}
                              </span>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', fontWeight: 500 }}>
                                {getDayName(t.date)}
                              </span>
                            </div>
                          </td>

                          {/* 3. PUNCHES (IN / OUT) */}
                          <td style={{ padding: '12px 14px' }}>
                            {isOff ? (
                              <span style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)' }}>
                                Rest Day
                              </span>
                            ) : (
                              (() => {
                                const hasSegments = t.segments && t.segments.length > 0
                                const hasAnyPunches = hasSegments
                                  ? t.segments.some(s => s.in_time || s.out_time)
                                  : Boolean(t.in_time || t.out_time)

                                if (!hasAnyPunches) {
                                  return <span style={{ color: 'var(--text-muted, #8C8C8C)', fontSize: '13px' }}>—</span>
                                }

                                if (hasSegments) {
                                  return (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                      {t.segments.map((seg, sIdx) => {
                                        const inStr = formatPunchTimeClean(seg.in_time)
                                        const outStr = formatPunchTimeClean(seg.out_time)

                                        if (!inStr && !outStr) {
                                          return (
                                            <div key={sIdx} style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)' }}>
                                              {t.segments.length > 1 ? `Shift ${seg.order || sIdx + 1}: —` : '—'}
                                            </div>
                                          )
                                        }

                                        return (
                                          <div key={sIdx} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                                            {t.segments.length > 1 && (
                                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted, #8C8C8C)', minWidth: '42px' }}>
                                                Shift {seg.order || sIdx + 1}:
                                              </span>
                                            )}
                                            <span style={{ fontWeight: 500, color: inStr ? 'var(--text, #0A0A0A)' : '#EF4444' }}>
                                              {inStr || 'No IN'}
                                            </span>
                                            <span style={{ color: 'var(--text-muted, #8C8C8C)', fontSize: '11px' }}>–</span>
                                            <span style={{ fontWeight: 500, color: outStr ? 'var(--text, #0A0A0A)' : '#EF4444' }}>
                                              {outStr || 'No OUT'}
                                            </span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  )
                                }

                                const singleIn = formatPunchTimeClean(t.in_time)
                                const singleOut = formatPunchTimeClean(t.out_time)
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                                    <span style={{ fontWeight: 500, color: singleIn ? 'var(--text, #0A0A0A)' : '#EF4444' }}>
                                      {singleIn || 'No IN'}
                                    </span>
                                    <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>–</span>
                                    <span style={{ fontWeight: 500, color: singleOut ? 'var(--text, #0A0A0A)' : '#EF4444' }}>
                                      {singleOut || 'No OUT'}
                                    </span>
                                  </div>
                                )
                              })()
                            )}
                          </td>

                          {/* 4. WORKED HOURS */}
                          <td style={{ padding: '12px 14px' }}>
                            {isOff ? (
                              <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                            ) : workedMins > 0 ? (
                              <span style={{ fontWeight: 600, color: 'var(--text, #0A0A0A)', fontVariantNumeric: 'tabular-nums', fontSize: '13px' }}>
                                {Math.floor(workedMins / 60)}h {workedMins % 60}m
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                            )}
                          </td>

                          {/* 5. ATTENDANCE STATUS */}
                          <td style={{ padding: '12px 14px' }}>
                            {isOff ? (
                              <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: '#F1F5F9', color: '#64748B', fontWeight: 600 }}>
                                Rest Day
                              </span>
                            ) : lateMins > 0 ? (
                              <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: '#FEF3C7', color: '#B45309', fontWeight: 600 }}>
                                Late ({lateMins}m)
                              </span>
                            ) : t.status === 'PRESENT' ? (
                              <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: '#DCFCE7', color: '#166534', fontWeight: 600 }}>
                                Present
                              </span>
                            ) : t.status === 'INCOMPLETE' ? (
                              <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: '#FEE2E2', color: '#991B1B', fontWeight: 600 }}>
                                Incomplete
                              </span>
                            ) : (
                              <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: '#F1F5F9', color: '#64748B', fontWeight: 600 }}>
                                {t.status === 'ABSENT' ? 'Absent' : (t.status ? (t.status.charAt(0) + t.status.slice(1).toLowerCase()) : 'Present')}
                              </span>
                            )}
                          </td>

                          {/* 6. OVERTIME */}
                          <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                            {otHrs > 0 ? (
                              <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px' }}>
                                <span style={{ color: '#D97706', fontWeight: 600, fontVariantNumeric: 'tabular-nums', fontSize: '13px' }}>
                                  +{otHrs.toFixed(2)}h
                                </span>
                                {t.ot_status === 'APPROVED' ? (
                                  <span style={{ fontSize: '10px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', background: '#DCFCE7', color: '#15803D' }}>
                                    Approved{isOwnerUser && t.ot_approved_amount ? ` (${t.ot_approved_amount} SAR)` : ''}
                                  </span>
                                ) : t.ot_status === 'RATE_MISSING' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleTabChange('ot_rates')}
                                    title="Rate missing. Click to open OT Rates tab."
                                    style={{ fontSize: '10px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', background: '#FEE2E2', color: '#B91C1C', border: 'none', cursor: 'pointer' }}
                                  >
                                    Rate Missing
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedOtTimesheets([t])
                                      setShowOtApprovalModal(true)
                                    }}
                                    title="Click to review and approve overtime"
                                    style={{ fontSize: '10px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', cursor: 'pointer' }}
                                  >
                                    Review OT
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted, #8C8C8C)' }}>—</span>
                            )}
                          </td>

                          {/* 7. ACTIONS */}
                          <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                type="button"
                                onClick={() => setExpandedRowIds(prev => ({ ...prev, [t.id]: !prev[t.id] }))}
                                title={expandedRowIds[t.id] ? "Hide Details" : "View Details"}
                                style={{
                                  padding: '3px 8px',
                                  fontSize: '11px',
                                  fontWeight: 500,
                                  borderRadius: '6px',
                                  border: '1px solid var(--border, #E4E4E4)',
                                  background: expandedRowIds[t.id] ? 'var(--text, #0A0A0A)' : 'var(--card-bg, #FFFFFF)',
                                  color: expandedRowIds[t.id] ? '#FFFFFF' : 'var(--text, #0A0A0A)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <span>Details</span>
                                {expandedRowIds[t.id] ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenTimesheetModal(t)}
                                title="Edit Timesheet"
                                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, #8C8C8C)', cursor: 'pointer', padding: '4px' }}
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTimesheet(t)}
                                title="Delete"
                                style={{ background: 'transparent', border: 'none', color: '#DC2626', cursor: 'pointer', padding: '4px' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* EXPANDED SEGMENT ROW BREAKDOWN */}
                        {expandedRowIds[t.id] && (
                          <tr key={`seg-${t.id || idx}`}>
                            <td colSpan={7} style={{ padding: 0 }}>
                              <TimesheetSegmentRow timesheet={t} onUpdated={fetchTimesheets} />
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* PAGINATION */}
          <CredPagination
            page={timesheetPage}
            totalPages={totalTimesheetPages}
            rangeStart={(timesheetPage - 1) * PAGE_SIZE_TIMESHEETS + 1}
            rangeEnd={Math.min(timesheetPage * PAGE_SIZE_TIMESHEETS, filteredTimesheets.length)}
            total={filteredTimesheets.length}
            onPageChange={setTimesheetPage}
          />
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 3: EMPLOYEE RUNNING LEDGERS
          ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'ledgers' && isAdmin && (
        <div>
          {/* 4 KPI CARDS FOR LEDGERS */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
            marginBottom: '20px'
          }}>
            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Total staff on ledger
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
                {ledgerMetrics.staffCount}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Total accrued earnings
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(ledgerMetrics.totalAccrued).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Total disbursements
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: '#16A34A', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(ledgerMetrics.totalPaid).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>

            <div style={{
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '20px',
              padding: '18px 20px',
              border: '1px solid var(--border, #E4E4E4)',
              boxSizing: 'border-box'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted, #8C8C8C)', letterSpacing: '-0.01em', marginBottom: '8px' }}>
                Net running balance
              </div>
              <div style={{ fontSize: '28px', fontWeight: 600, color: ledgerMetrics.netPending > 0 ? '#DC2626' : 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <span>{isAdmin ? Math.round(ledgerMetrics.netPending).toLocaleString('en-US') : '****'}</span>
                {isAdmin && <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted, #8C8C8C)' }}>SAR</span>}
              </div>
            </div>
          </div>

          {/* TOOLBAR FOR LEDGERS */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '16px',
            flexWrap: 'wrap'
          }}>
            <CredSearchInput
              value={ledgerSearch}
              onChange={(e) => setLedgerSearch(e.target.value)}
              onClear={() => setLedgerSearch('')}
              placeholder="Search employee ledgers…"
              style={{ flex: '1 1 240px', minWidth: '200px', height: '38px' }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <PlainFilterDropdown
                id="ledger-staff-filter"
                value={ledgerStaffFilter}
                onChange={(val) => setLedgerStaffFilter(val)}
                options={staffDropdownOptions}
                minWidth={170}
                ariaLabel="Filter Staff Member"
              />

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleExportLedgerPdf()}
                title="Export PDF Report"
                style={{ height: '38px', padding: '0 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              >
                <Download size={15} />
                <span>PDF</span>
              </button>


            </div>
          </div>

          {/* LEDGER ACCORDIONS / STACK */}
          {loadingLedgers && ledgers.length === 0 ? (
            <div style={{ padding: '24px 0' }}><SkeletonLoader count={4} /></div>
          ) : filteredLedgers.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '60px 20px',
              background: 'var(--card-bg, #FFFFFF)',
              borderRadius: '16px',
              border: '1px solid var(--border, #E4E4E4)',
              color: 'var(--text-muted, #8C8C8C)'
            }}>
              <p style={{ margin: 0, fontSize: '14px' }}>No employee ledgers found matching your criteria.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredLedgers.map((emp, empIdx) => {
                const totalEarned = parseFloat(emp.total_salary_owed ?? emp.total_salary_accumulated) || 0
                const totalPaid = parseFloat(emp.total_amount_paid ?? emp.total_paid_accumulated) || 0
                const netBalance = parseFloat(emp.current_pending_balance ?? emp.net_running_balance) || 0

                return (
                  <div
                    key={emp.staff_name || empIdx}
                    style={{
                      background: 'var(--card-bg, #FFFFFF)',
                      borderRadius: '16px',
                      border: '1px solid var(--border, #E4E4E4)',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Employee Summary Card Header */}
                    <div style={{
                      padding: '16px 20px',
                      background: 'var(--bg-subtle, #F7F7F7)',
                      borderBottom: '1px solid var(--border, #E4E4E4)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '12px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          background: 'var(--text, #0A0A0A)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '14px'
                        }}>
                          {emp.staff_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                            {emp.staff_name}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted, #8C8C8C)' }}>
                            {(emp.entries || []).length} payment cycle records
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Earned</div>
                          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text, #0A0A0A)' }}>
                            {formatTabular(totalEarned)} SAR
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Disbursed</div>
                          <div style={{ fontSize: '14px', fontWeight: 600, color: '#16A34A' }}>
                            {formatTabular(totalPaid)} SAR
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', textTransform: 'uppercase' }}>Net Balance</div>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: netBalance > 0 ? '#DC2626' : '#16A34A' }}>
                            {netBalance > 0 ? <>{formatTabular(netBalance)} SAR</> : '0.00 SAR'}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleExportLedgerPdf(emp.staff_name)}
                          style={{
                            height: '32px',
                            padding: '0 10px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Printer size={13} />
                          <span>PDF Ledger</span>
                        </button>
                      </div>
                    </div>

                    {/* Breakdown Table */}
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        textAlign: 'left',
                        fontSize: '12.5px'
                      }}>
                        <thead>
                          <tr style={{
                            borderBottom: '1px solid var(--border, #E4E4E4)',
                            background: '#FFFFFF'
                          }}>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '15%' }}>Month</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', width: '13%' }}>Date</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '13%' }}>Base Salary</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '13%' }}>Overtime</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '13%' }}>Total Earned</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '13%' }}>Amount Paid</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'right', width: '14%' }}>Running Balance</th>
                            <th style={{ padding: '8px 16px', fontWeight: 500, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted, #8C8C8C)', textAlign: 'center', width: '60px' }}>Slip</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(emp.entries || []).map((ent, entIdx) => (
                            <tr
                              key={ent.id || entIdx}
                              style={{ borderBottom: '1px solid var(--border, #E4E4E4)' }}
                            >
                              <td style={{ padding: '10px 16px', fontWeight: 500, color: 'var(--text, #0A0A0A)' }}>
                                {ent.paid_month}
                              </td>
                              <td style={{ padding: '10px 16px', color: 'var(--text-muted, #8C8C8C)', fontSize: '11.5px' }}>
                                {formatDateDisplay(ent.payment_date)}
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                                {formatTabular(ent.base_salary)} SAR
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'right', color: ent.overtime_amount > 0 ? '#D97706' : 'var(--text-muted, #8C8C8C)' }}>
                                {ent.overtime_amount > 0 ? <>{'+'}{formatTabular(ent.overtime_amount)} <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>SAR</span></> : '—'}
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 600 }}>
                                {formatTabular(ent.total_salary)} SAR
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: '#16A34A' }}>
                                {formatTabular(ent.amount_paid)} SAR
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: ent.running_balance > 0 ? '#DC2626' : '#16A34A' }}>
                                {formatTabular(ent.running_balance)} SAR
                              </td>
                              <td style={{ padding: '10px 16px', textAlign: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handlePrintSalaryVoucher({ id: ent.id, staff_name: emp.staff_name, paid_month: ent.paid_month })}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-muted, #8C8C8C)',
                                    cursor: 'pointer',
                                    padding: '4px'
                                  }}
                                  title="Print Payment Voucher"
                                >
                                  <Printer size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 1: RECORD / EDIT SALARY PAYMENT (ModalShell style)
          ═══════════════════════════════════════════════════════════════════════ */}
      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 4: SHIFTS & RULES
          ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'shifts_rules' && (
        <ShiftsAndRulesTab />
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 5: OWNER OT RATES
          ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'ot_rates' && isOwnerUser && (
        <OwnerOtRatesTab />
      )}

      {/* Overtime Approval Modal */}
      {showOtApprovalModal && (
        <OtApprovalModal
          timesheets={selectedOtTimesheets}
          onClose={() => setShowOtApprovalModal(false)}
          onApproved={() => {
            fetchTimesheets()
            fetchSalaries()
          }}
        />
      )}

      {isSalaryModalOpen && (
        <ModalShell
          isOpen={isSalaryModalOpen}
          onClose={() => setIsSalaryModalOpen(false)}
          title={editingSalary ? 'Edit Salary Payment' : 'Record Salary Payment'}
          maxWidth="560px"
          formId="salary-payment-form"
          submitLabel={editingSalary ? 'Update Payment' : 'Save Payment'}
          submittingLabel="Saving…"
          submitting={salarySaving}
        >
          <form id="salary-payment-form" onSubmit={handleSubmitSalary} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Field label="Staff Member" required>
              {staffUsers.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <Select
                    value={salaryFormData.user_id}
                    onChange={(e) => handleSalaryStaffSelect(e.target.value)}
                    options={[
                      { value: '', label: '-- Select Staff User --' },
                      ...staffUsers.map(u => ({
                        value: String(u.id),
                        label: `${u.full_name || u.username} ${u.role ? `(${u.role})` : ''}`
                      }))
                    ]}
                  />
                  {salaryFormData.staff_name && (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)', paddingLeft: '4px' }}>
                      Selected Employee: <strong>{salaryFormData.staff_name}</strong>
                    </div>
                  )}
                </div>
              ) : (
                <TextInput
                  placeholder="Employee name"
                  value={salaryFormData.staff_name}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, staff_name: e.target.value }))}
                  required
                />
              )}
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Salary Month" required>
                <input
                  type="month"
                  className="input-field"
                  value={displayToMonthValue(salaryFormData.paid_month)}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSalaryFormData(prev => ({ ...prev, paid_month: monthValueToDisplay(e.target.value) }))
                    }
                  }}
                  required
                  style={{
                    width: '100%',
                    height: '38px',
                    borderRadius: '8px',
                    border: '1px solid var(--border, #E4E4E4)',
                    padding: '0 10px',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </Field>

              <Field label="Payment Date" required>
                <input
                  type="date"
                  className="input-field"
                  value={salaryFormData.payment_date}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, payment_date: e.target.value }))}
                  required
                  style={{
                    width: '100%',
                    height: '38px',
                    borderRadius: '8px',
                    border: '1px solid var(--border, #E4E4E4)',
                    padding: '0 10px',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Base Salary (SAR)">
                <NumberInput
                  placeholder="0.00"
                  value={salaryFormData.base_salary}
                  onChange={(e) => {
                    const val = e.target.value
                    setSalaryFormData(prev => {
                      const ot = parseFloat(prev.overtime_amount) || 0
                      const b = parseFloat(val) || 0
                      const tot = b + ot
                      return {
                        ...prev,
                        base_salary: val,
                        amount: prev.amount ? prev.amount : (tot > 0 ? String(tot) : '')
                      }
                    })
                  }}
                />
              </Field>

              <Field label="Overtime Amount (SAR)">
                <NumberInput
                  placeholder="0.00"
                  value={salaryFormData.overtime_amount}
                  onChange={(e) => {
                    const val = e.target.value
                    setSalaryFormData(prev => {
                      const b = parseFloat(prev.base_salary) || 0
                      const o = parseFloat(val) || 0
                      const tot = b + o
                      return {
                        ...prev,
                        overtime_amount: val,
                        amount: prev.amount ? prev.amount : (tot > 0 ? String(tot) : '')
                      }
                    })
                  }}
                />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Overtime Hours (Optional)">
                <NumberInput
                  placeholder="e.g. 10.5"
                  value={salaryFormData.overtime_hours}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, overtime_hours: e.target.value }))}
                />
              </Field>

              <Field label="Amount Paid (SAR)" required>
                <NumberInput
                  placeholder="0.00"
                  value={salaryFormData.amount}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, amount: e.target.value }))}
                  required
                />
              </Field>
            </div>

            {/* Dynamic summary */}
            {(() => {
              const b = parseFloat(salaryFormData.base_salary) || 0
              const o = parseFloat(salaryFormData.overtime_amount) || 0
              const totOwed = b + o
              const paid = parseFloat(salaryFormData.amount) || 0
              const rem = totOwed - paid
              return (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--bg-subtle, #F7F7F7)',
                  border: '1px solid var(--border, #E4E4E4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '12px',
                  fontWeight: 600
                }}>
                  <span>Total Owed: <b>{formatTabular(totOwed)} SAR</b></span>
                  <span>Paid: <b style={{ color: '#16A34A' }}>{formatTabular(paid)} SAR</b></span>
                  <span>Balance: <b style={{ color: rem > 0 ? '#DC2626' : '#16A34A' }}>{formatTabular(rem)} SAR</b></span>
                </div>
              )
            })()}

            <Field label="Description / Remarks">
              <Textarea
                placeholder="e.g. Full settlement with bonus & overtime"
                rows={2}
                value={salaryFormData.description}
                onChange={(e) => setSalaryFormData(prev => ({ ...prev, description: e.target.value }))}
              />
            </Field>

          </form>
        </ModalShell>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 2: ADD / EDIT TIMESHEET ENTRY (ModalShell style)
          ═══════════════════════════════════════════════════════════════════════ */}
      {isTimesheetModalOpen && (
        <ModalShell
          isOpen={isTimesheetModalOpen}
          onClose={() => setIsTimesheetModalOpen(false)}
          title={editingTimesheet ? 'Edit Timesheet Entry' : 'Add Timesheet Entry'}
          maxWidth="560px"
          formId="timesheet-entry-form"
          submitLabel={editingTimesheet ? 'Update Entry' : 'Save Entry'}
          submittingLabel="Saving…"
          submitting={timesheetSaving}
        >
          <form id="timesheet-entry-form" onSubmit={handleSubmitTimesheet} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Field label="Staff Member" required>
              <Select
                value={timesheetFormData.user_id}
                onChange={(e) => {
                  const val = e.target.value
                  const found = staffUsers.find(u => String(u.id) === String(val))
                  setTimesheetFormData(prev => ({
                    ...prev,
                    user_id: val,
                    staff_name: found ? (found.full_name || found.username) : prev.staff_name
                  }))
                }}
                options={[
                  { value: '', label: '-- Select Staff User --' },
                  ...staffUsers.map(u => ({
                    value: String(u.id),
                    label: `${u.full_name || u.username} ${u.role ? `(${u.role})` : ''}`
                  }))
                ]}
              />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Date" required>
                <input
                  type="date"
                  className="input-field"
                  value={timesheetFormData.date}
                  onChange={(e) => setTimesheetFormData(prev => ({ ...prev, date: e.target.value }))}
                  required
                  style={{
                    width: '100%',
                    height: '38px',
                    borderRadius: '8px',
                    border: '1px solid var(--border, #E4E4E4)',
                    padding: '0 10px',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </Field>

              <Field label="Off Day Status">
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '38px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={timesheetFormData.is_off_day}
                    onChange={(e) => setTimesheetFormData(prev => ({ ...prev, is_off_day: e.target.checked }))}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>Mark as Off Day</span>
                </label>
              </Field>
            </div>

            {!timesheetFormData.is_off_day && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <Field label="In Time">
                  <TextInput
                    placeholder="09:00:00 AM"
                    value={timesheetFormData.in_time}
                    onChange={(e) => setTimesheetFormData(prev => ({ ...prev, in_time: e.target.value }))}
                  />
                </Field>

                <Field label="Lunch Time">
                  <TextInput
                    placeholder="01:00:00 PM"
                    value={timesheetFormData.lunch_time}
                    onChange={(e) => setTimesheetFormData(prev => ({ ...prev, lunch_time: e.target.value }))}
                  />
                </Field>

                <Field label="Out Time">
                  <TextInput
                    placeholder="10:00:00 PM"
                    value={timesheetFormData.out_time}
                    onChange={(e) => setTimesheetFormData(prev => ({ ...prev, out_time: e.target.value }))}
                  />
                </Field>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Overtime Hours">
                <NumberInput
                  placeholder="0.0"
                  value={timesheetFormData.overtime_hours}
                  onChange={(e) => setTimesheetFormData(prev => ({ ...prev, overtime_hours: e.target.value }))}
                />
              </Field>

              <Field label="Overtime Notes">
                <TextInput
                  placeholder="e.g. 3hr site work"
                  value={timesheetFormData.overtime_text}
                  onChange={(e) => setTimesheetFormData(prev => ({ ...prev, overtime_text: e.target.value }))}
                />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <Field label="Advance Deduction (SAR)">
                <NumberInput
                  placeholder="0.00"
                  value={timesheetFormData.debit}
                  onChange={(e) => setTimesheetFormData(prev => ({ ...prev, debit: e.target.value }))}
                />
              </Field>

              <Field label="Allowance / Bonus (SAR)">
                <NumberInput
                  placeholder="0.00"
                  value={timesheetFormData.credit}
                  onChange={(e) => setTimesheetFormData(prev => ({ ...prev, credit: e.target.value }))}
                />
              </Field>
            </div>

          </form>
        </ModalShell>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 3: BULK GENERATE MONTH TIMESHEETS
          ═══════════════════════════════════════════════════════════════════════ */}
      {isGenerateModalOpen && (
        <ModalShell
          isOpen={isGenerateModalOpen}
          onClose={() => setIsGenerateModalOpen(false)}
          title="Generate Monthly Timesheets"
          maxWidth="520px"
          formId="generate-month-form"
          submitLabel="Generate Timesheets"
          submittingLabel="Generating…"
          submitting={generateSaving}
        >
          <form id="generate-month-form" onSubmit={handleGenerateMonthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Field label="Staff Member" required>
              <Select
                value={generateFormData.user_id}
                onChange={(e) => {
                  const val = e.target.value
                  const found = staffUsers.find(u => String(u.id) === String(val))
                  setGenerateFormData(prev => ({
                    ...prev,
                    user_id: val,
                    staff_name: found ? (found.full_name || found.username) : ''
                  }))
                }}
                options={[
                  { value: '', label: '-- Select Staff User --' },
                  ...staffUsers.map(u => ({
                    value: String(u.id),
                    label: `${u.full_name || u.username} ${u.role ? `(${u.role})` : ''}`
                  }))
                ]}
              />
            </Field>

            <Field label="Target Month" required>
              <input
                type="month"
                className="input-field"
                value={displayToMonthValue(generateFormData.month)}
                onChange={(e) => {
                  if (e.target.value) {
                    setGenerateFormData(prev => ({ ...prev, month: monthValueToDisplay(e.target.value) }))
                  }
                }}
                required
                style={{
                  width: '100%',
                  height: '38px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #E4E4E4)',
                  padding: '0 10px',
                  fontSize: '13px',
                  fontWeight: 600,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
              <Field label="In Time">
                <TextInput
                  value={generateFormData.in_time}
                  onChange={(e) => setGenerateFormData(prev => ({ ...prev, in_time: e.target.value }))}
                />
              </Field>

              <Field label="Lunch Time">
                <TextInput
                  value={generateFormData.lunch_time}
                  onChange={(e) => setGenerateFormData(prev => ({ ...prev, lunch_time: e.target.value }))}
                />
              </Field>

              <Field label="Out Time">
                <TextInput
                  value={generateFormData.out_time}
                  onChange={(e) => setGenerateFormData(prev => ({ ...prev, out_time: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="Weekly Off Day Schedule">
              <Select
                value={generateFormData.off_days}
                onChange={(e) => setGenerateFormData(prev => ({ ...prev, off_days: e.target.value }))}
                options={[
                  { value: 'friday', label: 'Friday (Standard KSA Weekend)' },
                  { value: 'friday_saturday', label: 'Friday & Saturday' },
                  { value: 'sunday', label: 'Sunday' },
                  { value: 'none', label: 'No Scheduled Off Days' }
                ]}
              />
            </Field>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={generateFormData.overwrite_existing}
                onChange={(e) => setGenerateFormData(prev => ({ ...prev, overwrite_existing: e.target.checked }))}
                style={{ width: '16px', height: '16px' }}
              />
              <span>Overwrite existing timesheet logs for this month</span>
            </label>

          </form>
        </ModalShell>
      )}

    </div>
  )
}

export default Salary
