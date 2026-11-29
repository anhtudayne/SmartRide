/**
 * SmartRide — Metadata dùng chung cho Chính sách hành lý (LuggagePolicy)
 * Đồng bộ 1-1 với Prisma enum LuggagePolicy trên Backend.
 */

export type LuggagePolicyType =
  | 'NONE'
  | 'SMALL_ONLY'
  | 'MEDIUM_SUITCASE'
  | 'LARGE_LUGGAGE'
  | 'ANY';

export interface LuggagePolicyMeta {
  value: LuggagePolicyType;
  label: string;
  shortLabel: string;
  desc: string;
  detailDesc: string;
}

export const LUGGAGE_POLICY_LIST: LuggagePolicyMeta[] = [
  {
    value: 'NONE',
    label: 'Không nhận hành lý lớn',
    shortLabel: 'Không nhận',
    desc: 'Chỉ đồ cá nhân gọn nhẹ',
    detailDesc: 'Chỉ mang theo vật dụng cá nhân nhỏ gọn cầm tay (không gửi cốp).',
  },
  {
    value: 'SMALL_ONLY',
    label: 'Hành lý xách tay',
    shortLabel: 'Xách tay (≤7kg)',
    desc: 'Balo, túi xách ≤ 7kg',
    detailDesc: 'Tối đa 1 balo hoặc túi xách tay gọn nhẹ dưới 7kg mỗi hành khách.',
  },
  {
    value: 'MEDIUM_SUITCASE',
    label: 'Vali cỡ vừa',
    shortLabel: 'Vali vừa (≤20kg)',
    desc: '1 vali ≤ 20kg + túi xách',
    detailDesc: '1 kiện hành lý xách tay + 1 vali cỡ trung tiêu chuẩn (dưới 20kg).',
  },
  {
    value: 'LARGE_LUGGAGE',
    label: 'Vali lớn / Nhiều kiện',
    shortLabel: 'Vali lớn / Cốp rộng',
    desc: 'Cốp rộng, nhận hành lý lớn',
    detailDesc: 'Xe cốp rộng, hỗ trợ vali cỡ lớn (25–30kg) hoặc nhiều kiện hành lý.',
  },
  {
    value: 'ANY',
    label: 'Linh hoạt mọi loại',
    shortLabel: 'Linh hoạt',
    desc: 'Thoải mái, trao đổi tài xế',
    detailDesc: 'Chấp nhận đa dạng hành lý (kể cả hàng cồng kềnh), vui lòng ghi chú hoặc trao đổi trước với tài xế.',
  },
];

export const LUGGAGE_POLICY_MAP: Record<LuggagePolicyType, LuggagePolicyMeta> =
  LUGGAGE_POLICY_LIST.reduce((acc, item) => {
    acc[item.value] = item;
    return acc;
  }, {} as Record<LuggagePolicyType, LuggagePolicyMeta>);

export function getLuggagePolicyMeta(policy?: string | null): LuggagePolicyMeta {
  if (policy && policy in LUGGAGE_POLICY_MAP) {
    return LUGGAGE_POLICY_MAP[policy as LuggagePolicyType];
  }
  return LUGGAGE_POLICY_MAP.SMALL_ONLY;
}
