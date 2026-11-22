import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  Linking,
  ScrollView,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  PaperPlaneRight,
  Phone,
  ShieldCheck,
  ChatCircleDots,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { chatService, ChatMessageItem, ChatPartnerInfo } from '@/services/chatService';
import { useAuthStore } from '@/stores/useAuthStore';

const PASSENGER_QUICK_TEMPLATES = [
  'Tôi đã có mặt tại điểm đón 👋',
  'Bác tài đang ở đâu rồi ạ? 🚗',
  'Xe đến thì nháy máy giúp tôi nhé 📞',
  'Tôi mang 1 vali nhỏ & balo 🧳',
  'Tôi đợi trước số nhà / sảnh 🏠',
];

const DRIVER_QUICK_TEMPLATES = [
  'Tôi đang di chuyển đến điểm đón 🚗',
  'Tôi đã tới nơi, bạn ra xe nhé! 📍',
  'Đường hơi đông, chờ tôi 2-3 phút nhé ⏳',
  'Xe đã bật đèn khẩn cấp trước cửa 🚨',
  'Tôi đã thấy bạn rồi nhé 👍',
];

interface QuickChatModalProps {
  visible: boolean;
  onClose: () => void;
  bookingId: number | null;
  initialPartnerName?: string;
  initialPartnerPhone?: string;
  initialRole?: 'DRIVER' | 'PASSENGER';
  vehicleLabel?: string;
}

