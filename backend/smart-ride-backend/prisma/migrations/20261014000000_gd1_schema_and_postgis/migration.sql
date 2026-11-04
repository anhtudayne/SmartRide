-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateEnum
CREATE TYPE "OptimizationMode" AS ENUM ('FAST', 'BALANCED', 'PASSENGER_FIRST');
CREATE TYPE "ServiceMode" AS ENUM ('DOOR_TO_DOOR');
CREATE TYPE "LuggagePolicy" AS ENUM ('NONE', 'SMALL_ONLY', 'ANY');
CREATE TYPE "StopPhase" AS ENUM ('PICKUP_ZONE', 'ROUTE', 'DROPOFF_ZONE');

-- AlterTable trips
ALTER TABLE "trips" ADD COLUMN "pickup_time_limit_min" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "trips" ADD COLUMN "dropoff_time_limit_min" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "trips" ADD COLUMN "optimization_mode" "OptimizationMode" NOT NULL DEFAULT 'BALANCED';
ALTER TABLE "trips" ADD COLUMN "booking_cutoff_min" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "trips" ADD COLUMN "seats_offered" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "trips" ADD COLUMN "exit_point_lat" DOUBLE PRECISION;
ALTER TABLE "trips" ADD COLUMN "exit_point_lng" DOUBLE PRECISION;
ALTER TABLE "trips" ADD COLUMN "entry_point_lat" DOUBLE PRECISION;
ALTER TABLE "trips" ADD COLUMN "entry_point_lng" DOUBLE PRECISION;
ALTER TABLE "trips" ADD COLUMN "allow_route_pickups" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "trips" ADD COLUMN "luggage_policy" "LuggagePolicy" NOT NULL DEFAULT 'NONE';
ALTER TABLE "trips" ADD COLUMN "freeze_before_min" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "trips" ADD COLUMN "is_frozen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "trips" ADD COLUMN "frozen_at" TIMESTAMP(3);

-- AlterTable bookings
ALTER TABLE "bookings" ADD COLUMN "price_per_seat" DECIMAL(12,2);
ALTER TABLE "bookings" ADD COLUMN "pickup_mode" "ServiceMode" NOT NULL DEFAULT 'DOOR_TO_DOOR';
ALTER TABLE "bookings" ADD COLUMN "dropoff_mode" "ServiceMode" NOT NULL DEFAULT 'DOOR_TO_DOOR';
ALTER TABLE "bookings" ADD COLUMN "estimated_pickup_time" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "estimated_dropoff_time" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "pickup_window_start" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "pickup_window_end" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "promised_pickup_time" TIMESTAMP(3);

-- AlterTable route_stops
ALTER TABLE "route_stops" ADD COLUMN "latitude" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "route_stops" ADD COLUMN "longitude" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "route_stops" ADD COLUMN "address" TEXT;
ALTER TABLE "route_stops" ADD COLUMN "route_position" DOUBLE PRECISION;
ALTER TABLE "route_stops" ADD COLUMN "phase" "StopPhase" NOT NULL DEFAULT 'ROUTE';
ALTER TABLE "route_stops" ADD COLUMN "planned_arrival" TIMESTAMP(3);
ALTER TABLE "route_stops" ADD COLUMN "planned_departure" TIMESTAMP(3);
ALTER TABLE "route_stops" ADD COLUMN "passenger_count" INTEGER;

-- CreateTable system_configs
CREATE TABLE "system_configs" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'number',
    "label" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_configs_pkey" PRIMARY KEY ("key")
);

-- AlterTable route_details
ALTER TABLE "route_details" ADD COLUMN IF NOT EXISTS "highway_segment_polyline" TEXT;

-- PostGIS Columns & GiST Indexes for trips
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "route_line" geography(LineString, 4326);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "pickup_zone" geography(Polygon, 4326);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "dropoff_zone" geography(Polygon, 4326);

CREATE INDEX IF NOT EXISTS "trips_route_line_idx" ON "trips" USING GIST ("route_line");
CREATE INDEX IF NOT EXISTS "trips_pickup_zone_idx" ON "trips" USING GIST ("pickup_zone");
CREATE INDEX IF NOT EXISTS "trips_dropoff_zone_idx" ON "trips" USING GIST ("dropoff_zone");
