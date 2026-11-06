import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-outline' | 'warning-outline';
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  className = '',
  style,
  ...props
}) => {
  const baseStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    fontFamily: 'var(--font-sans)',
    fontWeight: 500,
    borderRadius: 'var(--radius-sm)',
    border: '1px solid transparent',
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    opacity: disabled || loading ? 0.65 : 1,
    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
    whiteSpace: 'nowrap',
    textDecoration: 'none',
    userSelect: 'none',
  };

  const sizeStyle: React.CSSProperties =
    size === 'sm'
      ? { height: 'var(--btn-h-sm)', padding: '0 10px', fontSize: '13px' }
      : { height: 'var(--btn-h-md)', padding: '0 14px', fontSize: '14px' };

  let variantStyle: React.CSSProperties = {};

  switch (variant) {
    case 'primary':
      variantStyle = {
        backgroundColor: 'var(--color-accent)',
        borderColor: 'var(--color-accent)',
        color: '#FFFFFF',
      };
      break;
    case 'secondary':
      variantStyle = {
        backgroundColor: '#FFFFFF',
        borderColor: 'var(--color-border)',
        color: 'var(--color-text)',
      };
      break;
    case 'ghost':
      variantStyle = {
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        color: 'var(--color-text-muted)',
      };
      break;
    case 'danger':
      variantStyle = {
        backgroundColor: 'var(--color-error)',
        borderColor: 'var(--color-error)',
        color: '#FFFFFF',
      };
      break;
    case 'danger-outline':
      variantStyle = {
        backgroundColor: 'var(--color-error-light)',
        borderColor: 'var(--color-error-border)',
        color: 'var(--color-error)',
      };
      break;
    case 'warning-outline':
      variantStyle = {
        backgroundColor: 'var(--color-warning-light)',
        borderColor: 'var(--color-warning-border)',
        color: 'var(--color-warning)',
      };
      break;
  }

  return (
    <button
      className={`btn-enterprise btn-${variant} btn-${size} ${className}`}
      style={{ ...baseStyle, ...sizeStyle, ...variantStyle, ...style }}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <Loader2 size={size === 'sm' ? 14 : 16} className="spin-animate" />
      ) : (
        icon && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>
      )}
      {children}
    </button>
  );
};

