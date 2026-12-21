import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import Select from 'react-select'
import EditableCombobox from '../common/EditableCombobox'
import {
  AlertCircle,
  Clock,
  Download,
  Eye,
  FileText,
  UserPlus
} from 'lucide-react'
import api from '../../api'
import { useSettings } from '../../contexts/SettingsContext'
import { showConfirm, showError, showToast } from '../../utils/swal'
import {
  requiresCancellationApproval,
  isCancellationPending,
  getCancelConfirmConfig
} from '../../utils/jobCancellation'
import {
  ModalShell,
  Field,
  TextInput,
  NumberInput,
  Select as CredSelect,
  Dropzone,
  RowList,
  InlineAddLink,
  credSelectStyles,
  CredOption
} from '../common/FormPrimitives'
import DynamicCustomFields from '../common/DynamicCustomFields'
import AdvancePaymentSource from './AdvancePaymentSource'

const getLinkedProjectTitle = (job) => {
  if (!job) return ''
  if (job.project_name) {
    if (typeof job.project_name === 'object') return job.project_name.title || ''
    return String(job.project_name)
  }
  if (job.linked_project) {
    if (typeof job.linked_project === 'object') return job.linked_project.title || ''
    return String(job.linked_project)
  }
  return ''
}

const extractAttachments = (job) => {
  if (!job) return []
  const normalizeList = (list) => list
    .filter((att) => att && typeof att === 'object')
    .map((att, idx) => ({
      id: att.id || `att-${idx}`,
      name: att.name || att.file_name || att.attachment_name || `Attachment ${idx + 1}`,
      url: att.url || att.file_url || att.file || att.dataUrl || '',
      type: att.type || att.file_type || 'image/jpeg',
      ...(att.size !== undefined ? { size: att.size } : {}),
      ...(att.has_blob ? { has_blob: true } : {}),
    }))

  if (Array.isArray(job.attachments) && job.attachments.length > 0) {
    return normalizeList(job.attachments)
  }
  if (Array.isArray(job.custom_fields?.attachments) && job.custom_fields.attachments.length > 0) {
    return normalizeList(job.custom_fields.attachments)
  }
  const singleUrl = job.attachment || job.attachment_url || job.custom_fields?.attachment
  if (singleUrl) {
    return [{
      name: job.attachment_name || job.custom_fields?.attachment_name || 'Attachment',
      url: singleUrl,
      type: job.attachment_type || job.custom_fields?.attachment_type || 'image/jpeg',
    }]
  }
  return []
}

const needsAttachmentHydration = (job) => {
  if (!job || !job.id) return false
  const existing = extractAttachments(job)
  if (existing.some((att) => att.has_blob && !att.url)) {
    return true
  }
  if (existing.length > 0 && existing.every((att) => Boolean(att.url))) {
    return false
  }
  if (job.has_attachment === false) {
    return false
  }
  return true
}

