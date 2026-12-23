import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_LOCAL_BACKEND = 'http://localhost:3000/api';
const DEFAULT_LOCAL_ADMIN = 'http://localhost:5173';
const DEFAULT_PUBLIC_BACKEND = 'https://smartride-backend-staging.onrender.com/api';
const DEFAULT_PUBLIC_ADMIN = 'https://smart-ride-admin-web.onrender.com';

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;

  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function normalizeUrl(raw, fallback) {
  if (!raw) return fallback;
  // Tự làm sạch nếu người dùng vô tình dán kèm tiền tố "baseUrl="
  const cleaned = raw.replace(/^baseUrl=/i, '').trim().replace(/\/+$/, '');
  return cleaned || fallback;
}

const fileEnv = parseEnvFile(path.join(__dirname, '.env'));

const getEnv = (key) => process.env[key] ?? fileEnv[key];

export const testEnv = (getEnv('TEST_ENV') || 'local').trim().toLowerCase();
export const isPublicEnv = testEnv === 'public';

export const backendBaseUrl = isPublicEnv
  ? normalizeUrl(getEnv('BACKEND_PUBLIC_URL'), DEFAULT_PUBLIC_BACKEND)
  : normalizeUrl(getEnv('BASE_URL'), DEFAULT_LOCAL_BACKEND);

export const adminBaseUrl = isPublicEnv
  ? normalizeUrl(getEnv('ADMIN_WEB_PUBLIC_URL'), DEFAULT_PUBLIC_ADMIN)
  : normalizeUrl(getEnv('ADMIN_BASE_URL'), DEFAULT_LOCAL_ADMIN);
