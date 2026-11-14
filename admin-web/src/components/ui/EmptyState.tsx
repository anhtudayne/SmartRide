import React from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => {
  return (
    <div
      className="empty-state-enterprise"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 24px',
        textAlign: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <div
        style={{
          width: '40px',
          height: '40px',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: 'var(--color-bg)',
          border: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-text-muted)',
          marginBottom: '12px',
        }}
      >
        {icon || <Inbox size={20} />}
      </div>
      <h4
        style={{
          fontSize: '14px',
          fontWeight: 600,
          color: 'var(--color-text)',
          marginBottom: '4px',
        }}
      >
        {title}
      </h4>
      {description && (
        <p
          style={{
            fontSize: '13px',
            color: 'var(--color-text-muted)',
            maxWidth: '380px',
            marginBottom: action ? '16px' : '0',
          }}
        >
          {description}
        </p>
      )}
      {action && <div>{action}</div>}
    </div>
  );
};

