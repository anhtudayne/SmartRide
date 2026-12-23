import { spawnSync } from 'child_process';
import { backendBaseUrl, isPublicEnv } from '../env-config.js';

const scriptPath = process.argv[2];
if (!scriptPath) {
  console.error('Usage: node k6/run-k6.js <script-path>');
  process.exit(1);
}

console.log(`🌐 Môi trường k6: ${isPublicEnv ? 'PUBLIC (Online)' : 'LOCAL'} -> ${backendBaseUrl}`);

const result = spawnSync(
  'k6',
  ['run', '-e', `BASE_URL=${backendBaseUrl}`, scriptPath, ...process.argv.slice(3)],
  { stdio: 'inherit', shell: true },
);

process.exit(result.status ?? 1);
