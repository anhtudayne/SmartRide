export type PayoutStatus = 'PENDING' | 'COMPLETED' | 'REJECTED';
export type StatusFilter = 'ALL' | PayoutStatus;

export interface PayoutSummary {
  pendingCount: number;
  pendingAmount: number;
  completedCount: number;
  completedAmount: number;
  rejectedCount: number;
  rejectedAmount: number;
}

export interface PayoutBaseItem {
  id: number;
  requestCode: string;
  amount: number;
  bankName: string;
  bankAccount: string;
  accountHolder: string;
  bankBin?: string;
  status: PayoutStatus;
  adminNote?: string;
  transferRef?: string;
  bulkExportedAt?: string | null;
  createdAt: string;
  processedAt?: string;
  transferContent: string;
}

interface BankMetadata {
  logoCode: string;
  qrId: string;
  aliases: string[];
}

const BANK_REGISTRY: BankMetadata[] = [
  { logoCode: 'VCB', qrId: 'vietcombank', aliases: ['vcb', 'vietcombank', '970436'] },
  { logoCode: 'MB', qrId: 'mbbank', aliases: ['mb', 'mbbank', '970422'] },
  { logoCode: 'TCB', qrId: 'techcombank', aliases: ['tcb', 'techcombank', '970407'] },
  { logoCode: 'BIDV', qrId: 'bidv', aliases: ['bidv', '970418'] },
  { logoCode: 'ICB', qrId: 'vietinbank', aliases: ['icb', 'vietin', 'vietinbank', '970415'] },
  { logoCode: 'ACB', qrId: 'acb', aliases: ['acb', '970416'] },
  { logoCode: 'TPB', qrId: 'tpbank', aliases: ['tpb', 'tpbank', '970423'] },
  { logoCode: 'VPB', qrId: 'vpbank', aliases: ['vpb', 'vpbank', '970432'] },
  { logoCode: 'VBA', qrId: 'vba', aliases: ['agribank', 'vba', '970405'] },
  { logoCode: 'STB', qrId: 'sacombank', aliases: ['stb', 'sacombank', '970403'] },
  { logoCode: 'HDB', qrId: 'hdbank', aliases: ['hdbank', 'hdb', '970437'] },
  { logoCode: 'OCB', qrId: 'ocb', aliases: ['ocb', '970448'] },
  { logoCode: 'SHB', qrId: 'shb', aliases: ['shb', '970443'] },
  { logoCode: 'VIB', qrId: 'vib', aliases: ['vib', '970441'] },
];

const BANK_BY_KEY = new Map<string, BankMetadata>(
  BANK_REGISTRY.flatMap((entry) => entry.aliases.map((alias) => [alias, entry] as const)),
);

function findBankMetadata(bankName?: string, bankBin?: string): BankMetadata | undefined {
  if (bankBin) {
    const byBin = BANK_BY_KEY.get(bankBin);
    if (byBin) return byBin;
  }
  if (!bankName) return undefined;
  const lower = bankName.toLowerCase();
  const clean = lower.replace(/[^a-z0-9]/g, '');
  return BANK_BY_KEY.get(clean) ?? BANK_BY_KEY.get(lower);
}

export function getBankLogo(bankName?: string, bankBin?: string): string | null {
  const entry = findBankMetadata(bankName, bankBin);
  return entry ? `https://cdn.vietqr.io/img/${entry.logoCode}.png` : null;
}

export function getBankQrId(bankName?: string, bankBin?: string): string {
  const entry = findBankMetadata(bankName, bankBin);
  if (entry) return entry.qrId;
  if (!bankName) return 'vietcombank';
  const clean = bankName.toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean || 'vietcombank';
}

export function formatVND(amount: number): string {
  return (amount || 0).toLocaleString('vi-VN') + ' ₫';
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

export function downloadCsvContent(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
