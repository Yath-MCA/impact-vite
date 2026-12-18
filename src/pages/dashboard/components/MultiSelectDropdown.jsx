import { useEffect, useRef, useState } from 'react';
import { FiChevronDown, FiCheck } from 'react-icons/fi';

export default function MultiSelectDropdown({
  label,
  options,
  selected,
  onChange,
  placeholder,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const list = Array.isArray(options) ? options : [];
  const activeSelection = Array.isArray(selected) ? selected : [];

  const filteredOptions = search.trim()
    ? list.filter((opt) => opt.toLowerCase().indexOf(search.trim().toLowerCase()) !== -1)
    : list;

  const toggleOption = (optionValue) => {
    const exists = activeSelection.indexOf(optionValue) !== -1;
    if (exists) {
      onChange(activeSelection.filter((item) => item !== optionValue));
    } else {
      onChange(activeSelection.concat([optionValue]));
    }
  };

  let triggerText = placeholder || 'All';
  if (activeSelection.length === 1) {
    triggerText = activeSelection[0];
  } else if (activeSelection.length > 1) {
    triggerText = activeSelection.length + ' selected';
  }

  return (
    <div className="live-multiselect" ref={containerRef}>
      <span className="live-filter-label">{label}</span>
      <button
        type="button"
        className={'live-multiselect-trigger' + (activeSelection.length > 0 ? ' has-selection' : '')}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="live-multiselect-text">{triggerText}</span>
        <FiChevronDown className={'live-multiselect-chevron' + (open ? ' open' : '')} />
      </button>

      {open ? (
        <div className="live-multiselect-menu" role="listbox" aria-multiselectable="true">
          {list.length > 6 ? (
            <div className="live-multiselect-search-wrap">
              <input
                type="text"
                className="live-multiselect-search"
                placeholder={'Search ' + label.toLowerCase() + '...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
            </div>
          ) : null}

          <div className="live-multiselect-actions">
            <button
              type="button"
              className="live-link-btn"
              onClick={() => onChange(list.slice())}
              disabled={list.length === 0}
            >
              All
            </button>
            <button
              type="button"
              className="live-link-btn"
              onClick={() => onChange([])}
              disabled={activeSelection.length === 0}
            >
              Clear
            </button>
          </div>

          <div className="live-multiselect-list">
            {filteredOptions.length === 0 ? (
              <div className="live-multiselect-empty">No options</div>
            ) : (
              filteredOptions.map((optionValue) => {
                const isChecked = activeSelection.indexOf(optionValue) !== -1;
                return (
                  <button
                    key={optionValue}
                    type="button"
                    role="option"
                    aria-selected={isChecked}
                    className={'live-multiselect-option' + (isChecked ? ' selected' : '')}
                    onClick={() => toggleOption(optionValue)}
                  >
                    <span className={'live-checkbox-box' + (isChecked ? ' checked' : '')}>
                      {isChecked ? <FiCheck /> : null}
                    </span>
                    <span className="live-multiselect-option-label">{optionValue}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
