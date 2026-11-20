import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Financial Transactions & Revenue', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });

    // Điều hướng sang tab Giao dịch & Doanh thu
    await page.locator('.nav-item', { hasText: 'Giao dịch & Doanh thu' }).click();
    await expect(page.getByRole('heading', { name: 'Lịch sử Giao dịch & Doanh thu Hệ thống' })).toBeVisible({ timeout: 10000 });
  });

  test('TC-TRANS-01: Hiển thị đúng trang Giao dịch & Doanh thu và các thẻ chỉ số tài chính', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Lịch sử Giao dịch & Doanh thu Hệ thống' })).toBeVisible();

    // Kiểm tra thẻ KPI tài chính
    const statsGrid = page.locator('.stats-grid');
    await expect(statsGrid.getByText(/Doanh thu vé xe/i)).toBeVisible();
    await expect(statsGrid.getByText(/Vé xe thanh toán thành công/i)).toBeVisible();

    // Kiểm tra bảng giao dịch hiển thị
    await expect(page.locator('table.table-enterprise')).toBeVisible();

    // Kiểm tra tiêu đề các cột bảng
    const table = page.locator('table.table-enterprise');
    await expect(table.getByText('Mã GD / Vé')).toBeVisible();
    await expect(table.getByText('Hành khách')).toBeVisible();
    await expect(table.getByText('Tài xế thụ hưởng')).toBeVisible();
    await expect(table.getByText('Lộ trình chuyến đi')).toBeVisible();
    await expect(table.getByText('Số tiền')).toBeVisible();
    await expect(table.getByText('Trạng thái')).toBeVisible();
  });

  test('TC-TRANS-02: Chuyển đổi bộ lọc trạng thái giao dịch (Tất cả, Thành công, Chờ thanh toán)', async ({ page }) => {
    const filterAll = page.getByRole('button', { name: /Tất cả/i }).first();
    const filterSuccess = page.getByRole('button', { name: /Thành công/i });
    const filterPending = page.getByRole('button', { name: /Chờ thanh toán/i });

    await expect(filterAll).toBeVisible();
    await expect(filterSuccess).toBeVisible();
    await expect(filterPending).toBeVisible();

    // Bấm Thành công
    await filterSuccess.click();
    // Bấm Chờ thanh toán
    await filterPending.click();
    // Bấm lại Tất cả
    await filterAll.click();

    await expect(page.locator('table.table-enterprise')).toBeVisible();
  });

  test('TC-TRANS-03: Tìm kiếm giao dịch theo mã vé hoặc tên người dùng', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/Tìm theo mã vé, tên khách, SĐT, tài xế/i);
    await expect(searchInput).toBeVisible();

    // Nhập từ khóa tìm kiếm mã vé
    await searchInput.fill('SR-');

    // Chờ kết quả bảng lọc
    await expect(page.locator('table.table-enterprise')).toBeVisible();
  });
});
