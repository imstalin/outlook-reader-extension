/**
 * file-service
 *
 * Filesystem helpers and path translation between core repo and customer
 * `overrides/` folder.
 */

const fs = require('fs-extra');
const path = require('path');

/**
 * Convert a core-platform relative path into the equivalent customer override
 * path. We mirror the core structure under `overrides/`, but drop the leading
 * `src/` so override paths read as `overrides/components/Header.jsx` instead of
 * `overrides/src/components/Header.jsx`.
 *
 *   src/components/Header.jsx  -> overrides/components/Header.jsx
 *   messages/en.json           -> overrides/messages/en.json
 *   public/logo.svg            -> overrides/public/logo.svg
 */
function coreToOverridePath(coreRelPath) {
  const normalized = coreRelPath.replace(/\\/g, '/');
  if (normalized.startsWith('src/')) {
    return path.posix.join('overrides', normalized.slice(4));
  }
  return path.posix.join('overrides', normalized);
}

/**
 * Reverse of coreToOverridePath. We do a best-effort lookup: if there is a
 * `src/<rest>` file in the core repo, we prefer that. Otherwise we return
 * the non-src variant.
 */
function overrideToCorePath(overrideRelPath, coreRepoPath) {
  const normalized = overrideRelPath.replace(/\\/g, '/');
  const rest = normalized.startsWith('overrides/')
    ? normalized.slice('overrides/'.length)
    : normalized;

  const srcCandidate = path.posix.join('src', rest);
  if (coreRepoPath && fs.existsSync(path.join(coreRepoPath, srcCandidate))) {
    return srcCandidate;
  }
  return rest;
}

/**
 * Recursively list files under `dir`, returning POSIX-style relative paths.
 *
 * @param {string} dir
 * @param {object} [options]
 * @param {boolean} [options.includeDotfiles=false] include files/dirs starting
 *   with `.` (still skips `.git` / `node_modules` / `.next` by name)
 * @param {string[]} [options.skipNames=['.git','node_modules','.next']]
 */
async function listFilesRecursive(dir, options = {}) {
  const includeDotfiles = !!options.includeDotfiles;
  const skipNames = new Set(
    options.skipNames || ['.git', 'node_modules', '.next']
  );
  if (!(await fs.pathExists(dir))) return [];
  const out = [];
  async function walk(current, rel) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (skipNames.has(entry.name)) continue;
      if (!includeDotfiles && entry.name.startsWith('.')) continue;
      const full = path.join(current, entry.name);
      const r = rel ? path.posix.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        await walk(full, r);
      } else if (entry.isFile()) {
        out.push(r);
      }
    }
  }
  await walk(dir, '');
  return out;
}

function isUnderAny(filePath, prefixes) {
  const normalized = filePath.replace(/\\/g, '/');
  return prefixes.some((p) => {
    const prefix = p.replace(/\\/g, '/').replace(/\/$/, '');
    return normalized === prefix || normalized.startsWith(prefix + '/');
  });
}

async function readFileSafe(filePath) {
  try {
    if (!(await fs.pathExists(filePath))) return null;
    return await fs.readFile(filePath, 'utf8');
  } catch (e) {
    return null;
  }
}

module.exports = {
  coreToOverridePath,
  overrideToCorePath,
  listFilesRecursive,
  isUnderAny,
  readFileSafe,
};
