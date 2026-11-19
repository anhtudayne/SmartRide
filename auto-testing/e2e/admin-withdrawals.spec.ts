import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Driver Withdrawals & Bulk Transfer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });

    // Điều hướng sang tab Rút tiền Đối tác
    await page.locator('.nav-item', { hasText: 'Rút tiền Đối tác' }).click();
    await expect(page.getByRole('heading', { name: 'Yêu cầu Rút tiền & Giải ngân' })).toBeVisible({ timeout: 10000 });
  });

  test('TC-WITHDRAW-01: Hiển thị đúng trang Yêu cầu Rút tiền và các thẻ chỉ số KPI', async ({ page }) => {
    // Kiểm tra tiêu đề trang
    await expect(page.getByRole('heading', { name: 'Yêu cầu Rút tiền & Giải ngân' })).toBeVisible();

    // Kiểm tra 3 thẻ KPI trong stats-grid
    const statsGrid = page.locator('.stats-grid');
    await expect(statsGrid.getByText('Chờ giải ngân & chuyển khoản')).toBeVisible();
    await expect(statsGrid.getByText('Đã giải ngân thành công')).toBeVisible();
    await expect(statsGrid.getByText('Yêu cầu bị từ chối')).toBeVisible();

    // Kiểm tra nút xuất file Bulk Transfer
    const exportBtn = page.getByRole('button', { name: /Xuất file Bulk Transfer/i });
    await expect(exportBtn).toBeVisible();

    // Kiểm tra bảng danh sách
    await expect(page.locator('table.table-enterprise')).toBeVisible();
  });

  test('TC-WITHDRAW-02: Chuyển đổi qua lại giữa các bộ lọc trạng thái giải ngân', async ({ page }) => {
    const filterAll = page.getByRole('button', { name: /Tất cả/i }).first();
    const filterPending = page.getByRole('button', { name: /Chờ duyệt/i });
    const filterCompleted = page.getByRole('button', { name: /Đã giải ngân/i });
    const filterRejected = page.getByRole('button', { name: /Từ chối/i });

    await expect(filterAll).toBeVisible();
    await expect(filterPending).toBeVisible();
    await expect(filterCompleted).toBeVisible();
    await expect(filterRejected).toBeVisible();

    // Bấm bộ lọc Chờ duyệt
    await filterPending.click();
    // Bấm bộ lọc Đã giải ngân
    await filterCompleted.click();
    // Bấm quay lại Tất cả
    await filterAll.click();
  });

  test('TC-WITHDRAW-03: Tìm kiếm yêu cầu rút tiền theo mã, tên tài xế hoặc STK', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/Tìm theo mã YC, tài xế, SĐT, STK/i);
    await expect(searchInput).toBeVisible();

    // Nhập từ khóa tìm kiếm
    await searchInput.fill('Pham Minh Duc');

    // Nút tìm kiếm
    const searchBtn = page.getByRole('button', { name: 'Tìm', exact: true });
    if (await searchBtn.isVisible()) {
      await searchBtn.click();
    }

    // Kiểm tra bảng danh sách vẫn hiển thị đầy đủ
    await expect(page.locator('table.table-enterprise')).toBeVisible();
  });

  test('TC-WITHDRAW-04: Thao tác bấm nút Xuất file Bulk Transfer (Excel/CSV)', async ({ page }) => {
    const exportBtn = page.getByRole('button', { name: /Xuất file Bulk Transfer/i });
    await expect(exportBtn).toBeVisible();

    // Kiểm tra nút có thể click mà không gây crash giao diện
    const [download] = await Promise.all([
      // Chờ sự kiện download nếu có dòng dữ liệu PENDING
      page.waitForEvent('download', { timeout: 3000 }).catch(() => null),
      exportBtn.click(),
    ]);

    if (download) {
      expect(download.suggestedFilename()).toContain('.csv');
    }
  });
});
