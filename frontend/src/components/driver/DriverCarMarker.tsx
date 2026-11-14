/**
 * SmartRide — Custom Driver Car Marker (Sprint 6 Task 6.7)
 *
 * Marker xe ô tô của Tài xế trên bản đồ dẫn đường:
 * - Icon ô tô nổi bật màu xanh ngọc `#00B37D` với viền trắng & vòng phát sáng
 * - Xoay theo góc hướng di chuyển `heading` (0 - 360 độ)
 * - Gắn thẻ biển số xe phía dưới (ví dụ: `76A-123.45` hoặc `43A-12345`) giống hệt thiết kế mẫu
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Car, NavigationArrow } from 'phosphor-react-native';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';

interface DriverCarMarkerProps {
  heading?: number;
  licensePlate?: string;
}

export const DriverCarMarker = React.memo(function DriverCarMarker({
  heading = 0,
  licensePlate = '76A-123.45',
}: DriverCarMarkerProps) {
  const safeHeading = Number.isFinite(heading) ? Math.round(heading) : 0;

  return (
    <View style={styles.wrapper} pointerEvents="none">
      {/* Vòng hào quang xanh ngọc xung quanh xe */}
      <View style={styles.pulseAura}>
        {/* Vòng tròn chính của xe xoay theo hướng di chuyển */}
        <View
          style={[
            styles.carCircle,
            { transform: [{ rotate: `${safeHeading}deg` }] },
          ]}
        >
          <View style={styles.directionPointer}>
            <NavigationArrow
              size={10}
              color="#FFFFFF"
              weight="fill"
              style={{ transform: [{ rotate: '-45deg' }] }}
            />
          </View>
          <Car size={20} color="#FFFFFF" weight="fill" />
        </View>
      </View>

      {/* Nhãn biển số xe đen chữ trắng nổi bật phía dưới */}
      {Boolean(licensePlate) && (
        <View style={styles.plateTag}>
          <Text style={styles.plateText} numberOfLines={1}>
            {licensePlate}
          </Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseAura: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0, 179, 125, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 125, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BRAND_COLOR,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 6,
  },
  directionPointer: {
    position: 'absolute',
    top: -3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateTag: {
    marginTop: -4,
    backgroundColor: '#0B1120',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  plateText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
});

