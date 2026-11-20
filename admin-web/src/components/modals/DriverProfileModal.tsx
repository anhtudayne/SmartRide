import React from 'react';
import { Phone, Mail, Wallet, Car, FileText, CheckCircle2, ArrowRight, CreditCard, ShieldCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { RoleTag, StatusTag } from '../ui/Tag';

interface DriverProfileModalProps {
  driver: any;
  onClose: () => void;
  onOpenTransfer?: (driver: any) => void;
  onNavigateToDrivers?: () => void;
}

export const DriverProfileModal: React.FC<DriverProfileModalProps> = ({
  driver,
  onClose,
  onOpenTransfer,
  onNavigateToDrivers,
}) => {
  if (!driver) return null;

  const userAccount = driver.account || {};
  const driverData = driver.driver || {};
  const wallet = driverData.wallet || null;
  const balance = Number(wallet?.balance || 0);
  const vehicles = driverData.vehicles || [];
  const documents = driverData.documents || [];

  const formatVND = (amount: number) => {
    return (amount || 0).toLocaleString('vi-VN') + ' ₫';
  };

  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return 'Chưa ghi nhận';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <Modal
      isOpen={Boolean(driver)}
      onClose={onClose}
      title="Hồ sơ & Ví Đối tác Tài xế"
      description="Xem chi tiết tài khoản, số dư ví khả dụng, phương tiện hoạt động và giấy tờ đối tác."
      maxWidth="620px"
      footer={
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {onNavigateToDrivers && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<ArrowRight size={13} />}
                onClick={() => {
                  onClose();
                  onNavigateToDrivers();
                }}
              >
                Xem ở tab Đối tác Tài xế
              </Button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              Đóng
            </Button>
            {onOpenTransfer && (
              <Button
                type="button"
                variant="primary"
                size="md"
                icon={<CreditCard size={14} />}
                onClick={() => {
                  onClose();
                  onOpenTransfer({
                    ...driver,
                    userId: driver.id || driver.userId,
                    phone: userAccount.phone,
                    email: userAccount.email,
                    fullname: driver.fullname,
                    status: userAccount.status,
                    driver: {
                      id: driverData.id,
                      wallet: wallet ? { id: wallet.id, balance: wallet.balance } : undefined,
                    },
                  });
                }}
              >
                Nạp tiền vào ví
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* ── Driver Header Profile Card ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            padding: '16px',
            backgroundColor: '#F8FAF9',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-accent-light)',
              color: 'var(--color-accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '20px',
              border: '1px solid var(--color-accent-border)',
              flexShrink: 0,
            }}
          >
            {driver.fullname ? driver.fullname.charAt(0).toUpperCase() : 'D'}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
                {driver.fullname}
              </h3>
              <RoleTag role={userAccount.role || 'DRIVER'} />
              <StatusTag status={userAccount.status || 'ACTIVE'} />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '6px', fontSize: '12.5px', color: 'var(--color-text-muted)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Phone size={13} color="var(--color-accent)" /> {userAccount.phone || 'Chưa có SĐT'}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Mail size={13} color="var(--color-text-subtle)" /> {userAccount.email || 'Chưa có Email'}
              </span>
              <span style={{ color: 'var(--color-text-subtle)' }}>
                User ID: #{driver.id} {driverData.id ? `· Driver ID: #${driverData.id}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* ── Driver Wallet Card (Thẻ Số dư Ví) ── */}
        <div
          style={{
            background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
            borderRadius: 'var(--radius-sm)',
            padding: '18px 20px',
            color: '#FFFFFF',
            boxShadow: '0 4px 14px rgba(4, 120, 87, 0.2)',
            border: '1px solid #059669',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Wallet size={16} color="#A7F3D0" />
              <span style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, opacity: 0.9 }}>
                Số Dư Ví Đối Tác Khả Dụng
              </span>
            </div>
            {wallet?.id && (
              <span style={{ fontSize: '11px', opacity: 0.8, backgroundColor: 'rgba(255, 255, 255, 0.15)', padding: '2px 8px', borderRadius: '4px' }}>
                Mã ví: #{wallet.id}
              </span>
            )}
          </div>

          <div style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.5px', fontFamily: 'var(--font-mono)' }}>
            {formatVND(balance)}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid rgba(255, 255, 255, 0.15)', fontSize: '12px', opacity: 0.9 }}>
            <span>Hạn mức duy trì nhận chuyến: <strong>100.000 ₫</strong></span>
            <span style={{ color: balance >= 100000 ? '#A7F3D0' : '#FECACA', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <CheckCircle2 size={13} /> {balance >= 100000 ? 'Đủ điều kiện nhận khách' : 'Dưới hạn mức tối thiểu'}
            </span>
          </div>
        </div>

        {/* ── Vehicle & Documents Info Grid ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          {/* Vehicle Information */}
          <div
            style={{
              padding: '14px',
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', color: 'var(--color-text)', fontWeight: 600, fontSize: '13px' }}>
              <Car size={16} color="var(--color-accent)" />
              <span>Phương tiện hoạt động</span>
            </div>

            {vehicles.length > 0 ? (
              vehicles.map((v: any, idx: number) => (
                <div key={v.id || idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--color-text)' }}>
                    {v.brand} {v.model}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--color-accent)', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    Biển số: {v.licensePlate}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--color-text-muted)' }}>
                    {v.seatCapacity || 4} chỗ {v.color ? `· Màu ${v.color}` : ''}
                  </div>
                </div>
              ))
            ) : (
              <span style={{ fontSize: '12.5px', color: 'var(--color-text-subtle)' }}>
                Chưa đăng ký phương tiện
              </span>
            )}
          </div>

          {/* Documents / Verification Status */}
          <div
            style={{
              padding: '14px',
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', color: 'var(--color-text)', fontWeight: 600, fontSize: '13px' }}>
              <FileText size={16} color="#3B82F6" />
              <span>Hồ sơ & Giấy tờ ({documents.length})</span>
            </div>

            {documents.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {documents.slice(0, 3).map((doc: any, idx: number) => (
                  <div key={doc.id || idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ color: 'var(--color-text)', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {doc.type === 'DRIVER_LICENSE' ? 'Giấy phép lái xe' : doc.type === 'VEHICLE_REGISTRATION' ? 'Đăng ký xe' : doc.type || 'Giấy tờ'}
                    </span>
                    <span style={{ color: '#10B981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '2px', fontSize: '11px' }}>
                      <CheckCircle2 size={11} /> Đã duyệt
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: '#10B981' }}>
                <ShieldCheck size={15} /> Đã xác thực tài xế
              </div>
            )}
          </div>
        </div>

        {/* ── System Status & Login ── */}
        <div style={{ fontSize: '12px', color: 'var(--color-text-subtle)', display: 'flex', justifyContent: 'space-between', padding: '0 4px' }}>
          <span>Đăng nhập lần cuối: {formatDateTime(userAccount.lastLoginAt)}</span>
          <span>Ngày tạo tài khoản: {formatDateTime(driver.createdAt)}</span>
        </div>
      </div>
    </Modal>
  );
};