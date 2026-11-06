import React, { useState } from 'react';
import { Shield, ArrowRight, AlertCircle, Zap } from 'lucide-react';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { api } from '../api';

interface LoginViewProps {
  onLoginSuccess: (token: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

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
      onLoginSuccess(receivedToken);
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

  return (
    <div className="login-wrap">
      <div className="login-card">
        {/* Header with Sharp Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              backgroundColor: 'var(--color-accent)',
              color: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '16px',
              letterSpacing: '0.05em',
            }}
          >
            SR
          </div>
          <div>
            <h2
              style={{
                fontSize: '18px',
                fontWeight: 700,
                color: 'var(--color-text)',
                lineHeight: 1.2,
                margin: 0,
              }}
            >
              SmartRide Admin
            </h2>
            <span
              style={{
                fontSize: '12px',
                color: 'var(--color-text-muted)',
                fontWeight: 500,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Trung tâm Thẩm định & Vận hành
            </span>
          </div>
        </div>

        <p
          style={{
            fontSize: '13px',
            color: 'var(--color-text-muted)',
            marginBottom: '20px',
            lineHeight: 1.5,
          }}
        >
          Đăng nhập bằng tài khoản Quản trị viên để quản lý hệ thống và thẩm định hồ sơ đối tác.
        </p>

        {loginError && (
          <div
            className="alert-box alert-danger"
            style={{ marginBottom: '16px', fontSize: '13px', padding: '10px 12px' }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{loginError}</span>
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Input
            label="Email hoặc Số điện thoại"
            type="text"
            placeholder="admin@smartride.vn"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            required
            autoFocus
          />

          <Input
            label="Mật khẩu"
            type="password"
            placeholder="••••••••"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required
          />

          {import.meta.env.DEV && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<Zap size={13} color="var(--color-accent)" />}
                style={{ fontSize: '12px', color: 'var(--color-accent)', padding: '0 6px' }}
                onClick={() => {
                  setLoginEmail('admin@smartride.vn');
                  setLoginPassword('password123');
                  setLoginError('');
                }}
              >
                Điền nhanh tài khoản Admin mẫu
              </Button>
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={isLoggingIn}
            icon={<ArrowRight size={16} />}
            style={{ width: '100%', height: '40px', marginTop: '6px' }}
          >
            {isLoggingIn ? 'Đang xác thực...' : 'Đăng nhập Quản trị'}
          </Button>
        </form>

        <div
          style={{
            marginTop: '24px',
            paddingTop: '16px',
            borderTop: '1px solid var(--color-border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            fontSize: '12px',
            color: 'var(--color-text-subtle)',
          }}
        >
          <Shield size={13} />
          <span>Bảo mật hệ thống chuẩn Enterprise</span>
        </div>
      </div>
    </div>
  );
};

