import http from 'k6/http';
import { check, sleep } from 'k6';

// Cấu hình kịch bản chịu tải (Ramping VUs)
export const options = {
  stages: [
    { duration: '10s', target: 20 },  // Tăng dần lên 20 VUs
    { duration: '20s', target: 50 },  // Duy trì tải 50 VUs (Peak traffic)
    { duration: '10s', target: 100 }, // Thử tải cực đại 100 VUs
    { duration: '5s', target: 0 },    // Giảm tải về 0
  ],
  thresholds: {
    // Ngưỡng SLA khi chịu tải cực đại 100 VUs đồng thời trên máy dev:
    http_req_duration: ['p(95)<2500', 'p(99)<3500'],
    // Tỉ lệ lỗi phải dưới 1% (Zero Error Tolerance)
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api';

// Đăng nhập 1 lần trước khi bắn tải để lấy Bearer token hợp lệ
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
  const url = `${BASE_URL}/v1/trips/search`;

  // Payload tìm kiếm chuyến đi tuyến Quảng Ngãi -> Đà Nẵng
  const payload = JSON.stringify({
    pickup: {
      lat: 15.1205,
      lng: 108.7925,
      address: 'TP Quảng Ngãi'
    },
    dropoff: {
      lat: 16.0544,
      lng: 108.2022,
      address: 'TP Đà Nẵng'
    },
    date: '2026-11-20',
    seats: 1,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${data.token}`,
    },
  };

  const res = http.post(url, payload, params);

  // Assertions
  check(res, {
    'Search status is 200/201': (r) => r.status === 200 || r.status === 201,
    'Response time < 3000ms': (r) => r.timings.duration < 3000,
  });

  // Nghỉ giữa các lượt tìm kiếm từ 0.3s - 0.8s
  sleep(Math.random() * 0.5 + 0.3);
}
