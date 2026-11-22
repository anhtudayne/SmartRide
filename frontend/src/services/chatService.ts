import { api } from './api';

export interface ChatMessageItem {
  id: number;
  bookingId: number;
  senderId: number;
  receiverId: number;
  content: string;
  isRead: boolean;
  sentAt: string;
}

export interface ChatPartnerInfo {
  id: number;
  name: string;
  avatarUrl?: string;
  phone?: string;
  role: 'DRIVER' | 'PASSENGER';
  vehicleLabel?: string;
}

export interface ChatConversationData {
  bookingId: number;
  tripId: number;
  partner: ChatPartnerInfo;
  messages: ChatMessageItem[];
}

export const chatService = {
  /**
   * Lấy lịch sử tin nhắn & thông tin đối phương của booking
   */
  async getMessages(bookingId: number): Promise<ChatConversationData> {
    const res = await api.get(`/chat/booking/${bookingId}`);
    return res.data?.data ?? res.data;
  },

  /**
   * Gửi tin nhắn mới trong booking
   */
  async sendMessage(bookingId: number, content: string): Promise<ChatMessageItem> {
    const res = await api.post(`/chat/booking/${bookingId}`, { content });
    return res.data?.data ?? res.data;
  },
};
