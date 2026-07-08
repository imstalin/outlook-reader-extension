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
};
