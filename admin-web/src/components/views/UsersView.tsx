import React from 'react';
import { Plus, RotateCw, Search, X, Users, UserCheck } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { RoleTag, StatusTag } from '../ui/Tag';
import { EmptyState } from '../ui/EmptyState';

interface UsersViewProps {
  users: any[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onRefresh: () => void;
  onOpenOnboard: () => void;
  onUpgradeUser: (user: any) => void;
}

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onRefresh,
  onOpenOnboard,
  onUpgradeUser,
}) => {
  const filteredUsers = users.filter((u) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      u.fullname?.toLowerCase().includes(q) ||
      u.account?.phone?.toLowerCase().includes(q) ||
      u.account?.email?.toLowerCase().includes(q) ||
      String(u.id).includes(q)
    );
  });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Hệ thống' }, { label: 'Người dùng' }]}
        title="Danh sách Người dùng Hệ thống"
        description="Quản lý toàn bộ tài khoản người dùng, phân quyền vai trò và thẩm tra định danh."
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
              <h2 className="card-title-text">Người dùng Hệ thống</h2>
              <span className="count-badge">{filteredUsers.length} tài khoản</span>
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

          {filteredUsers.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title={
                searchQuery
                  ? `Không tìm thấy tài khoản nào khớp với "${searchQuery}"`
                  : 'Chưa có tài khoản người dùng nào'
              }
              description={
                searchQuery
                  ? 'Vui lòng kiểm tra lại từ khóa tìm kiếm.'
                  : 'Hệ thống chưa ghi nhận người dùng nào.'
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
                ) : undefined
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
                      <th>Vai trò</th>
                      <th>Trạng thái</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: '#F1F5F9',
                                color: '#475569',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 700,
                                fontSize: '13px',
                                border: '1px solid var(--color-border)',
                                flexShrink: 0,
                              }}
                            >
                              {u.fullname ? u.fullname.charAt(0).toUpperCase() : 'U'}
                            </div>
                            <div>
                              <strong style={{ color: 'var(--color-text)', display: 'block' }}>
                                {u.fullname}
                              </strong>
                              <span style={{ fontSize: '11px', color: 'var(--color-text-subtle)' }}>
                                ID: #{u.id}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="font-mono">{u.account?.phone}</span>
                        </td>
                        <td style={{ color: u.account?.email ? 'var(--color-text)' : 'var(--color-text-subtle)' }}>
                          {u.account?.email || '---'}
                        </td>
                        <td>
                          <RoleTag role={u.account?.role} />
                        </td>
                        <td>
                          <StatusTag status={u.account?.status} />
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {u.account?.role === 'PASSENGER' ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={<UserCheck size={13} color="var(--color-accent)" />}
                              onClick={() => onUpgradeUser(u)}
                              title="Tiếp nhận hồ sơ và nâng cấp người dùng này thành Đối tác Tài xế"
                            >
                              Nâng cấp Tài xế
                            </Button>
                          ) : u.account?.role === 'DRIVER' ? (
                            <span style={{ fontSize: '12.5px', color: 'var(--color-accent)', fontWeight: 600 }}>
                              Đối tác Tài xế
                            </span>
                          ) : (
                            <span style={{ fontSize: '12.5px', color: 'var(--color-text-subtle)' }}>
                              Quản trị viên
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                <span>
                  Hiển thị <strong>1</strong> - <strong>{filteredUsers.length}</strong> trong{' '}
                  <strong>{filteredUsers.length}</strong> tài khoản
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};

