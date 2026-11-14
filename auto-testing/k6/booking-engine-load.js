import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 20 },
    { duration: '20s', target: 50 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    // Ngưỡng SLA khi chạy 50 VUs đồng thời trên môi trường local dev:
    http_req_duration: ['p(95)<1000', 'p(99)<1500'],
    http_req_failed: ['rate<0.05'], // Tỉ lệ lỗi phải dưới 5%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api';

export function setup() {
  const loginRes = http.post(`${BASE_URL}/auth/login`, JSON.stringify({
    phoneOrEmail: '0901111111',
    password: 'password123',
  }), {
    headers: { 'Content-Type': 'application/json' },
  });

  const resJson = loginRes.json();
  const token = resJson.data ? resJson.data.accessToken : resJson.accessToken;
  return { token };
}

export default function (data) {
  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${data.token}`,
    },
  };

  // 1. Kiểm tra tuyến đường phổ biến
  const routesRes = http.get(`${BASE_URL}/trips/popular-routes`, params);
  check(routesRes, {
    'Popular routes status is 200': (r) => r.status === 200,
  });

  // 2. Tìm kiếm điểm gợi ý Autocomplete
  const geoRes = http.get(`${BASE_URL}/geo/autocomplete?text=Da%20Nang`, params);
  check(geoRes, {
    'Geo autocomplete is 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
