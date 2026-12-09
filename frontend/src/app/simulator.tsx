/**
 * SmartRide — Màn hình Test Simulator R5 (Sprint 6 Task 6.14)
 *
 * Màn hình dành riêng cho QA / Developer để mô phỏng GPS realtime,
 * kiểm thử thanh tiến trình % & đếm ngược ETA trên màn hình Hành khách,
 * cũng như kiểm thử các kịch bản Geofence (<200m), No-Show Cascade, Offline Fallback.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import GpsSimulationController from '@/components/dev/GpsSimulationController';
import { getDriverTrips, DriverTrip } from '@/services/driverService';

export default function SimulatorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tripId?: string }>();

  const [selectedTripId, setSelectedTripId] = useState<number>(
    Number(params.tripId) > 0 ? Number(params.tripId) : 1,
  );
  const [customTripInput, setCustomTripInput] = useState<string>(
    String(Number(params.tripId) > 0 ? Number(params.tripId) : 1),
  );
  const [driverTrips, setDriverTrips] = useState<DriverTrip[]>([]);

  useEffect(() => {
    if (params.tripId && Number(params.tripId) > 0) {
      setSelectedTripId(Number(params.tripId));
      setCustomTripInput(String(params.tripId));
    }
  }, [params.tripId]);

  useEffect(() => {
    getDriverTrips()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setDriverTrips(list);
          if (!params.tripId) {
            const activeOrFrozen =
              list.find((t) => t.status === 'IN_PROGRESS') ||
              list.find((t) => t.isFrozen) ||
              list[0];
            if (activeOrFrozen) {
              const idNum = Number(activeOrFrozen.id);
              if (idNum > 0) {
                setSelectedTripId(idNum);
                setCustomTripInput(String(idNum));
              }
            }
          }
        }
      })
      .catch(() => {
        // Bỏ qua nếu đang đăng nhập tài khoản Passenger
      });
  }, [params.tripId]);

  const handleApplyTripId = () => {
    const parsed = Number(customTripInput.trim());
    if (!Number.isNaN(parsed) && parsed > 0) {
      setSelectedTripId(parsed);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Top Bar */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(driver)/trips');
            }
          }}
        >
          <Text style={styles.backBtnText}>← Quay lại</Text>
        </TouchableOpacity>

        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>🧪 GPS Simulator R5</Text>
          <Text style={styles.headerSubtitle}>
            Sprint 6 Realtime Tracking & Dynamic ETA
          </Text>
        </View>

        <TouchableOpacity
          style={styles.openDriverMapBtn}
          onPress={() =>
            router.push({
              pathname: '/(driver)/active-trip-simulator' as any,
              params: { tripId: String(selectedTripId) },
            })
          }
        >
          <Text style={styles.openDriverMapText}>🗺️ Map Tài xế</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Bộ chọn Trip ID */}
        <View style={styles.tripSelectorCard}>
          <Text style={styles.selectorLabel}>Chọn chuyến đi cần mô phỏng:</Text>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.tripIdInput}
              value={customTripInput}
              onChangeText={setCustomTripInput}
              keyboardType="number-pad"
              placeholder="Nhập Trip ID (VD: 1)"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              style={styles.applyTripBtn}
              onPress={handleApplyTripId}
            >
              <Text style={styles.applyTripBtnText}>Nạp Trip #{customTripInput}</Text>
            </TouchableOpacity>
          </View>

          {driverTrips.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickTripPills}
            >
              {driverTrips.map((trip) => {
                const idNum = Number(trip.id);
                const active = idNum === selectedTripId;
                return (
                  <TouchableOpacity
                    key={trip.id}
                    style={[
                      styles.tripChip,
                      active && styles.tripChipActive,
                    ]}
                    onPress={() => {
                      setSelectedTripId(idNum);
                      setCustomTripInput(String(idNum));
                    }}
                  >
                    <Text
                      style={[
                        styles.tripChipText,
                        active && styles.tripChipTextActive,
                      ]}
                    >
                      #{trip.id} • {trip.origin} → {trip.destination} ({trip.status})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Bộ điều khiển mô phỏng GPS */}
        <GpsSimulationController tripId={selectedTripId} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#0F172A',
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  backBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  headerTitleBox: {
    alignItems: 'center',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#34D399',
    fontSize: 11,
  },
  openDriverMapBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#059669',
  },
  openDriverMapText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 36,
    gap: 12,
  },
  tripSelectorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  selectorLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tripIdInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  applyTripBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyTripBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  quickTripPills: {
    gap: 8,
    marginTop: 10,
  },
  tripChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  tripChipActive: {
    backgroundColor: '#D1FAE5',
    borderColor: '#059669',
  },
  tripChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  tripChipTextActive: {
    color: '#065F46',
    fontWeight: '700',
  },
});

