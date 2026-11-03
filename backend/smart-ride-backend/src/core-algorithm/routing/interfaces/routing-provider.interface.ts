import { LatLng, Profile, MatrixResult, RouteResult, RouteOptions } from './types.js';

export interface RoutingProvider {
  /**
   * Tính ma trận thời gian và khoảng cách giữa tập điểm nguồn và tập điểm đích
   */
  matrix(
    sources: LatLng[],
    targets: LatLng[],
    profile?: Profile,
  ): Promise<MatrixResult>;

  /**
   * Tính lộ trình chỉ đường qua danh sách toạ độ waypoints
   */
  route(
    waypoints: LatLng[],
    profile?: Profile,
    options?: RouteOptions,
  ): Promise<RouteResult>;

  /**
   * Chiếu điểm GPS vào cung đường xe chạy gần nhất
   */
  nearest(point: LatLng): Promise<LatLng>;
}
