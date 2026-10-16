import React, { useState, useEffect } from 'react';
import { api, fetchSecureImageBlob } from './api';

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

interface DriverAccount {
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

export default function App() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem('smartride_admin_token'),
  );
  const [activeTab, setActiveTab] = useState<'verifications' | 'drivers' | 'users'>(
    'verifications',
  );

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Data states
  const [verifications, setVerifications] = useState<VerificationItem[]>([]);
  const [drivers, setDrivers] = useState<DriverAccount[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Modal inspection state
  const [selectedVerif, setSelectedVerif] = useState<VerificationItem | null>(null);
  const [frontBlobUrl, setFrontBlobUrl] = useState<string>('');
  const [backBlobUrl, setBackBlobUrl] = useState<string>('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [activationAlert, setActivationAlert] = useState<string | null>(null);

  // Modal transfer demo state (Nạp tiền ví tài xế phục vụ Demo)
  const [selectedDriverForTransfer, setSelectedDriverForTransfer] = useState<DriverAccount | null>(null);
  const [transferAmount, setTransferAmount] = useState<number>(500000);
  const [transferNote, setTransferNote] = useState<string>('[Demo] Admin nạp tiền vào ví đối tác');
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [transferAlert, setTransferAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Check login & Load data
  useEffect(() => {
    if (token) {
      loadPendingVerifications();
      loadDrivers();
    }
  }, [token]);

  // Load image blobs when modal opens
  useEffect(() => {
    if (selectedVerif) {
      setFrontBlobUrl('');
      setBackBlobUrl('');
      setRejectionReason('');
      setIsRejecting(false);

      const loadImages = async () => {
        if (selectedVerif.document) {
          const front = await fetchSecureImageBlob(selectedVerif.document.imageFrontUrl);
          const back = await fetchSecureImageBlob(selectedVerif.document.imageBackUrl);
          setFrontBlobUrl(front);
          setBackBlobUrl(back);
        } else if (selectedVerif.vehicle) {
          if (selectedVerif.vehicle.registrationPaperUrl) {
            const front = await fetchSecureImageBlob(selectedVerif.vehicle.registrationPaperUrl);
            setFrontBlobUrl(front);
          }
          if (selectedVerif.vehicle.insurancePaperUrl) {
            const back = await fetchSecureImageBlob(selectedVerif.vehicle.insurancePaperUrl);
            setBackBlobUrl(back);
          }
        }
      };

      loadImages();
    }
  }, [selectedVerif]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const response = await api.post('/auth/login', {
        identifier: loginEmail,
        password: loginPassword,
      });

      if (response.data.user.role !== 'ADMIN') {
        setLoginError('Tài khoản này không có quyền Quản trị viên (ADMIN).');
        return;
      }

      const receivedToken = response.data.accessToken;
      localStorage.setItem('smartride_admin_token', receivedToken);
      setToken(receivedToken);
    } catch (err: any) {
      setLoginError(err.response?.data?.message || 'Đăng nhập không thành công.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('smartride_admin_token');
    setToken(null);
  };

  const loadPendingVerifications = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/admin/verifications/pending');
      setVerifications(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadDrivers = async () => {
    try {
      const res = await api.get('/admin/drivers?page=1&limit=20');
      setDrivers(res.data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/admin/users?page=1&limit=20');
      setUsers(res.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // Thao tác duyệt giấy tờ
  const handleApprove = async () => {
    if (!selectedVerif) return;
    try {
      const res = await api.patch(`/admin/verifications/${selectedVerif.id}`, {
        status: 'APPROVED',
      });

      if (res.data.accountActivated) {
        setActivationAlert(
          `Tài xế đã hoàn tất toàn bộ giấy tờ và được TỰ ĐỘNG KÍCH HOẠT!\nMật khẩu khởi tạo đã cấp: ${res.data.generatedPassword}`,
        );
      } else {
        alert('Đã duyệt giấy tờ thành công.');
      }

      setSelectedVerif(null);
      loadPendingVerifications();
      loadDrivers();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi duyệt');
    }
  };

  // Thao tác từ chối
  const handleReject = async () => {
    if (!selectedVerif || !rejectionReason.trim()) {
      alert('Vui lòng nhập lý do từ chối hồ sơ');
      return;
    }

    try {
      await api.patch(`/admin/verifications/${selectedVerif.id}`, {
        status: 'REJECTED',
        rejectionReason,
      });

      alert('Đã từ chối giấy tờ và lưu lý do.');
      setSelectedVerif(null);
      loadPendingVerifications();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi từ chối');
    }
  };

  // Đổi trạng thái tài xế (Khóa/Mở khóa)
  const toggleDriverStatus = async (userId: number, currentStatus: string) => {
    const newStatus = currentStatus === 'BANNED' ? 'ACTIVE' : 'BANNED';
    const confirmMsg =
      newStatus === 'BANNED'
        ? 'Bạn có chắc chắn muốn KHÓA tài khoản tài xế này?'
        : 'Bạn có chắc chắn muốn MỞ KHÓA tài khoản tài xế này?';

    if (!window.confirm(confirmMsg)) return;

    try {
      await api.patch(`/admin/drivers/${userId}/status`, { status: newStatus });
      loadDrivers();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Thao tác thất bại');
    }
  };

  // Thao tác nạp tiền demo cho tài xế
  const handleTransferMoney = async () => {
    if (!selectedDriverForTransfer) return;
    if (!transferAmount || transferAmount <= 0) {
      alert('Vui lòng nhập số tiền nạp hợp lệ lớn hơn 0');
      return;
    }

    setIsTransferring(true);
    setTransferAlert(null);

    try {
      const res = await api.post(
        `/admin/drivers/${selectedDriverForTransfer.userId}/wallet/transfer`,
        {
          amount: Number(transferAmount),
          note: transferNote || '[Demo] Admin nạp tiền vào ví đối tác',
        },
      );

      const updatedBalance = res.data?.newBalance;

      setTransferAlert({
        type: 'success',
        message:
          res.data?.message ||
          `Đã chuyển ${Number(transferAmount).toLocaleString('vi-VN')} đ vào ví tài xế thành công!`,
      });

      // Cập nhật ngay số dư trong state drivers
      setDrivers((prev) =>
        prev.map((d) => {
          if (d.userId === selectedDriverForTransfer.userId) {
            return {
              ...d,
              driver: {
                ...d.driver,
                id: d.driver?.id ?? 0,
                wallet: {
                  id: d.driver?.wallet?.id ?? 0,
                  balance: updatedBalance ?? (Number(d.driver?.wallet?.balance || 0) + Number(transferAmount)),
                },
              },
            };
          }
          return d;
        }),
      );

      // Tự động đóng modal sau 1.5 giây
      setTimeout(() => {
        setSelectedDriverForTransfer(null);
        setTransferAlert(null);
      }, 1500);
    } catch (err: any) {
      setTransferAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi chuyển tiền.',
      });
    } finally {
      setIsTransferring(false);
    }
  };

  // Màn hình Đăng nhập Admin
  if (!token) {
    return (
      <div className="login-wrap">
        <div className="login-box">
          <h2>SmartRide Admin Portal</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
            Hệ thống Quản trị & Thẩm định hồ sơ Đối tác Tài xế
          </p>

          {loginError && <div className="alert-box alert-danger">{loginError}</div>}

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Email / SĐT Quản trị</label>
              <input
                className="form-control"
                type="text"
                placeholder="admin@smartride.vn"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Mật khẩu</label>
              <input
                className="form-control"
                type="password"
                placeholder="••••••••"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ fontSize: '12px', padding: '6px 12px', borderColor: '#10b981', color: '#10b981' }}
                onClick={() => {
                  setLoginEmail('admin@smartride.vn');
                  setLoginPassword('Password123!');
                  setLoginError('');
                }}
              >
                ⚡ Điền nhanh tài khoản Admin mẫu
              </button>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '12px', marginTop: '10px' }}
              disabled={isLoggingIn}
            >
              {isLoggingIn ? 'Đang xác thực...' : 'Đăng nhập Quản trị'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="logo-area">
          <div className="logo-badge">SR</div>
          <div className="logo-text">
            <h2>SmartRide</h2>
            <span>Admin Center</span>
          </div>
        </div>

        <ul className="nav-menu">
          <li
            className={`nav-item ${activeTab === 'verifications' ? 'active' : ''}`}
            onClick={() => setActiveTab('verifications')}
          >
            📋 Duyệt Giấy tờ
            {verifications.length > 0 && (
              <span className="nav-badge">{verifications.length}</span>
            )}
          </li>
          <li
            className={`nav-item ${activeTab === 'drivers' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('drivers');
              loadDrivers();
            }}
          >
            🚗 Đối tác Tài xế
          </li>
          <li
            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('users');
              loadUsers();
            }}
          >
            👥 Người dùng
          </li>
        </ul>

        <div className="sidebar-footer">
          <div className="user-info">
            <div className="avatar-placeholder">AD</div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600 }}>Quản trị viên</div>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>Super Admin</div>
            </div>
          </div>
          <button className="btn-logout" onClick={handleLogout} title="Đăng xuất">
            ⎋
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-wrapper">
        <header className="top-bar">
          <h1>
            {activeTab === 'verifications' && 'Thẩm định Giấy tờ Tài xế'}
            {activeTab === 'drivers' && 'Quản lý Đối tác Tài xế'}
            {activeTab === 'users' && 'Danh sách Người dùng Hệ thống'}
          </h1>
          <button
            className="btn btn-outline"
            onClick={() => {
              loadPendingVerifications();
              loadDrivers();
            }}
          >
            ↻ Làm mới
          </button>
        </header>

        <main className="content-body">
          {/* Thông báo kích hoạt tài khoản */}
          {activationAlert && (
            <div
              className="alert-box alert-success"
              style={{ whiteSpace: 'pre-line', marginBottom: '24px' }}
            >
              <strong>THÔNG BÁO TỰ ĐỘNG KÍCH HOẠT:</strong>
              <br />
              {activationAlert}
              <button
                className="btn btn-outline"
                style={{ marginLeft: '16px', padding: '4px 10px', fontSize: '12px' }}
                onClick={() => setActivationAlert(null)}
              >
                Đã ghi nhận
              </button>
            </div>
          )}

          {/* TAB 1: DUYỆT GIẤY TỜ */}
          {activeTab === 'verifications' && (
            <>
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-title">Hồ sơ đang chờ duyệt</div>
                  <div className="stat-value">{verifications.length}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-title">Tài xế đang hoạt động</div>
                  <div className="stat-value">
                    {drivers.filter((d) => d.status === 'ACTIVE').length}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">Danh sách hồ sơ chờ thẩm định (PENDING)</div>
                </div>

                {isLoading && (
                  <div style={{ padding: '20px', textAlign: 'center', color: '#64748b' }}>
                    Đang tải danh sách hồ sơ...
                  </div>
                )}


                {verifications.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                    ✅ Hiện không có hồ sơ nào chờ duyệt!
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Tài xế</th>
                        <th>Số điện thoại</th>
                        <th>Loại thẩm định</th>
                        <th>Chi tiết</th>
                        <th>Thời gian gửi</th>
                        <th>Hành động</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verifications.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <strong>
                              {item.document?.driver.user.fullname ||
                                item.vehicle?.driver.user.fullname}
                            </strong>
                          </td>
                          <td>
                            {item.document?.driver.user.account?.phone ||
                              item.vehicle?.driver.user.account?.phone}
                          </td>
                          <td>
                            <span className="badge badge-pending">
                              {item.verificationType === 'DOCUMENT'
                                ? `GIẤY TỜ: ${item.document?.documentType}`
                                : 'PHƯƠNG TIỆN'}
                            </span>
                          </td>
                          <td>
                            {item.verificationType === 'DOCUMENT'
                              ? `Số: ${item.document?.documentNumber}`
                              : `Biển số: ${item.vehicle?.licensePlate} (${item.vehicle?.brand} ${item.vehicle?.model})`}
                          </td>
                          <td>{new Date(item.createdAt).toLocaleString('vi-VN')}</td>
                          <td>
                            <button
                              className="btn btn-primary"
                              onClick={() => setSelectedVerif(item)}
                            >
                              🔍 Soi giấy tờ & Thẩm định
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {/* TAB 2: ĐỐI TÁC TÀI XẾ */}
          {activeTab === 'drivers' && (
            <div className="card">
              <div className="card-header">
                <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  Danh sách Đối tác Tài xế
                  <span className="badge-demo">
                    ⚡ Phục vụ Demo nhanh: Chuyển tiền vào ví
                  </span>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Họ và tên</th>
                    <th>Số điện thoại</th>
                    <th>Email</th>
                    <th>Số dư ví</th>
                    <th>Trạng thái tài khoản</th>
                    <th>Đăng nhập cuối</th>
                    <th>Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.userId}>
                      <td>
                        <strong>{d.fullname}</strong>
                      </td>
                      <td>{d.phone}</td>
                      <td>{d.email}</td>
                      <td>
                        <strong style={{ color: '#059669', fontSize: '14px' }}>
                          {Number(d.driver?.wallet?.balance || 0).toLocaleString('vi-VN')} đ
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            d.status === 'ACTIVE'
                              ? 'badge-active'
                              : d.status === 'BANNED'
                                ? 'badge-banned'
                                : 'badge-pending'
                          }`}
                        >
                          {d.status === 'ACTIVE'
                            ? 'Đang hoạt động'
                            : d.status === 'BANNED'
                              ? 'Đã bị khóa'
                              : 'Chờ duyệt'}
                        </span>
                      </td>
                      <td>
                        {d.lastLoginAt
                          ? new Date(d.lastLoginAt).toLocaleString('vi-VN')
                          : 'Chưa đăng nhập'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            className="btn-demo"
                            onClick={() => {
                              setSelectedDriverForTransfer(d);
                              setTransferAmount(500000);
                              setTransferNote('[Demo] Admin nạp tiền vào ví đối tác');
                              setTransferAlert(null);
                            }}
                            title="Nạp tiền vào ví tài xế để phục vụ demo nhanh"
                          >
                            💸 Nạp tiền ví
                          </button>

                          {d.status === 'BANNED' ? (
                            <button
                              className="btn btn-primary"
                              style={{ padding: '6px 12px', fontSize: '12px' }}
                              onClick={() => toggleDriverStatus(d.userId, d.status)}
                            >
                              Mở khóa
                            </button>
                          ) : (
                            <button
                              className="btn btn-danger"
                              style={{ padding: '6px 12px', fontSize: '12px' }}
                              onClick={() => toggleDriverStatus(d.userId, d.status)}
                            >
                              Khóa
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: NGƯỜI DÙNG */}
          {activeTab === 'users' && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Tất cả Người dùng Hệ thống</div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Họ và tên</th>
                    <th>Số điện thoại</th>
                    <th>Email</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.fullname}</strong>
                      </td>
                      <td>{u.account?.phone}</td>
                      <td>{u.account?.email}</td>
                      <td>
                        <span className="badge badge-approved">{u.account?.role}</span>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            u.account?.status === 'ACTIVE'
                              ? 'badge-active'
                              : 'badge-banned'
                          }`}
                        >
                          {u.account?.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>

      {/* MODAL THẨM ĐỊNH GIẤY TỜ */}
      {selectedVerif && (
        <div className="modal-overlay" onClick={() => setSelectedVerif(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                🔍 Thẩm định Hồ sơ: {selectedVerif.document?.driver.user.fullname}
              </h3>
              <button
                className="btn btn-outline"
                style={{ padding: '4px 8px' }}
                onClick={() => setSelectedVerif(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ marginBottom: '16px', fontSize: '14px', lineHeight: '1.8' }}>
              <div>
                <strong>Loại giấy tờ:</strong>{' '}
                {selectedVerif.document?.documentType || 'Phương tiện'}
              </div>
              <div>
                <strong>Số hiệu:</strong>{' '}
                {selectedVerif.document?.documentNumber ||
                  selectedVerif.vehicle?.licensePlate}
              </div>
              {selectedVerif.document?.expiryDate && (
                <div>
                  <strong>Ngày hết hạn:</strong>{' '}
                  {new Date(selectedVerif.document.expiryDate).toLocaleDateString(
                    'vi-VN',
                  )}
                </div>
              )}
            </div>

            {/* Ảnh bảo mật trước & sau */}
            <div className="doc-images-grid">
              <div className="doc-img-box">
                {frontBlobUrl ? (
                  <img src={frontBlobUrl} alt="Mặt trước" />
                ) : (
                  <div style={{ padding: '80px 20px', color: '#94a3b8' }}>
                    Đang tải ảnh bảo mật...
                  </div>
                )}
                <div className="doc-img-label">Ảnh Mặt Trước (Bảo Mật)</div>
              </div>

              <div className="doc-img-box">
                {backBlobUrl ? (
                  <img src={backBlobUrl} alt="Mặt sau" />
                ) : (
                  <div style={{ padding: '80px 20px', color: '#94a3b8' }}>
                    Đang tải ảnh bảo mật...
                  </div>
                )}
                <div className="doc-img-label">Ảnh Mặt Sau (Bảo Mật)</div>
              </div>
            </div>

            {/* Ô nhập lý do từ chối nếu bấm từ chối */}
            {isRejecting && (
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Lý do từ chối hồ sơ:
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder="Ví dụ: Ảnh giấy tờ bị mờ, góc chụp bị che khuất, số hiệu không khớp..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </div>
            )}

            {/* Nút hành động */}
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              {!isRejecting ? (
                <>
                  <button
                    className="btn btn-danger"
                    onClick={() => setIsRejecting(true)}
                  >
                    ✕ Từ chối giấy tờ
                  </button>
                  <button className="btn btn-primary" onClick={handleApprove}>
                    ✓ Duyệt giấy tờ này
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="btn btn-outline"
                    onClick={() => setIsRejecting(false)}
                  >
                    Hủy bỏ
                  </button>
                  <button className="btn btn-danger" onClick={handleReject}>
                    Xác nhận Từ chối
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CHUYỂN TIỀN VÀO VÍ TÀI XẾ (DEMO) */}
      {selectedDriverForTransfer && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!isTransferring) {
              setSelectedDriverForTransfer(null);
              setTransferAlert(null);
            }
          }}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '520px', padding: '28px' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: '20px',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: '16px',
              }}
            >
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  💸 Nạp tiền & Thưởng Doanh thu Đối tác
                </h3>
                <div style={{ marginTop: '6px' }}>
                  <span className="badge-demo">
                    ⚠️ TÍNH NĂNG PHỤC VỤ DEMO NHANH
                  </span>
                </div>
              </div>
              <button
                className="btn-close"
                style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#64748b' }}
                onClick={() => {
                  setSelectedDriverForTransfer(null);
                  setTransferAlert(null);
                }}
                disabled={isTransferring}
              >
                ✕
              </button>
            </div>

            {/* Thông báo kết quả nạp */}
            {transferAlert && (
              <div
                className={`alert-box ${transferAlert.type === 'success' ? 'alert-success' : 'alert-danger'}`}
                style={{ marginBottom: '16px' }}
              >
                {transferAlert.message}
              </div>
            )}

            {/* Chú thích hạch toán doanh thu */}
            <div
              style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '8px',
                padding: '10px 14px',
                marginBottom: '16px',
                fontSize: '12px',
                color: '#065f46',
                lineHeight: 1.5,
              }}
            >
              📊 <strong>Tự động hạch toán Doanh thu:</strong> Số tiền này sẽ cộng thẳng vào ví, tính ngay vào <strong>Doanh thu hôm nay/tuần/tháng</strong> của tài xế và hiển thị minh bạch trong <strong>Lịch sử biến động số dư</strong>.
            </div>

            {/* Thông tin tài xế nhận tiền */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-color)',
                borderRadius: '10px',
                padding: '14px 16px',
                marginBottom: '20px',
                fontSize: '13px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Tài xế nhận:</span>
                <strong>{selectedDriverForTransfer.fullname}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Số điện thoại:</span>
                <span>{selectedDriverForTransfer.phone}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #cbd5e1', paddingTop: '6px', marginTop: '6px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Số dư hiện tại:</span>
                <strong style={{ color: '#059669', fontSize: '15px' }}>
                  {Number(selectedDriverForTransfer.driver?.wallet?.balance || 0).toLocaleString('vi-VN')} đ
                </strong>
              </div>
            </div>

            {/* Chọn nhanh số tiền */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>
                Chọn nhanh mức tiền (Demo):
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {[100000, 200000, 500000, 1000000, 2000000, 5000000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={`quick-amount-pill ${transferAmount === amt ? 'active' : ''}`}
                    onClick={() => setTransferAmount(amt)}
                  >
                    +{amt.toLocaleString('vi-VN')} đ
                  </button>
                ))}
              </div>
            </div>

            {/* Nhập số tiền tùy ý */}
            <div className="form-group">
              <label>Số tiền nạp (VNĐ)</label>
              <input
                className="form-control"
                type="number"
                min={10000}
                step={10000}
                value={transferAmount}
                onChange={(e) => setTransferAmount(Number(e.target.value))}
                placeholder="Nhập số tiền..."
                required
              />
            </div>

            {/* Ghi chú */}
            <div className="form-group" style={{ marginBottom: '24px' }}>
              <label>Ghi chú giao dịch</label>
              <input
                className="form-control"
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="Ví dụ: Nạp tiền thưởng sự kiện, hỗ trợ demo..."
              />
            </div>

            {/* Nút hành động */}
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setSelectedDriverForTransfer(null);
                  setTransferAlert(null);
                }}
                disabled={isTransferring}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                className="btn-demo"
                style={{ padding: '10px 18px', fontSize: '14px' }}
                onClick={handleTransferMoney}
                disabled={isTransferring}
              >
                {isTransferring ? '⏳ Đang chuyển tiền...' : '⚡ Xác nhận Nạp tiền ngay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
