/**
 * SmartRide — CustomBottomSheet Component
 *
 * Bottom Sheet đa năng, chuẩn Grab/Be & Google Maps, hỗ trợ 2 chế độ:
 * 1. Vị trí cố định bên dưới (Collapsed): Chiều cao vừa vặn, người dùng có thể lướt danh sách
 *    bên trong khung cố định này mà không che mất bản đồ phía trên.
 * 2. Lướt lên cao (Expanded): Kéo lên cao để xem toàn bộ danh sách một cách thoải mái.
 *
 * Hỗ trợ:
 * - Kéo thả vuốt tay bằng PanResponder cực kỳ mượt mà 60fps
 * - Chạm vào Header/Handle để chuyển đổi nhanh giữa 2 trạng thái
 * - Khung footer cố định (chứa nút Quay lại / Tiếp tục)
 * - Tách biệt hoàn toàn với Map Camera, KHÔNG làm rung/zoom bản đồ khi kéo thả
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  PanResponder,
  TouchableOpacity,
  Dimensions,
  Platform,
  StyleProp,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Shadows } from '@/constants/shadows';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

export interface CustomBottomSheetProps {
  /**
   * 2 vị trí snap: [chiều_cao_cố_định_dưới, chiều_cao_lướt_lên_cao]
   * Mặc định: [280, SCREEN_HEIGHT * 0.72]
   */
  snapPoints?: [number, number];
  /**
   * Vị trí ban đầu: 0 (Cố định dưới) hoặc 1 (Lướt lên cao)
   * Mặc định: 0
   */
  initialIndex?: 0 | 1;
  /**
   * Render tiêu đề / header tùy chỉnh
   */
  renderHeader?: (isExpanded: boolean, toggleSnap: () => void) => React.ReactNode;
  /**
   * Nội dung danh sách bên trong (ScrollView / FlatList)
   */
  children: React.ReactNode;
  /**
   * Footer cố định ở đáy sheet (nút Tiếp tục, Quay lại)
   */
  renderFooter?: () => React.ReactNode;
  /**
   * Callback khi chuyển đổi trạng thái snap
   */
  onSnapChange?: (isExpanded: boolean) => void;
  /**
   * Style bổ sung cho container
   */
  style?: StyleProp<ViewStyle>;
}

export const CustomBottomSheet: React.FC<CustomBottomSheetProps> = ({
  snapPoints = [280, Math.round(SCREEN_HEIGHT * 0.72)],
  initialIndex = 0,
  renderHeader,
  children,
  renderFooter,
  onSnapChange,
  style,
}) => {
  const insets = useSafeAreaInsets();
  const [collapsedHeight, expandedHeight] = snapPoints;
  const [isExpanded, setIsExpanded] = useState(initialIndex === 1);

  // Animated Height
  const currentHeight = useRef(initialIndex === 1 ? expandedHeight : collapsedHeight);
  const animatedHeight = useRef(new Animated.Value(currentHeight.current)).current;

  // Cập nhật khi initialIndex thay đổi từ bên ngoài
  useEffect(() => {
    const targetH = initialIndex === 1 ? expandedHeight : collapsedHeight;
    setIsExpanded(initialIndex === 1);
    currentHeight.current = targetH;
    Animated.spring(animatedHeight, {
      toValue: targetH,
      useNativeDriver: false,
      friction: 8,
      tension: 65,
    }).start();
  }, [initialIndex, collapsedHeight, expandedHeight]);

  // Chuyển đổi snap point
  const snapTo = useCallback(
    (expanded: boolean) => {
      const targetH = expanded ? expandedHeight : collapsedHeight;
      setIsExpanded(expanded);
      currentHeight.current = targetH;
      onSnapChange?.(expanded);

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      Animated.spring(animatedHeight, {
        toValue: targetH,
        useNativeDriver: false,
        friction: 8,
        tension: 65,
      }).start();
    },
    [collapsedHeight, expandedHeight, onSnapChange]
  );

  const toggleSnap = useCallback(() => {
    snapTo(!isExpanded);
  }, [isExpanded, snapTo]);

  // PanResponder cho thanh kéo Handle Bar & Header
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        const baseH = isExpanded ? expandedHeight : collapsedHeight;
        const newH = baseH - gestureState.dy;
        // Giới hạn trong khoảng đàn hồi
        if (newH >= collapsedHeight - 40 && newH <= expandedHeight + 40) {
          animatedHeight.setValue(newH);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy < -35 || gestureState.vy < -0.35) {
          // Vuốt lên -> Lướt lên cao
          snapTo(true);
        } else if (gestureState.dy > 35 || gestureState.vy > 0.35) {
          // Vuốt xuống -> Vị trí cố định bên dưới
          snapTo(false);
        } else {
          // Không đủ lực -> Trở lại trạng thái hiện tại
          snapTo(isExpanded);
        }
      },
    })
  ).current;

  return (
    <Animated.View style={[styles.bottomSheet, { height: animatedHeight }, style]}>
      {/* ─── Thanh kéo (Drag Handle Bar) ─── */}
      <View style={styles.handleContainer} {...panResponder.panHandlers}>
        <View style={styles.handleBar} />
      </View>

      {/* ─── Header ─── */}
      {renderHeader ? (
        <View {...panResponder.panHandlers}>
          {renderHeader(isExpanded, toggleSnap)}
        </View>
      ) : (
        <TouchableOpacity
          style={styles.defaultHeader}
          onPress={toggleSnap}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isExpanded ? 'chevron-down' : 'chevron-up'}
            size={20}
            color="#9CA3AF"
          />
        </TouchableOpacity>
      )}

      {/* ─── Nội dung danh sách (Có thể lướt ở cả 2 vị trí) ─── */}
      <View style={styles.bodyContainer}>
        {children}
      </View>

      {/* ─── Footer cố định ở đáy ─── */}
      {renderFooter && (
        <View style={[styles.footerContainer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {renderFooter()}
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  bottomSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16, // 16px vuông vức chuẩn
    borderTopRightRadius: 16,
    ...Shadows.md,
    elevation: 10,
    zIndex: 100,
    overflow: 'hidden',
  },
  handleContainer: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#94A3B8', // Tay kéo rõ ràng sắc nét
  },
  defaultHeader: {
    alignItems: 'center',
    paddingBottom: 6,
  },
  bodyContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  footerContainer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
});
