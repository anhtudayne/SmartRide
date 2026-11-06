import React from 'react';
import { RotateCw, FileCheck, Eye } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { Tag } from '../ui/Tag';
import { EmptyState } from '../ui/EmptyState';

interface VerificationItem {
  id: number;
  verificationType: 'DOCUMENT' | 'VEHICLE';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  createdAt: string;
  document?: {
    id: number;
    documentType: string;
    documentNumber: string;
    imageFrontUrl: string;
    imageBackUrl: string;
    expiryDate?: string;
    driver: {
      user: {
        fullname: string;
        avatarUrl?: string;
        account?: { phone: string; email: string; status: string };
      };
    };
  };
  vehicle?: {
    id: number;
    brand: string;
    model: string;
    licensePlate: string;
    color: string;
    vehicleType: string;
    photoFrontUrl?: string;
    photoBackUrl?: string;
    registrationPaperUrl?: string;
    insurancePaperUrl?: string;
    driver: {
      user: {
        fullname: string;
        account?: { phone: string };
      };
    };
  };
}

interface VerificationsViewProps {
  verifications: VerificationItem[];
  activeDriverCount: number;
  isLoading: boolean;
  activationAlert: string | null;
  onClearActivationAlert: () => void;
  onRefresh: () => void;
  onSelectVerif: (item: VerificationItem) => void;
}

export const VerificationsView: React.FC<VerificationsViewProps> = ({
  verifications,
  activeDriverCount,
  isLoading,
  activationAlert,
  onClearActivationAlert,
  onRefresh,
  onSelectVerif,
}) => {
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Hệ thống' }, { label: 'Duyệt Giấy tờ' }]}
        title="Thẩm định Giấy tờ Tài xế"
        description="Kiểm tra và phê duyệt hồ sơ giấy tờ, phương tiện đăng ký của đối tác tài xế."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCw size={13} className={isLoading ? 'spin-animate' : ''} />}
            onClick={onRefresh}
            disabled={isLoading}
          >
            Làm mới dữ liệu
          </Button>
        }
      />

      <div className="content-body">
        {/* Activation Alert */}
        {activationAlert && (
          <div
            className="alert-box alert-success"
            style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}
          >
            <div>
              <strong style={{ display: 'block', marginBottom: '2px' }}>
                Thông báo tự động kích hoạt tài xế:
              </strong>
              <div style={{ whiteSpace: 'pre-line' }}>{activationAlert}</div>
            </div>
            <Button variant="secondary" size="sm" onClick={onClearActivationAlert}>
              Đã ghi nhận
            </Button>
          </div>
        )}

        {/* Stats Row */}
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-title">Hồ sơ chờ thẩm định</span>
            <span className="stat-value">{verifications.length}</span>
          </div>
          <div className="stat-card">
            <span className="stat-title">Tài xế đang hoạt động</span>
            <span className="stat-value">{activeDriverCount}</span>
          </div>
        </div>

        {/* Card Table */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title-text">Danh sách hồ sơ chờ thẩm định</h2>
              <span className="count-badge">{verifications.length} hồ sơ</span>
            </div>
          </div>

          {isLoading ? (
            <div style={{ padding: '48px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              Đang tải danh sách hồ sơ thẩm định...
            </div>
          ) : verifications.length === 0 ? (
            <EmptyState
              icon={<FileCheck size={22} />}
              title="Hiện không có hồ sơ nào chờ duyệt"
              description="Tất cả hồ sơ đăng ký tài xế và phương tiện đã được xử lý hoàn tất."
            />
          ) : (
            <>
              <div className="table-responsive">
                <table className="table-enterprise">
                  <thead>
                    <tr>
                      <th>Tài xế</th>
                      <th>Số điện thoại</th>
                      <th>Loại thẩm định</th>
                      <th>Chi tiết hồ sơ</th>
                      <th>Thời gian gửi</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verifications.map((item) => {
                      const driverName =
                        item.document?.driver?.user?.fullname ||
                        item.vehicle?.driver?.user?.fullname ||
                        'Đối tác';
                      const phone =
                        item.document?.driver?.user?.account?.phone ||
                        item.vehicle?.driver?.user?.account?.phone ||
                        '---';

                      return (
                        <tr key={item.id}>
                          <td>
                            <strong style={{ color: 'var(--color-text)' }}>{driverName}</strong>
                          </td>
                          <td>
                            <span className="font-mono">{phone}</span>
                          </td>
                          <td>
                            {item.verificationType === 'DOCUMENT' ? (
                              <Tag variant="warning">
                                Giấy tờ: {item.document?.documentType || '---'}
                              </Tag>
                            ) : (
                              <Tag variant="info">Phương tiện</Tag>
                            )}
                          </td>
                          <td>
                            {item.verificationType === 'DOCUMENT' ? (
                              <span>
                                Số hiệu: <span className="font-mono">{item.document?.documentNumber}</span>
                              </span>
                            ) : (
                              <span>
                                Biển số:{' '}
                                <span className="font-mono">
                                  {item.vehicle?.licensePlate}
                                </span>{' '}
                                ({item.vehicle?.brand} {item.vehicle?.model})
                              </span>
                            )}
                          </td>
                          <td>
                            <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                              {new Date(item.createdAt).toLocaleString('vi-VN')}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<Eye size={13} />}
                              onClick={() => onSelectVerif(item)}
                            >
                              Soi giấy tờ & Thẩm định
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                <span>
                  Hiển thị <strong>1</strong> - <strong>{verifications.length}</strong> trong{' '}
                  <strong>{verifications.length}</strong> hồ sơ
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};
