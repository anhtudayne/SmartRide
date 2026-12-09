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
    value: '2',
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
    label: 'Trọng số đi vòng tài xế S1 (Driver Detour)',
  },
  {
    key: 'MATCHING_W2',
    value: '0.20',
    type: 'number',
    label: 'Trọng số thời gian trên xe hành khách S2 (Passenger In-Vehicle)',
  },
  {
    key: 'MATCHING_W3',
    value: '0.20',
    type: 'number',
    label: 'Trọng số giá cước tiết kiệm S3 (Price)',
  },
  {
    key: 'MATCHING_W4',
    value: '0.15',
    type: 'number',
    label: 'Trọng số tiện ích đón trả tận nơi S4 (Convenience)',
  },
  {
    key: 'MATCHING_W5',
    value: '0.10',
    type: 'number',
    label: 'Trọng số đánh giá & kinh nghiệm tài xế S5 (Driver Rating)',
  },
  {
    key: 'MATCHING_W6',
    value: '0.10',
    type: 'number',
    label: 'Trọng số khớp giờ xuất phát mong muốn S6 (Departure Alignment)',
  },
  {
    key: 'MATCHING_W7',
    value: '0.05',
    type: 'number',
    label: 'Trọng số tỷ lệ lấp đầy ghế S7 (Seat Utilization)',
  },
  {
    key: 'PLATFORM_FEE_RATE',
    value: '0.10',
    type: 'number',
    label: 'Tỷ lệ phí nền tảng khấu trừ từ doanh thu chuyến đi của tài xế (0.10 = 10%)',
  },
  {
    key: 'EN_ROUTE_CORRIDOR_METERS',
    value: '20000',
    type: 'number',
    label: 'Bán kính hành lang Đón/Trả dọc tuyến (mét), mặc định 20000m = 20km',
  },
];
