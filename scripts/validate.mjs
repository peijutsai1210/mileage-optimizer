import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
}

// 1. Validate public reference JSON schemas
const routesDoc = readJson('data/europe_routes.json');
if (!Array.isArray(routesDoc.routes) || routesDoc.routes.length < 10) {
  throw new Error('data/europe_routes.json must contain at least 10 European routes');
}
const requiredGateways = ['LHR', 'CDG', 'AMS', 'VIE', 'MXP', 'MUC', 'FCO', 'FRA', 'ZRH'];
for (const gw of requiredGateways) {
  if (!routesDoc.routes.some(r => r.destination === gw)) {
    throw new Error(`Missing required European gateway: ${gw}`);
  }
}
const evaRoutes = routesDoc.routes.filter(r => r.category === 'EVA_DIRECT' || r.category === 'EVA_ONE_STOP');
for (const r of evaRoutes) {
  if (r.milesRoundTrip1P !== 150000 || r.milesRoundTrip2P !== 300000) {
    throw new Error(`EVA self-operated route ${r.id} violates uniform Asia-Europe 150k/300k award chart!`);
  }
}

const rulesDoc = readJson('data/rules_and_promos.json');
if (rulesDoc.cardDefaults?.domesticRateTwd !== 18 || rulesDoc.cardDefaults?.foreignRateTwd !== 15) {
  throw new Error('DBS Travel World Elite base rates mismatch');
}
if (!rulesDoc.promotions.some(p => p.region === 'OVERSEAS_EXCLUDED' && p.eligibleForUser === false)) {
  throw new Error('Overseas promotions must be explicitly isolated and marked ineligible');
}

const statusDoc = readJson('data/status.json');
if (!statusDoc.lastPublicRefresh) {
  throw new Error('data/status.json missing lastPublicRefresh');
}

// 2. Strict Privacy & Security Guard: ensure NO raw personal DBS transactions, passwords, or service-role secrets exist in repo!
const forbiddenPatterns = [
  /GORA KADAN/i,
  /FURUYARIYOKAN/i,
  /RISONARE TOMAMU/i,
  /sb_secret_/i,
  /sbp_[a-zA-Z0-9]{20,}/,
  /\b\d{4}[-\s]\d{4}[-\s]\d{4}[-\s]\d{4}\b/,
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'assets') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(js|mjs|html|css|json|gs|sql|md|yml)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

for (const file of walk(root)) {
  if (file.endsWith('validate.mjs')) continue;
  const content = fs.readFileSync(file, 'utf8');
  for (const pat of forbiddenPatterns) {
    if (pat.test(content)) {
      throw new Error(`PRIVACY/SECURITY VIOLATION in ${path.relative(root, file)}: matched ${pat}`);
    }
  }
}

console.log(`✅ Validation passed: ${routesDoc.routes.length} European routes verified, rules valid, zero PII/secrets leaked.`);