export const QuickChatModal: React.FC<QuickChatModalProps> = ({
  visible,
  onClose,
  bookingId,
  initialPartnerName,
  initialPartnerPhone,
  initialRole = 'DRIVER',
  vehicleLabel,
}) => {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const { user, role } = useAuthStore();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [partner, setPartner] = useState<ChatPartnerInfo | null>(null);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isPassengerUser = role === 'PASSENGER' || initialRole === 'DRIVER';
  const quickTemplates = isPassengerUser ? PASSENGER_QUICK_TEMPLATES : DRIVER_QUICK_TEMPLATES;

  const partnerDisplayName = partner?.name || initialPartnerName || (isPassengerUser ? 'Tài xế' : 'Hành khách');
  const partnerDisplayPhone = partner?.phone || initialPartnerPhone;
  const partnerDisplayVehicle = partner?.vehicleLabel || vehicleLabel;

  // Lắng nghe kích thước bàn phím chính xác trên Android & iOS
  useEffect(() => {
    const onShow = (e: any) => {
      const h = e?.endCoordinates?.height || 0;
      setKeyboardHeight(h);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    };

    const onHide = () => {
      setKeyboardHeight(0);
    };

    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      onShow,
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      onHide,
    );

    const willShowSub = Keyboard.addListener('keyboardWillShow', onShow);
    const willHideSub = Keyboard.addListener('keyboardWillHide', onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
      willShowSub.remove();
      willHideSub.remove();
    };
  }, []);

  const fetchMessages = useCallback(async (silent = false) => {
    if (!bookingId) return;
    if (!silent) setIsLoading(true);
    try {
      const data = await chatService.getMessages(bookingId);
      if (data) {
        setMessages(data.messages || []);
        if (data.partner) {
          setPartner(data.partner);
        }
      }
    } catch (err: any) {
      if (!silent) {
        console.warn('[QuickChatModal] fetchMessages error:', err?.message);
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (visible && bookingId) {
      fetchMessages(false);
      pollingRef.current = setInterval(() => {
        fetchMessages(true);
      }, 3000);
    } else {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
      setMessages([]);
      setInputText('');
      setKeyboardHeight(0);
    }

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [visible, bookingId, fetchMessages]);

  const handleSend = async (textToSend?: string) => {
    const content = (textToSend ?? inputText).trim();
    if (!content || !bookingId || isSending) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInputText('');
    setIsSending(true);

    // Optimistic update
    const optimisticMsg: ChatMessageItem = {
      id: Date.now(),
      bookingId,
      senderId: user?.id || 0,
      receiverId: partner?.id || 0,
      content,
      isRead: false,
      sentAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const created = await chatService.sendMessage(bookingId, content);
      if (created) {
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticMsg.id ? created : m)),
        );
      }
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể gửi tin nhắn',
        text2: err?.response?.data?.message || 'Vui lòng kiểm tra lại kết nối mạng.',
      });
      // Revert optimistic message
      setMessages((prev) => prev.filter((m) => m.id !== optimisticMsg.id));
    } finally {
      setIsSending(false);
    }
  };

  const handleCall = () => {
    if (!partnerDisplayPhone) {
      Toast.show({
        type: 'info',
        text1: 'Chưa có số điện thoại',
        text2: `Không tìm thấy số điện thoại của ${partnerDisplayName}`,
      });
      return;
    }
    Haptics.selectionAsync();
    Linking.openURL(`tel:${partnerDisplayPhone}`).catch(() => {
      Toast.show({
        type: 'info',
        text1: `Liên hệ ${partnerDisplayName}`,
        text2: `Số điện thoại: ${partnerDisplayPhone}`,
      });
    });
  };

  const formatMessageTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      return '';
    }
  };

  const canSend = inputText.trim().length > 0;
  const isKeyboardActive = keyboardHeight > 0;

  // Tính khoảng nâng trên Android khi bàn phím mở
  const androidBottomMargin = isKeyboardActive
    ? keyboardHeight + (insets.bottom > 0 ? insets.bottom : 0) + 8
    : 0;

  // Chiều cao modal: cố định 540px khi đóng bàn phím để có trọn không gian xem tin nhắn
  // và co dãn linh hoạt vừa khít khoảng trống còn lại khi mở bàn phím
  const sheetHeight = isKeyboardActive
    ? Math.max(260, screenHeight - androidBottomMargin - insets.top - 16)
    : Math.min(screenHeight * 0.72, 540);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />

        <View
          style={[
            styles.sheetContainer,
            {
              height: sheetHeight,
              marginBottom: Platform.OS === 'android' ? androidBottomMargin : 0,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.partnerInfoRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {partnerDisplayName.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.partnerName} numberOfLines={1}>
                    {partnerDisplayName}
                  </Text>
                  <ShieldCheck size={16} color={BRAND_COLOR} weight="fill" />
                </View>
                <Text style={styles.partnerRoleText} numberOfLines={1}>
                  {isPassengerUser
                    ? (partnerDisplayVehicle || 'Tài xế chuyến đi')
                    : 'Hành khách đặt chuyến'}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {partnerDisplayPhone ? (
                <Pressable
                  style={styles.actionCircleBtn}
                  onPress={handleCall}
                  hitSlop={8}
                >
                  <Phone size={17} color={BRAND_COLOR} weight="fill" />
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.actionCircleBtn, styles.closeBtn]}
                onPress={() => {
                  Haptics.selectionAsync();
                  Keyboard.dismiss();
                  onClose();
                }}
                hitSlop={8}
              >
                <X size={17} color={Colors.neutral[700]} weight="bold" />
              </Pressable>
            </View>
          </View>

          {/* Message List */}
          <View style={styles.body}>
            {isLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={BRAND_COLOR} />
                <Text style={styles.loadingText}>Đang tải cuộc trò chuyện...</Text>
              </View>
            ) : messages.length === 0 ? (
              <Pressable
                style={styles.emptyBox}
                onPress={() => Keyboard.dismiss()}
              >
                <View style={styles.emptyIconCircle}>
                  <ChatCircleDots size={28} color={BRAND_COLOR} weight="duotone" />
                </View>
                <Text style={styles.emptyTitle}>Trò chuyện nhanh</Text>
                <Text style={styles.emptySubtitle}>
                  Nhập tin nhắn hoặc chọn gợi ý nhanh bên dưới để trao đổi với {partnerDisplayName}.
                </Text>
              </Pressable>
            ) : (
              <FlatList
                ref={flatListRef}
                data={messages}
                keyExtractor={(item) => String(item.id)}
                contentContainerStyle={styles.messageList}
                showsVerticalScrollIndicator={false}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() =>
                  flatListRef.current?.scrollToEnd({ animated: true })
                }
                onLayout={() =>
                  flatListRef.current?.scrollToEnd({ animated: false })
                }
                renderItem={({ item }) => {
                  const isMe = Number(item.senderId) === Number(user?.id);
                  return (
                    <View
                      style={[
                        styles.messageRow,
                        isMe ? styles.messageRowMe : styles.messageRowPartner,
                      ]}
                    >
                      <View
                        style={[
                          styles.bubble,
                          isMe ? styles.bubbleMe : styles.bubblePartner,
                        ]}
                      >
                        <Text
                          style={[
                            styles.messageContent,
                            isMe ? styles.messageContentMe : styles.messageContentPartner,
                          ]}
                        >
                          {item.content}
                        </Text>
                        <View style={styles.timeRow}>
                          <Text
                            style={[
                              styles.messageTime,
                              isMe ? styles.messageTimeMe : styles.messageTimePartner,
                            ]}
                          >
                            {formatMessageTime(item.sentAt)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                }}
              />
            )}
          </View>

          {/* Quick Suggestions Chips — Hiển thị khi chưa mở bàn phím để ưu tiên không gian */}
          {!isKeyboardActive && (
            <View style={styles.suggestionsWrapper}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.suggestionsScroll}
                keyboardShouldPersistTaps="handled"
              >
                {quickTemplates.map((template, idx) => (
                  <Pressable
                    key={idx}
                    style={styles.templateChip}
                    onPress={() => handleSend(template)}
                  >
                    <Text style={styles.templateText}>{template}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Modern Bottom Input Bar with Safe Area Insets */}
          <View
            style={[
              styles.footer,
              {
                paddingBottom: isKeyboardActive
                  ? 10
                  : Math.max(insets.bottom, 12),
              },
            ]}
          >
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.input}
                value={inputText}
                onChangeText={setInputText}
                placeholder="Nhập tin nhắn..."
                placeholderTextColor="#94A3B8"
                multiline={false}
                returnKeyType="send"
                textAlignVertical="center"
                onSubmitEditing={() => handleSend()}
              />
            </View>

            <Pressable
              style={[
                styles.sendBtn,
                canSend ? styles.sendBtnActive : styles.sendBtnDisabled,
              ]}
              onPress={() => handleSend()}
              disabled={!canSend || isSending}
              hitSlop={6}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <PaperPlaneRight
                  size={18}
                  color={canSend ? '#FFFFFF' : '#94A3B8'}
                  weight="fill"
                />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    marginTop: 30,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    flexDirection: 'column',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  partnerInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: BRAND_COLOR,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  partnerName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#0F172A',
  },
  partnerRoleText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: '#64748B',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    backgroundColor: '#F1F5F9',
  },
  body: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[500],
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 16,
    gap: 6,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#1E293B',
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
  },
  messageList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  messageRow: {
    flexDirection: 'row',
    width: '100%',
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  messageRowPartner: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe: {
    backgroundColor: BRAND_COLOR,
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  messageContent: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    lineHeight: 20,
  },
  messageContentMe: {
    color: '#FFFFFF',
  },
  messageContentPartner: {
    color: '#0F172A',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  messageTime: {
    fontFamily: FontFamily.regular,
    fontSize: 10,
  },
  messageTimeMe: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  messageTimePartner: {
    color: '#94A3B8',
  },
  suggestionsWrapper: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  suggestionsScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  templateChip: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  templateText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#166534',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10,
  },
  inputContainer: {
    flex: 1,
    height: 44,
    backgroundColor: '#F8FAFC',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  input: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: '#0F172A',
    paddingVertical: 0,
    height: '100%',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnActive: {
    backgroundColor: BRAND_COLOR,
    shadowColor: BRAND_COLOR,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  sendBtnDisabled: {
    backgroundColor: '#F1F5F9',
  },
});
