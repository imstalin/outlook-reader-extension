/**
 * platform-bench fork-diff <customerCode>
 *
 * Compare main product tree vs customer fork. Never mutates either repo.
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const forkDiffService = require('../services/fork-diff-service');

module.exports = async function forkDiff(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  if (!config.coreRepoPath) {
    throw new Error('No main product repo registered. Run register-core first.');
  }

  const mainRepoPath = path.resolve(process.cwd(), config.coreRepoPath);

  const spinner = ora('Comparing main product ↔ customer trees...').start();
  const report = await forkDiffService.classifyFork({
    mainRepoPath,
    customerRepoPath,
    manifest,
  });
  spinner.stop();

  console.log('');
  console.log(chalk.bold(`Customer: ${customerCode}`));
  console.log(chalk.dim('Mode: fork-tree (main → customer)'));
  console.log('');
  console.log(
    `${chalk.bold('Main files:')}     ${report.mainFileCount}`
  );
  console.log(
    `${chalk.bold('Customer files:')} ${report.customerFileCount}`
  );
  console.log('');

  printSection(
    chalk.green('Safe to add (main-only)'),
    report.safeAdd,
    (s) => s.file
  );
  printSection(
    chalk.red('Manual merge (customer-specific / diverged)'),
    report.manualMerge,
    (m) => m.file
  );
  printSection(
    chalk.blue('Customer-only (preserve, never delete)'),
    report.customerOnly,
    (c) => c.file
  );
  printSection(
    chalk.dim('Noise skipped (not auto-added)'),
    report.skippedNoise || [],
    (n) => `${n.file}  (${n.reason})`
  );

  console.log(
    chalk.dim(
      `Identical: ${report.identical.length} | Safe add: ${report.safeAdd.length} | Manual: ${report.manualMerge.length} | Customer-only: ${report.customerOnly.length} | Noise: ${(report.skippedNoise || []).length}`
    )
  );
  console.log('');
  console.log(
    chalk.dim(
      `Run "platform-bench fork-report ${customerCode}" for Markdown/HTML/JSON.`
    )
  );
  console.log(
    chalk.dim(
      `Run "platform-bench fork-merge ${customerCode} --dry-run" to preview safe adds.`
    )
  );

  return report;
};

function printSection(title, items, fmt) {
  console.log(chalk.bold(title) + chalk.dim(`  (${items.length})`));
  if (items.length === 0) {
    console.log('  ' + chalk.dim('(none)'));
  } else {
    const show = items.slice(0, 40);
    for (const it of show) {
      console.log('  - ' + fmt(it));
    }
    if (items.length > show.length) {
      console.log(
        chalk.dim(`  … and ${items.length - show.length} more (see fork-report)`)
      );
    }
  }
  console.log('');
}
