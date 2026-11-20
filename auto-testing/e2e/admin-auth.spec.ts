import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Authentication Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Xoá token cũ trước mỗi test case
    await page.addInitScript(() => {
      localStorage.removeItem('smartride_admin_token');
    });
    await page.goto('/');
  });

  test('TC-AUTH-01: Hiển thị đúng giao diện trang đăng nhập Enterprise Sharp', async ({ page }) => {
    // Kiểm tra logo và tiêu đề
    await expect(page.getByText('SmartRide Admin', { exact: true })).toBeVisible();
    await expect(page.getByText('Trung tâm Thẩm định & Vận hành')).toBeVisible();

    // Kiểm tra các trường nhập liệu
    const emailInput = page.getByLabel(/Email hoặc Số điện thoại/i);
    const passwordInput = page.getByLabel(/Mật khẩu/i);
    const submitBtn = page.getByRole('button', { name: /Đăng nhập Quản trị/i });

    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitBtn).toBeVisible();
  });

  test('TC-AUTH-02: Báo lỗi khi nhập sai tài khoản hoặc mật khẩu', async ({ page }) => {
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('wrongadmin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('wrongpass123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();

    // Hệ thống phải hiển thị thông báo lỗi
    const errorBox = page.locator('.alert-danger');
    await expect(errorBox).toBeVisible({ timeout: 5000 });
  });

  test('TC-AUTH-03: Sử dụng nút điền nhanh tài khoản mẫu (DEV Environment)', async ({ page }) => {
    const quickBtn = page.getByRole('button', { name: /Điền nhanh tài khoản Admin mẫu/i });
    if (await quickBtn.isVisible()) {
      await quickBtn.click();
      await expect(page.getByLabel(/Email hoặc Số điện thoại/i)).toHaveValue('admin@smartride.vn');
      await expect(page.getByLabel(/Mật khẩu/i)).toHaveValue('password123');
    }
  });

  test('TC-AUTH-04: Đăng nhập thành công với tài khoản Admin và nạp Sidebar', async ({ page }) => {
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();

    // Kiểm tra đã vào màn hình Dashboard chính
    const sidebar = page.locator('.sidebar');
    await expect(sidebar).toBeVisible({ timeout: 7000 });
    await expect(sidebar.getByText('Admin Center')).toBeVisible();
    await expect(sidebar.getByText('Duyệt Giấy tờ')).toBeVisible();
    await expect(sidebar.getByText('Đối tác Tài xế')).toBeVisible();
    await expect(sidebar.getByText('Người dùng')).toBeVisible();
    await expect(sidebar.getByText('Giao dịch & Doanh thu')).toBeVisible();
    await expect(sidebar.getByText('Rút tiền Đối tác')).toBeVisible();

    // Kiểm tra token đã được lưu vào LocalStorage
    const token = await page.evaluate(() => localStorage.getItem('smartride_admin_token'));
    expect(token).toBeTruthy();
  });

  test('TC-AUTH-05: Đăng xuất khỏi hệ thống thành công', async ({ page }) => {
    // Đăng nhập
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();

    await expect(page.locator('.sidebar')).toBeVisible();

    // Bấm nút Logout
    const logoutBtn = page.locator('.btn-logout');
    await logoutBtn.click();

    // Trở lại màn hình đăng nhập
    await expect(page.getByRole('button', { name: /Đăng nhập Quản trị/i })).toBeVisible();
    const token = await page.evaluate(() => localStorage.getItem('smartride_admin_token'));
    expect(token).toBeNull();
  });
});

