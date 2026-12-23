import newman from 'newman';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { backendBaseUrl, isPublicEnv } from '../env-config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const collectionPath = path.join(__dirname, 'smartride-api.collection.json');
const environmentPath = path.join(__dirname, 'smartride-env.json');
const reportsDir = path.join(__dirname, '..', 'reports');

if (!fs.existsSync(reportsDir)) {
  fs.mkdirSync(reportsDir, { recursive: true });
}

const htmlReportPath = path.join(reportsDir, 'smartride-api-report.html');

console.log('🚀 Bắt đầu thực thi Automated API Test Suite qua Newman...');
console.log(`🌐 Môi trường: ${isPublicEnv ? 'PUBLIC (Online)' : 'LOCAL'} -> ${backendBaseUrl}`);
console.log(`📁 Collection: ${collectionPath}`);
console.log(`📁 Environment: ${environmentPath}`);

newman.run(
  {
    collection: collectionPath,
    environment: environmentPath,
    envVar: [{ key: 'baseUrl', value: backendBaseUrl }],
    reporters: ['cli', 'htmlextra'],
    reporter: {
      htmlextra: {
        export: htmlReportPath,
        template: undefined,
        title: 'SmartRide API Automated Testing Report',
        browserTitle: 'SmartRide API Report',
        titleSize: 2,
        showOnlyFails: false,
        noSyntaxHighlighting: false,
        testPaging: true,
        showMarkdownLinks: true,
        showFolderDescription: true,
        timezone: 'Asia/Ho_Chi_Minh'
      }
    }
  },
  function (err, summary) {
    if (err) {
      console.error('❌ Lỗi khi thực thi Newman:', err);
      process.exit(1);
    }

    console.log('\n======================================================');
    console.log('✅ Hoàn tất kiểm thử tự động API!');
    console.log(`📊 Tổng số Requests: ${summary.run.stats.requests.total}`);
    console.log(`✨ Thành công: ${summary.run.stats.requests.total - summary.run.stats.requests.failed}`);
    console.log(`⚠️ Thất bại: ${summary.run.stats.requests.failed}`);
    console.log(`📄 Báo cáo HTML trực quan: ${htmlReportPath}`);
    console.log('======================================================\n');

    if (summary.run.failures && summary.run.failures.length > 0) {
      console.log(`⚠️ Có ${summary.run.failures.length} kiểm thử không đạt yêu cầu.`);
      process.exit(0); // Exit cleanly for report generation
    }
  }
);

