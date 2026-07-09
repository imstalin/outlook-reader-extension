/**
 * fork-diff-service
 *
 * Tree-to-tree comparison for full customer forks of the main product
 * (no shared git history, no overrides/ layout required).
 *
 * Classification:
 *   - safeAdd          : present only in main → safe to copy into customer
 *   - identical        : same path + same content → already in sync
 *   - manualMerge      : same path, different content → customer-specific;
 *                        never overwrite; requires manual merge
 *   - customerOnly     : present only in customer → never delete
 *   - skippedNoise     : main-only but filtered (empty / denylist / oversized)
 */

const path = require('path');
const fs = require('fs-extra');
const crypto = require('crypto');
const { createTwoFilesPatch } = require('diff');

const fileService = require('./file-service');

const DEFAULT_IGNORE = [
  '.git',
  'node_modules',
  '.next',
  '.DS_Store',
  'coverage',
  'dist',
  'build',
  '.turbo',
  '.cache',
  'reports',
  'platform-bench.json',
  'overrides',
  'patches',
];

/** Basename denylist — never auto-add these as "safe" (noise / accidents). */
const DEFAULT_SAFE_ADD_DENY = [
  'git', // empty stray file seen in webapp
  'Thumbs.db',
  '.DS_Store',
];

/** Default max bytes for an auto-added file (25 MiB). */
const DEFAULT_MAX_SAFE_ADD_BYTES = 25 * 1024 * 1024;

function shouldIgnore(relPosix, ignoreNames) {
  const parts = relPosix.split('/');
  return parts.some((p) => ignoreNames.includes(p));
}

async function listRepoFiles(repoPath, ignoreNames) {
  const all = await fileService.listFilesRecursive(repoPath, {
    includeDotfiles: true,
    skipNames: ignoreNames,
  });
  return all.filter((f) => !shouldIgnore(f, ignoreNames));
}

function fileHash(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function looksBinary(buf) {
  if (!buf || buf.length === 0) return false;
  const sample = buf.subarray(0, Math.min(buf.length, 8000));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return true;
  }
  return false;
}

function basenameOf(relPosix) {
  const parts = relPosix.split('/');
  return parts[parts.length - 1] || relPosix;
}

/**
 * Decide if a main-only file should be skipped instead of safe-added.
 * @returns {null|{reason:string}}
 */
function noiseReason(file, buf, options = {}) {
  const deny = options.safeAddDeny || DEFAULT_SAFE_ADD_DENY;
  const maxBytes = options.maxSafeAddBytes ?? DEFAULT_MAX_SAFE_ADD_BYTES;
  const allowEmpty = !!options.allowEmptySafeAdd;

  const base = basenameOf(file);
  if (deny.includes(base) || deny.includes(file)) {
    return { reason: `denylisted safe-add name: ${base}` };
  }
  if (!allowEmpty && (!buf || buf.length === 0)) {
    return { reason: 'empty file (0 bytes); skipped as noise' };
  }
  if (buf && buf.length > maxBytes) {
    return {
      reason: `file too large for auto-add (${buf.length} > ${maxBytes} bytes)`,
    };
  }
  return null;
}

/**
 * Compare main product tree vs customer tree.
 */
