import React, { useState } from 'react';
import { Check, X, AlertTriangle, Loader2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { api } from '../../api';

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

interface InspectionModalProps {
  item: VerificationItem | null;
  frontBlobUrl: string;
  backBlobUrl: string;
  onClose: () => void;
  onApproved: (activationAlert?: string) => void;
  onRejected: () => void;
}

export const InspectionModal: React.FC<InspectionModalProps> = ({
  item,
  frontBlobUrl,
  backBlobUrl,
  onClose,
  onApproved,
  onRejected,
}) => {
  const [rejectionReason, setRejectionReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!item) return null;

  const driverName =
    item.document?.driver?.user?.fullname ||
    item.vehicle?.driver?.user?.fullname ||
    'Đối tác';

  const driverPhone =
    item.document?.driver?.user?.account?.phone ||
    item.vehicle?.driver?.user?.account?.phone ||
    '---';

  const handleApprove = async () => {
    setIsSubmitting(true);
    try {
      const res = await api.patch(`/admin/verifications/${item.id}`, {
        status: 'APPROVED',
      });

      let alertMsg: string | undefined;
      if (res.data.accountActivated) {
        alertMsg = `Tài xế đã hoàn tất toàn bộ giấy tờ và được TỰ ĐỘNG KÍCH HOẠT!\nMật khẩu khởi tạo đã cấp: ${res.data.generatedPassword}`;
      }

      onApproved(alertMsg);
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi phê duyệt hồ sơ');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      alert('Vui lòng nhập lý do từ chối hồ sơ');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.patch(`/admin/verifications/${item.id}`, {
        status: 'REJECTED',
        rejectionReason: rejectionReason.trim(),
      });

      onRejected();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi từ chối hồ sơ');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      title={`Thẩm định Hồ sơ: ${driverName}`}
      description={`Số điện thoại đối tác: ${driverPhone} • Loại thẩm định: ${item.verificationType === 'DOCUMENT' ? 'Giấy tờ' : 'Phương tiện'}`}
      maxWidth="780px"
      footer={
        !isRejecting ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="danger-outline"
              size="md"
              icon={<X size={15} />}
              onClick={() => setIsRejecting(true)}
              disabled={isSubmitting}
            >
              Từ chối hồ sơ
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              icon={<Check size={15} />}
              loading={isSubmitting}
              onClick={handleApprove}
            >
              Phê duyệt hồ sơ này
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setIsRejecting(false)}
              disabled={isSubmitting}
            >
              Quay lại
            </Button>
            <Button
              type="button"
              variant="danger"
              size="md"
              icon={<AlertTriangle size={15} />}
              loading={isSubmitting}
              onClick={handleReject}
            >
              Xác nhận Từ chối
            </Button>
          </>
        )
      }
    >
      {/* Information Summary */}
      <div
        style={{
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-sm)',
          padding: '14px 16px',
          backgroundColor: 'var(--color-surface-subtle)',
          marginBottom: '16px',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '12px',
        }}
      >
        <div>
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', display: 'block' }}>
            Hồ sơ thẩm định
          </span>
          <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--color-text)' }}>
            {item.verificationType === 'DOCUMENT'
              ? item.document?.documentType
              : 'Phương tiện vận chuyển'}
          </span>
        </div>

        <div>
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', display: 'block' }}>
            Số hiệu / Biển số
          </span>
          <span className="font-mono" style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--color-text)' }}>
            {item.document?.documentNumber || item.vehicle?.licensePlate || '---'}
          </span>
        </div>

        <div>
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', display: 'block' }}>
            Thời hạn / Hiệu lực
          </span>
          <span style={{ fontSize: '13.5px', color: 'var(--color-text)' }}>
            {item.document?.expiryDate
              ? new Date(item.document.expiryDate).toLocaleDateString('vi-VN')
              : 'Không thời hạn'}
          </span>
        </div>
      </div>

      {/* Image inspection view */}
      <div className="doc-images-grid">
        <div className="doc-img-box">
          {frontBlobUrl ? (
            <img src={frontBlobUrl} alt="Ảnh mặt trước" />
          ) : (
            <div
              style={{
                height: '220px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94A3B8',
                gap: '8px',
              }}
            >
              <Loader2 size={24} className="spin-animate" />
              <span style={{ fontSize: '13px' }}>Đang tải ảnh bảo mật mặt trước...</span>
            </div>
          )}
          <div className="doc-img-label">Ảnh Mặt Trước (Bảo Mật)</div>
        </div>

        <div className="doc-img-box">
          {backBlobUrl ? (
            <img src={backBlobUrl} alt="Ảnh mặt sau" />
          ) : (
            <div
              style={{
                height: '220px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94A3B8',
                gap: '8px',
              }}
            >
              <Loader2 size={24} className="spin-animate" />
              <span style={{ fontSize: '13px' }}>Đang tải ảnh bảo mật mặt sau...</span>
            </div>
          )}
          <div className="doc-img-label">Ảnh Mặt Sau (Bảo Mật)</div>
        </div>
      </div>

      {/* Reason for rejection */}
      {isRejecting && (
        <div
          style={{
            marginTop: '16px',
            border: '1px solid var(--color-error-border)',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--color-error-light)',
            padding: '14px',
          }}
        >
          <label
            style={{
              display: 'block',
              fontSize: '13px',
              fontWeight: 600,
              color: 'var(--color-error)',
              marginBottom: '6px',
            }}
          >
            Lý do từ chối hồ sơ *
          </label>
          <textarea
            rows={3}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="Ví dụ: Ảnh giấy tờ bị mờ, mép thẻ bị cắt xén, thông tin trên ảnh không khớp với số hiệu đã nhập..."
            style={{
              width: '100%',
              padding: '8px 10px',
              fontSize: '13.5px',
              fontFamily: 'var(--font-sans)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-border)',
              backgroundColor: '#FFFFFF',
              outline: 'none',
              resize: 'vertical',
            }}
            autoFocus
          />
        </div>
      )}
    </Modal>
  );
};
