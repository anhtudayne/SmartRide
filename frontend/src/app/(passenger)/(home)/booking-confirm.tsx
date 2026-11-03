/**
 * SmartRide — Screen 3.14b: Booking Confirm fallback/redirect
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';

export default function BookingConfirmScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Xác nhận đặt chuyến</Text>
      <TouchableOpacity
        style={styles.btn}
        onPress={() => router.replace('/(passenger)/trips')}
      >
        <Text style={styles.btnText}>Xem Chuyến Đi Của Tôi</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    marginBottom: 20,
  },
  btn: {
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  btnText: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
});
