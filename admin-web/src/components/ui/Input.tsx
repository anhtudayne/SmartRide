import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  required?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, required, leftIcon, rightIcon, className = '', style, id, ...props }, ref) => {
    const inputId = id || (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div className="input-group-enterprise" style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
        {label && (
          <label
            htmlFor={inputId}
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
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
          {leftIcon && (
            <span
              style={{
                position: 'absolute',
                left: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                color: 'var(--color-text-muted)',
                pointerEvents: 'none',
              }}
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={`input-enterprise ${error ? 'input-error' : ''} ${className}`}
            style={{
              width: '100%',
              height: 'var(--input-h)',
              paddingLeft: leftIcon ? '32px' : '10px',
              paddingRight: rightIcon ? '32px' : '10px',
              fontSize: '14px',
              fontFamily: 'var(--font-sans)',
              color: 'var(--color-text)',
              backgroundColor: '#FFFFFF',
              border: `1px solid ${error ? 'var(--color-error)' : 'var(--color-border)'}`,
              borderRadius: 'var(--radius-sm)',
              outline: 'none',
              transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
              ...style,
            }}
            {...props}
          />
          {rightIcon && (
            <span
              style={{
                position: 'absolute',
                right: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                color: 'var(--color-text-muted)',
              }}
            >
              {rightIcon}
            </span>
          )}
        </div>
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

Input.displayName = 'Input';

