import fs from 'node:fs';
import path from 'node:path';

/**
 * Weekly Public Official Rules Verification Script (Zero PII)
 * Fetches DBS Taiwan & EVA Air official public pages to detect key standard changes.
 */
const targets = [
  {
    name: 'DBS Travel World Elite 2026 Benefits',
    url: 'https://www.dbs.com.tw/personal-zh/cards/travel_world_elite/index.html',
    tokens: ['NT$15', 'NT$18', '10,000'],
  },
  {
    name: 'DBS Points to EVA Air Transfer Rules',
    url: 'https://www.dbs.com.tw/personal-zh/cards/rewards/fly_redeem_mileage',
    tokens: ['6,000', '長榮無限萬哩遊'],
  },
  {
    name: 'EVA Air International Award Chart',
    url: 'https://www.evaair.com/zh-tw/infinity-mileagelands/mileage-award-program/mileage-redemption/award-ticket/eva-uni-air/',
    tokens: ['150,000', '75,000', 'USD 33'],
  },
];

const statusPath = path.join(process.cwd(), 'data/status.json');
const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
const checks = [];

for (const t of targets) {
  try {
    const res = await fetch(t.url, { headers: { 'User-Agent': 'KikiOS-MileageOptimizer-Monitor/1.0' } });
    if (!res.ok) {
      checks.push({ name: t.name, ok: false, httpStatus: res.status });
      continue;
    }
    const html = await res.text();
    const missing = t.tokens.filter(tok => !html.includes(tok));
    checks.push({ name: t.name, ok: missing.length === 0, missing });
  } catch (err) {
    checks.push({ name: t.name, ok: false, error: err.message });
  }
}

status.lastPublicRefresh = new Date().toISOString();
status.lastRuleCheckSummary = checks;
fs.writeFileSync(statusPath, JSON.stringify(status, null, 2) + '\n', 'utf8');
console.log('Rule monitor summary:', JSON.stringify(checks, null, 2));
