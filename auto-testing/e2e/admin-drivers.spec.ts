import { test, expect } from '@playwright/test';

test.describe('SmartRide Admin Portal — Driver Partners Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByLabel(/Email hoặc Số điện thoại/i).fill('admin@smartride.vn');
    await page.getByLabel(/Mật khẩu/i).fill('password123');
    await page.getByRole('button', { name: /Đăng nhập Quản trị/i }).click();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 7000 });

    // Điều hướng sang tab Đối tác Tài xế và chờ nạp dữ liệu
    await page.locator('.nav-item', { hasText: 'Đối tác Tài xế' }).click();
    await expect(page.getByRole('heading', { name: 'Quản lý Đối tác Tài xế' })).toBeVisible();
    await expect(page.locator('table.table-enterprise tbody tr').first()).toBeVisible({ timeout: 10000 });
  });

  test('TC-DRIV-01: Hiển thị danh sách đối tác tài xế với thông tin số dư và trạng thái', async ({ page }) => {
    await expect(page.locator('.card-title-text', { hasText: 'Danh sách Đối tác Tài xế' })).toBeVisible();
    await expect(page.locator('.count-badge')).toBeVisible();

    const table = page.locator('table.table-enterprise');
    await expect(table).toBeVisible();

    // Kiểm tra các cột tiêu đề
    await expect(table.getByText('Họ và tên')).toBeVisible();
    await expect(table.getByText('Số điện thoại')).toBeVisible();
    await expect(table.getByText('Số dư ví')).toBeVisible();
    await expect(table.getByText('Trạng thái')).toBeVisible();
    await expect(table.getByText('Thao tác')).toBeVisible();
  });

  test('TC-DRIV-02: Tìm kiếm tài xế theo tên hoặc số điện thoại', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/Tìm theo tên, SĐT, Email, ID/i);
    await expect(searchInput).toBeVisible();

    // Nhập từ khóa tìm kiếm
    await searchInput.fill('0904444444');

    // Chờ kết quả lọc client-side / server-side
    const rows = page.locator('table.table-enterprise tbody tr');
    await expect(rows).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('table.table-enterprise tbody')).toContainText('0904444444');

    // Xóa tìm kiếm
    const clearBtn = page.locator('.search-clear-btn');
    if (await clearBtn.isVisible()) {
      await clearBtn.click();
      await expect(page.locator('table.table-enterprise tbody tr').first()).toBeVisible();
    }
  });

  test('TC-DRIV-03: Mở modal Tiếp nhận & Quản lý Giấy tờ của đối tác', async ({ page }) => {
    const docsBtn = page.getByRole('button', { name: 'Giấy tờ' }).first();
    await expect(docsBtn).toBeVisible();
    await docsBtn.click();

    // Modal xuất hiện
    const modal = page.locator('.modal-container-enterprise');
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/Tiếp nhận & Quản lý Giấy tờ Đối tác/i)).toBeVisible();
    await expect(modal.getByText('Danh sách giấy tờ hiện có')).toBeVisible();
    await expect(modal.getByText('Tiếp nhận & Bổ sung giấy tờ tại quầy')).toBeVisible();

    // Đóng modal
    await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(modal).toBeHidden();
  });

  test('TC-DRIV-04: Mở modal Nạp tiền ví đối tác và kiểm tra chọn nhanh mức tiền', async ({ page }) => {
    // Bấm nút ... dropdown menu của dòng đầu tiên
    const moreBtn = page.locator('.btn-dropdown-trigger').first();
    await moreBtn.click();

    // Chọn "Nạp tiền ví đối tác"
    const transferMenuItem = page.getByText('Nạp tiền ví đối tác');
    await expect(transferMenuItem).toBeVisible();
    await transferMenuItem.click();

    // Modal xuất hiện
    const modal = page.locator('.modal-container-enterprise');
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/Nạp tiền vào Ví Đối tác Tài xế/i)).toBeVisible();
    await expect(modal.getByText(/Số dư hiện tại:/i)).toBeVisible();

    // Bấm chọn nhanh chip +500.000 đ
    const chip500k = modal.getByRole('button', { name: '+500.000 đ' });
    await expect(chip500k).toBeVisible();
    await chip500k.click();

    // Kiểm tra ô input số tiền nhận giá trị 500000
    const amountInput = modal.getByLabel(/Số tiền nạp/i);
    await expect(amountInput).toHaveValue('500000');

    // Đóng modal
    await modal.getByRole('button', { name: 'Hủy bỏ' }).click();
    await expect(modal).toBeHidden();
  });

  test('TC-DRIV-05: Menu thao tác khác hiển thị đủ chức năng (Khóa, Hủy tư cách)', async ({ page }) => {
    const moreBtn = page.locator('.btn-dropdown-trigger').first();
    await moreBtn.click();

    // Kiểm tra các item trong menu
    await expect(page.getByText('Nạp tiền ví đối tác')).toBeVisible();
    const lockOrUnlock = page.locator('text=/Khóa tài khoản|Mở khóa tài khoản/');
    await expect(lockOrUnlock).toBeVisible();
    await expect(page.getByText('Hủy tư cách tài xế')).toBeVisible();

    // Click ra ngoài để đóng menu
    await page.keyboard.press('Escape');
  });
});

