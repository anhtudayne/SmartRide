import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import {
  X,
  Star,
  ShieldCheck,
  Car,
  Images,
  ChatText,
  CalendarBlank,
  MapPin,
  Users,
  CheckCircle,
} from 'phosphor-react-native';
import { format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import {
  getDriverPublicProfile,
  type DriverPublicProfile,
} from '@/services/driverService';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

interface DriverPublicProfileModalProps {
  visible: boolean;
  driverId: number | null | undefined;
  initialDriverName?: string;
  initialAvatarUrl?: string | null;
  initialVerified?: boolean;
  tripImages?: string[];
  driverNote?: string | null;
  luggageLabel?: string | null;
  fallbackVehicle?: {
    model?: string;
    licensePlate?: string;
    seatCapacity?: number;
  };
  onClose: () => void;
}

export const DriverPublicProfileModal: React.FC<DriverPublicProfileModalProps> = ({
  visible,
  driverId,
  initialDriverName,
  initialAvatarUrl,
  initialVerified,
  tripImages = [],
  driverNote,
  luggageLabel,
  fallbackVehicle,
  onClose,
}) => {
  const [profile, setProfile] = useState<DriverPublicProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !driverId) return;
    let cancelled = false;

    setIsLoading(true);
    setErrorMsg(null);
    setStarFilter(null);

    getDriverPublicProfile(Number(driverId))
      .then((res) => {
        if (!cancelled) {
          setProfile(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('[DriverPublicProfileModal] load error:', err);
          setErrorMsg('Không thể tải đầy đủ hồ sơ tài xế. Vui lòng thử lại.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, driverId]);

  const mergedImages = useMemo(() => {
    const set = new Set<string>();
    for (const img of tripImages) {
      if (img) set.add(img);
    }
    for (const img of profile?.vehicleImages || []) {
      if (img) set.add(img);
    }
    return Array.from(set);
  }, [tripImages, profile?.vehicleImages]);

  const filteredReviews = useMemo(() => {
    const all = profile?.reviews || [];
    if (starFilter === null) return all;
    return all.filter((r) => Math.round(r.rating) === starFilter);
  }, [profile?.reviews, starFilter]);

  const primaryVehicle = profile?.vehicles?.[0];
  const driverName = profile?.driver?.name || initialDriverName || 'Tài xế SmartRide';
  const avatarUrl = profile?.driver?.avatarUrl || initialAvatarUrl;
  const isVerified = profile?.driver?.verified ?? initialVerified ?? false;

  const memberSinceText = useMemo(() => {
    const raw = profile?.driver?.memberSince;
    if (!raw) return null;
    try {
      return format(parseISO(raw), 'MM/yyyy', { locale: vi });
    } catch {
      return null;
    }
  }, [profile?.driver?.memberSince]);

  const formatReviewDate = (iso: string) => {
    try {
      return format(parseISO(iso), 'dd/MM/yyyy', { locale: vi });
    } catch {
      return '';
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.backdropTouch} activeOpacity={1} onPress={onClose} />

        <View style={styles.sheetContainer}>
          {/* Handle bar */}
          <View style={styles.handleBarWrap}>
            <View style={styles.handleBar} />
          </View>

          {/* Modal Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Hồ sơ Tài xế & Đánh giá</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <X size={20} color={Colors.neutral[900]} weight="bold" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* ── 1. Thông tin tài xế ── */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarPlaceholder]}>
                    <Text style={styles.avatarInitial}>
                      {driverName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.heroInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.driverName} numberOfLines={1}>
                      {driverName}
                    </Text>
                    {isVerified && (
                      <ShieldCheck size={18} color={BRAND_COLOR} weight="fill" />
                    )}
                  </View>

                  <View style={styles.badgeRow}>
                    {isVerified && (
                      <View style={styles.verifiedBadge}>
                        <CheckCircle size={12} color={BRAND_COLOR} weight="fill" />
                        <Text style={styles.verifiedBadgeText}>Đã xác minh hồ sơ</Text>
                      </View>
                    )}
                    {memberSinceText && (
                      <View style={styles.memberBadge}>
                        <CalendarBlank size={12} color={Colors.neutral[500]} />
                        <Text style={styles.memberBadgeText}>
                          Từ {memberSinceText}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>

              {/* 3 Stat Pills */}
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  {isLoading && !profile ? (
                    <ActivityIndicator size="small" color={BRAND_COLOR} />
                  ) : (
                    <>
                      <View style={styles.statValRow}>
                        <Star size={14} color="#F59E0B" weight="fill" />
                        <Text style={styles.statVal}>
                          {(profile?.statistics.rating ?? 5.0).toFixed(1)}
                        </Text>
                      </View>
                      <Text style={styles.statLbl}>
                        {profile?.statistics.totalReviews ?? 0} đánh giá
                      </Text>
                    </>
                  )}
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statBox}>
                  {isLoading && !profile ? (
                    <ActivityIndicator size="small" color={BRAND_COLOR} />
                  ) : (
                    <>
                      <Text style={styles.statVal}>
                        {profile?.statistics.totalTrips ?? 0}
                      </Text>
                      <Text style={styles.statLbl}>Chuyến hoàn thành</Text>
                    </>
                  )}
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statBox}>
                  {isLoading && !profile ? (
                    <ActivityIndicator size="small" color={BRAND_COLOR} />
                  ) : (
                    <>
                      <Text style={[styles.statVal, { color: BRAND_COLOR }]}>
                        {profile?.statistics.completionRate ?? 100}%
                      </Text>
                      <Text style={styles.statLbl}>Tỷ lệ hoàn thành</Text>
                    </>
                  )}
                </View>
              </View>
            </View>

            {/* ── 2. Thông tin xe & Ảnh xe ── */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Car size={17} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.sectionTitle}>Phương tiện phục vụ</Text>
              </View>

              <View style={styles.vehicleInfoBox}>
                <Text style={styles.vehicleName}>
                  {primaryVehicle
                    ? `${primaryVehicle.brand} ${primaryVehicle.model} (${primaryVehicle.manufactureYear})`
                    : fallbackVehicle?.model || 'Xe khách / Du lịch'}
                </Text>
                <View style={styles.vehicleMetaRow}>
                  <Text style={styles.vehicleMetaText}>
                    Biển số:{' '}
                    <Text style={styles.vehicleMetaBold}>
                      {primaryVehicle?.licensePlate || fallbackVehicle?.licensePlate || '---'}
                    </Text>
                  </Text>
                  {primaryVehicle?.color && (
                    <Text style={styles.vehicleMetaText}>
                      • Màu: <Text style={styles.vehicleMetaBold}>{primaryVehicle.color}</Text>
                    </Text>
                  )}
                  <Text style={styles.vehicleMetaText}>
                    • <Text style={styles.vehicleMetaBold}>
                      {primaryVehicle?.seatCapacity || fallbackVehicle?.seatCapacity || 7} chỗ
                    </Text>
                  </Text>
                </View>
              </View>

              {mergedImages.length > 0 && (
                <View style={{ marginTop: 12 }}>
                  <View style={styles.subTitleRow}>
                    <Images size={15} color={Colors.neutral[500]} />
                    <Text style={styles.subTitle}>
                      Hình ảnh xe ({mergedImages.length} ảnh — chạm để phóng to)
                    </Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.photoRow}>
                      {mergedImages.map((uri, idx) => (
                        <TouchableOpacity
                          key={`${uri}-${idx}`}
                          activeOpacity={0.85}
                          onPress={() => setZoomImageUrl(uri)}
                          style={styles.photoWrap}
                        >
                          <Image source={{ uri }} style={styles.photoImg} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                </View>
              )}
            </View>

            {/* ── 3. Lưu ý từ tài xế & Hành lý ── */}
            {(driverNote?.trim() || luggageLabel) && (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <ChatText size={17} color={BRAND_COLOR} weight="fill" />
                  <Text style={styles.sectionTitle}>Thông tin cần lưu ý</Text>
                </View>
                {luggageLabel && (
                  <Text style={styles.noteLine}>
                    • Chính sách hành lý: <Text style={styles.noteBold}>{luggageLabel}</Text>
                  </Text>
                )}
                {driverNote?.trim() && (
                  <View style={styles.driverNoteBox}>
                    <Text style={styles.driverNoteText}>“{driverNote.trim()}”</Text>
                  </View>
                )}
              </View>
            )}

            {/* ── 4. Đánh giá của hành khách ── */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Star size={17} color="#F59E0B" weight="fill" />
                <Text style={styles.sectionTitle}>
                  Đánh giá từ hành khách ({profile?.statistics.totalReviews ?? 0})
                </Text>
              </View>

              {isLoading && !profile ? (
                <View style={styles.loadingWrap}>
                  <ActivityIndicator size="small" color={BRAND_COLOR} />
                  <Text style={styles.loadingText}>Đang tải đánh giá...</Text>
                </View>
              ) : errorMsg && !profile ? (
                <Text style={styles.errorText}>{errorMsg}</Text>
              ) : (
                <>
                  {/* Thanh phân bố 5 sao -> 1 sao */}
                  {profile && profile.statistics.totalReviews > 0 && (
                    <View style={styles.ratingSummaryBox}>
                      <View style={styles.ratingBigCol}>
                        <Text style={styles.ratingBigScore}>
                          {profile.statistics.rating.toFixed(1)}
                        </Text>
                        <View style={styles.starsRow}>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={12}
                              color="#F59E0B"
                              weight={s <= Math.round(profile.statistics.rating) ? 'fill' : 'regular'}
                            />
                          ))}
                        </View>
                        <Text style={styles.ratingCountSub}>
                          {profile.statistics.totalReviews} lượt
                        </Text>
                      </View>

                      <View style={styles.ratingBarsCol}>
                        {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                          const count = profile.ratingDistribution[starKey] || 0;
                          const pct =
                            profile.statistics.totalReviews > 0
                              ? (count / profile.statistics.totalReviews) * 100
                              : 0;
                          return (
                            <View key={starKey} style={styles.barRow}>
                              <Text style={styles.barLabel}>{starKey}★</Text>
                              <View style={styles.barTrack}>
                                <View style={[styles.barFill, { width: `${pct}%` }]} />
                              </View>
                              <Text style={styles.barCount}>{count}</Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* Filter theo số sao */}
                  {profile && profile.reviews.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ marginBottom: 12 }}
                    >
                      <View style={styles.filterRow}>
                        <TouchableOpacity
                          onPress={() => setStarFilter(null)}
                          style={[
                            styles.filterChip,
                            starFilter === null && styles.filterChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              starFilter === null && styles.filterChipTextActive,
                            ]}
                          >
                            Tất cả ({profile.reviews.length})
                          </Text>
                        </TouchableOpacity>
                        {[5, 4, 3, 2, 1].map((s) => {
                          const count = profile.ratingDistribution[String(s) as '5'] || 0;
                          if (count === 0) return null;
                          return (
                            <TouchableOpacity
                              key={s}
                              onPress={() => setStarFilter(starFilter === s ? null : s)}
                              style={[
                                styles.filterChip,
                                starFilter === s && styles.filterChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.filterChipText,
                                  starFilter === s && styles.filterChipTextActive,
                                ]}
                              >
                                {s} ★ ({count})
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  )}

                  {/* Danh sách bình luận */}
                  {filteredReviews.length === 0 ? (
                    <View style={styles.emptyReviewsBox}>
                      <Users size={28} color={Colors.neutral[400]} />
                      <Text style={styles.emptyReviewsTitle}>
                        {profile?.reviews.length === 0
                          ? 'Tài xế chưa có đánh giá nào'
                          : 'Không có đánh giá ở mức sao này'}
                      </Text>
                      <Text style={styles.emptyReviewsSub}>
                        Hãy là hành khách tiếp theo trải nghiệm và để lại nhận xét!
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.reviewsList}>
                      {filteredReviews.map((rev) => (
                        <View key={rev.id} style={styles.reviewItem}>
                          <View style={styles.reviewHeader}>
                            {rev.passengerAvatar ? (
                              <Image
                                source={{ uri: rev.passengerAvatar }}
                                style={styles.revAvatar}
                              />
                            ) : (
                              <View style={[styles.revAvatar, styles.revAvatarPlaceholder]}>
                                <Text style={styles.revAvatarInitial}>
                                  {rev.passengerName.charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text style={styles.revAuthor} numberOfLines={1}>
                                {rev.passengerName}
                              </Text>
                              <View style={styles.revMetaRow}>
                                <View style={styles.starsRow}>
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                      key={s}
                                      size={11}
                                      color="#F59E0B"
                                      weight={s <= rev.rating ? 'fill' : 'regular'}
                                    />
                                  ))}
                                </View>
                                <Text style={styles.revDate}>
                                  • {formatReviewDate(rev.createdAt)}
                                </Text>
                              </View>
                            </View>
                          </View>

                          {rev.route && (
                            <View style={styles.revRouteRow}>
                              <MapPin size={12} color={BRAND_COLOR} />
                              <Text style={styles.revRouteText} numberOfLines={1}>
                                {rev.route}
                              </Text>
                            </View>
                          )}

                          <Text style={styles.revComment}>
                            {rev.comment?.trim()
                              ? rev.comment.trim()
                              : 'Hành khách đã đánh giá sao mà không để lại bình luận.'}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          </ScrollView>
        </View>
      </View>

      {/* Lightbox phóng to ảnh xe */}
      <Modal
        visible={Boolean(zoomImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomImageUrl(null)}
      >
        <View style={styles.zoomBackdrop}>
          <TouchableOpacity
            style={styles.zoomCloseBtn}
            onPress={() => setZoomImageUrl(null)}
          >
            <X size={24} color="#FFFFFF" weight="bold" />
          </TouchableOpacity>
          {zoomImageUrl && (
            <Image
              source={{ uri: zoomImageUrl }}
              style={styles.zoomImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    flex: 1,
  },
  sheetContainer: {
    height: SCREEN_HEIGHT * 0.86,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  handleBarWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
    backgroundColor: '#FFFFFF',
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[200],
  },
  headerTitle: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: Colors.neutral[900],
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.md,
    paddingBottom: 36,
    gap: 12,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#E2E8F0',
  },
  avatarPlaceholder: {
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 24,
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  heroInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  driverName: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: Colors.neutral[900],
    flexShrink: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#065F46',
  },
  memberBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  memberBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: Colors.neutral[500],
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
  },
  statValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statVal: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: Colors.neutral[900],
  },
  statLbl: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: Colors.neutral[900],
  },
  vehicleInfoBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  vehicleName: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  vehicleMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  vehicleMetaText: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
  },
  vehicleMetaBold: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  subTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  subTitle: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: Colors.neutral[500],
  },
  photoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoWrap: {
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  photoImg: {
    width: 132,
    height: 92,
    backgroundColor: '#E2E8F0',
  },
  noteLine: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
    marginBottom: 8,
  },
  noteBold: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  driverNoteBox: {
    backgroundColor: '#F0FDF4',
    borderRadius: Radius.md,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: BRAND_COLOR,
  },
  driverNoteText: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#1E293B',
    lineHeight: 19,
  },
  loadingWrap: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    textAlign: 'center',
    paddingVertical: 16,
  },
  ratingSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFBEB',
    borderRadius: Radius.md,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  ratingBigCol: {
    alignItems: 'center',
    minWidth: 74,
  },
  ratingBigScore: {
    fontSize: 28,
    fontFamily: FontFamily.bold,
    color: '#B45309',
    lineHeight: 32,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  ratingCountSub: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: '#92400E',
    marginTop: 3,
  },
  ratingBarsCol: {
    flex: 1,
    gap: 4,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  barLabel: {
    width: 24,
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#78350F',
  },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FDE68A',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 3,
  },
  barCount: {
    width: 20,
    textAlign: 'right',
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: '#92400E',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  filterChipActive: {
    borderColor: BRAND_COLOR,
    backgroundColor: '#ECFDF5',
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: Colors.neutral[500],
  },
  filterChipTextActive: {
    color: '#065F46',
    fontFamily: FontFamily.semiBold,
  },
  emptyReviewsBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 6,
  },
  emptyReviewsTitle: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  emptyReviewsSub: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
    textAlign: 'center',
  },
  reviewsList: {
    gap: 10,
  },
  reviewItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  revAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E2E8F0',
  },
  revAvatarPlaceholder: {
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  revAvatarInitial: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#1D4ED8',
  },
  revAuthor: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  revMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  revDate: {
    fontSize: 11,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
  },
  revRouteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  revRouteText: {
    fontSize: 11.5,
    fontFamily: FontFamily.medium,
    color: '#065F46',
    flex: 1,
  },
  revComment: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#334155',
    marginTop: 6,
    lineHeight: 19,
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomImage: {
    width: '94%',
    height: '72%',
  },
});
