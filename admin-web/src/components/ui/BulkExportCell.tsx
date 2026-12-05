import React from 'react';
import { FileSpreadsheet } from 'lucide-react';

export function getTodayLocalYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSameLocalYmd(isoString: string | null | undefined, targetYmd: string): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return false;
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return ymd === targetYmd;
}

interface BulkExportCellProps {
  bulkExportedAt?: string | null;
  formatDateTime: (iso?: string) => string;
}

export const BulkExportCell: React.FC<BulkExportCellProps> = ({
  bulkExportedAt,
  formatDateTime,
}) => {
  if (!bulkExportedAt) {
    return (
      <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
        Chưa xuất
      </span>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '2px 7px',
          borderRadius: 'var(--radius-sm)',
          fontSize: '11px',
          fontWeight: 600,
          backgroundColor: '#EFF6FF',
          color: '#1D4ED8',
          border: '1px solid #BFDBFE',
        }}
      >
        <FileSpreadsheet size={11} />
        Đã xuất file
      </span>
      <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
        {formatDateTime(bulkExportedAt)}
      </span>
    </div>
  );
};