export default function JobOrderModal({
  isOpen,
  onClose,
  editingJob = null,
  selectedPendingForCreation = null,
  onSuccess = null,
  existingJobs = [],
  currentUser = null,
  isAdmin = null
}) {
  const { formatCurrency } = useSettings()

  // User & role detection
  const resolvedUser = useMemo(() => {
    if (currentUser) return currentUser
    try { return JSON.parse(localStorage.getItem('user')) || {} }
    catch { return {} }
  }, [currentUser])

  const existingJobsRef = useRef(existingJobs)
  existingJobsRef.current = existingJobs

  const resolvedUserRef = useRef(resolvedUser)
  resolvedUserRef.current = resolvedUser

  const resolvedIsAdmin = isAdmin !== null
    ? isAdmin
    : Boolean(resolvedUser?.is_staff || resolvedUser?.is_superuser || resolvedUser?.role === 'admin' || resolvedUser?.role === 'Superadmin')

  // Contract ID Prefix & Number
  const [contractPrefix, setContractPrefix] = useState('JOB')
  const [contractNumber, setContractNumber] = useState('')

  // Form Data
  const [formData, setFormData] = useState({
    order_id: '',
    invoice_number: '',
    quotation_number: '',
    title: '',
    description: '',
    project_name: '',
    customer: '',
    vendor: '',
    status: 'Pending',
    total_amount: 0,
    advance_amount: 0,
    account_type: 'bank',
    account_id: '',
    payment_type: 'full',
    created_by_staff: '',
    salesperson: '',
    salesperson_name: '',
    payment_collected_by: '',
    assigned_to: '',
    custom_fields: {},
    attachment: '',
    attachment_name: '',
    attachment_type: ''
  })

  // Lookups & Options
  const [jobTitles, setJobTitles] = useState([])
  const [projectOptions, setProjectOptions] = useState([])
  const [staffOptions, setStaffOptions] = useState([])
  const [customers, setCustomers] = useState([])
  const [salespersons, setSalespersons] = useState([])
  const [assignableAdmins, setAssignableAdmins] = useState([])
  const [descriptions, setDescriptions] = useState([''])

  // Status & Validation
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [customerPriorBalance, setCustomerPriorBalance] = useState(0)
  const [fetchingPriorBalance, setFetchingPriorBalance] = useState(false)

  // Quick Customer Creation Modal
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [customerForm, setCustomerForm] = useState({ name: '', company_name: '', phone: '', email: '', salesperson: '' })
  const [submittingCustomer, setSubmittingCustomer] = useState(false)

  // Quick Salesperson Creation Modal
  const [isSalespersonModalOpen, setIsSalespersonModalOpen] = useState(false)
  const [newSalespersonForm, setNewSalespersonForm] = useState({ name: '', phone: '', email: '' })
  const [submittingSalesperson, setSubmittingSalesperson] = useState(false)

  // Attachment Preview Modal & Hydration State
  const [previewAttachment, setPreviewAttachment] = useState(null)
  const [attachments, setAttachments] = useState([])
  const [attachmentsLoading, setAttachmentsLoading] = useState(false)
  const [attachmentsHydrationError, setAttachmentsHydrationError] = useState(false)
  const [hydrateRetryTick, setHydrateRetryTick] = useState(0)
  const initializedKeyRef = useRef(null)
  const attachmentsHydratedRef = useRef(false)
  const attachmentsModifiedRef = useRef(false)

  // Fetch Lookups
  const fetchLookups = useCallback(async () => {
    try {
      const cRes = await api.get('customers/', { params: { nopage: 'true' } })
      const data = cRes.data
      setCustomers(Array.isArray(data) ? data : (data?.results || []))
    } catch (err) {
      console.error('Failed to fetch customers:', err)
    }

    try {
      const tRes = await api.get('job-orders/titles/')
      setJobTitles(tRes.data || [])
    } catch (err) {
      console.error('Failed to fetch job titles:', err)
    }

    try {
      const sRes = await api.get('job-orders/staff-options/')
      setStaffOptions(sRes.data || [])
    } catch (err) {
      console.error('Failed to fetch staff options:', err)
    }

    try {
      const pRes = await api.get('project-plans/', { params: { nopage: 'true' } })
      const pData = pRes.data
      const plans = Array.isArray(pData) ? pData : (pData?.results || [])
      const uniqueProjects = Array.from(new Set(plans.map(p => p.project_name).filter(Boolean)))
      setProjectOptions(uniqueProjects)
    } catch (err) {
      console.error('Failed to fetch projects:', err)
    }

    try {
      const spRes = await api.get('salespersons/', { params: { nopage: 'true' } })
      const spData = spRes.data
      setSalespersons(Array.isArray(spData) ? spData : (spData?.results || []))
    } catch (err) {
      console.error('Failed to fetch salespersons:', err)
    }

    try {
      const aRes = await api.get('job-orders/assignable-admins/')
      setAssignableAdmins(aRes.data || [])
    } catch (err) {
      console.error('Failed to fetch assignable admins:', err)
    }
  }, [])

  // Fetch prior outstanding balance for a customer
  const fetchCustomerPriorBalance = async (customerId) => {
    if (!customerId) {
      setCustomerPriorBalance(0)
      return
    }
    try {
      setFetchingPriorBalance(true)
      const res = await api.get('job-orders/prior-balance/', { params: { customer: customerId } })
      setCustomerPriorBalance(parseFloat(res.data.prior_balance || 0))
    } catch (err) {
      console.error('Failed to fetch prior balance:', err)
      setCustomerPriorBalance(0)
    } finally {
      setFetchingPriorBalance(false)
    }
  }

  // Delete title suggestion
  const handleDeleteTitle = async (titleToDelete) => {
    const confirmed = await showConfirm({
      title: 'Remove Suggestion?',
      text: `Are you sure you want to remove "${titleToDelete}" from suggested job titles?`,
      confirmButtonText: 'Yes, Remove',
    })
    if (!confirmed) return
    try {
      const res = await api.post('job-orders/delete-title/', { title: titleToDelete })
      setJobTitles(res.data || [])
      if (formData.title === titleToDelete) {
        setFormData(prev => ({ ...prev, title: '' }))
      }
      showToast('Suggestion removed', 'success')
    } catch (err) {
      console.error('Failed to remove job title suggestion', err)
      showError('Action Failed', 'Failed to remove job title suggestion.')
    }
  }

  // Populate form on open / edit (once per modal open / target record)
  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null
      attachmentsHydratedRef.current = false
      attachmentsModifiedRef.current = false
      setAttachmentsLoading(false)
      setAttachmentsHydrationError(false)
      return
    }

    const initKey = editingJob
      ? `edit:${editingJob.id}`
      : (selectedPendingForCreation ? `pending:${selectedPendingForCreation.id}` : 'new')

    if (initializedKeyRef.current === initKey) return
    initializedKeyRef.current = initKey
    attachmentsHydratedRef.current = false
    attachmentsModifiedRef.current = false
    setAttachmentsHydrationError(false)

    fetchLookups()

    if (editingJob) {
      const initialDescriptions = editingJob.description
        ? editingJob.description.split('\n').map(d => d.trim()).filter(Boolean)
        : ['']
      setDescriptions(initialDescriptions.length > 0 ? initialDescriptions : [''])

      // Parse existing order_id (e.g. JOB0012, #OCT12, 12)
      const rawOrderId = (editingJob.order_id || '').trim()
      let pfx = 'JOB'
      let num = ''
      const match = rawOrderId.match(/^([A-Za-z]+)(\d*)$/)
      if (match) {
        pfx = match[1].toUpperCase()
        num = match[2]
      } else if (rawOrderId) {
        const mNum = rawOrderId.match(/\d+/)
        num = mNum ? mNum[0] : ''
        pfx = rawOrderId.replace(/\d+/g, '').replace(/^#+/, '').trim().toUpperCase() || 'JOB'
      }
      setContractPrefix(pfx || 'JOB')
      setContractNumber(num ? num.padStart(4, '0') : '')

      const initialAttachments = extractAttachments(editingJob)
      const readyAttachments = initialAttachments.filter((att) => Boolean(att.url))

      setFormData({
        order_id: editingJob.order_id || '',
        invoice_number: editingJob.invoice_number || '',
        quotation_number: editingJob.quotation_number || '',
        title: editingJob.title || '',
        description: editingJob.description || '',
        project_name: getLinkedProjectTitle(editingJob),
        customer: editingJob.customer || editingJob.customer_id || '',
        vendor: editingJob.vendor || editingJob.vendor_id || '',
        status: editingJob.status || 'Pending',
        total_amount: editingJob.total_amount ?? '',
        advance_amount: editingJob.advance_amount || 0,
        account_type: editingJob.advance_payment_source?.account_type || 'bank',
        account_id: editingJob.advance_payment_source?.account_id || '',
        payment_type: editingJob.payment_type || 'full',
        created_by_staff: editingJob.created_by_staff || editingJob.created_by_name || '',
        salesperson: editingJob.salesperson || editingJob.salesperson_id || '',
        salesperson_name: editingJob.salesperson_name || editingJob.salesperson_detail?.name || '',
        payment_collected_by: editingJob.payment_collected_by || '',
        assigned_to: editingJob.assigned_to || '',
        custom_fields: editingJob.custom_fields || {},
        attachment: readyAttachments[0]?.url || editingJob.attachment || editingJob.custom_fields?.attachment || '',
        attachment_name: readyAttachments[0]?.name || editingJob.attachment_name || editingJob.custom_fields?.attachment_name || '',
        attachment_type: readyAttachments[0]?.type || editingJob.attachment_type || editingJob.custom_fields?.attachment_type || ''
      })

      setAttachments(readyAttachments)
      if (!needsAttachmentHydration(editingJob)) {
        attachmentsHydratedRef.current = true
      }
      setCustomerPriorBalance(parseFloat(editingJob.prior_balance || 0))
    } else if (selectedPendingForCreation) {
      const pending = selectedPendingForCreation
      let maxNum = 0
      ;(existingJobsRef.current || []).forEach(j => {
        const m = (j.order_id || '').match(/\d+/)
        if (m) {
          const val = parseInt(m[0], 10)
          if (!isNaN(val) && val > maxNum) maxNum = val
        }
      })
      const nextSeq = maxNum + 1
      setContractPrefix('JOB')
      setContractNumber(nextSeq.toString().padStart(4, '0'))

      const defaultCreator = `${resolvedUserRef.current?.first_name || ''} ${resolvedUserRef.current?.last_name || ''}`.trim() || resolvedUserRef.current?.username || ''
      const initDeposit = parseFloat(pending?.initial_deposit) || 0
      const estTotal = parseFloat(pending?.estimated_amount) || initDeposit || ''

      setFormData({
        order_id: '',
        invoice_number: '',
        quotation_number: '',
        title: pending?.title || '',
        description: pending?.description || '',
        project_name: pending?.title || '',
        customer: pending?.customer ? String(pending.customer) : '',
        vendor: '',
        status: 'In Progress',
        total_amount: estTotal,
        advance_amount: initDeposit,
        account_type: 'bank',
        account_id: '',
        payment_type: initDeposit > 0 ? 'advance' : 'full',
        created_by_staff: defaultCreator,
        salesperson: pending?.salesperson || '',
        salesperson_name: pending?.salesperson_name || '',
        payment_collected_by: '',
        assigned_to: '',
        custom_fields: {},
        attachment: '',
        attachment_name: '',
        attachment_type: ''
      })

      let initialAttachments = []
      if (Array.isArray(pending?.attachments) && pending.attachments.length > 0) {
        initialAttachments = pending.attachments
      } else if (pending?.attachment) {
        initialAttachments = [{
          name: pending.attachment_name || 'Attachment',
          url: pending.attachment,
          type: pending.attachment_type || 'image/jpeg'
        }]
      }
      setAttachments(initialAttachments)

      const initialDescriptions = pending?.description
        ? pending.description.split('\n').map(d => d.trim()).filter(Boolean)
        : ['']
      setDescriptions(initialDescriptions.length > 0 ? initialDescriptions : [''])

      if (pending?.customer) {
        fetchCustomerPriorBalance(pending.customer)
      } else {
        setCustomerPriorBalance(0)
      }
    } else {
      // Suggest next sequence number for JOB
      let maxNum = 0
      ;(existingJobsRef.current || []).forEach(j => {
        const m = (j.order_id || '').match(/\d+/)
        if (m) {
          const val = parseInt(m[0], 10)
          if (!isNaN(val) && val > maxNum) maxNum = val
        }
      })
      const nextSeq = maxNum + 1
      setContractPrefix('JOB')
      setContractNumber(nextSeq.toString().padStart(4, '0'))

      const defaultCreator = `${resolvedUserRef.current?.first_name || ''} ${resolvedUserRef.current?.last_name || ''}`.trim() || resolvedUserRef.current?.username || ''

      setFormData({
        order_id: '',
        invoice_number: '',
        quotation_number: '',
        title: '',
        description: '',
        project_name: '',
        customer: '',
        vendor: '',
        status: 'Pending',
        total_amount: '',
        advance_amount: 0,
        account_type: 'bank',
        account_id: '',
        payment_type: 'full',
        created_by_staff: defaultCreator,
        salesperson: '',
        salesperson_name: '',
        payment_collected_by: '',
        assigned_to: '',
        custom_fields: {},
        attachment: '',
        attachment_name: '',
        attachment_type: ''
      })
      setAttachments([])
      setDescriptions([''])
      setCustomerPriorBalance(0)
    }

    setFormError('')
    setSubmitting(false)
  }, [isOpen, editingJob, selectedPendingForCreation, fetchLookups])

  // Hydrate full attachments when editingJob came from a stripped list/summary payload
  useEffect(() => {
    if (!isOpen || !editingJob?.id) return
    if (attachmentsHydratedRef.current) return

    if (!needsAttachmentHydration(editingJob)) {
      const ready = extractAttachments(editingJob).filter((att) => Boolean(att.url))
      if (!attachmentsModifiedRef.current) {
        setAttachments(ready)
        const first = ready[0] || null
        setFormData((f) => ({
          ...f,
          attachment: first ? first.url : '',
          attachment_name: first ? first.name : '',
          attachment_type: first ? first.type : '',
          custom_fields: {
            ...(editingJob.custom_fields || {}),
            ...(f.custom_fields || {}),
          },
        }))
      }
      attachmentsHydratedRef.current = true
      setAttachmentsLoading(false)
      setAttachmentsHydrationError(false)
      return
    }

    let cancelled = false
    setAttachmentsLoading(true)
    setAttachmentsHydrationError(false)

    api.get(`job-orders/${editingJob.id}/`)
      .then((res) => {
        if (cancelled) return
        const fullJob = res.data || {}
        const hydrated = extractAttachments(fullJob).filter((att) => Boolean(att.url))
        attachmentsHydratedRef.current = true

        setAttachments((prev) => {
          const userAdded = prev.filter((item) => item && item._userAdded)
          const merged = attachmentsModifiedRef.current
            ? [...prev]
            : [...hydrated, ...userAdded]
          const first = merged[0] || null
          setFormData((f) => ({
            ...f,
            attachment: first ? first.url : '',
            attachment_name: first ? first.name : '',
            attachment_type: first ? first.type : '',
            custom_fields: {
              ...(fullJob.custom_fields || {}),
              ...(f.custom_fields || {}),
            },
          }))
          return merged
        })
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Failed to hydrate job order attachments:', err)
        setAttachmentsHydrationError(true)
      })
      .finally(() => {
        if (!cancelled) setAttachmentsLoading(false)
      })

    return () => { cancelled = true }
  }, [isOpen, editingJob, hydrateRetryTick])

  // Scope of Work handlers
  const handleDescriptionChange = (index, value) => {
    const updated = [...descriptions]
    updated[index] = value
    setDescriptions(updated)
  }

  const handleAddDescription = () => {
    setDescriptions([...descriptions, ''])
  }

  const handleRemoveDescription = (index) => {
    if (descriptions.length <= 1) {
      setDescriptions([''])
    } else {
      setDescriptions(descriptions.filter((_, i) => i !== index))
    }
  }

  // Attachment handlers (supports multiple files)
  const handleAttachmentChange = (e) => {
    const files = Array.from(e.target?.files || e.dataTransfer?.files || e || [])
    if (!files.length) return
    const MAX_SIZE = 10 * 1024 * 1024 // 10MB
    for (const f of files) {
      if (f.size > MAX_SIZE) {
        showError('File Too Large', `"${f.name}" exceeds the 10MB limit.`)
        return
      }
    }

    const readers = files.map(file => {
      return new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => {
          resolve({
            name: file.name,
            url: reader.result,
            type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
            size: file.size
          })
        }
        reader.readAsDataURL(file)
      })
    })

    Promise.all(readers).then(newItems => {
      attachmentsModifiedRef.current = true
      const taggedItems = newItems.map(item => ({ ...item, _userAdded: true }))
      setAttachments(prev => {
        const updated = [...prev, ...taggedItems]
        const first = updated[0]
        setFormData(f => ({
          ...f,
          attachment: first ? first.url : '',
          attachment_name: first ? first.name : '',
          attachment_type: first ? first.type : ''
        }))
        return updated
      })
    })
  }

  const handleRemoveAttachment = (index) => {
    attachmentsModifiedRef.current = true
    setAttachments(prev => {
      const updated = prev.filter((_, i) => i !== index)
      const first = updated[0]
      setFormData(f => ({
        ...f,
        attachment: first ? first.url : '',
        attachment_name: first ? first.name : '',
        attachment_type: first ? first.type : ''
      }))
      return updated
    })
  }

  const closePreviewAttachment = useCallback(() => {
    setPreviewAttachment((prev) => {
      if (prev?.blobUrl && prev.blobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev.blobUrl) } catch {}
      }
      return null
    })
  }, [])

  const openAttachmentPreview = useCallback((item) => {
    const dataUrl = item?.url || item?.dataUrl || ''
    const fileName = item?.name || 'Attachment'
    const mimeType = item?.type || (fileName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
    if (!dataUrl) return

    let blobUrl = ''
    if (dataUrl.startsWith('data:')) {
      try {
        const arr = dataUrl.split(',')
        if (arr.length > 1) {
          const bstr = atob(arr[1])
          let n = bstr.length
          const u8arr = new Uint8Array(n)
          while (n--) {
            u8arr[n] = bstr.charCodeAt(n)
          }
          const blob = new Blob([u8arr], { type: mimeType })
          blobUrl = URL.createObjectURL(blob)
        }
      } catch (err) {
        console.error('Preview blob conversion error:', err)
      }
    }

    setPreviewAttachment((prev) => {
      if (prev?.blobUrl && prev.blobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev.blobUrl) } catch {}
      }
      return { name: fileName, dataUrl, blobUrl, type: mimeType }
    })
  }, [])

  const handleDownloadAttachment = (dataUrl, fileName, mimeType) => {
    if (!dataUrl) return
    if (!dataUrl.startsWith('data:')) {
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = fileName || 'attachment'
      link.target = '_blank'
      link.rel = 'noreferrer'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      return
    }
    try {
      const arr = dataUrl.split(',')
      const bstr = atob(arr[1])
      let n = bstr.length
      const u8arr = new Uint8Array(n)
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n)
      }
      const type = mimeType || (fileName?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg')
      const blob = new Blob([u8arr], { type })
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = fileName || 'attachment'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    } catch (err) {
      console.error('Download error:', err)
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = fileName || 'attachment'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
  }

  // Quick Customer Creation
  const handleCustomerSubmit = async (e) => {
    e.preventDefault()
    if (!customerForm.name.trim()) return
    try {
      setSubmittingCustomer(true)
      const payload = {
        ...customerForm,
        salesperson: customerForm.salesperson ? parseInt(customerForm.salesperson, 10) : null
      }
      const res = await api.post('customers/', payload)
      setCustomers(prev => [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name)))
      setFormData(prev => ({
        ...prev,
        customer: res.data.id,
        salesperson: prev.salesperson || (res.data.salesperson ? String(res.data.salesperson) : ''),
        salesperson_name: prev.salesperson_name || res.data.salesperson_name || ''
      }))
      setIsCustomerModalOpen(false)
      setCustomerForm({ name: '', company_name: '', phone: '', email: '', salesperson: '' })
      showToast('Customer created', 'success')
    } catch (err) {
      console.error('Customer creation failed:', err)
      showError('Customer Error', 'Failed to create customer.')
    } finally {
      setSubmittingCustomer(false)
    }
  }

  // Quick Salesperson Creation
  const handleQuickCreateSalesperson = async (e) => {
    e?.preventDefault()
    if (!newSalespersonForm.name.trim()) return
    try {
      setSubmittingSalesperson(true)
      const res = await api.post('salespersons/', {
        name: newSalespersonForm.name.trim(),
        phone: newSalespersonForm.phone.trim(),
        email: newSalespersonForm.email.trim()
      })
      const created = res.data
      setSalespersons(prev => [...prev.filter(s => s.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name)))
      setFormData(prev => ({
        ...prev,
        salesperson: created.id,
        salesperson_name: created.name
      }))
      setIsSalespersonModalOpen(false)
      setNewSalespersonForm({ name: '', phone: '', email: '' })
      showToast(`Salesperson "${created.name}" created and selected!`, 'success')
    } catch (err) {
      console.error('Failed to create salesperson:', err)
      const msg = err.response?.data?.name?.[0] || 'Failed to create salesperson.'
      showError('Salesperson Error', msg)
    } finally {
      setSubmittingSalesperson(false)
    }
  }

  // Cancel / Restore Actions for existing job order
  const handleCancelJob = async (job) => {
    if (isCancellationPending(job)) {
      showToast(`Cancellation request is already awaiting approval from ${job.assigned_by_name || 'the assigner'}.`, 'info')
      return
    }
    const cfg = getCancelConfirmConfig(job, resolvedUser)
    const confirmed = await showConfirm({
      title: cfg.title,
      text: cfg.text,
      confirmButtonText: cfg.confirmButtonText,
      isDangerous: true
    })
    if (!confirmed) return

    try {
      setSubmitting(true)
      const res = await api.post(`job-orders/${job.id}/cancel-job/`)
      const msg = res.data?.message || (cfg.isRequest
        ? `Cancellation request sent to ${job.assigned_by_name || 'the assigner'} for approval.`
        : `Job Order ${job.order_id || `#${job.id}`} has been cancelled.`)
      showToast(msg, 'info')
      if (onSuccess) onSuccess(res.data || job, false)
      onClose()
    } catch (err) {
      console.error('Failed to cancel job order', err)
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to cancel job order.'
      showError('Cancellation Failed', errorMsg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleRestoreJob = async (job) => {
    const confirmed = await showConfirm({
      title: 'Restore Job Order?',
      text: `Are you sure you want to restore Job Order ${job.order_id || `#${job.id}`} back to active status?`,
      confirmButtonText: 'Yes, Restore Job',
    })
    if (!confirmed) return

    try {
      setSubmitting(true)
      const res = await api.post(`job-orders/${job.id}/restore-job/`)
      showToast(`Job Order ${job.order_id || `#${job.id}`} restored to active status.`, 'success')
      if (onSuccess) onSuccess(res.data || job, false)
      onClose()
    } catch (err) {
      console.error('Failed to restore job order', err)
      const errorMsg = err.response?.data?.error || err.response?.data?.detail || err.response?.data?.message || 'Failed to restore job order.'
      showError('Restore Failed', errorMsg)
    } finally {
      setSubmitting(false)
    }
  }

  // Submit Job Order
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.title || !formData.customer || !formData.status) {
      return setFormError('Title, Customer, and Current Status are required')
    }

    // Estimated Amount is non-mandatory (defaults to 0 if left blank)
    const rawEstimated = formData.total_amount != null && String(formData.total_amount).trim() !== '' ? parseFloat(formData.total_amount) : 0
    if (isNaN(rawEstimated) || rawEstimated < 0) {
      return setFormError('Estimated Amount must be a valid number (0 or greater)')
    }

    // Assign to Admin is mandatory for non-admins
    if (!resolvedIsAdmin && !formData.assigned_to) {
      return setFormError('Assign to Admin is required. Please select an administrator.')
    }

    const pfx = (contractPrefix || 'JOB').trim().toUpperCase().replace(/^#+/, '')
    const numPart = (contractNumber || '').trim().replace(/^[A-Za-z]+/i, '')
    if (!numPart) {
      return setFormError(`Contract ID number is required (e.g. 12 for ${pfx}0012)`)
    }
    const finalOrderId = `${pfx}${numPart.padStart(4, '0')}`

    // Client-side quick duplicate check
    const duplicate = existingJobs.find(j =>
      j.order_id &&
      j.order_id.trim().toLowerCase() === finalOrderId.toLowerCase() &&
      (!editingJob || j.id !== editingJob.id)
    )
    if (duplicate) {
      return setFormError(`Contract ID "${finalOrderId}" is already in use by another Job Order ("${duplicate.title}"). Contract IDs must be unique.`)
    }

    try {
      setSubmitting(true)
      setFormError('')

      const advanceVal = parseFloat(formData.advance_amount || 0)
      if (advanceVal > 0 && !formData.account_id) {
        setSubmitting(false)
        return setFormError('Please select a payment source account for the advance payment.')
      }

      if (attachmentsLoading) {
        setSubmitting(false)
        return setFormError('Please wait for existing attachments to finish loading before saving.')
      }
      if (editingJob && attachmentsHydrationError && !attachmentsModifiedRef.current) {
        setSubmitting(false)
        return setFormError('Existing attachments could not be loaded. Please click Retry in the Attachments section before saving.')
      }

      const finalDescription = (descriptions || []).map(d => d.trim()).filter(Boolean).join('\n')
      const cleanAttachments = attachments.map(({ _userAdded, has_blob, ...rest }) => rest)
      const primaryAttachment = cleanAttachments[0] || null

      const payload = {
        ...formData,
        order_id: finalOrderId,
        description: finalDescription,
        custom_fields: {
          ...(formData.custom_fields || {}),
          attachments: cleanAttachments,
          attachment: primaryAttachment ? primaryAttachment.url : '',
          attachment_name: primaryAttachment ? primaryAttachment.name : '',
          attachment_type: primaryAttachment ? primaryAttachment.type : ''
        },
        attachment: primaryAttachment ? primaryAttachment.url : '',
        attachment_name: primaryAttachment ? primaryAttachment.name : '',
        attachment_type: primaryAttachment ? primaryAttachment.type : '',
        total_amount: parseFloat(formData.total_amount || 0),
        advance_amount: advanceVal,
        account_type: formData.account_type,
        bank_account: advanceVal > 0 && formData.account_type === 'bank' ? formData.account_id : null,
        petty_cash_account: advanceVal > 0 && formData.account_type === 'petty_cash' ? formData.account_id : null,
        salesperson: formData.salesperson || null,
        salesperson_name: formData.salesperson_name || '',
        assigned_to: formData.assigned_to ? formData.assigned_to : null,
        vendor: editingJob ? (editingJob.vendor || editingJob.vendor_id || null) : null,
        pending_job_order: selectedPendingForCreation?.id || null
      }

      if (editingJob) {
        const response = await api.put(`job-orders/${editingJob.id}/`, payload)
        showToast('Job order updated successfully', 'success')
        if (onSuccess) onSuccess(response.data, false)
        onClose()
      } else {
        const response = await api.post('job-orders/', payload)
        showToast('Job order created successfully', 'success')
        if (onSuccess) onSuccess(response.data, true)
        onClose()
      }
    } catch (err) {
      console.error('Failed to save job order:', err)
      const errorData = err.response?.data
      let errorMessage = 'Operation failed. Please check your data.'
      if (errorData) {
        if (typeof errorData === 'object') {
          errorMessage = Object.entries(errorData)
            .map(([key, value]) => {
              const fieldLabel = key === 'order_id' ? 'Contract ID' : key === 'non_field_errors' ? 'Error' : key
              return `${fieldLabel}: ${Array.isArray(value) ? value.join(', ') : value}`
            })
            .join(' | ')
        } else if (typeof errorData === 'string') {
          errorMessage = errorData
        }
      }
      setFormError(errorMessage)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      {/* ── MAIN JOB ORDER MODAL (Create & Edit) ── */}
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={editingJob ? 'Edit Job Order' : (selectedPendingForCreation ? `Convert Pending Entry: ${selectedPendingForCreation.title || ''}` : 'New Job Order')}
        maxWidth="720px"
        formId="job-order-form"
        submitLabel={editingJob ? 'Save Changes' : 'Create Job Order'}
        submittingLabel={editingJob ? 'Saving...' : 'Creating...'}
        submitting={submitting}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', width: '100%' }}>
            {editingJob && editingJob.status !== 'Cancelled' && (
              <button
                type="button"
                className="cred-modal-cancel-btn"
                style={{ marginRight: 'auto', color: isCancellationPending(editingJob) ? '#b45309' : 'var(--danger, #DC2626)', borderColor: 'var(--border, #E4E4E4)' }}
                onClick={() => handleCancelJob(editingJob)}
                disabled={submitting || isCancellationPending(editingJob)}
              >
                {isCancellationPending(editingJob)
                  ? 'Cancellation Pending'
                  : (requiresCancellationApproval(editingJob, resolvedUser) ? 'Request Cancellation' : 'Cancel Job Order')}
              </button>
            )}
            {editingJob && editingJob.status === 'Cancelled' && resolvedIsAdmin && (
              <button
                type="button"
                className="cred-modal-cancel-btn"
                style={{ marginRight: 'auto', color: 'var(--positive, #19B25B)', borderColor: 'var(--border, #E4E4E4)' }}
                onClick={() => handleRestoreJob(editingJob)}
                disabled={submitting}
              >
                Restore Job Order
              </button>
            )}
            <button
              type="button"
              className="cred-modal-cancel-btn"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="job-order-form"
              className="cred-modal-submit-btn"
              disabled={submitting || attachmentsLoading}
            >
              {submitting ? (editingJob ? 'Saving...' : 'Creating...') : (editingJob ? 'Save Changes' : 'Create Job Order')}
            </button>
          </div>
        }
      >
        <form id="job-order-form" onSubmit={handleSubmit}>
          {formError && (
            <div style={{
              padding: '8px 12px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '8px',
              color: '#DC2626',
              fontSize: '12.5px',
              marginBottom: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{formError}</span>
            </div>
          )}

          {selectedPendingForCreation && (
            <div style={{
              background: 'var(--fill-ghost-hover, #F4F4F4)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '10px',
              padding: '10px 14px',
              fontSize: '12.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: 'var(--text, #111111)',
              marginBottom: '16px'
            }}>
              <Clock size={16} style={{ color: 'var(--text-muted, #8C8C8C)', flexShrink: 0 }} />
              <span>
                Converting rough entry <strong>{selectedPendingForCreation.title}</strong> into an official Job Order.
                {(parseFloat(selectedPendingForCreation.initial_deposit) || 0) > 0 && (
                  <> Initial deposit of <strong>{(parseFloat(selectedPendingForCreation.initial_deposit)).toLocaleString()} SAR</strong> is pre-filled as Advance.</>
                )}
              </span>
            </div>
          )}

          <style>{`
          .job-order-form-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 16px 20px;
          }
          @media (max-width: 640px) {
            .job-order-form-grid {
              grid-template-columns: 1fr !important;
              gap: 14px !important;
            }
            .job-order-form-grid > div {
              grid-column: 1 / -1 !important;
            }
          }
        `}</style>
          <div className="job-order-form-grid" style={{ padding: '4px 0' }}>
            {/* 1. Job Title (required, full width) */}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Job Title" required>
                <EditableCombobox
                  ariaLabel="Job Title"
                  required
                  value={formData.title}
                  onChange={(val) => setFormData(prev => ({ ...prev, title: val }))}
                  options={jobTitles}
                  onDeleteOption={handleDeleteTitle}
                  emptyHint="Type to add a title"
                  placeholder="Select or type job title..."
                />
              </Field>
            </div>

            {/* 2. Linked Project (full width) */}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Linked Project">
                <EditableCombobox
                  ariaLabel="Linked Project"
                  value={formData.project_name}
                  onChange={(val) => setFormData(prev => ({ ...prev, project_name: val }))}
                  options={projectOptions}
                  emptyHint="Type to link a project"
                  placeholder="Select or link a project..."
                />
              </Field>
            </div>

            {/* 3. Customer (required, full width) with small "+ New" link */}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field
                label="Customer"
                required
                rightAction={
                  <InlineAddLink
                    onClick={() => setIsCustomerModalOpen(true)}
                    label="+ New"
                  />
                }
              >
                <Select
                  isClearable
                  options={customers.map(c => ({
                    label: c.company_name ? `${c.name} (${c.company_name})` : c.name,
                    value: c.id
                  }))}
                  value={formData.customer ? {
                    label: (() => {
                      const c = customers.find(x => String(x.id) === String(formData.customer))
                      return c ? (c.company_name ? `${c.name} (${c.company_name})` : c.name) : ''
                    })(),
                    value: formData.customer
                  } : null}
                  onChange={(selected) => {
                    const newCustomerId = selected ? selected.value : ''
                    const custObj = newCustomerId ? customers.find(x => String(x.id) === String(newCustomerId)) : null
                    setFormData(prev => ({
                      ...prev,
                      customer: newCustomerId,
                      ...(!editingJob && !prev.salesperson && custObj?.salesperson
                        ? { salesperson: String(custObj.salesperson), salesperson_name: custObj.salesperson_name || '' }
                        : {})
                    }))
                    if (!editingJob) fetchCustomerPriorBalance(newCustomerId)
                  }}
                  noOptionsMessage={() => 'No customers found'}
                  components={{ Option: CredOption }}
                  styles={credSelectStyles}
                  classNamePrefix="cred-react-select"
                  menuPosition="fixed"
                  menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                  placeholder="Select customer..."
                />
                {!editingJob && formData.customer && customerPriorBalance > 0 && (
                  <div style={{
                    marginTop: '6px',
                    fontSize: '12px',
                    color: 'var(--text-muted, #8C8C8C)'
                  }}>
                    Prior outstanding balance: {formatCurrency(customerPriorBalance)}
                  </div>
                )}
                {editingJob && parseFloat(editingJob.prior_balance || 0) > 0 && (
                  <div style={{
                    marginTop: '6px',
                    fontSize: '12px',
                    color: 'var(--text-muted, #8C8C8C)'
                  }}>
                    Carried forward prior balance: {formatCurrency(editingJob.prior_balance)}
                  </div>
                )}
              </Field>
            </div>

            {/* 4. Status (required) and Estimated Amount side by side */}
            <div>
              <Field label="Status" required>
                <CredSelect
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  required
                >
                  <option value="">-- Select Status --</option>
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option
                    value="Cancelled"
                    disabled={Boolean(editingJob && editingJob.status !== 'Cancelled' && requiresCancellationApproval(editingJob, resolvedUser))}
                  >
                    {editingJob && editingJob.status !== 'Cancelled' && requiresCancellationApproval(editingJob, resolvedUser)
                      ? 'Cancelled (Requires Assigner Approval)'
                      : 'Cancelled'}
                  </option>
                </CredSelect>
              </Field>
            </div>

            <div>
              <Field label="Estimated Amount">
                <NumberInput
                  prefix="SAR"
                  value={formData.total_amount}
                  onChange={(e) => setFormData({ ...formData, total_amount: e.target.value })}
                  placeholder="0.00"
                />
              </Field>
            </div>

            {/* 5. Advance Amount Received and Invoice Number side by side */}
            <div>
              <Field label="Advance Amount Received">
                <NumberInput
                  prefix="SAR"
                  value={formData.advance_amount ?? ''}
                  onChange={(e) => setFormData({ ...formData, advance_amount: e.target.value })}
                  placeholder="0.00"
                />
              </Field>
            </div>

            <div>
              <Field label="Invoice Number">
                <TextInput
                  value={formData.invoice_number || ''}
                  onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
                  placeholder="e.g. INV-001"
                />
              </Field>
            </div>

            {/* Advance Payment Source (shown and required only when advance_amount > 0) */}
            {parseFloat(formData.advance_amount || 0) > 0 && (
              <AdvancePaymentSource
                accountType={formData.account_type || 'bank'}
                accountId={formData.account_id || ''}
                onAccountTypeChange={(type) => setFormData(prev => ({ ...prev, account_type: type, account_id: '' }))}
                onAccountIdChange={(id) => setFormData(prev => ({ ...prev, account_id: id }))}
                currentAccount={editingJob?.advance_payment_source}
                required={true}
              />
            )}

            {/* 6. Quotation Number and Created By side by side */}
            <div>
              <Field label="Quotation Number">
                <TextInput
                  value={formData.quotation_number || ''}
                  onChange={(e) => setFormData({ ...formData, quotation_number: e.target.value })}
                  placeholder="e.g. Q-001"
                />
              </Field>
            </div>

            <div>
              <Field label="Created By">
                <TextInput
                  value={formData.created_by_staff || resolvedUser?.username || ''}
                  disabled
                  readOnly
                  style={{
                    backgroundColor: 'var(--fill-ghost-hover, #F4F4F4)',
                    color: 'var(--text-muted, #8C8C8C)'
                  }}
                />
              </Field>
            </div>

            {/* 7. Salesperson and Payment Collected By side by side */}
            <div>
              <Field
                label="Salesperson"
                rightAction={
                  <InlineAddLink
                    onClick={() => {
                      setNewSalespersonForm({ name: '', phone: '', email: '' })
                      setIsSalespersonModalOpen(true)
                    }}
                    label="+ New"
                  />
                }
              >
                <Select
                  isClearable
                  options={[
                    ...salespersons.map(s => ({
                      label: s.name + (s.phone ? ` (${s.phone})` : ''),
                      value: s.id,
                      name: s.name
                    })),
                    { label: '+ Add New Salesperson...', value: '__ADD_NEW__', isAction: true }
                  ]}
                  value={formData.salesperson ? {
                    label: (() => {
                      const sp = salespersons.find(x => String(x.id) === String(formData.salesperson))
                      return sp ? (sp.name + (sp.phone ? ` (${sp.phone})` : '')) : (formData.salesperson_name || 'Selected')
                    })(),
                    value: formData.salesperson
                  } : null}
                  onChange={(selected) => {
                    if (selected?.value === '__ADD_NEW__') {
                      setNewSalespersonForm({ name: '', phone: '', email: '' })
                      setIsSalespersonModalOpen(true)
                      return
                    }
                    setFormData({
                      ...formData,
                      salesperson: selected ? selected.value : '',
                      salesperson_name: selected ? selected.name : ''
                    })
                  }}
                  noOptionsMessage={() => 'No salespersons found'}
                  components={{ Option: CredOption }}
                  styles={credSelectStyles}
                  classNamePrefix="cred-react-select"
                  menuPosition="fixed"
                  menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
                  placeholder="Select salesperson..."
                />
              </Field>
            </div>

            <div>
              <Field label="Payment Collected By">
                <TextInput
                  value={formData.payment_collected_by || ''}
                  onChange={(e) => setFormData({ ...formData, payment_collected_by: e.target.value })}
                  list="staff-options-list"
                  placeholder="Staff member"
                />
              </Field>
            </div>

            {/* 8. Assign to Admin and Contract ID side by side */}
            <div>
              <Field
                label="Assign to Admin"
                required={!resolvedIsAdmin}
                tooltip="When accepted by this Admin, full ownership and all financial calculations/transactions will sit under their account."
              >
                <CredSelect
                  value={formData.assigned_to || ''}
                  onChange={(e) => setFormData({ ...formData, assigned_to: e.target.value })}
                  required={!resolvedIsAdmin}
                >
                  <option value="">{resolvedIsAdmin ? '-- Common across Admins --' : 'Select admin...'}</option>
                  {assignableAdmins.map(adm => (
                    <option key={adm.id} value={adm.id}>
                      {adm.name} ({adm.username})
                    </option>
                  ))}
                </CredSelect>
              </Field>
            </div>

            <div>
              <Field label="Contract ID">
                <TextInput
                  prefix={contractPrefix || 'JOB'}
                  value={contractNumber}
                  placeholder="0001"
                  disabled
                  readOnly
                  title="Contract ID is generated automatically"
                />
              </Field>
            </div>

            <datalist id="staff-options-list">
              {staffOptions.map((s, idx) => (
                <option key={idx} value={s.name}>{s.username}</option>
              ))}
            </datalist>

            {/* 9. Scope of Work (full width repeatable rows) */}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Scope of Work">
                <RowList
                  items={descriptions}
                  onChange={handleDescriptionChange}
                  onAdd={handleAddDescription}
                  onRemove={handleRemoveDescription}
                  placeholder="Enter scope item..."
                  addLabel="+ Add item"
                />
              </Field>
            </div>


            {/* 10. Dynamic Custom Form Fields */}
            <div style={{ gridColumn: '1 / -1' }}>
              <DynamicCustomFields
                formType="job_order"
                values={formData.custom_fields || {}}
                onChange={(fieldName, val) => {
                  setFormData(prev => ({
                    ...prev,
                    custom_fields: {
                      ...(prev.custom_fields || {}),
                      [fieldName]: val
                    }
                  }))
                }}
              />
            </div>

            {/* 11. Attachments (Supports multiple files) */}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Attachments">
                {attachmentsLoading && (
                  <div style={{
                    fontSize: '12px',
                    color: 'var(--text-muted, #8C8C8C)',
                    marginBottom: '6px'
                  }}>
                    Loading original attachments...
                  </div>
                )}
                {attachmentsHydrationError && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 10px',
                    marginBottom: '8px',
                    borderRadius: '8px',
                    backgroundColor: '#FEF3C7',
                    border: '1px solid #FDE68A',
                    color: '#92400E',
                    fontSize: '12px'
                  }}>
                    <span>Could not load existing attachments. Click Retry before saving.</span>
                    <button
                      type="button"
                      onClick={() => setHydrateRetryTick((t) => t + 1)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#92400E',
                        fontWeight: 600,
                        textDecoration: 'underline',
                        cursor: 'pointer',
                        padding: 0,
                        flexShrink: 0
                      }}
                    >
                      Retry
                    </button>
                  </div>
                )}
                <Dropzone
                  multiple
                  values={attachments}
                  onUpload={handleAttachmentChange}
                  onRemove={handleRemoveAttachment}
                  onPreview={openAttachmentPreview}
                  placeholder="Click or drag files to upload documents or images"
                  hint="PDF, JPG, PNG up to 10MB (Multiple files allowed)"
                />
              </Field>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* ── CREATE CUSTOMER MODAL ── */}
      <ModalShell
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        title="New Customer"
        maxWidth="480px"
        formId="quick-customer-form"
        submitLabel="Create Customer"
        submittingLabel="Saving..."
        submitting={submittingCustomer}
      >
        <form id="quick-customer-form" onSubmit={handleCustomerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '4px 0' }}>
          <Field label="Full Name" required>
            <TextInput
              value={customerForm.name}
              onChange={e => setCustomerForm({ ...customerForm, name: e.target.value })}
              required
              placeholder="e.g. Abdullah Al-Otaibi"
            />
          </Field>

          <Field label="Company Name">
            <TextInput
              value={customerForm.company_name || ''}
              onChange={e => setCustomerForm({ ...customerForm, company_name: e.target.value })}
              placeholder="e.g. Al-Otaibi Trading"
            />
          </Field>

          <Field label="Phone Number">
            <TextInput
              value={customerForm.phone}
              onChange={e => setCustomerForm({ ...customerForm, phone: e.target.value })}
              placeholder="e.g. +966 50 123 4567"
            />
          </Field>

          <Field label="Email Address">
            <TextInput
              type="email"
              value={customerForm.email}
              onChange={e => setCustomerForm({ ...customerForm, email: e.target.value })}
              placeholder="e.g. abdullah@example.com"
            />
          </Field>

          <Field label="Salesman">
            <CredSelect
              value={customerForm.salesperson || ''}
              onChange={e => setCustomerForm({ ...customerForm, salesperson: e.target.value })}
            >
              <option value="">-- Select Salesman (Optional) --</option>
              {salespersons
                .filter(s => s.is_active !== false || String(s.id) === String(customerForm.salesperson))
                .map(s => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}{s.phone ? ` (${s.phone})` : ''}
                  </option>
                ))}
            </CredSelect>
          </Field>
        </form>
      </ModalShell>

      {/* ── QUICK-CREATE SALESPERSON MODAL ── */}
      <ModalShell
        isOpen={isSalespersonModalOpen}
        onClose={() => setIsSalespersonModalOpen(false)}
        title="Add Salesperson"
        maxWidth="440px"
        formId="quick-salesperson-form"
        submitLabel="Add Salesperson"
        submitting={submittingSalesperson}
      >
        <form id="quick-salesperson-form" onSubmit={handleQuickCreateSalesperson} style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '4px 0' }}>
          <Field label="Salesperson Name" required>
            <TextInput
              placeholder="e.g. John Doe"
              value={newSalespersonForm.name}
              onChange={(e) => setNewSalespersonForm(prev => ({ ...prev, name: e.target.value }))}
              required
              autoFocus
            />
          </Field>
          <Field label="Phone">
            <TextInput
              placeholder="e.g. 0501234567"
              value={newSalespersonForm.phone}
              onChange={(e) => setNewSalespersonForm(prev => ({ ...prev, phone: e.target.value }))}
            />
          </Field>
          <Field label="Email">
            <TextInput
              type="email"
              placeholder="e.g. john@example.com"
              value={newSalespersonForm.email}
              onChange={(e) => setNewSalespersonForm(prev => ({ ...prev, email: e.target.value }))}
            />
          </Field>
        </form>
      </ModalShell>

      {/* ── PREVIEW ATTACHMENT MODAL ── */}
      {previewAttachment && (
        <ModalShell
          isOpen={!!previewAttachment}
          onClose={closePreviewAttachment}
          title={`Attachment: ${previewAttachment.name}`}
          maxWidth="820px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', width: '100%' }}>
              <button
                type="button"
                className="cred-modal-cancel-btn"
                onClick={closePreviewAttachment}
              >
                Close
              </button>
              <button
                type="button"
                className="cred-modal-submit-btn"
                onClick={() => handleDownloadAttachment(previewAttachment.dataUrl, previewAttachment.name, previewAttachment.type)}
              >
                <Download size={14} /> Download File
              </button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{
              maxHeight: '68vh',
              overflow: 'auto',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              background: 'var(--fill-ghost-hover, #F4F4F4)',
              borderRadius: '12px',
              padding: '0.5rem',
              border: '1px solid var(--border, #E4E4E4)'
            }}>
              {previewAttachment.type?.includes('pdf') || previewAttachment.name?.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewAttachment.blobUrl || previewAttachment.dataUrl}
                  style={{ width: '100%', height: '65vh', border: 'none', borderRadius: '8px' }}
                  title={previewAttachment.name}
                />
              ) : (
                <img
                  src={previewAttachment.blobUrl || previewAttachment.dataUrl}
                  alt={previewAttachment.name}
                  style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: '8px' }}
                />
              )}
            </div>
          </div>
        </ModalShell>
      )}
    </>
  )
}
