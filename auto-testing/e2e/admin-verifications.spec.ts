import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Document & Vehicle Verifications', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Tự động đăng nhập
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });
  });

  test('TC-VERIF-01: Hiển thị đúng trang Thẩm định và Thẻ thống kê KPI', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Duyệt Giấy tờ' }).click();

    await expect(page.getByRole('heading', { name: 'Thẩm định Giấy tờ Tài xế' })).toBeVisible();
    await expect(page.locator('.stat-title', { hasText: 'Hồ sơ chờ thẩm định' })).toBeVisible();
    await expect(page.locator('.stat-title', { hasText: 'Tài xế đang hoạt động' })).toBeVisible();

    // Nút làm mới dữ liệu
    const refreshBtn = page.getByRole('button', { name: /Làm mới dữ liệu/i });
    await expect(refreshBtn).toBeVisible();
    await refreshBtn.click();
  });

  test('TC-VERIF-02: Kiểm tra danh sách bảng hồ sơ chờ duyệt hoặc trạng thái rỗng', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Duyệt Giấy tờ' }).click();

    const emptyState = page.locator('.empty-state-enterprise');
    const tableRows = page.locator('table.table-enterprise tbody tr');

    // Chờ 1 trong 2 trạng thái xuất hiện (dữ liệu tải hoàn tất)
    await expect(emptyState.or(tableRows.first())).toBeVisible({ timeout: 10000 });
  });

  test('TC-VERIF-03: Mở modal soi hồ sơ và kiểm tra giao diện thẩm định', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Duyệt Giấy tờ' }).click();

    const inspectBtn = page.getByRole('button', { name: /Soi giấy tờ & Thẩm định/i }).first();
    if (await inspectBtn.isVisible()) {
      await inspectBtn.click();

      // Kiểm tra modal đã mở
      const modal = page.locator('.modal-container-enterprise');
      await expect(modal).toBeVisible();
      await expect(modal.getByText(/Thẩm định Hồ sơ/i)).toBeVisible();
      await expect(modal.getByText('Ảnh Mặt Trước (Bảo Mật)')).toBeVisible();
      await expect(modal.getByText('Ảnh Mặt Sau (Bảo Mật)')).toBeVisible();

      // Đóng modal
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(modal).toBeHidden();
    }
  });

  test('TC-VERIF-04: Thao tác từ chối hồ sơ yêu cầu nhập lý do chi tiết', async ({ page }) => {
    await page.locator('.nav-item', { hasText: 'Duyệt Giấy tờ' }).click();

    const inspectBtn = page.getByRole('button', { name: /Soi giấy tờ & Thẩm định/i }).first();
    if (await inspectBtn.isVisible()) {
      await inspectBtn.click();

      // Bấm nút Từ chối hồ sơ
      await page.getByRole('button', { name: /Từ chối hồ sơ/i }).click();

      // Trường nhập lý do phải xuất hiện
      const reasonInput = page.getByPlaceholder(/Ví dụ: Ảnh giấy tờ bị mờ/i);
      await expect(reasonInput).toBeVisible();

      // Bấm quay lại
      await page.getByRole('button', { name: 'Quay lại' }).click();
      await expect(reasonInput).toBeHidden();

      // Đóng modal
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
    }
  });
});