async function classifyFork({ mainRepoPath, customerRepoPath, manifest = {} }) {
  const ignoreNames = [
    ...DEFAULT_IGNORE,
    ...((manifest.forkIgnore || []).map((p) => String(p).replace(/\/$/, ''))),
  ];

  const safeAddDeny = [
    ...DEFAULT_SAFE_ADD_DENY,
    ...(manifest.safeAddDeny || []),
  ];
  const maxSafeAddBytes =
    manifest.maxSafeAddBytes ?? DEFAULT_MAX_SAFE_ADD_BYTES;
  const allowEmptySafeAdd = !!manifest.allowEmptySafeAdd;

  const mainFiles = await listRepoFiles(mainRepoPath, ignoreNames);
  const customerFiles = await listRepoFiles(customerRepoPath, ignoreNames);

  const mainSet = new Set(mainFiles);
  const customerSet = new Set(customerFiles);

  const safeAdd = [];
  const identical = [];
  const manualMerge = [];
  const customerOnly = [];
  const skippedNoise = [];

  for (const file of mainFiles) {
    const mainAbs = path.join(mainRepoPath, file);
    const mainBuf = await fs.readFile(mainAbs);
    const binary = looksBinary(mainBuf);

    if (!customerSet.has(file)) {
      const noise = noiseReason(file, mainBuf, {
        safeAddDeny,
        maxSafeAddBytes,
        allowEmptySafeAdd,
      });
      if (noise) {
        skippedNoise.push({
          file,
          binary,
          reason: noise.reason,
          action: 'skip-noise',
        });
        continue;
      }
      safeAdd.push({
        file,
        binary,
        reason: 'Present in main product only. Safe to add to customer branch.',
        action: 'add',
        bytes: mainBuf.length,
      });
      continue;
    }

    const customerAbs = path.join(customerRepoPath, file);
    const customerBuf = await fs.readFile(customerAbs);
    const same = fileHash(mainBuf) === fileHash(customerBuf);

    if (same) {
      identical.push({
        file,
        binary,
        reason: 'Identical in main and customer.',
        action: 'skip',
      });
    } else {
      manualMerge.push({
        file,
        binary,
        reason:
          'Content differs from main. Treated as customer-specific; do not overwrite. Manual merge required.',
        action: 'manual-merge',
        mainBytes: mainBuf.length,
        customerBytes: customerBuf.length,
      });
    }
  }

  for (const file of customerFiles) {
    if (mainSet.has(file)) continue;
    const customerAbs = path.join(customerRepoPath, file);
    const customerBuf = await fs.readFile(customerAbs);
    customerOnly.push({
      file,
      binary: looksBinary(customerBuf),
      reason:
        'Customer-only file. Never delete when syncing from main product.',
      action: 'preserve',
    });
  }

  const sortByFile = (a, b) => a.file.localeCompare(b.file);
  safeAdd.sort(sortByFile);
  identical.sort(sortByFile);
  manualMerge.sort(sortByFile);
  customerOnly.sort(sortByFile);
  skippedNoise.sort(sortByFile);

  return {
    mode: 'fork-tree',
    customer: manifest.customer || path.basename(customerRepoPath),
    mainRepoPath,
    customerRepoPath,
    mainFileCount: mainFiles.length,
    customerFileCount: customerFiles.length,
    safeAdd,
    identical,
    manualMerge,
    customerOnly,
    skippedNoise,
    safe: safeAdd,
    conflict: manualMerge,
    highRisk: [],
    protectedViolations: [],
    generatedAt: new Date().toISOString(),
    summary: {
      safeAdd: safeAdd.length,
      identical: identical.length,
      manualMerge: manualMerge.length,
      customerOnly: customerOnly.length,
      skippedNoise: skippedNoise.length,
    },
  };
}

async function buildUnifiedDiffForFile({
  mainRepoPath,
  customerRepoPath,
  file,
}) {
  const mainAbs = path.join(mainRepoPath, file);
  const customerAbs = path.join(customerRepoPath, file);
  const mainBuf = await fs.readFile(mainAbs);
  const customerBuf = await fs.readFile(customerAbs);

  if (looksBinary(mainBuf) || looksBinary(customerBuf)) {
    return `Binary files differ: main/${file} vs customer/${file}\n`;
  }

  return createTwoFilesPatch(
    `main/${file}`,
    `customer/${file}`,
    mainBuf.toString('utf8'),
    customerBuf.toString('utf8'),
    '@main',
    '@customer'
  );
}

/**
 * Apply only safeAdd files from main → customer. Never overwrites or deletes.
 */
async function applySafeAdds({
  mainRepoPath,
  customerRepoPath,
  report,
  dryRun = false,
}) {
  const applied = [];
  const skipped = [];

  for (const entry of report.safeAdd || []) {
    try {
      const src = path.join(mainRepoPath, entry.file);
      const dest = path.join(customerRepoPath, entry.file);
      if (await fs.pathExists(dest)) {
        skipped.push({
          file: entry.file,
          reason: 'destination already exists (refusing overwrite)',
        });
        continue;
      }
      if (!dryRun) {
        await fs.ensureDir(path.dirname(dest));
        await fs.copy(src, dest, { overwrite: false, errorOnExist: true });
      }
      applied.push({ file: entry.file, action: 'added' });
    } catch (e) {
      skipped.push({ file: entry.file, reason: e.message });
    }
  }

  return { applied, skipped };
}

module.exports = {
  classifyFork,
  buildUnifiedDiffForFile,
  applySafeAdds,
  noiseReason,
  DEFAULT_IGNORE,
  DEFAULT_SAFE_ADD_DENY,
  DEFAULT_MAX_SAFE_ADD_BYTES,
};
