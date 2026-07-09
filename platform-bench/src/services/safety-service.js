/**
 * safety-service
 *
 * Preflight checks before mutating the customer repo.
 */

const path = require('path');
const fs = require('fs-extra');

const gitService = require('./git-service');

const DEFAULT_PROTECTED_BRANCHES = [
  'development',
  'main',
  'master',
  'production',
  'prod',
  'release',
];

function isProtectedBranch(branch, extra = []) {
  if (!branch) return false;
  const name = String(branch).trim();
  const list = [...DEFAULT_PROTECTED_BRANCHES, ...extra];
  return list.some((p) => {
    if (p.endsWith('/*')) {
      const prefix = p.slice(0, -1);
      return name.startsWith(prefix);
    }
    if (p.endsWith('*')) {
      return name.startsWith(p.slice(0, -1));
    }
    return name === p || name.startsWith(`${p}/`);
  });
}

/**
 * Returns a short dirty-worktree summary, or null if clean.
 */
async function getDirtySummary(repoPath) {
  if (!(await gitService.isGitRepo(repoPath))) {
    return { dirty: false, summary: 'not a git repo' };
  }
  const g = gitService.git(repoPath);
  const status = await g.status();
  const dirty =
    status.files.length > 0 ||
    status.staged.length > 0 ||
    status.created.length > 0 ||
    status.deleted.length > 0 ||
    status.modified.length > 0 ||
    status.renamed.length > 0 ||
    status.not_added.length > 0;
  return {
    dirty,
    branch: status.current,
    ahead: status.ahead,
    behind: status.behind,
    fileCount: status.files.length,
    files: status.files.slice(0, 20).map((f) => `${f.index}${f.working_dir} ${f.path}`),
  };
}

/**
 * Assert customer repo is safe to write.
 *
 * @param {object} args
 * @param {string} args.customerRepoPath
 * @param {string|null} args.featureBranch  --branch value
 * @param {boolean} args.dryRun
 * @param {boolean} args.allowDirty
 * @param {boolean} args.force  allow writing on protected branch (discouraged)
 * @param {string[]} [args.protectedBranches]
 */
async function assertCustomerWriteSafe({
  customerRepoPath,
  featureBranch = null,
  dryRun = false,
  allowDirty = false,
  force = false,
  protectedBranches = [],
}) {
  const errors = [];
  const warnings = [];

  if (!(await fs.pathExists(customerRepoPath))) {
    throw new Error(`Customer repo path does not exist: ${customerRepoPath}`);
  }

  const isRepo = await gitService.isGitRepo(customerRepoPath);
  if (!isRepo) {
    errors.push('Customer path is not a git repository.');
  } else {
    const info = await gitService.getRepoInfo(customerRepoPath);
    const dirty = await getDirtySummary(customerRepoPath);

    if (!dryRun && !featureBranch && !force) {
      errors.push(
        'Refusing to write without --branch <feature>. ' +
          'Create/checkout a feature branch (not development/main). Use --force to override.'
      );
    }

    const targetBranch = featureBranch || dirty.branch || info.branch;
    if (!dryRun && isProtectedBranch(targetBranch, protectedBranches) && !force) {
      errors.push(
        `Refusing to write on protected branch "${targetBranch}". ` +
          'Pass --branch feature/... or --force (not recommended).'
      );
    }

    if (!dryRun && dirty.dirty && !allowDirty && !force) {
      errors.push(
        `Customer worktree is dirty (${dirty.fileCount} change(s)). ` +
          'Commit/stash first, or pass --allow-dirty / --force.'
      );
      if (dirty.files.length) {
        warnings.push(`Dirty sample: ${dirty.files.join('; ')}`);
      }
    }
  }

  if (errors.length) {
    const err = new Error(errors.join('\n'));
    err.warnings = warnings;
    err.code = 'SAFETY_CHECK_FAILED';
    throw err;
  }

  return { warnings };
}

/**
 * Snapshot main product HEAD so we can prove it was not modified.
 */
async function snapshotMainHead(mainRepoPath) {
  if (!(await gitService.isGitRepo(mainRepoPath))) {
    return { isRepo: false, commit: null, dirty: false };
  }
  const commit = await gitService.getCurrentCommit(mainRepoPath);
  const dirty = await getDirtySummary(mainRepoPath);
  return { isRepo: true, commit, dirty: dirty.dirty, branch: dirty.branch };
}

async function assertMainUnchanged(mainRepoPath, before) {
  if (!before || !before.isRepo) return;
  const after = await snapshotMainHead(mainRepoPath);
  if (before.commit && after.commit && before.commit !== after.commit) {
    throw new Error(
      `Main product HEAD changed during operation (${before.commit.slice(0, 12)} → ${after.commit.slice(0, 12)}). Aborting.`
    );
  }
  if (!before.dirty && after.dirty) {
    throw new Error(
      'Main product worktree became dirty during operation. Main must remain untouched.'
    );
  }
}

module.exports = {
  DEFAULT_PROTECTED_BRANCHES,
  isProtectedBranch,
  getDirtySummary,
  assertCustomerWriteSafe,
  snapshotMainHead,
  assertMainUnchanged,
};
