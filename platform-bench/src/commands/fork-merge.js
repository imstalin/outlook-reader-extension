/**
 * platform-bench fork-merge <customerCode>
 *
 * Copies ONLY main-only (safeAdd) files into the customer repo.
 * Never overwrites diverged files. Never deletes customer-only files.
 * Never modifies the main product repo.
 *
 * Hardening:
 *  - requires --branch (feature) unless --force / dry-run
 *  - refuses protected branches (development/main/…)
 *  - refuses dirty customer worktree unless --allow-dirty
 *  - snapshots main HEAD and asserts it did not change
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const forkDiffService = require('../services/fork-diff-service');
const forkReportService = require('../services/fork-report-service');
const gitService = require('../services/git-service');
const safetyService = require('../services/safety-service');

module.exports = async function forkMerge(customerCode, options = {}) {
  const dryRun = !!options.dryRun;
  const featureBranch = options.branch || null;
  const allowDirty = !!options.allowDirty;
  const force = !!options.force;

  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  if (!config.coreRepoPath) {
    throw new Error('No main product repo registered. Run register-core first.');
  }

  const mainRepoPath = path.resolve(process.cwd(), config.coreRepoPath);

  const mainBefore = await safetyService.snapshotMainHead(mainRepoPath);

  try {
    await safetyService.assertCustomerWriteSafe({
      customerRepoPath,
      featureBranch,
      dryRun,
      allowDirty,
      force,
      protectedBranches: manifest.protectedBranches || [],
    });
  } catch (e) {
    if (e.warnings && e.warnings.length) {
      for (const w of e.warnings) console.error(chalk.yellow(w));
    }
    throw e;
  }

  if (featureBranch && !dryRun) {
    const isRepo = await gitService.isGitRepo(customerRepoPath);
    if (!isRepo) {
      throw new Error(
        `Customer path is not a git repo; cannot create branch ${featureBranch}`
      );
    }
    // Re-check dirty after safety (branch switch needs clean tree unless allowDirty)
    const g = gitService.git(customerRepoPath);
    const branches = await g.branchLocal();
    if (branches.all.includes(featureBranch)) {
      await g.checkout(featureBranch);
      console.log(
        chalk.dim(`Checked out existing customer branch: ${featureBranch}`)
      );
    } else {
      await g.checkoutLocalBranch(featureBranch);
      console.log(
        chalk.dim(`Created customer feature branch: ${featureBranch}`)
      );
    }
  } else if (featureBranch && dryRun) {
    console.log(
      chalk.dim(
        `[dry-run] Would create/checkout customer branch: ${featureBranch}`
      )
    );
  }

  const spinner = ora('Classifying fork trees...').start();
  const report = await forkDiffService.classifyFork({
    mainRepoPath,
    customerRepoPath,
    manifest,
  });
  spinner.succeed(
    `Classified: ${report.safeAdd.length} safe-add, ${report.manualMerge.length} manual-merge, ${report.customerOnly.length} customer-only` +
      (report.skippedNoise.length
        ? `, ${report.skippedNoise.length} noise-skipped`
        : '') +
      '.'
  );

  if (report.skippedNoise.length) {
    console.log('');
    console.log(chalk.dim('Noise skipped (not auto-added):'));
    for (const n of report.skippedNoise.slice(0, 15)) {
      console.log(chalk.dim(`  - ${n.file} (${n.reason})`));
    }
    if (report.skippedNoise.length > 15) {
      console.log(
        chalk.dim(`  … and ${report.skippedNoise.length - 15} more`)
      );
    }
  }

  if (report.safeAdd.length === 0) {
    console.log('');
    console.log(chalk.dim('Nothing safe to add from main product.'));
    if (report.manualMerge.length) {
      console.log(
        chalk.yellow(
          `${report.manualMerge.length} file(s) need manual merge. See fork-sync-report.md.`
        )
      );
    }
    await forkReportService.writeForkReports({ report, customerRepoPath });
    await safetyService.assertMainUnchanged(mainRepoPath, mainBefore);
    return;
  }

  const mergeSpinner = ora(
    `${dryRun ? '[dry-run] ' : ''}Adding ${report.safeAdd.length} main-only file(s)...`
  ).start();

  const { applied, skipped } = await forkDiffService.applySafeAdds({
    mainRepoPath,
    customerRepoPath,
    report,
    dryRun,
  });

  mergeSpinner.succeed(
    `${dryRun ? '[dry-run] ' : ''}Applied ${applied.length}/${report.safeAdd.length} safe-add file(s).`
  );

  await forkReportService.writeForkReports({ report, customerRepoPath });

  if (!dryRun) {
    await manifestService.saveCustomerManifest(customerRepoPath, {
      ...manifest,
      syncMode: 'fork-tree',
      lastForkMergeAt: new Date().toISOString(),
      lastForkSummary: report.summary,
    });
  }

  await safetyService.assertMainUnchanged(mainRepoPath, mainBefore);

  console.log('');
  console.log(chalk.bold('Fork merge summary:'));
  for (const a of applied) {
    console.log(`  ${chalk.green('+')} ${a.action.padEnd(8)} ${a.file}`);
  }
  for (const s of skipped) {
    console.log(`  ${chalk.yellow('!')} skipped  ${s.file} (${s.reason})`);
  }
  console.log('');
  if (report.manualMerge.length) {
    console.log(
      chalk.yellow(
        `Left ${report.manualMerge.length} diverged file(s) untouched (manual merge).`
      )
    );
  }
  if (report.customerOnly.length) {
    console.log(
      chalk.blue(
        `Preserved ${report.customerOnly.length} customer-only file(s) (never deleted).`
      )
    );
  }
  if (dryRun) {
    console.log(chalk.dim('Dry run: no files were written.'));
  } else {
    console.log(
      chalk.dim(
        'Main product repo was not modified. Review customer branch, then commit there.'
      )
    );
  }
};
