export interface SystemConfigSeedItem {
  key: string;
  value: string;
  type: string;
  label: string;
}

export const SYSTEM_CONFIG_SEEDS: SystemConfigSeedItem[] = [
  {
    key: 'DELTA_A_FACTOR',
    value: '1.0',
    type: 'number',
    label: 'Hệ số tính biên độ đón: Delta_A = T_A * factor',
  },
  {
    key: 'DELTA_B_FACTOR',
    value: '1.0',
    type: 'number',
    label: 'Hệ số tính biên độ trả: Delta_B = T_B * factor',
  },
  {
    key: 'H_A_MIN',
    value: '45',
    type: 'number',
    label: 'Thời gian tối đa pha đón H_A tối thiểu (phút)',
  },
  {
    key: 'H_A_FACTOR',
    value: '3',
    type: 'number',
    label: 'Hệ số tính H_A = max(H_A_MIN, factor * T_A)',
  },
  {
    key: 'H_B_DEFAULT',
    value: '45',
    type: 'number',
    label: 'Thời gian tối đa pha trả H_B mặc định (phút)',
  },
  {
    key: 'RHO',
    value: '1.5',
    type: 'number',
    label: 'Hệ số giãn thời gian di chuyển của khách (rho)',
  },
  {
    key: 'SIGMA',
    value: '15',
    type: 'number',
    label: 'Thời gian đệm di chuyển cộng thêm (phút)',
  },
  {
    key: 'EPSILON_MINUS',
    value: '10',
    type: 'number',
    label: 'Biên độ cửa sổ đón sớm hơn ETA (phút)',
  },
  {
    key: 'EPSILON_PLUS',
    value: '15',
    type: 'number',
    label: 'Biên độ cửa sổ đón muộn hơn ETA (phút)',
  },
  {
    key: 'S_U_DEFAULT',
    value: '3',
    type: 'number',
    label: 'Thời gian dừng đón/trả mỗi điểm (phút)',
  },
  {
    key: 'ALPHA_FAST',
    value: '0.2',
    type: 'number',
    label: 'Trọng số alpha chế độ Nhanh nhất (tối thiểu detour)',
  },
  {
    key: 'ALPHA_BALANCED',
    value: '0.5',
    type: 'number',
    label: 'Trọng số alpha chế độ Cân bằng',
  },
  {
    key: 'ALPHA_PASSENGER_FIRST',
    value: '1.0',
    type: 'number',
    label: 'Trọng số alpha chế độ Ưu tiên hành khách',
  },
  {
    key: 'MATCHING_W1',
    value: '0.20',
    type: 'number',
    label: 'Trọng số điểm đến sớm S_arrive',
  },
  {
    key: 'MATCHING_W2',
    value: '0.20',
    type: 'number',
    label: 'Trọng số thời gian ngồi xe ngắn S_ride',
  },
  {
    key: 'MATCHING_W3',
    value: '0.15',
    type: 'number',
    label: 'Trọng số đón trả tận nơi S_door',
  },
  {
    key: 'MATCHING_W4',
    value: '0.10',
    type: 'number',
    label: 'Trọng số ít tự đi bộ/xe máy S_access',
  },
  {
    key: 'MATCHING_W5',
    value: '0.15',
    type: 'number',
    label: 'Trọng số giá cước tiết kiệm S_price',
  },
  {
    key: 'MATCHING_W6',
    value: '0.15',
    type: 'number',
    label: 'Trọng số điểm uy tín tài xế S_rating',
  },
  {
    key: 'MATCHING_W7',
    value: '0.05',
    type: 'number',
    label: 'Trọng số khởi hành gần giờ mong muốn S_depart',
  },
];
