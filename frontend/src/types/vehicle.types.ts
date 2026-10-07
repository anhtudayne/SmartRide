/**
 * SmartRide — Vehicle Types
 *
 * Khớp với Prisma schema: Vehicle, VehicleType
 */

export type VehicleType = 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'CAR_10_SEATS';

export interface Vehicle {
  id: number;
  driverId: number;
  brand: string;
  model: string;
  licensePlate: string;
  color: string;
  vehicleType: VehicleType;
  seatCapacity: number;
  manufactureYear: number;
  photoFrontUrl: string | null;
  photoBackUrl: string | null;
  registrationPaperUrl: string | null;
  insurancePaperUrl: string | null;
  insuranceExpiryDate: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
}

/** Human-readable vehicle type labels */
export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  CAR_4_SEATS: 'Xe 4 chỗ',
  CAR_7_SEATS: 'Xe 7 chỗ',
  CAR_10_SEATS: 'Xe 10 chỗ',
};

/** Vehicle type seat capacity */
export const VEHICLE_SEAT_CAPACITY: Record<VehicleType, number> = {
  CAR_4_SEATS: 4,
  CAR_7_SEATS: 7,
  CAR_10_SEATS: 10,
};
