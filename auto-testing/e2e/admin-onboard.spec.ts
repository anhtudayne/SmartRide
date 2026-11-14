import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Direct Counter Onboarding Modal', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });
  });

  test('TC-ONBOARD-01: Mở modal Tiếp nhận Tài xế mới từ trang Đối tác Tài xế', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Đối tác Tài xế' }).click();

    const onboardBtn = page.getByRole('button', { name: /Tiếp nhận Tài xế mới/i }).first();
    await expect(onboardBtn).toBeVisible();
    await onboardBtn.click();

    // Modal hiển thị
    const modal = page.locator('.modal-container-enterprise');
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/Tiếp nhận hồ sơ trực tiếp & Đăng ký Đối tác Tài xế/i)).toBeVisible();

    // Kiểm tra cấu trúc 3 bước với số hiệu ô vuông
    await expect(modal.getByText('Thông tin tài khoản đối tác')).toBeVisible();
    await expect(modal.getByText('Thông tin phương tiện đăng ký')).toBeVisible();
    await expect(modal.getByText('Giấy tờ pháp lý tiếp nhận tại quầy')).toBeVisible();

    // Đóng modal
    await modal.getByRole('button', { name: 'Hủy bỏ' }).click();
    await expect(modal).toBeHidden();
  });

  test('TC-ONBOARD-02: Chuyển đổi Segmented Control giữa chọn tài khoản và đăng ký mới', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Đối tác Tài xế' }).click();
    await page.getByRole('button', { name: /Tiếp nhận Tài xế mới/i }).first().click();

    const modal = page.locator('.modal-container-enterprise');

    // Chuyển sang "Đăng ký mới tại quầy"
    const newRegBtn = modal.getByRole('button', { name: /Đăng ký mới tại quầy/i });
    await newRegBtn.click();

    // Các trường nhập liệu đăng ký mới phải hiển thị
    await expect(modal.getByLabel(/Họ và tên tài xế/i)).toBeVisible();
    await expect(modal.getByLabel(/Số điện thoại/i)).toBeVisible();
    await expect(modal.getByLabel(/Email liên hệ/i)).toBeVisible();

    // Chuyển lại "Tài khoản có sẵn"
    const existingBtn = modal.getByRole('button', { name: /Tài khoản có sẵn/i });
    await existingBtn.click();
    await expect(modal.getByPlaceholder(/Tìm theo Số điện thoại, Email hoặc Họ tên/i)).toBeVisible();

    await modal.getByRole('button', { name: 'Hủy bỏ' }).click();
  });

  test('TC-ONBOARD-03: Kiểm tra các trường thông tin phương tiện và số chỗ ngồi', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Đối tác Tài xế' }).click();
    await page.getByRole('button', { name: /Tiếp nhận Tài xế mới/i }).first().click();

    const modal = page.locator('.modal-container-enterprise');

    await expect(modal.getByLabel(/Hãng xe/i)).toHaveValue('Toyota');
    await expect(modal.getByLabel(/Dòng xe \/ Model/i)).toHaveValue('Innova Cross');
    await expect(modal.getByLabel(/Biển số xe/i)).toBeVisible();
    await expect(modal.getByLabel(/Số chỗ ngồi/i)).toBeVisible();

    // Đổi số chỗ ngồi sang 4 chỗ
    await modal.getByLabel(/Số chỗ ngồi/i).selectOption('4');
    await expect(modal.getByLabel(/Số chỗ ngồi/i)).toHaveValue('4');

    await modal.getByRole('button', { name: 'Hủy bỏ' }).click();
  });
});

