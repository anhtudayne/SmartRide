import React from 'react';
import { Plus, RotateCw, Search, X, FileText, CreditCard, Lock, Unlock, UserX, Car } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { StatusTag } from '../ui/Tag';
import { DropdownMenu } from '../ui/DropdownMenu';
import { EmptyState } from '../ui/EmptyState';

export interface DriverAccount {
  accountId: number;
  userId: number;
  fullname: string;
  phone: string;
  email: string;
  status: 'ACTIVE' | 'INACTIVE' | 'BANNED';
  lastLoginAt: string | null;
  driver?: {
    id: number;
    wallet?: {
      id: number;
      balance: string | number;
    };
  };
}

interface DriversViewProps {
  drivers: DriverAccount[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onRefresh: () => void;
  onOpenOnboard: () => void;
  onOpenDocs: (driver: DriverAccount) => void;
  onOpenTransfer: (driver: DriverAccount) => void;
  onToggleStatus: (userId: number, currentStatus: string) => void;
  onRevokeDriver: (driver: DriverAccount) => void;
}

export const DriversView: React.FC<DriversViewProps> = ({
  drivers,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onRefresh,
  onOpenOnboard,
  onOpenDocs,
  onOpenTransfer,
  onToggleStatus,
  onRevokeDriver,
}) => {
  const filteredDrivers = drivers.filter((d) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      d.fullname?.toLowerCase().includes(q) ||
      d.phone?.toLowerCase().includes(q) ||
      d.email?.toLowerCase().includes(q) ||
      String(d.userId).includes(q)
    );
  });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Hệ thống' }, { label: 'Đối tác Tài xế' }]}
        title="Quản lý Đối tác Tài xế"
        description="Theo dõi danh sách, số dư tài khoản và trạng thái hoạt động của các đối tác tài xế."
        actions={
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCw size={13} />}
              onClick={onRefresh}
            >
              Làm mới
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={14} />}
              onClick={onOpenOnboard}
            >
              Tiếp nhận Tài xế mới
            </Button>
          </div>
        }
      />

      <div className="content-body">
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title-text">Danh sách Đối tác Tài xế</h2>
              <span className="count-badge">{filteredDrivers.length} đối tác</span>
            </div>

            <div className="card-toolbar">
              <div className="search-input-wrapper">
                <span className="search-icon-left">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  className="search-input-field"
                  placeholder="Tìm theo tên, SĐT, Email, ID..."
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSearchSubmit(searchQuery);
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => {
                      onSearchChange('');
                      onSearchSubmit('');
                    }}
                    title="Xóa tìm kiếm"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredDrivers.length === 0 ? (
            <EmptyState
              icon={<Car size={22} />}
              title={
                searchQuery
                  ? `Không tìm thấy tài xế nào khớp với "${searchQuery}"`
                  : 'Chưa có đối tác tài xế nào trong hệ thống'
              }
              description={
                searchQuery
                  ? 'Vui lòng kiểm tra lại từ khóa tìm kiếm hoặc thử với số điện thoại khác.'
                  : 'Bấm nút "Tiếp nhận Tài xế mới" để tiến hành tiếp nhận hồ sơ đối tác.'
              }
              action={
                searchQuery ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onSearchChange('');
                      onSearchSubmit('');
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Plus size={14} />}
                    onClick={onOpenOnboard}
                  >
                    Tiếp nhận Tài xế mới
                  </Button>
                )
              }
            />
          ) : (
            <>
              <div className="table-responsive">
                <table className="table-enterprise">
                  <thead>
                    <tr>
                      <th>Họ và tên</th>
                      <th>Số điện thoại</th>
                      <th>Email</th>
                      <th style={{ textAlign: 'right' }}>Số dư ví</th>
                      <th>Trạng thái</th>
                      <th>Đăng nhập cuối</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDrivers.map((d) => (
                      <tr key={d.userId}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: 'var(--color-accent-light)',
                                color: 'var(--color-accent)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 700,
                                fontSize: '13px',
                                border: '1px solid var(--color-accent-border)',
                                flexShrink: 0,
                              }}
                            >
                              {d.fullname ? d.fullname.charAt(0).toUpperCase() : 'D'}
                            </div>
                            <div>
                              <strong style={{ color: 'var(--color-text)', display: 'block' }}>
                                {d.fullname}
                              </strong>
                              <span style={{ fontSize: '11px', color: 'var(--color-text-subtle)' }}>
                                ID: #{d.userId}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="font-mono">{d.phone}</span>
                        </td>
                        <td style={{ color: d.email ? 'var(--color-text)' : 'var(--color-text-subtle)' }}>
                          {d.email || '---'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span
                            className="font-mono"
                            style={{
                              color: 'var(--color-accent)',
                              fontWeight: 600,
                              fontSize: '13.5px',
                            }}
                          >
                            {Number(d.driver?.wallet?.balance || 0).toLocaleString('vi-VN')} đ
                          </span>
                        </td>
                        <td>
                          <StatusTag status={d.status} />
                        </td>
                        <td>
                          <span className="tabular-nums" style={{ fontSize: '12.5px', color: 'var(--color-text-muted)' }}>
                            {d.lastLoginAt
                              ? new Date(d.lastLoginAt).toLocaleString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                })
                              : 'Chưa đăng nhập'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={<FileText size={13} />}
                              onClick={() => onOpenDocs(d)}
                              title="Xem và nộp giấy tờ tài xế"
                            >
                              Giấy tờ
                            </Button>

                            <DropdownMenu
                              items={[
                                {
                                  label: 'Nạp tiền ví đối tác',
                                  icon: <CreditCard size={14} />,
                                  onClick: () => onOpenTransfer(d),
                                },
                                {
                                  label: d.status === 'BANNED' ? 'Mở khóa tài khoản' : 'Khóa tài khoản',
                                  icon: d.status === 'BANNED' ? <Unlock size={14} /> : <Lock size={14} />,
                                  onClick: () => onToggleStatus(d.userId, d.status),
                                },
                                {
                                  label: 'Hủy tư cách tài xế',
                                  icon: <UserX size={14} />,
                                  danger: true,
                                  onClick: () => onRevokeDriver(d),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                <span>
                  Hiển thị <strong>1</strong> - <strong>{filteredDrivers.length}</strong> trong{' '}
                  <strong>{filteredDrivers.length}</strong> đối tác
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};
