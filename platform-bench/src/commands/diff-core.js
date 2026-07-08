/**
 * platform-bench diff-core <customerCode>
 *
 * Lists files changed in core between baseCoreCommit and latest core master,
 * then classifies each entry against the customer's overrides.
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const diffService = require('../services/diff-service');

module.exports = async function diffCore(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);

  const spinner = ora('Computing core <-> customer diff...').start();
  let latest = manifest.latestCoreCommit;
  if (await gitService.isGitRepo(absCore)) {
    try {
      latest = await gitService.getCurrentCommit(absCore);
    } catch (e) {
      // ignore
    }
  }
  manifest.latestCoreCommit = latest || manifest.latestCoreCommit;

  const report = await diffService.classify({
    coreRepoPath: absCore,
    customerRepoPath,
    manifest,
  });
  spinner.stop();

  console.log('');
  console.log(chalk.bold(`Customer: ${customerCode}`));
  console.log(
    chalk.dim(
      `Comparing ${shortCommit(manifest.baseCoreCommit)} -> ${shortCommit(report.latestCoreCommit)}`
    )
  );
  console.log('');

  printSection(
    chalk.red('Conflicts'),
    report.conflict,
    (c) => `${c.file}  <->  ${c.override}`
  );
  printSection(
    chalk.red('High-Risk (direct core overwrite)'),
    report.highRisk,
    (h) => `${h.file}  (${h.reason})`
  );
  printSection(
    chalk.green('Safe to merge'),
    report.safe,
    (s) => `[${s.coreStatus}] ${s.file}`
  );
  printSection(
    chalk.blue('Customer-only overrides'),
    report.customerOnly,
    (c) => `${c.override}  ->  ${c.file}`
  );
  printSection(
    chalk.yellow('Protected-path violations'),
    report.protectedViolations,
    (v) => `${v.override}  ->  ${v.file}`
  );

  console.log('');
  console.log(
    chalk.dim(
      `Core changed: ${report.coreChangedCount} | safe: ${report.safe.length} | conflicts: ${report.conflict.length} | high-risk: ${report.highRisk.length} | customer-only: ${report.customerOnly.length}`
    )
  );

  return report;
};

function printSection(title, items, fmt) {
  console.log(chalk.bold(title) + chalk.dim(`  (${items.length})`));
  if (items.length === 0) {
    console.log('  ' + chalk.dim('(none)'));
  } else {
    for (const it of items) {
      console.log('  - ' + fmt(it));
    }
  }
  console.log('');
}

function shortCommit(c) {
  return c ? c.slice(0, 12) : '(none)';
}
