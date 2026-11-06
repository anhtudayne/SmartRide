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
  const [driverSearch, setDriverSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeActionMenuId, setActiveActionMenuId] = useState<number | null>(null);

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

  // Modal driver documents management state (Tiếp nhận giấy tờ tại trung tâm)
  const [selectedDriverForDocs, setSelectedDriverForDocs] = useState<DriverAccount | null>(null);
  const [driverDocsList, setDriverDocsList] = useState<any[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [newDocType, setNewDocType] = useState('DRIVER_LICENSE');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newDocExpiry, setNewDocExpiry] = useState('');
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [isSavingDoc, setIsSavingDoc] = useState(false);
  const [docAlert, setDocAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modal Tiếp nhận hồ sơ trực tiếp & Onboard tài xế
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [onboardMode, setOnboardMode] = useState<'select_user' | 'new_user'>('select_user');
  const [selectedUserId, setSelectedUserId] = useState<number | ''>('');
  const [onboardUserSearch, setOnboardUserSearch] = useState('');
  const [onboardFullname, setOnboardFullname] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardEmail, setOnboardEmail] = useState('');
  // Phương tiện
  const [onboardBrand, setOnboardBrand] = useState('Toyota');
  const [onboardModel, setOnboardModel] = useState('Innova Cross');
  const [onboardLicensePlate, setOnboardLicensePlate] = useState('');
  const [onboardColor, setOnboardColor] = useState('Trắng');
  const [onboardSeatCapacity, setOnboardSeatCapacity] = useState<number>(7);
  const [onboardManufactureYear, setOnboardManufactureYear] = useState<number>(2024);
  // Giấy tờ
  const [onboardDocType, setOnboardDocType] = useState('DRIVER_LICENSE');
  const [onboardDocNumber, setOnboardDocNumber] = useState('');
  const [onboardDocExpiry, setOnboardDocExpiry] = useState('');
  const [onboardFrontFile, setOnboardFrontFile] = useState<File | null>(null);
  const [onboardFrontPreview, setOnboardFrontPreview] = useState<string>('');
  const [onboardBackFile, setOnboardBackFile] = useState<File | null>(null);
  const [onboardBackPreview, setOnboardBackPreview] = useState<string>('');
  const [isOnboarding, setIsOnboarding] = useState(false);
  const [onboardAlert, setOnboardAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Check login & Load data
  useEffect(() => {
    if (token) {
      loadPendingVerifications();
      loadDrivers();
    }
  }, [token]);

  // Đóng action dropdown menu khi click ra ngoài
  useEffect(() => {
    const handleCloseMenu = () => setActiveActionMenuId(null);
    window.addEventListener('click', handleCloseMenu);
    return () => window.removeEventListener('click', handleCloseMenu);
  }, []);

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
        phoneOrEmail: loginEmail.trim(),
        password: loginPassword,
      });

      const resData = response.data;
      const userRole = resData?.user?.account?.role || resData?.user?.role;

      if (userRole !== 'ADMIN') {
        setLoginError('Tài khoản này không có quyền Quản trị viên (ADMIN).');
        return;
      }

      const receivedToken = resData.accessToken;
      localStorage.setItem('smartride_admin_token', receivedToken);
      setToken(receivedToken);
    } catch (err: any) {
      const msg = err.response?.data?.message;
      if (Array.isArray(msg)) {
        setLoginError(msg.join(' • '));
      } else {
        setLoginError(msg || 'Đăng nhập không thành công.');
      }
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

  const loadDrivers = async (query?: string) => {
    try {
      const q = typeof query === 'string' ? query : driverSearch;
      const res = await api.get('/admin/drivers', {
        params: { page: 1, limit: 50, search: q ? q.trim() : undefined },
      });
      setDrivers(res.data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadUsers = async (query?: string) => {
    setIsLoading(true);
    try {
      const q = typeof query === 'string' ? query : userSearch;
      const res = await api.get('/admin/users', {
        params: { page: 1, limit: 50, search: q ? q.trim() : undefined },
      });
      setUsers(res.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // Thao tác Loại bỏ tư cách tài xế (chuyển về Hành khách thường)
  const handleRevokeDriver = async (d: DriverAccount) => {
    const confirmed = window.confirm(
      `XÁC NHẬN LOẠI BỎ TƯ CÁCH TÀI XẾ:\n\n` +
      `Bạn có chắc chắn muốn hủy tư cách tài xế của "${d.fullname}" (SĐT: ${d.phone})?\n\n` +
      `• Tài khoản sẽ chuyển về vai trò PASSENGER (Hành khách).\n` +
      `• Tất cả phương tiện của tài xế này sẽ bị vô hiệu hóa.\n` +
      `• Tài khoản không thể đăng nhập vào ứng dụng tài xế để nhận chuyến nữa.`
    );
    if (!confirmed) return;

    try {
      const res = await api.patch(`/admin/drivers/${d.userId}/revoke`);
      alert(res.data?.message || `Đã loại bỏ tư cách tài xế của ${d.fullname}`);
      loadDrivers();
      loadUsers();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi loại bỏ tư cách tài xế');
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

  // Mở modal Quản lý / Tiếp nhận giấy tờ của tài xế
  const handleOpenDriverDocsModal = async (driver: DriverAccount) => {
    setSelectedDriverForDocs(driver);
    setDocAlert(null);
    setNewDocType('DRIVER_LICENSE');
    setNewDocNumber('');
    setNewDocExpiry('');
    setFrontFile(null);
    setBackFile(null);
    if (driver.driver?.id) {
      loadDriverDocs(driver.driver.id);
    }
  };

  // Tải danh sách giấy tờ của tài xế
  const loadDriverDocs = async (driverId: number) => {
    setIsLoadingDocs(true);
    try {
      const res = await api.get(`/admin/drivers/${driverId}/documents`);
      setDriverDocsList(res.data);
    } catch (err) {
      console.error('Lỗi tải giấy tờ tài xế:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  // Nộp & Xác thực giấy tờ mới cho tài xế
  const handleSubmitDriverDoc = async () => {
    if (!selectedDriverForDocs?.driver?.id) {
      alert('Không tìm thấy ID đối tác tài xế');
      return;
    }
    if (!newDocNumber.trim()) {
      alert('Vui lòng nhập số hiệu giấy tờ (ví dụ: Số GPLX, Số CCCD...)');
      return;
    }
    if (!frontFile) {
      alert('Vui lòng chọn tệp ảnh chụp mặt trước giấy tờ');
      return;
    }

    setIsSavingDoc(true);
    setDocAlert(null);

    try {
      // 1. Upload ảnh mặt trước lên Cloudinary qua API backend
      const frontFormData = new FormData();
      frontFormData.append('file', frontFile);
      const frontRes = await api.post('/admin/upload', frontFormData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const imageFrontUrl = frontRes.data?.url || frontRes.data?.data?.url;

      // 2. Upload ảnh mặt sau nếu có (nếu không có thì dùng ảnh trước)
      let imageBackUrl = imageFrontUrl;
      if (backFile) {
        const backFormData = new FormData();
        backFormData.append('file', backFile);
        const backRes = await api.post('/admin/upload', backFormData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageBackUrl = backRes.data?.url || backRes.data?.data?.url;
      }

      // 3. Gửi thông tin giấy tờ lên backend
      await api.post(`/admin/drivers/${selectedDriverForDocs.driver.id}/documents`, {
        documentType: newDocType,
        documentNumber: newDocNumber.trim(),
        expiryDate: newDocExpiry || undefined,
        imageFrontUrl,
        imageBackUrl,
      });

      setDocAlert({
        type: 'success',
        message: 'Đã nộp & phê duyệt giấy tờ cho tài xế thành công!',
      });
      setNewDocNumber('');
      setNewDocExpiry('');
      setFrontFile(null);
      setBackFile(null);
      loadDriverDocs(selectedDriverForDocs.driver.id);
      loadDrivers();
    } catch (err: any) {
      console.error(err);
      setDocAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi nộp giấy tờ',
      });
    } finally {
      setIsSavingDoc(false);
    }
  };

  // Mở modal tiếp nhận & đăng ký tài xế mới
  const openOnboardModal = () => {
    loadUsers();
    setIsOnboardOpen(true);
    setOnboardMode('select_user');
    setSelectedUserId('');
    setOnboardUserSearch('');
    setOnboardFullname('');
    setOnboardPhone('');
    setOnboardEmail('');
    setOnboardBrand('Toyota');
    setOnboardModel('Innova Cross');
    setOnboardLicensePlate('');
    setOnboardColor('Trắng');
    setOnboardSeatCapacity(7);
    setOnboardManufactureYear(2024);
    setOnboardDocType('DRIVER_LICENSE');
    setOnboardDocNumber('');
    setOnboardDocExpiry('');
    setOnboardFrontFile(null);
    setOnboardFrontPreview('');
    setOnboardBackFile(null);
    setOnboardBackPreview('');
    setOnboardAlert(null);
  };

  // Mở modal nâng cấp trực tiếp từ danh sách User thường
  const openOnboardModalForUser = (user: any) => {
    loadUsers();
    setIsOnboardOpen(true);
    setOnboardMode('select_user');
    setSelectedUserId(user.id);
    setOnboardUserSearch('');
    setOnboardFullname(user.fullname || '');
    setOnboardPhone(user.account?.phone || '');
    setOnboardEmail(user.account?.email || '');
    setOnboardBrand('Toyota');
    setOnboardModel('Innova Cross');
    setOnboardLicensePlate('');
    setOnboardColor('Trắng');
    setOnboardSeatCapacity(7);
    setOnboardManufactureYear(2024);
    setOnboardDocType('DRIVER_LICENSE');
    setOnboardDocNumber('');
    setOnboardDocExpiry('');
    setOnboardFrontFile(null);
    setOnboardFrontPreview('');
    setOnboardBackFile(null);
    setOnboardBackPreview('');
    setOnboardAlert(null);
  };

  // Xử lý chọn ảnh mặt trước
  const handleFrontFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setOnboardFrontFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setOnboardFrontPreview(url);
    } else {
      setOnboardFrontPreview('');
    }
  };

  // Xử lý chọn ảnh mặt sau
  const handleBackFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setOnboardBackFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setOnboardBackPreview(url);
    } else {
      setOnboardBackPreview('');
    }
  };

  // Gửi tiếp nhận hồ sơ & onboard tài xế
  const handleOnboardSubmit = async () => {
    setOnboardAlert(null);

    if (onboardMode === 'select_user') {
      if (!selectedUserId) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng chọn người dùng từ danh sách' });
        return;
      }
    } else {
      if (!onboardPhone.trim()) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng nhập số điện thoại của tài xế' });
        return;
      }
      if (!onboardFullname.trim()) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng nhập họ và tên của tài xế' });
        return;
      }
    }

    if (!onboardBrand.trim() || !onboardModel.trim() || !onboardLicensePlate.trim()) {
      setOnboardAlert({
        type: 'error',
        message: 'Vui lòng nhập đầy đủ thông tin phương tiện (Hãng xe, Dòng xe, Biển số)',
      });
      return;
    }

    setIsOnboarding(true);

    try {
      let imageFrontUrl = '';
      let imageBackUrl = '';

      // 1. Tải ảnh mặt trước nếu có
      if (onboardFrontFile) {
        const frontFd = new FormData();
        frontFd.append('file', onboardFrontFile);
        const frontRes = await api.post('/admin/upload', frontFd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageFrontUrl = frontRes.data?.url || frontRes.data?.data?.url || '';
      }

      // 2. Tải ảnh mặt sau nếu có
      if (onboardBackFile) {
        const backFd = new FormData();
        backFd.append('file', onboardBackFile);
        const backRes = await api.post('/admin/upload', backFd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageBackUrl = backRes.data?.url || backRes.data?.data?.url || '';
      }

      // 3. Chuẩn bị payload
      const payload: any = {
        brand: onboardBrand.trim(),
        model: onboardModel.trim(),
        licensePlate: onboardLicensePlate.trim().toUpperCase(),
        color: onboardColor.trim() || 'Trắng',
        seatCapacity: Number(onboardSeatCapacity),
        manufactureYear: Number(onboardManufactureYear),
      };

      if (onboardMode === 'select_user') {
        payload.userId = Number(selectedUserId);
      } else {
        payload.fullname = onboardFullname.trim();
        payload.phone = onboardPhone.trim();
        if (onboardEmail.trim()) payload.email = onboardEmail.trim();
      }

      if (onboardDocType) {
        payload.documentType = onboardDocType;
        if (onboardDocNumber.trim()) payload.documentNumber = onboardDocNumber.trim();
        if (onboardDocExpiry) payload.expiryDate = onboardDocExpiry;
        if (imageFrontUrl) payload.imageFrontUrl = imageFrontUrl;
        if (imageBackUrl) payload.imageBackUrl = imageBackUrl;
      }

      const res = await api.post('/admin/drivers/onboard', payload);

      setOnboardAlert({
        type: 'success',
        message: res.data?.message || 'Tiếp nhận hồ sơ & phê duyệt tài xế thành công!',
      });

      // Tải lại danh sách
      loadDrivers();
      loadUsers();

      setTimeout(() => {
        setIsOnboardOpen(false);
      }, 1500);
    } catch (err: any) {
      console.error(err);
      setOnboardAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi hoàn tất tiếp nhận hồ sơ',
      });
    } finally {
      setIsOnboarding(false);
    }
  };

  // Danh sách tài xế lọc theo tìm kiếm
  const filteredDrivers = drivers.filter((d) => {
    if (!driverSearch.trim()) return true;
    const q = driverSearch.trim().toLowerCase();
    return (
      d.fullname?.toLowerCase().includes(q) ||
      d.phone?.toLowerCase().includes(q) ||
      d.email?.toLowerCase().includes(q) ||
      String(d.userId).includes(q)
    );
  });

  // Danh sách người dùng lọc theo tìm kiếm
  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      u.fullname?.toLowerCase().includes(q) ||
      u.account?.phone?.toLowerCase().includes(q) ||
      u.account?.email?.toLowerCase().includes(q) ||
      String(u.id).includes(q)
    );
  });

  // Danh sách hành khách (PASSENGER) phục vụ tìm kiếm trong modal Onboard
  const searchedPassengers = users
    .filter((u) => u.account?.role === 'PASSENGER')
    .filter((u) => {
      if (!onboardUserSearch.trim()) return true;
      const q = onboardUserSearch.trim().toLowerCase();
      return (
        u.fullname?.toLowerCase().includes(q) ||
        u.account?.phone?.toLowerCase().includes(q) ||
        u.account?.email?.toLowerCase().includes(q) ||
        String(u.id).includes(q)
      );
    });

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
                  setLoginPassword('password123');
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
                  <div className="table-responsive">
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
                                {item.document?.driver?.user?.fullname ||
                                  item.vehicle?.driver?.user?.fullname ||
                                  'Đối tác'}
                              </strong>
                            </td>
                            <td>
                              {item.document?.driver?.user?.account?.phone ||
                                item.vehicle?.driver?.user?.account?.phone ||
                                '---'}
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
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 2: ĐỐI TÁC TÀI XẾ */}
          {activeTab === 'drivers' && (
            <div className="card">
              <div className="card-header-clean">
                <div className="card-title-group">
                  <h3 className="card-title-text">Đối tác Tài xế</h3>
                  <span className="count-badge">{filteredDrivers.length} đối tác</span>
                  <span className="demo-tag">⚡ Demo Nạp ví</span>
                </div>

                <div className="card-toolbar">
                  {/* Ô TÌM KIẾM TÀI XẾ */}
                  <div className="search-input-wrapper">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>🔍</span>
                    <input
                      type="text"
                      className="search-input-field"
                      placeholder="Tìm tài xế theo Họ tên, SĐT, Email, ID..."
                      value={driverSearch}
                      onChange={(e) => setDriverSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadDrivers(driverSearch);
                      }}
                    />
                    {driverSearch && (
                      <button
                        className="search-clear-btn"
                        onClick={() => {
                          setDriverSearch('');
                          loadDrivers('');
                        }}
                        title="Xóa tìm kiếm"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <button className="btn-add-primary" onClick={openOnboardModal}>
                    <span>＋</span> Tiếp nhận Tài xế mới
                  </button>
                </div>
              </div>

              <div className="table-responsive">
                <table className="table-minimal">
                  <thead>
                    <tr>
                      <th>Họ và tên</th>
                      <th>Số điện thoại</th>
                      <th>Email</th>
                      <th>Số dư ví</th>
                      <th>Trạng thái</th>
                      <th>Đăng nhập cuối</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                          {driverSearch
                            ? `🔍 Không tìm thấy tài xế nào khớp với từ khóa "${driverSearch}"`
                            : 'Chưa có đối tác tài xế nào trên hệ thống.'}
                        </td>
                      </tr>
                    ) : (
                      filteredDrivers.map((d) => (
                        <tr key={d.userId}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '50%',
                                  backgroundColor: '#ecfdf5',
                                  color: '#059669',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 700,
                                  fontSize: '13px',
                                  border: '1.5px solid #a7f3d0',
                                  flexShrink: 0,
                                }}
                              >
                                {d.fullname.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div style={{ fontWeight: 600, color: '#0f172a' }}>{d.fullname}</div>
                                <div style={{ fontSize: '11px', color: '#94a3b8' }}>ID: #{d.userId}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                              {d.phone}
                            </span>
                          </td>
                          <td style={{ color: '#64748b' }}>{d.email || '---'}</td>
                          <td>
                            <strong style={{ color: '#059669', fontSize: '13.5px', fontFamily: 'monospace' }}>
                              {Number(d.driver?.wallet?.balance || 0).toLocaleString('vi-VN')} đ
                            </strong>
                          </td>
                          <td>
                            <span
                              className={`status-pill ${
                                d.status === 'ACTIVE'
                                  ? 'status-pill-active'
                                  : d.status === 'BANNED'
                                    ? 'status-pill-banned'
                                    : 'status-pill-pending'
                              }`}
                            >
                              <span className="status-pill-dot" />
                              {d.status === 'ACTIVE'
                                ? 'Đang hoạt động'
                                : d.status === 'BANNED'
                                  ? 'Đã bị khóa'
                                  : 'Chờ duyệt'}
                            </span>
                          </td>
                          <td style={{ color: d.lastLoginAt ? '#334155' : '#94a3b8', fontSize: '12.5px' }}>
                            {d.lastLoginAt
                              ? new Date(d.lastLoginAt).toLocaleString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                })
                              : 'Chưa đăng nhập'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                className="btn-action-primary"
                                onClick={() => handleOpenDriverDocsModal(d)}
                                title="Xem và nộp giấy tờ tài xế"
                              >
                                📑 Giấy tờ
                              </button>

                              <button
                                className="btn-action-warning"
                                onClick={() => {
                                  setSelectedDriverForTransfer(d);
                                  setTransferAmount(500000);
                                  setTransferNote('[Demo] Admin nạp tiền vào ví đối tác');
                                  setTransferAlert(null);
                                }}
                                title="Nạp tiền vào ví tài xế để phục vụ demo nhanh"
                              >
                                ⚡ Nạp ví
                              </button>

                              {/* Dropdown Menu More Actions (Khóa/Mở khóa, Hủy tư cách) */}
                              <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  className="btn-action-more"
                                  onClick={() => setActiveActionMenuId(activeActionMenuId === d.userId ? null : d.userId)}
                                  title="Thao tác khác"
                                >
                                  •••
                                </button>

                                {activeActionMenuId === d.userId && (
                                  <div className="action-dropdown-menu">
                                    <button
                                      className="dropdown-item"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        toggleDriverStatus(d.userId, d.status);
                                      }}
                                    >
                                      {d.status === 'BANNED' ? '🔓 Mở khóa tài khoản' : '🔒 Khóa tài khoản'}
                                    </button>
                                    <div className="dropdown-divider" />
                                    <button
                                      className="dropdown-item dropdown-item-danger"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleRevokeDriver(d);
                                      }}
                                    >
                                      🚫 Hủy tư cách tài xế
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: NGƯỜI DÙNG */}
          {activeTab === 'users' && (
            <div className="card">
              <div className="card-header-clean">
                <div className="card-title-group">
                  <h3 className="card-title-text">Người dùng Hệ thống</h3>
                  <span className="count-badge">{filteredUsers.length} tài khoản</span>
                </div>

                <div className="card-toolbar">
                  {/* Ô TÌM KIẾM NGƯỜI DÙNG */}
                  <div className="search-input-wrapper">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>🔍</span>
                    <input
                      type="text"
                      className="search-input-field"
                      placeholder="Tìm theo tên, SĐT, Email, ID..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') loadUsers(userSearch);
                      }}
                    />
                    {userSearch && (
                      <button
                        className="search-clear-btn"
                        onClick={() => {
                          setUserSearch('');
                          loadUsers('');
                        }}
                        title="Xóa tìm kiếm"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <button className="btn-add-primary" onClick={openOnboardModal}>
                    <span>＋</span> Tiếp nhận Tài xế mới
                  </button>
                </div>
              </div>

              <div className="table-responsive">
                <table className="table-minimal">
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
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                          {userSearch
                            ? `🔍 Không tìm thấy người dùng nào khớp với từ khóa "${userSearch}"`
                            : 'Chưa có người dùng nào trên hệ thống.'}
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '50%',
                                  backgroundColor: '#f1f5f9',
                                  color: '#475569',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 700,
                                  fontSize: '13px',
                                }}
                              >
                                {u.fullname ? u.fullname.charAt(0).toUpperCase() : 'U'}
                              </div>
                              <div>
                                <div style={{ fontWeight: 600, color: '#0f172a' }}>{u.fullname}</div>
                                <div style={{ fontSize: '11px', color: '#94a3b8' }}>ID: #{u.id}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                              {u.account?.phone}
                            </span>
                          </td>
                          <td style={{ color: '#64748b' }}>{u.account?.email || '---'}</td>
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                fontSize: '11.5px',
                                fontWeight: 600,
                                background: u.account?.role === 'DRIVER' ? '#ecfdf5' : '#f1f5f9',
                                color: u.account?.role === 'DRIVER' ? '#047857' : '#475569',
                              }}
                            >
                              {u.account?.role}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`status-pill ${
                                u.account?.status === 'ACTIVE'
                                  ? 'status-pill-active'
                                  : 'status-pill-banned'
                              }`}
                            >
                              <span className="status-pill-dot" />
                              {u.account?.status}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {u.account?.role === 'PASSENGER' ? (
                              <button
                                className="btn-action-primary"
                                style={{ color: '#059669', borderColor: '#a7f3d0', background: '#ecfdf5' }}
                                onClick={() => openOnboardModalForUser(u)}
                                title="Tiếp nhận giấy tờ tại quầy và nâng cấp người dùng này thành Đối tác Tài xế"
                              >
                                🚗 Nâng cấp Tài xế
                              </button>
                            ) : u.account?.role === 'DRIVER' ? (
                              <span style={{ fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                                ✓ Đối tác Tài xế
                              </span>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8' }}>Quản trị viên</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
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
                🔍 Thẩm định Hồ sơ:{' '}
                {selectedVerif.document?.driver?.user?.fullname ||
                  selectedVerif.vehicle?.driver?.user?.fullname ||
                  'Phương tiện đối tác'}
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

      {/* MODAL: TIẾP NHẬN & QUẢN LÝ GIẤY TỜ TÀI XẾ (TẠI TRUNG TÂM) */}
      {selectedDriverForDocs && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!isSavingDoc) {
              setSelectedDriverForDocs(null);
              setDocAlert(null);
            }
          }}
        >
          <div
            className="modal-content"
            style={{ maxWidth: '880px', width: '92%', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
                  📑 Tiếp nhận & Quản lý Giấy tờ Đối tác
                </h3>
                <div style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>
                  Tài xế: <strong>{selectedDriverForDocs.fullname}</strong> • SĐT: <strong>{selectedDriverForDocs.phone}</strong>
                </div>
              </div>
              <button
                style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#64748b' }}
                onClick={() => {
                  setSelectedDriverForDocs(null);
                  setDocAlert(null);
                }}
              >
                ✕
              </button>
            </div>

            {docAlert && (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '6px',
                  marginBottom: '16px',
                  fontSize: '14px',
                  backgroundColor: docAlert.type === 'success' ? '#dcfce7' : '#fee2e2',
                  color: docAlert.type === 'success' ? '#15803d' : '#b91c1c',
                }}
              >
                {docAlert.message}
              </div>
            )}

            {/* DANH SÁCH GIẤY TỜ HIỆN TẠI CỦA TÀI XẾ */}
            <div style={{ marginBottom: '24px' }}>
              <h4 style={{ fontSize: '15px', color: '#0f172a', marginBottom: '12px' }}>
                1. Giấy tờ hiện tại của tài xế (Đồng bộ hiển thị lên Mobile App)
              </h4>
              {isLoadingDocs ? (
                <div style={{ padding: '16px', textAlign: 'center', color: '#64748b' }}>
                  Đang tải danh sách giấy tờ...
                </div>
              ) : driverDocsList.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', backgroundColor: '#f8fafc', borderRadius: '6px', color: '#64748b' }}>
                  Tài xế này chưa có giấy tờ nào trong hệ thống. Hãy tiếp nhận nộp giấy tờ bên dưới.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '16px' }}>
                  {driverDocsList.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '14px',
                        backgroundColor: '#ffffff',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <strong style={{ fontSize: '14px', color: '#1e293b' }}>
                          {doc.documentType === 'DRIVER_LICENSE'
                            ? 'Giấy phép lái xe (GPLX)'
                            : doc.documentType === 'VEHICLE_REGISTRATION'
                            ? 'Đăng ký xe (Cà vẹt)'
                            : doc.documentType === 'ID_CARD'
                            ? 'Căn cước công dân (CCCD)'
                            : doc.documentType === 'VEHICLE_INSURANCE'
                            ? 'Bảo hiểm dân sự bắt buộc'
                            : doc.documentType === 'VEHICLE_INSPECTION'
                            ? 'Đăng kiểm phương tiện'
                            : doc.documentType}
                        </strong>
                        <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '12px', backgroundColor: '#dcfce7', color: '#15803d', fontWeight: 600 }}>
                          ✓ Đã duyệt
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px' }}>
                        Số hiệu: <strong style={{ color: '#0f172a' }}>{doc.documentNumber}</strong> • HSD: {doc.expiryDate ? new Date(doc.expiryDate).toLocaleDateString('vi-VN') : 'Không thời hạn'}
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {doc.imageFrontUrl && (
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '4px' }}>Mặt trước:</div>
                            <img
                              src={doc.imageFrontUrl}
                              alt="Mặt trước"
                              style={{ width: '100%', height: '120px', objectFit: 'contain', backgroundColor: '#0f172a', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                          </div>
                        )}
                        {doc.imageBackUrl && (
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '4px' }}>Mặt sau:</div>
                            <img
                              src={doc.imageBackUrl}
                              alt="Mặt sau"
                              style={{ width: '100%', height: '120px', objectFit: 'contain', backgroundColor: '#0f172a', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* FORM TIẾP NHẬN GIẤY TỜ TRỰC TIẾP TẠI TRUNG TÂM */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '20px' }}>
              <h4 style={{ fontSize: '15px', color: '#0f172a', marginBottom: '12px' }}>
                2. Tiếp nhận & Cập nhật Giấy tờ nộp tại trung tâm
              </h4>
              <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '16px' }}>
                Tài xế mang bản gốc đến văn phòng SmartRide. Quản trị viên kiểm tra đối chiếu và tải ảnh giấy tờ trực tiếp lên hệ thống.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Loại giấy tờ tiếp nhận *</label>
                  <select
                    className="form-control"
                    value={newDocType}
                    onChange={(e) => setNewDocType(e.target.value)}
                  >
                    <option value="DRIVER_LICENSE">Giấy phép lái xe (GPLX)</option>
                    <option value="VEHICLE_REGISTRATION">Đăng ký xe (Cà vẹt)</option>
                    <option value="ID_CARD">Căn cước công dân (CCCD)</option>
                    <option value="VEHICLE_INSURANCE">Bảo hiểm trách nhiệm dân sự</option>
                    <option value="VEHICLE_INSPECTION">Giấy chứng nhận đăng kiểm</option>
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Số hiệu giấy tờ *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: 790182948210, 076092001234..."
                    value={newDocNumber}
                    onChange={(e) => setNewDocNumber(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label">Ngày hết hạn (để trống nếu không thời hạn)</label>
                <input
                  type="date"
                  className="form-control"
                  value={newDocExpiry}
                  onChange={(e) => setNewDocExpiry(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Ảnh chụp mặt trước *</label>
                  <input
                    type="file"
                    accept="image/*"
                    className="form-control"
                    onChange={(e) => setFrontFile(e.target.files?.[0] || null)}
                  />
                  {frontFile && (
                    <div style={{ fontSize: '12px', color: '#059669', marginTop: '4px' }}>
                      ✓ Đã chọn: {frontFile.name} ({(frontFile.size / 1024).toFixed(0)} KB)
                    </div>
                  )}
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Ảnh chụp mặt sau (tuỳ chọn)</label>
                  <input
                    type="file"
                    accept="image/*"
                    className="form-control"
                    onChange={(e) => setBackFile(e.target.files?.[0] || null)}
                  />
                  {backFile && (
                    <div style={{ fontSize: '12px', color: '#059669', marginTop: '4px' }}>
                      ✓ Đã chọn: {backFile.name} ({(backFile.size / 1024).toFixed(0)} KB)
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setSelectedDriverForDocs(null);
                    setDocAlert(null);
                  }}
                  disabled={isSavingDoc}
                >
                  Đóng
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSubmitDriverDoc}
                  disabled={isSavingDoc}
                >
                  {isSavingDoc ? '⏳ Đang tải ảnh & lưu...' : '✓ Lưu & Xác nhận giấy tờ'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TIẾP NHẬN HỒ SƠ & ONBOARD TÀI XẾ TRỰC TIẾP TẠI TRUNG TÂM */}
      {isOnboardOpen && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '850px' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
                  📋 Tiếp nhận hồ sơ trực tiếp tại trung tâm & Đăng ký Đối tác Tài xế
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                  Nghiệp vụ quầy: Tài xế mang giấy tờ bản gốc đến văn phòng. Quản trị viên đối chiếu, chụp ảnh và phê duyệt kích hoạt tài xế.
                </p>
              </div>
              <button
                className="btn btn-outline"
                style={{ padding: '4px 10px', fontSize: '16px' }}
                onClick={() => setIsOnboardOpen(false)}
              >
                ✕
              </button>
            </div>

            {onboardAlert && (
              <div className={`alert-box alert-${onboardAlert.type === 'success' ? 'success' : 'danger'}`}>
                {onboardAlert.message}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* PHẦN 1: THÔNG TIN TÀI KHOẢN NGƯỜI DÙNG */}
              <div className="modal-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div className="modal-section-title" style={{ margin: 0 }}>
                    <span className="step-num">1</span> Thông tin tài khoản người dùng
                  </div>

                  <div className="segmented-control">
                    <button
                      type="button"
                      className={`segmented-btn ${onboardMode === 'select_user' ? 'active' : ''}`}
                      onClick={() => setOnboardMode('select_user')}
                    >
                      👤 Chọn tài khoản có sẵn
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${onboardMode === 'new_user' ? 'active' : ''}`}
                      onClick={() => {
                        setOnboardMode('new_user');
                        setSelectedUserId('');
                      }}
                    >
                      ➕ Đăng ký mới tại quầy
                    </button>
                  </div>
                </div>

                {onboardMode === 'select_user' ? (
                  <div>
                    {selectedUserId ? (
                      /* ĐÃ CHỌN NGƯỜI DÙNG: HIỂN THỊ THẺ ĐỐI TÁC GỌN GÀNG */
                      <div
                        style={{
                          background: '#f8fafc',
                          border: '1.5px solid #10b981',
                          borderRadius: '10px',
                          padding: '12px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '50%',
                              backgroundColor: '#ecfdf5',
                              color: '#059669',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '14px',
                              border: '1.5px solid #a7f3d0',
                              flexShrink: 0,
                            }}
                          >
                            {onboardFullname ? onboardFullname.charAt(0).toUpperCase() : 'U'}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '14px', color: '#0f172a' }}>{onboardFullname}</strong>
                              <span style={{ fontSize: '11px', background: '#e0e7ff', color: '#3730a3', padding: '1px 7px', borderRadius: '6px', fontWeight: 600 }}>
                                ID: #{selectedUserId}
                              </span>
                              <span style={{ fontSize: '11px', background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '1px 7px', borderRadius: '6px', fontWeight: 600 }}>
                                PASSENGER ➔ Sẽ nâng cấp thành DRIVER
                              </span>
                            </div>
                            <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '3px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                              <span>📞 <strong style={{ color: '#0f172a' }}>{onboardPhone || '---'}</strong></span>
                              <span>✉️ <strong style={{ color: '#0f172a' }}>{onboardEmail || '---'}</strong></span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn-action-primary"
                          onClick={() => {
                            setSelectedUserId('');
                            setOnboardUserSearch('');
                          }}
                          title="Chọn người dùng khác"
                        >
                          🔄 Đổi người dùng
                        </button>
                      </div>
                    ) : (
                      /* CHƯA CHỌN: Ô TÌM KIẾM THEO SĐT, EMAIL, HỌ TÊN VÀ DANH SÁCH GỢI Ý */
                      <div>
                        <div className="search-input-wrapper" style={{ width: '100%', height: '38px', marginBottom: '8px' }}>
                          <span style={{ fontSize: '14px', color: '#64748b' }}>🔍</span>
                          <input
                            type="text"
                            className="search-input-field"
                            placeholder="Nhập Số điện thoại, Email hoặc Họ tên người dùng cần nâng cấp..."
                            value={onboardUserSearch}
                            onChange={(e) => setOnboardUserSearch(e.target.value)}
                            autoFocus
                          />
                          {onboardUserSearch && (
                            <button
                              type="button"
                              className="search-clear-btn"
                              onClick={() => setOnboardUserSearch('')}
                              title="Xóa từ khóa"
                            >
                              ✕
                            </button>
                          )}
                        </div>

                        {/* DANH SÁCH GỢI Ý KẾT QUẢ TÌM KIẾM */}
                        <div
                          style={{
                            maxHeight: '160px',
                            overflowY: 'auto',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            background: '#ffffff',
                          }}
                        >
                          {searchedPassengers.length === 0 ? (
                            <div style={{ padding: '14px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                              {onboardUserSearch
                                ? `🔍 Không tìm thấy người dùng nào khớp với "${onboardUserSearch}"`
                                : 'Chưa có người dùng Hành khách (PASSENGER) nào trên hệ thống.'}
                            </div>
                          ) : (
                            searchedPassengers.map((u) => (
                              <div
                                key={u.id}
                                onClick={() => {
                                  setSelectedUserId(u.id);
                                  setOnboardFullname(u.fullname || '');
                                  setOnboardPhone(u.account?.phone || '');
                                  setOnboardEmail(u.account?.email || '');
                                  setOnboardUserSearch('');
                                }}
                                style={{
                                  padding: '8px 12px',
                                  borderBottom: '1px solid #f8fafc',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  cursor: 'pointer',
                                  transition: 'background 0.12s',
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <div
                                    style={{
                                      width: '30px',
                                      height: '30px',
                                      borderRadius: '50%',
                                      backgroundColor: '#f1f5f9',
                                      color: '#475569',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontWeight: 700,
                                      fontSize: '12px',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {u.fullname ? u.fullname.charAt(0).toUpperCase() : 'U'}
                                  </div>
                                  <div>
                                    <div style={{ fontWeight: 600, fontSize: '13px', color: '#0f172a' }}>
                                      {u.fullname} <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 400 }}>#{u.id}</span>
                                    </div>
                                    <div style={{ fontSize: '12px', color: '#64748b' }}>
                                      📞 <span style={{ color: '#0f172a', fontWeight: 500 }}>{u.account?.phone || '---'}</span>
                                      {u.account?.email && <> • ✉️ {u.account?.email}</>}
                                    </div>
                                  </div>
                                </div>
                                <span style={{ fontSize: '12px', color: '#10b981', fontWeight: 600 }}>
                                  Chọn ➔
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Họ và tên tài xế *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="VD: Nguyễn Văn Nam"
                        value={onboardFullname}
                        onChange={(e) => setOnboardFullname(e.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Số điện thoại *</label>
                      <input
                        type="tel"
                        className="form-control"
                        placeholder="VD: 0987654321"
                        value={onboardPhone}
                        onChange={(e) => setOnboardPhone(e.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Email liên hệ</label>
                      <input
                        type="email"
                        className="form-control"
                        placeholder="VD: nam.nguyen@email.com"
                        value={onboardEmail}
                        onChange={(e) => setOnboardEmail(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* PHẦN 2: THÔNG TIN PHƯƠNG TIỆN */}
              <div className="modal-section">
                <div className="modal-section-title">
                  <span className="step-num">2</span> Thông tin phương tiện đăng ký
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Hãng xe *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: Toyota, Hyundai, Honda..."
                      value={onboardBrand}
                      onChange={(e) => setOnboardBrand(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Dòng xe / Model *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: Innova Cross, Accent, Xpander..."
                      value={onboardModel}
                      onChange={(e) => setOnboardModel(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Biển số xe *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: 76A-123.45"
                      value={onboardLicensePlate}
                      onChange={(e) => setOnboardLicensePlate(e.target.value)}
                      style={{ fontFamily: 'monospace', fontWeight: 600, textTransform: 'uppercase' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Màu sơn xe</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: Trắng, Bạc, Đen..."
                      value={onboardColor}
                      onChange={(e) => setOnboardColor(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Số chỗ ngồi *</label>
                    <select
                      className="form-control"
                      value={onboardSeatCapacity}
                      onChange={(e) => setOnboardSeatCapacity(Number(e.target.value))}
                    >
                      <option value={4}>4 chỗ (Sedan / Hatchback)</option>
                      <option value={7}>7 chỗ (SUV / MPV)</option>
                      <option value={10}>10 chỗ (Minibus)</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Năm sản xuất</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="2024"
                      value={onboardManufactureYear}
                      onChange={(e) => setOnboardManufactureYear(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              {/* PHẦN 3: GIẤY TỜ ĐỐI TÁC TIẾP NHẬN TRỰC TIẾP TẠI QUẦY */}
              <div className="modal-section">
                <div className="modal-section-title">
                  <span className="step-num">3</span> Giấy tờ pháp lý tiếp nhận trực tiếp
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Loại giấy tờ</label>
                    <select
                      className="form-control"
                      value={onboardDocType}
                      onChange={(e) => setOnboardDocType(e.target.value)}
                    >
                      <option value="DRIVER_LICENSE">Giấy phép lái xe (GPLX)</option>
                      <option value="VEHICLE_REGISTRATION">Đăng ký xe (Cà vẹt)</option>
                      <option value="ID_CARD">Căn cước công dân (CCCD)</option>
                      <option value="VEHICLE_INSURANCE">Bảo hiểm xe</option>
                      <option value="VEHICLE_INSPECTION">Đăng kiểm phương tiện</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Số hiệu giấy tờ</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="VD: 790182948210"
                      value={onboardDocNumber}
                      onChange={(e) => setOnboardDocNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Ngày hết hạn (nếu có)</label>
                    <input
                      type="date"
                      className="form-control"
                      value={onboardDocExpiry}
                      onChange={(e) => setOnboardDocExpiry(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Ảnh chụp mặt trước</label>
                    <label className="upload-dropzone" style={{ display: 'block' }}>
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleFrontFileChange}
                      />
                      {onboardFrontPreview ? (
                        <div>
                          <div style={{ borderRadius: '6px', overflow: 'hidden', height: '110px', background: '#0f172a', marginBottom: '6px' }}>
                            <img
                              src={onboardFrontPreview}
                              alt="Mặt trước"
                              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                            />
                          </div>
                          <span style={{ fontSize: '11.5px', color: '#10b981', fontWeight: 600 }}>
                            ✓ Đổi ảnh mặt trước
                          </span>
                        </div>
                      ) : (
                        <div style={{ padding: '16px 8px' }}>
                          <span style={{ fontSize: '24px', display: 'block', marginBottom: '4px' }}>📷</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', display: 'block' }}>
                            Tải ảnh mặt trước
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                            PNG, JPG, HEIC tối đa 10MB
                          </span>
                        </div>
                      )}
                    </label>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Ảnh chụp mặt sau</label>
                    <label className="upload-dropzone" style={{ display: 'block' }}>
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleBackFileChange}
                      />
                      {onboardBackPreview ? (
                        <div>
                          <div style={{ borderRadius: '6px', overflow: 'hidden', height: '110px', background: '#0f172a', marginBottom: '6px' }}>
                            <img
                              src={onboardBackPreview}
                              alt="Mặt sau"
                              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                            />
                          </div>
                          <span style={{ fontSize: '11.5px', color: '#10b981', fontWeight: 600 }}>
                            ✓ Đổi ảnh mặt sau
                          </span>
                        </div>
                      ) : (
                        <div style={{ padding: '16px 8px' }}>
                          <span style={{ fontSize: '24px', display: 'block', marginBottom: '4px' }}>📷</span>
                          <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', display: 'block' }}>
                            Tải ảnh mặt sau
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                            PNG, JPG, HEIC tối đa 10MB
                          </span>
                        </div>
                      )}
                    </label>
                  </div>
                </div>
              </div>

              {/* ACTION FOOTER */}
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsOnboardOpen(false)}
                  disabled={isOnboarding}
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  className="btn-add-primary"
                  onClick={handleOnboardSubmit}
                  disabled={isOnboarding}
                  style={{ height: '40px', padding: '0 20px', fontSize: '13.5px' }}
                >
                  {isOnboarding ? '⏳ Đang tải ảnh & đăng ký đối tác...' : '🚀 Tiếp nhận & Kích hoạt Tài xế'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
