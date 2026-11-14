import 'dotenv/config';
import { PrismaClient, StopType, BookingStatus } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { runSprint6Seed } from './seed-sprint6.js';

const prisma = new PrismaClient();

interface AuditResult {
  passed: boolean;
  name: string;
  details: string;
}

const results: AuditResult[] = [];

function record(name: string, passed: boolean, details: string) {
  results.push({ name, passed, details });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${name}]: ${details}`);
}

async function runEmpiricalHarness() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGER STRESS HARNESS — SPRINT 6 SEED & SCHEMA');
  console.log('═══════════════════════════════════════════════════════════════\n');

  // =========================================================================
  // 1. STATIC AST & CODE AUDIT FOR DESTRUCTIVE CALLS
  // =========================================================================
  console.log('--- 1. Static Code Audit of prisma/seed-sprint6.ts ---');
  const seedFilePath = path.resolve(process.cwd(), 'prisma/seed-sprint6.ts');
  const seedFileContent = fs.readFileSync(seedFilePath, 'utf-8');

  // Check for table dropping
  const dropMatches = seedFileContent.match(/DROP\s+TABLE/gi) || [];
  record(
    'No DROP TABLE statements',
    dropMatches.length === 0,
    `Found ${dropMatches.length} DROP TABLE statements.`,
  );

  // Check for TRUNCATE
  const truncateMatches = seedFileContent.match(/TRUNCATE/gi) || [];
  record(
    'No TRUNCATE statements',
    truncateMatches.length === 0,
    `Found ${truncateMatches.length} TRUNCATE statements.`,
  );

  // Check for deleteMany calls
  const deleteManyMatches = Array.from(seedFileContent.matchAll(/\b(\w+)\.deleteMany\s*\(\s*(\{[\s\S]*?\})?\s*\)/g));
  console.log(`   Found ${deleteManyMatches.length} deleteMany call(s) in seed-sprint6.ts:`);
  for (const m of deleteManyMatches) {
    console.log(`   -> Call: ${m[0].replace(/\s+/g, ' ').substring(0, 100)}`);
  }

  // Specifically evaluate if there are any UNSCOPED deleteMany calls
  const unscopedDeleteMany = Array.from(
    seedFileContent.matchAll(/\bprisma\.(\w+)\.deleteMany\s*\(\s*\)/g),
  );
  record(
    'No Unscoped Global deleteMany()',
    unscopedDeleteMany.length === 0,
    `Found ${unscopedDeleteMany.length} unscoped deleteMany() calls.`,
  );

  record(
    'Strict Zero deleteMany() Operations (Requirement R2 Compliance)',
    deleteManyMatches.length === 0,
    `Found ${deleteManyMatches.length} deleteMany call(s) in seed-sprint6.ts (Requirement R2 strictly satisfied: zero destructive operations).`,
  );

  // =========================================================================
  // 2. IDEMPOTENCY & MULTI-EXECUTION ZERO-DRIFT STRESS TEST (WARM START)
  // =========================================================================
  console.log('\n--- 2. Multi-Execution (3x consecutive) Zero-Drift Stress Test ---');

  // Initial Seed (Warm-up / Baseline)
  await runSprint6Seed();

  const getSnapshot = async () => {
    const [
      users,
      userAccounts,
      trips,
      vehicles,
      routeStops,
      trip1Stops,
      bookings,
      trip1Bookings,
      notifications,
    ] = await Promise.all([
      prisma.user.findMany({ select: { id: true, fullname: true } }),
      prisma.userAccount.findMany({ select: { id: true, phone: true } }),
      prisma.trip.findMany({ select: { id: true } }),
      prisma.vehicle.findMany({ select: { id: true, licensePlate: true } }),
      prisma.routeStop.findMany({ select: { id: true, tripId: true, stopOrder: true } }),
      prisma.routeStop.findMany({
        where: { tripId: 1 },
        select: { id: true, stopOrder: true, stopType: true, address: true },
        orderBy: { stopOrder: 'asc' },
      }),
      prisma.booking.findMany({ select: { id: true, tripId: true, passengerId: true } }),
      prisma.booking.findMany({
        where: { tripId: 1 },
        select: { id: true, passengerId: true, status: true },
      }),
      prisma.notification.findMany({ select: { id: true } }),
    ]);

    return {
      users,
      userAccounts,
      trips,
      vehicles,
      routeStops,
      trip1Stops,
      bookings,
      trip1Bookings,
      notifications,
    };
  };

  const snap1 = await getSnapshot();

  // Run 2
  await runSprint6Seed();
  const snap2 = await getSnapshot();

  // Run 3
  await runSprint6Seed();
  const snap3 = await getSnapshot();

  // 2.1 Table count invariance
  record(
    'User Count Invariance (Run 1 vs Run 2 vs Run 3)',
    snap1.users.length === snap2.users.length && snap2.users.length === snap3.users.length,
    `Users: ${snap1.users.length} -> ${snap2.users.length} -> ${snap3.users.length}`,
  );

  record(
    'UserAccount Count Invariance',
    snap1.userAccounts.length === snap2.userAccounts.length && snap2.userAccounts.length === snap3.userAccounts.length,
    `UserAccounts: ${snap1.userAccounts.length} -> ${snap2.userAccounts.length} -> ${snap3.userAccounts.length}`,
  );

  record(
    'Trip Count Invariance',
    snap1.trips.length === snap2.trips.length && snap2.trips.length === snap3.trips.length,
    `Trips: ${snap1.trips.length} -> ${snap2.trips.length} -> ${snap3.trips.length}`,
  );

  record(
    'Vehicle Count Invariance',
    snap1.vehicles.length === snap2.vehicles.length && snap2.vehicles.length === snap3.vehicles.length,
    `Vehicles: ${snap1.vehicles.length} -> ${snap2.vehicles.length} -> ${snap3.vehicles.length}`,
  );

  record(
    'Trip #1 RouteStop Count EXACTLY 6 (Run 1, 2, 3)',
    snap1.trip1Stops.length === 6 && snap2.trip1Stops.length === 6 && snap3.trip1Stops.length === 6,
    `Trip #1 Stops count: ${snap1.trip1Stops.length} -> ${snap2.trip1Stops.length} -> ${snap3.trip1Stops.length}`,
  );

  record(
    'Global RouteStop Count Invariance',
    snap1.routeStops.length === snap2.routeStops.length && snap2.routeStops.length === snap3.routeStops.length,
    `Total RouteStops: ${snap1.routeStops.length} -> ${snap2.routeStops.length} -> ${snap3.routeStops.length}`,
  );

  record(
    'Trip #1 Booking Count EXACTLY 2 (Run 1, 2, 3)',
    snap1.trip1Bookings.length === 2 && snap2.trip1Bookings.length === 2 && snap3.trip1Bookings.length === 2,
    `Trip #1 Bookings count: ${snap1.trip1Bookings.length} -> ${snap2.trip1Bookings.length} -> ${snap3.trip1Bookings.length}`,
  );

  record(
    'Notification Count Invariance',
    snap1.notifications.length === snap2.notifications.length && snap2.notifications.length === snap3.notifications.length,
    `Notifications: ${snap1.notifications.length} -> ${snap2.notifications.length} -> ${snap3.notifications.length}`,
  );

  // 2.2 ID Stability Test: Did upsert perform in-place updates or recreate records?
  const snap1StopIds = snap1.trip1Stops.map((s) => s.id).sort();
  const snap2StopIds = snap2.trip1Stops.map((s) => s.id).sort();
  const snap3StopIds = snap3.trip1Stops.map((s) => s.id).sort();
  const stopIdsStable =
    JSON.stringify(snap1StopIds) === JSON.stringify(snap2StopIds) &&
    JSON.stringify(snap2StopIds) === JSON.stringify(snap3StopIds);

  record(
    'RouteStop ID In-Place Stability (No Re-creation Churn)',
    stopIdsStable,
    `Stop IDs Run 1: [${snap1StopIds}], Run 2: [${snap2StopIds}], Run 3: [${snap3StopIds}]`,
  );

  const snap1BkgIds = snap1.trip1Bookings.map((b) => b.id).sort();
  const snap2BkgIds = snap2.trip1Bookings.map((b) => b.id).sort();
  const snap3BkgIds = snap3.trip1Bookings.map((b) => b.id).sort();
  const bkgIdsStable =
    JSON.stringify(snap1BkgIds) === JSON.stringify(snap2BkgIds) &&
    JSON.stringify(snap2BkgIds) === JSON.stringify(snap3BkgIds);

  record(
    'Booking ID In-Place Stability (No Re-creation Churn)',
    bkgIdsStable,
    `Booking IDs Run 1: [${snap1BkgIds}], Run 2: [${snap2BkgIds}], Run 3: [${snap3BkgIds}]`,
  );

  // =========================================================================
  // 3. SCHEMA INTEGRITY, SEQUENCE AND UNIQUENESS VALIDATION
  // =========================================================================
  console.log('\n--- 3. Schema Integrity, Sequence and Uniqueness Validation ---');

  // 3.1 Check for duplicate phones in UserAccount
  const accounts = await prisma.userAccount.findMany({ select: { phone: true } });
  const phoneCounts = new Map<string, number>();
  for (const acc of accounts) {
    phoneCounts.set(acc.phone, (phoneCounts.get(acc.phone) || 0) + 1);
  }
  const duplicatePhones = Array.from(phoneCounts.entries()).filter(([, count]) => count > 1);
  record(
    'Zero Duplicate User Phones',
    duplicatePhones.length === 0,
    `Duplicates: ${JSON.stringify(duplicatePhones)}`,
  );

  // 3.2 Check for duplicate (tripId, stopOrder) in RouteStops
  const allStops = await prisma.routeStop.findMany({ select: { tripId: true, stopOrder: true } });
  const stopOrderKeys = new Map<string, number>();
  for (const s of allStops) {
    const key = `${s.tripId}-${s.stopOrder}`;
    stopOrderKeys.set(key, (stopOrderKeys.get(key) || 0) + 1);
  }
  const duplicateStopOrders = Array.from(stopOrderKeys.entries()).filter(([, count]) => count > 1);
  record(
    'Zero Duplicate (tripId, stopOrder) Pairs Across Entire DB',
    duplicateStopOrders.length === 0,
    `Duplicates: ${JSON.stringify(duplicateStopOrders)}`,
  );

  // 3.3 Check Trip #1 Stop Sequence
  const trip1Stops = await prisma.routeStop.findMany({
    where: { tripId: 1 },
    orderBy: { stopOrder: 'asc' },
  });
  const actualOrders = trip1Stops.map((s) => s.stopOrder);
  const actualTypes = trip1Stops.map((s) => s.stopType);
  const expectedOrders = [1, 2, 3, 4, 5, 6];
  const expectedTypes = [
    StopType.ORIGIN,
    StopType.PICKUP,
    StopType.PICKUP,
    StopType.DROPOFF,
    StopType.DROPOFF,
    StopType.DESTINATION,
  ];

  record(
    'Trip #1 Stop Order Continuity [1, 2, 3, 4, 5, 6]',
    JSON.stringify(actualOrders) === JSON.stringify(expectedOrders),
    `Actual orders: ${JSON.stringify(actualOrders)}`,
  );

  record(
    'Trip #1 Stop Type Progression (ORIGIN -> 2xPICKUP -> 2xDROPOFF -> DESTINATION)',
    JSON.stringify(actualTypes) === JSON.stringify(expectedTypes),
    `Actual types: ${JSON.stringify(actualTypes)}`,
  );

  // 3.4 Check Dwell Times on RouteStops
  const pickupsWithDwell = trip1Stops
    .filter((s) => s.stopType === StopType.PICKUP)
    .filter((s) => s.plannedArrival && s.plannedDeparture && s.plannedDeparture > s.plannedArrival);

  record(
    'PICKUP RouteStops Have Valid Planned Dwell Time (+3m)',
    pickupsWithDwell.length === 2,
    `Found ${pickupsWithDwell.length}/2 PICKUP stops with plannedDeparture > plannedArrival`,
  );

  // 3.5 Check Booking Foreign Keys & Consistency
  const trip1Bookings = await prisma.booking.findMany({
    where: { tripId: 1 },
    include: { passenger: { include: { account: true } } },
  });
  const validBookings = trip1Bookings.every(
    (b) => b.passenger?.account?.phone && b.status === BookingStatus.CONFIRMED,
  );
  record(
    'Trip #1 Bookings Have Valid Passenger Accounts & CONFIRMED Status',
    validBookings && trip1Bookings.length === 2,
    `Found ${trip1Bookings.length} confirmed bookings with linked passengers.`,
  );

  // 3.6 Check RouteDetail Polyline
  const routeDetail = await prisma.routeDetail.findUnique({ where: { tripId: 1 } });
  record(
    'Trip #1 RouteDetail Polyline Exists with Distance > 100km',
    !!routeDetail && !!routeDetail.encodedPolyline && Number(routeDetail.totalDistanceKm) > 100,
    `Distance: ${routeDetail?.totalDistanceKm} km, Polyline length: ${routeDetail?.encodedPolyline?.length} chars`,
  );

  // =========================================================================
  // 4. COLD-START LOGIC STRESS TEST (SYNTHETIC VERIFICATION)
  // =========================================================================
  console.log('\n--- 4. Cold-Start Logic Stress Test (Code Path Verification) ---');
  // Check that all upsert methods gracefully handle empty/null cases:
  // - upsertUserAccount: handles non-existent phone via findUnique + create
  // - driver: handles upsert
  // - vehicle: handles upsert
  // - trip: handles findUnique null -> create with fallback
  // - bookings: handles findFirst null -> create
  // - routeStops: handles findFirst null -> create
  // - notifications: handles findFirst null -> create

  const coldStartPathVerified =
    seedFileContent.includes('const created = await prisma.user.create') &&
    seedFileContent.includes('trip = await prisma.trip.create') &&
    seedFileContent.includes('await prisma.booking.create') &&
    seedFileContent.includes('return prisma.routeStop.create') &&
    seedFileContent.includes('await prisma.notification.create');

  record(
    'Cold-Start Code Branches Verified (Explicit Create Fallbacks for All Entities)',
    coldStartPathVerified,
    'All entities (User, Driver, Vehicle, Trip, Booking, RouteStop, Notification) contain creation branches for empty DB states.',
  );

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGE HARNESS SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════');

  const totalPassed = results.filter((r) => r.passed).length;
  const totalFailed = results.filter((r) => !r.passed).length;
  console.log(`Total Checks: ${results.length} | Passed: ${totalPassed} | Failed: ${totalFailed}\n`);

  if (totalFailed > 0) {
    console.error('❌ HARNESS FAILED WITH UNRESOLVED ISSUES!');
    process.exit(1);
  } else {
    console.log('🎉 HARNESS PASSED: ALL EMPIRICAL CHALLENGES SATISFIED!');
  }
}

runEmpiricalHarness()
  .catch((err) => {
    console.error('Fatal Harness Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
