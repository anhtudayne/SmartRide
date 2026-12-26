import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendDir = path.resolve(__dirname, '..', 'backend', 'smart-ride-backend');
const summaryPath = path.join(backendDir, 'coverage', 'coverage-summary.json');

const result = spawnSync(
  'npx',
  [
    'vitest',
    'run',
    '--coverage',
    '--coverage.reporter=text',
    '--coverage.reporter=html',
    '--coverage.reporter=json-summary',
  ],
  { cwd: backendDir, stdio: 'inherit', shell: true },
);

if (fs.existsSync(summaryPath)) {
  const data = JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
  const total = data.total;

  const coreGroups = [
    { label: 'core-algorithm/trip-publish', match: 'core-algorithm/trip-publish/' },
    { label: 'core-algorithm/optimization', match: 'core-algorithm/optimization/' },
    { label: 'core-algorithm/booking-engine', match: 'core-algorithm/booking-engine/' },
    { label: 'core-algorithm/trip-search', match: 'core-algorithm/trip-search/' },
    { label: 'tracking', match: '/src/tracking/' },
    { label: 'trips', match: '/src/trips/' },
  ];

  const calcGroupLinesPct = (matchStr) => {
    let covered = 0;
    let totalLines = 0;
    for (const [filePath, metrics] of Object.entries(data)) {
      if (filePath === 'total') continue;
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.includes(matchStr)) {
        covered += metrics.lines?.covered ?? 0;
        totalLines += metrics.lines?.total ?? 0;
      }
    }
    return totalLines > 0 ? (covered / totalLines) * 100 : 0;
  };

  console.log('\n====================================================================');
  console.log('📊 TỔNG HỢP ĐỘ PHỦ MÃ NGUỒN (COVERAGE SUMMARY — VITEST V8)');
  console.log('====================================================================');
  console.log(
    `• Toàn bộ kho (All files): Lines = ${total.lines.pct}% | Statements = ${total.statements.pct}% | Branches = ${total.branches.pct}% | Functions = ${total.functions.pct}%`,
  );
  console.log('--------------------------------------------------------------------');
  console.log('• Độ phủ dòng lệnh (% Lines) theo mô-đun cốt lõi:');

  const algoPcts = [];
  for (const g of coreGroups) {
    const pct = calcGroupLinesPct(g.match);
    if (g.label.startsWith('core-algorithm/')) algoPcts.push(pct);
    console.log(`  - ${g.label.padEnd(32)}: ${pct.toFixed(2)}%`);
  }

  const coreFiles = [
    'eta-calculator.service.ts',
    'route-calculator.service.ts',
    'held-karp.service.ts',
    'phase-decomposer.service.ts',
    'matching-score.service.ts',
    'trip-publish.service.ts',
    'constraint-checker.service.ts',
    'whatif-filter.service.ts',
    'trip-search.service.ts',
  ];

  console.log('--------------------------------------------------------------------');
  console.log('• Chi tiết 9 tệp thuật toán lõi (Bảng 6.8 — % Lines):');
  for (const fileName of coreFiles) {
    const entry = Object.entries(data).find(
      ([filePath]) => filePath !== 'total' && filePath.replace(/\\/g, '/').endsWith(`/${fileName}`),
    );
    const pct = entry ? entry[1].lines?.pct ?? 0 : 0;
    console.log(`  - ${fileName.padEnd(32)}: ${Number(pct).toFixed(2)}%  ${pct >= 70 ? '(ĐẠT >= 70%)' : '(CHƯA ĐẠT)'}`);
  }

  if (algoPcts.length > 0) {
    const minPct = Math.min(...algoPcts).toFixed(1);
    const maxPct = Math.max(...algoPcts).toFixed(1);
    console.log('--------------------------------------------------------------------');
    console.log(
      `✅ KẾT LUẬN: Mô-đun thuật toán cốt lõi đạt ${minPct}% - ${maxPct}% | Toàn kho đạt ${total.lines.pct}% (Mục tiêu >= 70%: ${total.lines.pct >= 70 ? 'ĐẠT' : 'CHƯA ĐẠT'})`,
    );
  }
  console.log(`📄 Báo cáo HTML chi tiết: ${path.join(backendDir, 'coverage', 'index.html')}`);
  console.log('====================================================================\n');
}

process.exit(result.status ?? 1);
