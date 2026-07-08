/**
 * platform-bench merge <customerCode>
 *
 * - Pulls latest core file content for every "safe" file
 * - Writes those files into the customer repo (mirroring core layout)
 * - Skips conflicts and high-risk files
 * - Updates currentCoreCommit only if all safe files merged cleanly
 */

const path = require('path');
const fs = require('fs-extra');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const diffService = require('../services/diff-service');
const reportService = require('../services/report-service');

module.exports = async function merge(customerCode, options = {}) {
  const dryRun = !!options.dryRun;
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);

  if (!(await gitService.isGitRepo(absCore))) {
    throw new Error(
      `Core repo at ${absCore} is not a git repository. Cannot merge.`
    );
  }

  const latest = await gitService.getCurrentCommit(absCore);
  manifest.latestCoreCommit = latest;

  const spinner = ora('Classifying core changes...').start();
  const report = await diffService.classify({
    coreRepoPath: absCore,
    customerRepoPath,
    manifest,
  });
  spinner.succeed(
    `Classified: ${report.safe.length} safe, ${report.conflict.length} conflict, ${report.highRisk.length} high-risk.`
  );

  if (report.safe.length === 0) {
    console.log('');
    console.log(chalk.dim('Nothing safe to merge.'));
    if (report.conflict.length || report.highRisk.length) {
      console.log(
        chalk.yellow(
          `Resolve conflicts/high-risk files first. See: customers/${customerCode}/reports/conflict-report.md`
        )
      );
    }
    return;
  }

  const applied = [];
  const skipped = [];
  const mergeSpinner = ora(
    `${dryRun ? '[dry-run] ' : ''}Applying ${report.safe.length} safe files...`
  ).start();

  for (const s of report.safe) {
    try {
      const content = await gitService.getFileAtCommit(absCore, latest, s.file);
      if (content === null) {
        if (s.coreStatus === 'D') {
          const target = path.join(customerRepoPath, s.file);
          if (await fs.pathExists(target)) {
            if (!dryRun) await fs.remove(target);
            applied.push({ file: s.file, action: 'deleted' });
          } else {
            applied.push({ file: s.file, action: 'deleted (already absent)' });
          }
          continue;
        }
        skipped.push({ file: s.file, reason: 'core file not found at latest' });
        continue;
      }
      const target = path.join(customerRepoPath, s.file);
      if (!dryRun) {
        await fs.ensureDir(path.dirname(target));
        await fs.writeFile(target, content, 'utf8');
      }
      applied.push({ file: s.file, action: s.coreStatus === 'A' ? 'added' : 'updated' });
    } catch (e) {
      skipped.push({ file: s.file, reason: e.message });
    }
  }
  mergeSpinner.succeed(
    `${dryRun ? '[dry-run] ' : ''}Applied ${applied.length}/${report.safe.length} safe files.`
  );

  const succeededAll = skipped.length === 0;
  if (!dryRun && succeededAll && report.safe.length > 0) {
    manifest.currentCoreCommit = latest;
  }

  await reportService.writeReports({
    report,
    customerRepoPath,
    coreRepoPath: absCore,
  });

  if (!dryRun) {
    await manifestService.saveCustomerManifest(customerRepoPath, manifest);
  }

  console.log('');
  console.log(chalk.bold('Merge summary:'));
  for (const a of applied) {
    console.log(`  ${chalk.green('+')} ${a.action.padEnd(8)} ${a.file}`);
  }
  for (const s of skipped) {
    console.log(`  ${chalk.yellow('!')} skipped  ${s.file} (${s.reason})`);
  }
  console.log('');
  if (report.conflict.length || report.highRisk.length) {
    console.log(
      chalk.yellow(
        `Skipped ${report.conflict.length} conflict + ${report.highRisk.length} high-risk file(s). See conflict-report.md.`
      )
    );
  }
  if (!dryRun && succeededAll && report.safe.length > 0) {
    console.log(
      chalk.green(
        `currentCoreCommit advanced to ${manifest.currentCoreCommit.slice(0, 12)}.`
      )
    );
  } else if (dryRun) {
    console.log(chalk.dim('Dry run: no files were written, manifest not updated.'));
  } else if (!succeededAll) {
    console.log(
      chalk.dim('Some files were skipped; currentCoreCommit not advanced.')
    );
  }
};
