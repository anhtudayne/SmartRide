-- Add EN_ROUTE value to ServiceMode enum for en-route gas station / corridor pickups & dropoffs
ALTER TYPE "ServiceMode" ADD VALUE IF NOT EXISTS 'EN_ROUTE';
