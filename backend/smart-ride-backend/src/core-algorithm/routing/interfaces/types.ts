export interface LatLng {
  lat: number;
  lng: number;
}

export type Profile = 'car' | 'motorcycle';

export interface MatrixResult {
  durationsSec: number[][];
  distancesM: number[][];
}

export interface RouteLeg {
  durationSec: number;
  distanceM: number;
}

export interface RouteOptions {
  alternatives?: boolean;
  congestion?: boolean;
  toll?: boolean;
}

export interface RouteResult {
  polyline: string;
  durationSec: number;
  distanceM: number;
  legs: RouteLeg[];
  hasToll?: boolean;
  hasCongestion?: boolean;
  tollCost?: number;
}

export interface IsochroneFeature {
  type: 'Feature';
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
  properties: {
    center: [number, number]; // [lng, lat]
    timeMinutes: number;
    metric?: string;
    [key: string]: any;
  };
}

export interface IsochroneResult {
  type: 'FeatureCollection';
  features: IsochroneFeature[];
}
