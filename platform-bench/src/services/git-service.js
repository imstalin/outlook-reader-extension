/**
 * git-service
 *
 * Thin wrapper over simple-git for the operations platform-bench needs:
 *  - current HEAD on a repo
 *  - latest commit on a branch
 *  - changed files between two commits
 *  - file content at a given commit
 *  - fetch / pull latest
 */

const simpleGit = require('simple-git');
const fs = require('fs-extra');
const path = require('path');

function git(repoPath) {
  if (!fs.existsSync(repoPath)) {
    throw new Error(`Repo path does not exist: ${repoPath}`);
  }
  return simpleGit({ baseDir: path.resolve(repoPath) });
}

async function isGitRepo(repoPath) {
  try {
    const g = git(repoPath);
    return await g.checkIsRepo();
  } catch (e) {
    return false;
  }
}

async function getCurrentCommit(repoPath) {
  const g = git(repoPath);
  const hash = await g.revparse(['HEAD']);
  return hash.trim();
}

async function getBranchCommit(repoPath, branch = 'master') {
  const g = git(repoPath);
  try {
    const hash = await g.revparse([branch]);
    return hash.trim();
  } catch (e) {
    const fallback = branch === 'master' ? 'main' : 'master';
    const hash = await g.revparse([fallback]);
    return hash.trim();
  }
}

async function fetchAll(repoPath) {
  const g = git(repoPath);
  await g.fetch(['--all', '--prune']);
}

async function pullBranch(repoPath, branch = 'master') {
  const g = git(repoPath);
  try {
    await g.pull('origin', branch);
  } catch (e) {
    const fallback = branch === 'master' ? 'main' : 'master';
    await g.pull('origin', fallback);
  }
}

/**
 * Returns a list of changed file objects between two commits in the form:
 *   [{ status: 'M' | 'A' | 'D' | 'R', file: 'src/...' }, ...]
 */
async function getChangedFiles(repoPath, fromCommit, toCommit) {
  const g = git(repoPath);
  if (!fromCommit || !toCommit) {
    return [];
  }
  const out = await g.raw(['diff', '--name-status', fromCommit, toCommit]);
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\t');
      const status = parts[0];
      const file = parts[parts.length - 1];
      return { status: status[0], file };
    });
}

async function getFileAtCommit(repoPath, commit, filePath) {
  const g = git(repoPath);
  try {
    return await g.show([`${commit}:${filePath}`]);
  } catch (e) {
    return null;
  }
}

async function getRepoInfo(repoPath) {
  const g = git(repoPath);
  let branch = '';
  let remote = '';
  try {
    const status = await g.status();
    branch = status.current || '';
  } catch (e) {
    // ignore
  }
  try {
    const remotes = await g.getRemotes(true);
    const origin = remotes.find((r) => r.name === 'origin');
    remote = origin ? origin.refs.fetch : '';
  } catch (e) {
    // ignore
  }
  return { branch, remote };
}

/**
 * Strip userinfo (oauth2:token@, user:pass@) from a git URL so credentials
 * are never persisted in remotes or config files.
 */
function sanitizeGitUrl(url) {
  if (!url) return url;
  try {
    const u = new URL(url);
    u.username = '';
    u.password = '';
    // URL() drops empty auth but may leave trailing @ in some engines — rebuild
    const authGone = u.toString().replace(/:\/\/[^/]*@/, '://');
    return authGone;
  } catch (e) {
    return url.replace(/^(https?:\/\/)[^/@]+@/i, '$1');
  }
}

/**
 * Build an authenticated clone URL.
 * Prefer token from env (GITLAB_TOKEN / PLATFORM_BENCH_GIT_TOKEN) over
 * credentials already embedded in the URL.
 */
function withAuth(url, token) {
  const clean = sanitizeGitUrl(url);
  const t =
    token ||
    process.env.PLATFORM_BENCH_GIT_TOKEN ||
    process.env.GITLAB_TOKEN ||
    '';
  if (!t) {
    // If caller already embedded credentials, keep them for the clone only
    if (/^https?:\/\/[^/@]+@/i.test(url)) return url;
    return clean;
  }
  try {
    const u = new URL(clean);
    u.username = 'oauth2';
    u.password = t;
    return u.toString();
  } catch (e) {
    return clean;
  }
}

/**
 * Clone a remote repo into targetDir.
 * After clone, origin is rewritten to a credential-free URL.
 *
 * @returns {{ targetDir, cleanUrl, commit, branch, reused: boolean }}
 */
async function cloneRepo(url, targetDir, options = {}) {
  const {
    branch = null,
    depth = null,
    token = null,
  } = options;

  const cleanUrl = sanitizeGitUrl(url);
  const authUrl = withAuth(url, token);
  const absTarget = path.resolve(targetDir);

  if (await fs.pathExists(absTarget)) {
    if (await isGitRepo(absTarget)) {
      // Ensure remote has no embedded credentials
      try {
        const g = git(absTarget);
        await g.remote(['set-url', 'origin', cleanUrl]);
      } catch (e) {
        // ignore
      }
      const commit = await getCurrentCommit(absTarget);
      const info = await getRepoInfo(absTarget);
      return {
        targetDir: absTarget,
        cleanUrl,
        commit,
        branch: info.branch,
        reused: true,
      };
    }
    throw new Error(
      `Target path exists and is not a git repo: ${absTarget}. Remove it or choose another --dir.`
    );
  }

  await fs.ensureDir(path.dirname(absTarget));

  const cloneOpts = [];
  if (branch) cloneOpts.push('--branch', branch);
  if (depth && Number(depth) > 0) {
    cloneOpts.push('--depth', String(depth));
  }

  const parentGit = simpleGit();
  await parentGit.clone(authUrl, absTarget, cloneOpts);

  const g = git(absTarget);
  await g.remote(['set-url', 'origin', cleanUrl]);

  const commit = await getCurrentCommit(absTarget);
  const info = await getRepoInfo(absTarget);

  return {
    targetDir: absTarget,
    cleanUrl,
    commit,
    branch: info.branch,
    reused: false,
  };
}

module.exports = {
  git,
  isGitRepo,
  getCurrentCommit,
  getBranchCommit,
  fetchAll,
  pullBranch,
  getChangedFiles,
  getFileAtCommit,
  getRepoInfo,
  sanitizeGitUrl,
  withAuth,
  cloneRepo,
};
