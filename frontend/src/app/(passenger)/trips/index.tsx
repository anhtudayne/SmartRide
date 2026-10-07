import { View, Text, StyleSheet } from 'react-native';
import { ScreenWrapper } from '@/components/common';
import { Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';

export default function TripsScreen() {
  return (
    <ScreenWrapper>
      <View style={styles.container}>
        <Text style={styles.emoji}>🗺️</Text>
        <Text style={styles.title}>Chuyến đi của bạn</Text>
        <Text style={styles.subtitle}>Sẽ hoàn thiện ở Stage 3</Text>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emoji: { fontSize: 64 },
  title: { fontFamily: FontFamily.semiBold, fontSize: FontSize.h3, color: Colors.neutral[900] },
  subtitle: { fontFamily: FontFamily.regular, fontSize: FontSize.bodyMd, color: Colors.neutral[600] },
});
