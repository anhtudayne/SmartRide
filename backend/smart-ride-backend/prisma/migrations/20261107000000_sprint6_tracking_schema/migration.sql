-- Sprint 6 (Task 6.6b): Realtime Tracking Schema Additions & Compound Indexes
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "started_at" TIMESTAMP(3);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);

ALTER TABLE "route_stops" ADD COLUMN IF NOT EXISTS "actual_departure" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "route_stops_trip_id_stop_order_idx" ON "route_stops"("trip_id", "stop_order");
CREATE INDEX IF NOT EXISTS "route_stops_trip_id_status_idx" ON "route_stops"("trip_id", "status");
CREATE INDEX IF NOT EXISTS "location_histories_trip_id_recorded_at_idx" ON "location_histories"("trip_id", "recorded_at");

