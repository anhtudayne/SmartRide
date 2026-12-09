-- Add TRIP_PAYOUT to TransactionType enum for transparent trip revenue payouts
ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'TRIP_PAYOUT';
