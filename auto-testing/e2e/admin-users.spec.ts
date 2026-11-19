import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — System Users Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });

    // Điều hướng sang tab Người dùng
    await page.locator('.nav-item', { hasText: 'Người dùng' }).click();
    await expect(page.getByRole('heading', { name: 'Danh sách Người dùng Hệ thống' })).toBeVisible({ timeout: 10000 });
  });

  test('TC-USER-01: Hiển thị đúng danh sách Người dùng Hệ thống và các cột dữ liệu', async ({ page }) => {
    await expect(page.locator('.card-title-text', { hasText: 'Người dùng Hệ thống' })).toBeVisible();
    await expect(page.locator('.count-badge')).toBeVisible();

    const table = page.locator('table.table-enterprise');
    await expect(table).toBeVisible();

    // Kiểm tra tiêu đề các cột bảng
    await expect(table.locator('th', { hasText: 'Họ và tên' })).toBeVisible();
    await expect(table.locator('th', { hasText: 'Số điện thoại' })).toBeVisible();
    await expect(table.locator('th', { hasText: 'Email' })).toBeVisible();
    await expect(table.locator('th', { hasText: 'Vai trò' })).toBeVisible();
    await expect(table.locator('th', { hasText: 'Trạng thái' })).toBeVisible();
    await expect(table.locator('th', { hasText: 'Thao tác' })).toBeVisible();
  });

  test('TC-USER-02: Tìm kiếm người dùng theo tên hoặc số điện thoại', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/Tìm theo tên, SĐT, Email, ID/i);
    await expect(searchInput).toBeVisible();

    // Nhập từ khóa tìm kiếm
    await searchInput.fill('0904444444');
    await searchInput.press('Enter');

    // Chờ kết quả lọc
    const table = page.locator('table.table-enterprise');
    await expect(table.getByText('0904444444')).toBeVisible({ timeout: 5000 });

    // Xóa tìm kiếm
    const clearBtn = page.locator('.search-clear-btn');
    if (await clearBtn.isVisible()) {
      await clearBtn.click();
      await expect(page.locator('table.table-enterprise tbody tr').first()).toBeVisible();
    }
  });

  test('TC-USER-03: Nhấp vào dòng đối tác tài xế để mở Modal Profile xem số dư ví & thông tin xe', async ({ page }) => {
    // Tìm một dòng có vai trò Tài xế
    const driverRow = page.locator('table.table-enterprise tbody tr', { hasText: 'Tài xế' }).first();
    if (await driverRow.isVisible()) {
      await driverRow.click();

      // Modal thông tin tài xế xuất hiện
      const modal = page.locator('.modal-container-enterprise');
      await expect(modal).toBeVisible();
      await expect(modal.getByText(/Hồ sơ Đối tác Tài xế/i)).toBeVisible();
      await expect(modal.getByText(/Số dư ví hiện tại/i)).toBeVisible();

      // Đóng modal
      await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(modal).toBeHidden();
    }
  });
});
