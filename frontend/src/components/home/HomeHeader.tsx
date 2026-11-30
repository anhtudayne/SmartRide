/**
 * SmartRide — HomeHeader Component
 *
 * Header Gradient Cyan -> Emerald bo góc đồng bộ với Profile, Chuyến đi và Tìm kiếm:
 * - Avatar viền trắng + lời chào theo khung giờ + tên gọn (tự lọc phần trong ngoặc như "(Hành khách)")
 * - Badge vị trí dạng kính mờ
 * - Nút thông báo kính mờ kèm badge số chưa đọc + hiệu ứng nhấn mượt
 * - Khoảng đệm dưới để thẻ SearchBarButton nổi gối lên đường cong header
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Bell, MapPin } from 'phosphor-react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Colors } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';

interface HomeHeaderProps {
  userName: string;
  location?: string;
  avatarUrl?: string;
  unreadCount: number;
  topInset?: number;
  onBellPress: () => void;
  onAvatarPress: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Chào buổi sáng';
  if (hour >= 12 && hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function sanitizeDisplayName(rawName: string): {
  firstName: string;
  initial: string;
} {
  const cleaned = (rawName || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { firstName: 'Bạn', initial: 'B' };
  }
  const parts = cleaned.split(' ').filter(Boolean);
  const firstName = parts[parts.length - 1] || cleaned;
  const initial = firstName.charAt(0).toUpperCase();
  return { firstName, initial };
}

export default function HomeHeader({
  userName,
  location = 'TP. Hồ Chí Minh',
  avatarUrl,
  unreadCount,
  topInset = 0,
  onBellPress,
  onAvatarPress,
}: HomeHeaderProps) {
  const bellScale = useSharedValue(1);
  const { firstName, initial } = sanitizeDisplayName(userName);
  const timeGreeting = getTimeGreeting();

  const bellAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bellScale.value }],
  }));

  return (
    <LinearGradient
      colors={['#009EFD', '#12C9B4', '#2AF598']}
      locations={[0, 0.55, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.headerGradient,
        { paddingTop: topInset + Spacing.sm },
      ]}
    >
      {/* Lớp họa tiết vòng sáng nhẹ tạo chiều sâu hiện đại */}
      <View style={styles.orbTopRight} pointerEvents="none" />
      <View style={styles.orbBottomLeft} pointerEvents="none" />

      <View style={styles.topRow}>
        {/* Avatar + Lời chào */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onAvatarPress();
          }}
          style={({ pressed }) => [
            styles.leftSection,
            pressed && { opacity: 0.88 },
          ]}
        >
          <View style={styles.avatarWrap}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>{initial}</Text>
              </View>
            )}
            <View style={styles.onlineDot} />
          </View>

          <View style={styles.greetingCol}>
            <Text style={styles.subGreeting}>{timeGreeting}</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {firstName}
            </Text>
            <View style={styles.locationPill}>
              <MapPin size={11} color="#FFFFFF" weight="fill" />
              <Text style={styles.locationText} numberOfLines={1}>
                {location}
              </Text>
            </View>
          </View>
        </Pressable>

        {/* Nút chuông thông báo kính mờ */}
        <Animated.View style={bellAnimStyle}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              onBellPress();
            }}
            onPressIn={() => {
              bellScale.value = withSpring(0.92, { damping: 16 });
            }}
            onPressOut={() => {
              bellScale.value = withSpring(1, { damping: 16 });
            }}
            style={styles.bellButton}
            hitSlop={8}
            accessibilityLabel="Thông báo"
          >
            <Bell size={22} color="#FFFFFF" weight="bold" />
            {unreadCount > 0 && (
              <Animated.View entering={FadeIn.duration(250)} style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </Animated.View>
            )}
          </Pressable>
        </Animated.View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  headerGradient: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 56,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 7,
  },
  orbTopRight: {
    position: 'absolute',
    top: -36,
    right: -24,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: -48,
    left: -28,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 4,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 13,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarImg: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  avatarFallback: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#FFFFFF',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  greetingCol: {
    flex: 1,
    gap: 2,
  },
  subGreeting: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  userName: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#FFFFFF',
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  locationText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.error.main,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#FFFFFF',
    lineHeight: 12,
  },
});
