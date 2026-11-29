import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Trash2 } from 'lucide-react'
import { Check, X } from '../icons'

/**
 * EditableCombobox
 * Editable native text input paired with a searchable suggestion dropdown.
 * Lets users click, drag-select, Ctrl+A, and edit existing text in place while
 * keeping autocomplete suggestions and optional suggestion deletion.
 */
const EditableCombobox = ({
  value = '',
  onChange,
  options = [],
  placeholder = '',
  onDeleteOption = null,
  emptyHint = 'Type to enter a value',
  disabled = false,
  required = false,
  ariaLabel
}) => {
  const wrapRef = useRef(null)
  const inputRef = useRef(null)
  const menuRef = useRef(null)

  const [isOpen, setIsOpen] = useState(false)
  const [filterActive, setFilterActive] = useState(false)
  const [highlightedIdx, setHighlightedIdx] = useState(-1)
  const [menuStyle, setMenuStyle] = useState(null)

  const normalizedValue = value == null ? '' : String(value)

  const filteredOptions = useMemo(() => {
    const clean = (options || []).filter(Boolean)
    if (!filterActive) return clean
    const q = normalizedValue.trim().toLowerCase()
    if (!q) return clean
    return clean.filter((opt) => String(opt).toLowerCase().includes(q))
  }, [options, filterActive, normalizedValue])

  const updateMenuPosition = useCallback(() => {
    if (!wrapRef.current) return
    const rect = wrapRef.current.getBoundingClientRect()
    const viewportHeight = window.innerHeight || 800
    const spaceBelow = viewportHeight - rect.bottom
    const openUpward = spaceBelow < 220 && rect.top > 240

    setMenuStyle({
      position: 'fixed',
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      ...(openUpward
        ? { bottom: `${viewportHeight - rect.top + 6}px` }
        : { top: `${rect.bottom + 6}px` }),
      maxHeight: `${Math.min(280, Math.max(140, (openUpward ? rect.top : spaceBelow) - 16))}px`,
      zIndex: 999999
    })
  }, [])

  useEffect(() => {
    if (!isOpen) return
    updateMenuPosition()
    const handleReposition = () => updateMenuPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [isOpen, updateMenuPosition])

  useEffect(() => {
    if (!isOpen) return
    const handleOutsideClick = (e) => {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target)
      const inMenu = menuRef.current && menuRef.current.contains(e.target)
      if (!inWrap && !inMenu) {
        setIsOpen(false)
        setFilterActive(false)
        setHighlightedIdx(-1)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [isOpen])

  const handleSelectOption = (opt) => {
    onChange(opt)
    setIsOpen(false)
    setFilterActive(false)
    setHighlightedIdx(-1)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault()
      e.stopPropagation()
      setIsOpen(false)
      setFilterActive(false)
      setHighlightedIdx(-1)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        setHighlightedIdx(filteredOptions.length > 0 ? 0 : -1)
      } else if (filteredOptions.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % filteredOptions.length)
      }
      return
    }
    if (e.key === 'ArrowUp' && isOpen && filteredOptions.length > 0) {
      e.preventDefault()
      setHighlightedIdx((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1))
      return
    }
    if (e.key === 'Enter' && isOpen && highlightedIdx >= 0 && highlightedIdx < filteredOptions.length) {
      e.preventDefault()
      handleSelectOption(filteredOptions[highlightedIdx])
    }
  }

  const iconBtnStyle = {
    background: 'transparent',
    border: 'none',
    padding: '0 4px',
    margin: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: disabled ? 'not-allowed' : 'pointer',
    color: 'var(--text-muted, #8C8C8C)',
    flexShrink: 0,
    height: '28px'
  }

  return (
    <>
      <div
        ref={wrapRef}
        className={`cred-input-wrap ${disabled ? 'is-disabled' : ''}`}
        style={{
          padding: '0 8px 0 14px',
          gap: '4px',
          cursor: disabled ? 'not-allowed' : 'text'
        }}
        onClick={() => {
          if (!disabled) inputRef.current?.focus()
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={normalizedValue}
          disabled={disabled}
          required={required}
          aria-label={ariaLabel}
          placeholder={placeholder}
          className="cred-input-prefixed"
          autoComplete="off"
          onFocus={() => {
            if (disabled) return
            setIsOpen(true)
            setHighlightedIdx(-1)
          }}
          onChange={(e) => {
            onChange(e.target.value)
            setFilterActive(true)
            setIsOpen(true)
            setHighlightedIdx(-1)
          }}
          onKeyDown={handleKeyDown}
          style={{
            userSelect: 'text',
            WebkitUserSelect: 'text',
            minWidth: 0
          }}
        />
        {normalizedValue.length > 0 && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            title="Clear"
            aria-label="Clear"
            style={iconBtnStyle}
            onMouseDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onChange('')
              setFilterActive(false)
              setIsOpen(true)
              inputRef.current?.focus()
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--danger, #DC2626)' }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted, #8C8C8C)' }}
          >
            <X size={15} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          title="Show suggestions"
          aria-label="Toggle suggestions"
          style={{ ...iconBtnStyle, padding: '0 6px 0 4px' }}
          onMouseDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (disabled) return
            setFilterActive(false)
            setIsOpen((prev) => !prev)
            inputRef.current?.focus()
          }}
          onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.color = 'var(--text, #0A0A0A)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted, #8C8C8C)' }}
        >
          <ChevronDown size={16} />
        </button>
      </div>

      {isOpen && menuStyle && createPortal(
        <div
          ref={menuRef}
          style={{
            ...menuStyle,
            backgroundColor: 'var(--card-bg, #FFFFFF)',
            border: '1px solid var(--border, #E4E4E4)',
            borderRadius: '12px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
            padding: '6px',
            overflowY: 'auto',
            boxSizing: 'border-box',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none'
          }}
        >
          {filteredOptions.length === 0 ? (
            <div style={{
              padding: '8px 12px',
              fontSize: '12.5px',
              color: 'var(--text-muted, #8C8C8C)'
            }}>
              {normalizedValue.trim() ? `Using custom value "${normalizedValue.trim()}"` : emptyHint}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = String(opt) === normalizedValue
              const isHighlighted = idx === highlightedIdx
              return (
                <div
                  key={`${opt}-${idx}`}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    handleSelectOption(opt)
                  }}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    cursor: 'pointer',
                    backgroundColor: (isSelected || isHighlighted)
                      ? 'var(--fill-ghost-hover, #F4F4F4)'
                      : 'transparent',
                    color: 'var(--text, #111111)',
                    fontSize: '13px',
                    borderRadius: '8px',
                    gap: '8px'
                  }}
                >
                  <span style={{
                    flex: 1,
                    fontWeight: isSelected ? 500 : 400,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}>
                    {opt}
                  </span>
                  {isSelected && (
                    <Check size={14} style={{ color: 'var(--text, #111111)', flexShrink: 0 }} />
                  )}
                  {onDeleteOption && (
                    <button
                      type="button"
                      title={`Remove "${opt}" from suggestions`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        onDeleteOption(opt)
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted, #8C8C8C)',
                        cursor: 'pointer',
                        padding: '3px 6px',
                        borderRadius: '4px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        flexShrink: 0
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--danger, #DC2626)' }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted, #8C8C8C)' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>,
        document.body
      )}
    </>
  )
}

export default EditableCombobox
