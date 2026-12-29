import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const manifestPath = path.join(rootDir, 'manifest.sha256');
const metadataPath = path.join(rootDir, 'metadata.json');
const evidencePath = path.join(__dirname, 'evidence', 'scope_report.json');

const writeMode = process.argv.includes('--write');

const IGNORE_DIRS = new Set(['node_modules', 'dist', '.git']);
const IGNORE_FILES = new Set(['manifest.sha256', 'scope_report.json']);

function walkFiles(dir, relBase = '') {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      results.push(...walkFiles(path.join(dir, entry.name), path.posix.join(relBase, entry.name)));
    } else if (entry.isFile()) {
      if (IGNORE_FILES.has(entry.name)) continue;
      results.push(path.posix.join(relBase, entry.name));
    }
  }
  return results.sort();
}

function sha256File(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

const files = walkFiles(rootDir);

if (writeMode) {
  const lines = files.map((rel) => `${sha256File(path.join(rootDir, rel))}  ${rel}`);
  fs.writeFileSync(manifestPath, lines.join('\n') + '\n', 'utf8');
  console.log(`Wrote ${lines.length} entries to manifest.sha256`);
  process.exit(0);
}

// Verify mode
const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
const requiredDirs = ['01_prompt', '02_inputs', '03_reference_solution', '04_rubric'];
const missingDirs = requiredDirs.filter((d) => !fs.existsSync(path.join(rootDir, d)));

// Secret & cross-order leakage scan
const secretRegex = /(github_pat_[A-Za-z0-9_]+|cph_[a-f0-9]{32,}|sk-[A-Za-z0-9]{20,})/;
const secretHits = [];
for (const rel of files) {
  if (/\.(png|jpg|jpeg|webp)$/i.test(rel)) continue;
  const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  if (secretRegex.test(content)) secretHits.push(rel);
}

const manifestLines = fs
  .readFileSync(manifestPath, 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean);

let verified = 0;
let mismatched = 0;
const mismatchDetails = [];
const manifestFiles = new Set();

for (const line of manifestLines) {
  const match = line.match(/^([a-f0-9]{64})\s+(.+)$/);
  if (!match) {
    mismatched += 1;
    mismatchDetails.push({ line, reason: 'malformed_line' });
    continue;
  }
  const [, expectedHash, relPath] = match;
  manifestFiles.add(relPath);
  const abs = path.join(rootDir, relPath);
  if (!fs.existsSync(abs)) {
    mismatched += 1;
    mismatchDetails.push({ file: relPath, reason: 'missing_file' });
    continue;
  }
  const actualHash = sha256File(abs);
  if (actualHash !== expectedHash) {
    mismatched += 1;
    mismatchDetails.push({ file: relPath, reason: 'hash_mismatch', expectedHash, actualHash });
  } else {
    verified += 1;
  }
}

const untracked = files.filter((f) => !manifestFiles.has(f));
if (untracked.length > 0) {
  mismatched += untracked.length;
  for (const u of untracked) mismatchDetails.push({ file: u, reason: 'not_in_manifest' });
}

const scopePassed =
  metadata.problem_id === 13032 &&
  metadata.zero_cross_order_reuse === true &&
  missingDirs.length === 0 &&
  secretHits.length === 0 &&
  mismatched === 0 &&
  verified > 0;

const report = {
  benchmark: 'molorbit-3d-13032',
  problem_id: metadata.problem_id,
  zero_cross_order_reuse: metadata.zero_cross_order_reuse,
  checkedAt: new Date().toISOString(),
  requiredDirsPresent: missingDirs.length === 0,
  secretHits,
  verified,
  mismatched,
  mismatchDetails,
  passed: scopePassed,
};

fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
fs.writeFileSync(evidencePath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`check_scope_and_manifest: verified=${verified}, mismatched=${mismatched}, passed=${scopePassed}`);
if (!scopePassed) {
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
}
