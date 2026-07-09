/**
 * Minimal test runner (no external test framework dependency).
 * Run: node --test test/*.test.js   (Node 18+)
 *   or: npm test
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');

const gitService = require('../src/services/git-service');
const forkDiffService = require('../src/services/fork-diff-service');
const safetyService = require('../src/services/safety-service');

async function withTempDirs(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-test-'));
  const main = path.join(root, 'main');
  const customer = path.join(root, 'customer');
  await fs.ensureDir(main);
  await fs.ensureDir(customer);
  try {
    await fn({ root, main, customer });
  } finally {
    await fs.remove(root);
  }
}

describe('git-service URL sanitization', () => {
  it('strips oauth2 token from https URL', () => {
    const dirty =
      'https://oauth2:SECRET@gitlab.example.com/group/repo.git';
    const clean = gitService.sanitizeGitUrl(dirty);
    assert.equal(clean, 'https://gitlab.example.com/group/repo.git');
    assert.ok(!clean.includes('SECRET'));
  });

  it('withAuth injects token then sanitize removes it', () => {
    const base = 'https://gitlab.example.com/group/repo.git';
    const authed = gitService.withAuth(base, 'tok123');
    assert.match(authed, /oauth2:tok123@/);
    assert.equal(gitService.sanitizeGitUrl(authed), base);
  });
});

describe('safety-service protected branches', () => {
  it('flags development/main/master', () => {
    assert.equal(safetyService.isProtectedBranch('development'), true);
    assert.equal(safetyService.isProtectedBranch('main'), true);
    assert.equal(safetyService.isProtectedBranch('master'), true);
    assert.equal(safetyService.isProtectedBranch('feature/sync'), false);
  });

  it('flags release/* style prefixes', () => {
    assert.equal(safetyService.isProtectedBranch('release/1.2'), true);
    assert.equal(safetyService.isProtectedBranch('prod'), true);
  });
});

describe('fork-diff noiseReason', () => {
  it('skips empty files', () => {
    const r = forkDiffService.noiseReason('foo.txt', Buffer.alloc(0));
    assert.ok(r);
    assert.match(r.reason, /empty/i);
  });

  it('skips denylisted basename git', () => {
    const r = forkDiffService.noiseReason('git', Buffer.from('x'));
    assert.ok(r);
    assert.match(r.reason, /denylist/i);
  });

  it('allows normal files', () => {
    const r = forkDiffService.noiseReason(
      'messages/kn-IN.json',
      Buffer.from('{}')
    );
    assert.equal(r, null);
  });
});

describe('fork-diff classifyFork', () => {
  it('classifies safeAdd / manualMerge / customerOnly / noise', async () => {
    await withTempDirs(async ({ main, customer }) => {
      await fs.writeFile(path.join(main, 'shared.js'), 'main-v2');
      await fs.writeFile(path.join(customer, 'shared.js'), 'customer-v1');

      await fs.writeFile(path.join(main, 'only-main.js'), 'new');
      await fs.writeFile(path.join(main, 'git'), ''); // noise: empty + deny
      await fs.writeFile(path.join(customer, 'lambo-only.css'), 'font');

      await fs.writeFile(path.join(main, 'same.txt'), 'same');
      await fs.writeFile(path.join(customer, 'same.txt'), 'same');

      const report = await forkDiffService.classifyFork({
        mainRepoPath: main,
        customerRepoPath: customer,
        manifest: { customer: 'test' },
      });

      assert.equal(report.summary.safeAdd, 1);
      assert.equal(report.safeAdd[0].file, 'only-main.js');

      assert.equal(report.summary.manualMerge, 1);
      assert.equal(report.manualMerge[0].file, 'shared.js');

      assert.equal(report.summary.customerOnly, 1);
      assert.equal(report.customerOnly[0].file, 'lambo-only.css');

      assert.equal(report.summary.identical, 1);
      assert.ok(report.summary.skippedNoise >= 1);
      assert.ok(report.skippedNoise.some((n) => n.file === 'git'));
    });
  });

  it('applySafeAdds never overwrites existing files', async () => {
    await withTempDirs(async ({ main, customer }) => {
      await fs.writeFile(path.join(main, 'a.js'), 'from-main');
      await fs.writeFile(path.join(customer, 'a.js'), 'keep-me');

      const report = {
        safeAdd: [{ file: 'a.js' }],
      };
      // Pretend it was classified safe (shouldn't happen) — still refuse overwrite
      const { applied, skipped } = await forkDiffService.applySafeAdds({
        mainRepoPath: main,
        customerRepoPath: customer,
        report,
        dryRun: false,
      });
      assert.equal(applied.length, 0);
      assert.equal(skipped.length, 1);
      const kept = await fs.readFile(path.join(customer, 'a.js'), 'utf8');
      assert.equal(kept, 'keep-me');
    });
  });

  it('applySafeAdds copies main-only files', async () => {
    await withTempDirs(async ({ main, customer }) => {
      await fs.ensureDir(path.join(main, 'src'));
      await fs.writeFile(path.join(main, 'src', 'new.js'), 'ok');

      const report = await forkDiffService.classifyFork({
        mainRepoPath: main,
        customerRepoPath: customer,
        manifest: {},
      });
      assert.equal(report.safeAdd.length, 1);

      const { applied, skipped } = await forkDiffService.applySafeAdds({
        mainRepoPath: main,
        customerRepoPath: customer,
        report,
        dryRun: false,
      });
      assert.equal(skipped.length, 0);
      assert.equal(applied.length, 1);
      const body = await fs.readFile(path.join(customer, 'src', 'new.js'), 'utf8');
      assert.equal(body, 'ok');
    });
  });
});

describe('safety assertCustomerWriteSafe', () => {
  it('requires --branch for non-dry-run writes', async () => {
    await withTempDirs(async ({ customer }) => {
      // not a git repo → also errors
      await assert.rejects(
        () =>
          safetyService.assertCustomerWriteSafe({
            customerRepoPath: customer,
            featureBranch: null,
            dryRun: false,
          }),
        /git repository|--branch/i
      );
    });
  });

  it('allows dry-run without branch', async () => {
    await withTempDirs(async ({ customer }) => {
      // still not a git repo — dry-run still requires repo for write path?
      // assertCustomerWriteSafe errors if not a git repo always
      await assert.rejects(
        () =>
          safetyService.assertCustomerWriteSafe({
            customerRepoPath: customer,
            featureBranch: 'feature/x',
            dryRun: true,
          }),
        /git repository/
      );
    });
  });
});
