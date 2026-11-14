/**
 * SmartRide — Tracking Socket Service Export (Sprint 6 Task 6.12)
 *
 * Re-export singleton `trackingSocket` dưới tên `trackingSocketService`
 * để tương thích với cả 2 module Tài xế (Task 6.9) và Hành khách (Task 6.12).
 */

export {
  trackingSocket,
  trackingSocket as trackingSocketService,
  type DriverLocationEventPayload,
  type PersonalizedEtaEventPayload,
  type StopStatusEventPayload,
  type TripStatusEventPayload,
} from './trackingSocket';

