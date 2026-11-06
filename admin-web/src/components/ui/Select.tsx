import React from 'react';

export interface SelectOption {
  label: string;
  value: string | number;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  required?: boolean;
  options?: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, required, options, children, className = '', style, id, ...props }, ref) => {
    const selectId = id || (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div className="select-group-enterprise" style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
        {label && (
          <label
            htmlFor={selectId}
            style={{
              display: 'block',
              fontSize: '13px',
              fontWeight: 500,
              color: 'var(--color-text)',
              marginBottom: '6px',
            }}
          >
            {label} {required && <span style={{ color: 'var(--color-error)' }}>*</span>}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          className={`select-enterprise ${error ? 'input-error' : ''} ${className}`}
          style={{
            width: '100%',
            height: 'var(--input-h)',
            padding: '0 10px',
            fontSize: '14px',
            fontFamily: 'var(--font-sans)',
            color: 'var(--color-text)',
            backgroundColor: '#FFFFFF',
            border: `1px solid ${error ? 'var(--color-error)' : 'var(--color-border)'}`,
            borderRadius: 'var(--radius-sm)',
            outline: 'none',
            cursor: 'pointer',
            transition: 'border-color 0.15s ease',
            ...style,
          }}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        {error && (
          <span
            style={{
              fontSize: '12px',
              color: 'var(--color-error)',
              marginTop: '4px',
              display: 'block',
            }}
          >
            {error}
          </span>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

