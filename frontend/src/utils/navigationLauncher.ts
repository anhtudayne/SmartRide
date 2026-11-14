/**
 * SmartRide — External Voice Navigation Launcher (Sprint 6 Task 6.10)
 *
 * Hỗ trợ mở dẫn đường giọng nói (Turn-by-Turn Voice Navigation) cho Tài xế Ô tô
 * qua cả 2 ứng dụng bản đồ phổ biến nhất:
 * 1. Google Maps (chế độ lái xe ô tô `mode=d` / `directionsmode=driving`)
 * 2. Apple Maps (chế độ lái xe ô tô `dirflg=d` trên iOS)
 * Kèm fallback trình duyệt web an toàn nếu máy chưa cài app native.
 */

import { Alert, Linking, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export interface NavigationTarget {
  lat: number;
  lng: number;
  label?: string;
}

/**
 * Mở trực tiếp Google Maps ở chế độ dẫn đường lái xe ô tô
 */
export async function launchGoogleMapsNavigation(
  target: NavigationTarget,
): Promise<boolean> {
  const { lat, lng } = target;

  try {
    if (Platform.OS === 'android') {
      const androidScheme = `google.navigation:q=${lat},${lng}&mode=d`;
      const canOpen = await Linking.canOpenURL(androidScheme);
      if (canOpen) {
        await Linking.openURL(androidScheme);
        return true;
      }
    } else if (Platform.OS === 'ios') {
      const iosScheme = `comgooglemaps://?daddr=${lat},${lng}&directionsmode=driving`;
      const canOpen = await Linking.canOpenURL(iosScheme);
      if (canOpen) {
        await Linking.openURL(iosScheme);
        return true;
      }
    }

    // Fallback mở Google Maps Universal URL (tự động bật app Google Maps nếu có hoặc trình duyệt)
    const webFallback = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
    await Linking.openURL(webFallback);
    return true;
  } catch (err) {
    console.warn('[navigationLauncher] Error launching Google Maps:', err);
    return false;
  }
}

/**
 * Mở trực tiếp Apple Maps ở chế độ dẫn đường lái xe ô tô (iOS / macOS)
 */
export async function launchAppleMapsNavigation(
  target: NavigationTarget,
): Promise<boolean> {
  const { lat, lng, label } = target;
  const encodedLabel = label ? encodeURIComponent(label) : 'Điểm dừng kế tiếp';

  try {
    if (Platform.OS === 'ios') {
      const appleScheme = `maps://?daddr=${lat},${lng}&dirflg=d&q=${encodedLabel}`;
      const canOpen = await Linking.canOpenURL(appleScheme);
      if (canOpen) {
        await Linking.openURL(appleScheme);
        return true;
      }
    }

    const appleWebUrl = `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`;
    await Linking.openURL(appleWebUrl);
    return true;
  } catch (err) {
    console.warn('[navigationLauncher] Error launching Apple Maps:', err);
    return false;
  }
}

/**
 * Hiển thị hộp chọn thông minh cho phép Tài xế mở Google Maps hoặc Apple Maps
 * với toạ độ của điểm dừng kế tiếp (S_next).
 */
export function promptExternalNavigation(target: NavigationTarget): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

  const destinationTitle = target.label
    ? `Dẫn đường tới:\n${target.label}`
    : `Toạ độ: ${target.lat.toFixed(5)}, ${target.lng.toFixed(5)}`;

  if (Platform.OS === 'ios') {
    Alert.alert(
      'Dẫn đường giọng nói (Ô tô)',
      `${destinationTitle}\n\nChọn ứng dụng bản đồ để bật dẫn đường giọng nói chi tiết:`,
      [
        {
          text: 'Google Maps (Ô tô)',
          onPress: () => {
            void launchGoogleMapsNavigation(target);
          },
        },
        {
          text: 'Apple Maps (Ô tô)',
          onPress: () => {
            void launchAppleMapsNavigation(target);
          },
        },
        {
          text: 'Đóng',
          style: 'cancel',
        },
      ],
    );
  } else {
    Alert.alert(
      'Dẫn đường giọng nói (Ô tô)',
      `${destinationTitle}\n\nMở ứng dụng bản đồ để dẫn đường giọng nói tới điểm dừng này?`,
      [
        {
          text: 'Mở Google Maps',
          onPress: () => {
            void launchGoogleMapsNavigation(target);
          },
        },
        {
          text: 'Mở Apple Maps',
          onPress: () => {
            void launchAppleMapsNavigation(target);
          },
        },
        {
          text: 'Huỷ',
          style: 'cancel',
        },
      ],
    );
  }
}

