/**
 * SmartRide — Global Chat Store
 *
 * Cho phép kích hoạt mở room chat từ bất kỳ đâu trong app:
 * - Khi người dùng bấm vào push Toast notification có tin nhắn mới
 * - Khi người dùng bấm vào item thông báo tin nhắn trong màn hình Notifications
 * - Khi người dùng bấm nút chat ở màn hình hành khách hoặc tài xế
 */

import { create } from 'zustand';

export interface ChatOpenParams {
  bookingId: number;
  partnerName?: string;
  partnerPhone?: string;
  initialRole?: 'DRIVER' | 'PASSENGER';
  vehicleLabel?: string;
}

interface ChatStoreState {
  isOpen: boolean;
  bookingId: number | null;
  partnerName?: string;
  partnerPhone?: string;
  initialRole?: 'DRIVER' | 'PASSENGER';
  vehicleLabel?: string;
  openChat: (params: ChatOpenParams) => void;
  closeChat: () => void;
}

export const useChatStore = create<ChatStoreState>((set) => ({
  isOpen: false,
  bookingId: null,
  partnerName: undefined,
  partnerPhone: undefined,
  initialRole: 'DRIVER',
  vehicleLabel: undefined,
  openChat: (params) =>
    set({
      isOpen: true,
      bookingId: params.bookingId,
      partnerName: params.partnerName,
      partnerPhone: params.partnerPhone,
      initialRole: params.initialRole ?? 'DRIVER',
      vehicleLabel: params.vehicleLabel,
    }),
  closeChat: () =>
    set({
      isOpen: false,
      bookingId: null,
      partnerName: undefined,
      partnerPhone: undefined,
    }),
}));
