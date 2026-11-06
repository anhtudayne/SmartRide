import React from 'react';

export type TagVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface TagProps {
  variant?: TagVariant;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

export const Tag: React.FC<TagProps> = ({
  variant = 'neutral',
  children,
  className = '',
  style,
  title,
}) => {
  let colorStyle: React.CSSProperties = {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    color: '#475569',
  };

  switch (variant) {
    case 'success':
      colorStyle = {
        backgroundColor: 'var(--color-accent-light)',
        borderColor: 'var(--color-accent-border)',
        color: 'var(--color-accent)',
      };
      break;
    case 'warning':
      colorStyle = {
        backgroundColor: 'var(--color-warning-light)',
        borderColor: 'var(--color-warning-border)',
        color: 'var(--color-warning)',
      };
      break;
    case 'danger':
      colorStyle = {
        backgroundColor: 'var(--color-error-light)',
        borderColor: 'var(--color-error-border)',
        color: 'var(--color-error)',
      };
      break;
    case 'info':
      colorStyle = {
        backgroundColor: 'var(--color-info-light)',
        borderColor: 'var(--color-info-border)',
        color: 'var(--color-info)',
      };
      break;
    case 'neutral':
      colorStyle = {
        backgroundColor: '#F1F5F9',
        borderColor: '#CBD5E1',
        color: '#475569',
      };
      break;
  }

  return (
    <span
      className={`tag-enterprise ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        fontSize: '12px',
        fontWeight: 600,
        lineHeight: '18px',
        border: '1px solid',
        borderRadius: 'var(--radius-sm)',
        fontFamily: 'var(--font-sans)',
        whiteSpace: 'nowrap',
        ...colorStyle,
        ...style,
      }}
      title={title}
    >
      {children}
    </span>
  );
};

export const StatusTag: React.FC<{ status: string }> = ({ status }) => {
  switch (status) {
    case 'ACTIVE':
      return <Tag variant="success">Hoạt động</Tag>;
    case 'BANNED':
      return <Tag variant="danger">Đã khóa</Tag>;
    case 'PENDING':
      return <Tag variant="warning">Chờ duyệt</Tag>;
    case 'APPROVED':
      return <Tag variant="success">Đã duyệt</Tag>;
    case 'REJECTED':
      return <Tag variant="danger">Đã từ chối</Tag>;
    case 'INACTIVE':
      return <Tag variant="neutral">Không hoạt động</Tag>;
    default:
      return <Tag variant="neutral">{status}</Tag>;
  }
};

export const RoleTag: React.FC<{ role: string }> = ({ role }) => {
  switch (role) {
    case 'DRIVER':
      return <Tag variant="success">Tài xế</Tag>;
    case 'PASSENGER':
      return <Tag variant="neutral">Hành khách</Tag>;
    case 'ADMIN':
      return <Tag variant="info">Quản trị viên</Tag>;
    default:
      return <Tag variant="neutral">{role}</Tag>;
  }
};

