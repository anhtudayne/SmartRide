/*
  Warnings:

  - You are about to drop the column `dropoff_zone` on the `trips` table. All the data in the column will be lost.
  - You are about to drop the column `pickup_zone` on the `trips` table. All the data in the column will be lost.
  - You are about to drop the column `route_line` on the `trips` table. All the data in the column will be lost.

*/
-- AlterEnum
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'PENDING_VERIFICATION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'VEHICLE_REGISTRATION';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'VEHICLE_INSURANCE';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'VEHICLE_INSPECTION';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TRIP_FROZEN';

-- AlterTable
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "target_arrival_time" TIMESTAMP(3),
ALTER COLUMN "freeze_before_min" SET DEFAULT 120;

-- Ensure PostGIS Columns & GiST Indexes remain intact
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "route_line" geography(LineString, 4326);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "pickup_zone" geography(Polygon, 4326);
ALTER TABLE "trips" ADD COLUMN IF NOT EXISTS "dropoff_zone" geography(Polygon, 4326);

CREATE INDEX IF NOT EXISTS "trips_route_line_idx" ON "trips" USING GIST ("route_line");
CREATE INDEX IF NOT EXISTS "trips_pickup_zone_idx" ON "trips" USING GIST ("pickup_zone");
CREATE INDEX IF NOT EXISTS "trips_dropoff_zone_idx" ON "trips" USING GIST ("dropoff_zone");
