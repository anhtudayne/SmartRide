/**
 * SmartRide — Unified Formatting Utilities
 *
 * Định dạng tiền tệ, ngày giờ, số điện thoại thống nhất cho toàn bộ app.
 */

/**
 * Format số tiền thành định dạng Việt Nam: "3.600.000 ₫"
 */
export function formatCurrency(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '0 ₫';
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '0 ₫';

  // Định dạng với dấu chấm phân cách hàng nghìn
  const parts = Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${parts} ₫`;
}

/**
 * Chuyển đổi timestamp/chuỗi ngày thành Date object an toàn
 */
function parseDate(input: string | number | Date | null | undefined): Date | null {
  if (!input) return null;
  const d = new Date(input);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Format ngày giờ đầy đủ: "15/11/2026 • 13:49"
 */
export function formatDateTime(input: string | number | Date | null | undefined): string {
  const d = parseDate(input);
  if (!d) return '--/--/----';

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  return `${day}/${month}/${year} • ${hours}:${minutes}`;
}

/**
 * Format chỉ ngày: "15/11/2026"
 */
export function formatDate(input: string | number | Date | null | undefined): string {
  const d = parseDate(input);
  if (!d) return '--/--/----';

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  return `${day}/${month}/${year}`;
}

/**
 * Format chỉ giờ: "13:49"
 */
export function formatTime(input: string | number | Date | null | undefined): string {
  const d = parseDate(input);
  if (!d) return '--:--';

  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  return `${hours}:${minutes}`;
}

/**
 * Format ngày tương đối theo nhóm thông báo hoặc lịch sử chuyến:
 * - "Hôm nay, 13:49"
 * - "Hôm qua, 09:15"
 * - "15/11/2026 • 13:49"
 */
export function formatRelativeDate(input: string | number | Date | null | undefined): string {
  const d = parseDate(input);
  if (!d) return '';

  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  const timeStr = formatTime(d);

  if (isToday) return `Hôm nay, ${timeStr}`;
  if (isYesterday) return `Hôm qua, ${timeStr}`;
  return `${formatDate(d)} • ${timeStr}`;
}

/**
 * Phân nhóm ngày cho danh sách thông báo: 'Hôm nay' | 'Hôm qua' | 'Trước đó'
 */
export function getDateGroup(input: string | number | Date | null | undefined): 'Hôm nay' | 'Hôm qua' | 'Trước đó' {
  const d = parseDate(input);
  if (!d) return 'Trước đó';

  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  if (isToday) return 'Hôm nay';

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  if (isYesterday) return 'Hôm qua';
  return 'Trước đó';
}
