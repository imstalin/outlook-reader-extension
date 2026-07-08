/**
 * platform-bench status <customerCode>
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const diffService = require('../services/diff-service');

module.exports = async function status(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);

  const spinner = ora('Computing status...').start();

  let latest = manifest.latestCoreCommit;
  if (await gitService.isGitRepo(absCore)) {
    try {
      latest = await gitService.getCurrentCommit(absCore);
    } catch (e) {
      // keep manifest value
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
  console.log(`${chalk.bold('Customer:')}            ${manifest.customer}`);
  console.log(
    `${chalk.bold('Base Core Commit:')}    ${shortCommit(manifest.baseCoreCommit)}`
  );
  console.log(
    `${chalk.bold('Current Core Commit:')} ${shortCommit(manifest.currentCoreCommit)}`
  );
  console.log(
    `${chalk.bold('Latest Core Commit:')}  ${shortCommit(report.latestCoreCommit)}`
  );
  console.log(`${chalk.bold('Core Changes:')}        ${report.coreChangedCount} files`);
  console.log(`${chalk.bold('Customer Overrides:')}  ${report.overrideCount} files`);
  console.log(`${chalk.bold('Safe Files:')}          ${chalk.green(report.safe.length)}`);
  console.log(`${chalk.bold('Conflict Files:')}      ${chalk.red(report.conflict.length)}`);
  console.log(
    `${chalk.bold('High-Risk Files:')}     ${report.highRisk.length ? chalk.red(report.highRisk.length) : 0}`
  );
  console.log(
    `${chalk.bold('Customer-Only:')}       ${chalk.blue(report.customerOnly.length)}`
  );
  console.log('');

  if (report.conflict.length || report.highRisk.length || report.protectedViolations.length) {
    console.log(
      chalk.yellow(
        `Run "platform-bench conflict-report ${customerCode}" to generate full report.`
      )
    );
  } else if (report.coreChangedCount > 0) {
    console.log(
      chalk.green(`All ${report.safe.length} core changes are safe to merge.`)
    );
    console.log(
      chalk.dim(`Run "platform-bench merge ${customerCode}" to apply them.`)
    );
  } else {
    console.log(chalk.dim('Customer is up to date with core.'));
  }
};

function shortCommit(c) {
  if (!c) return chalk.dim('(none)');
  return chalk.yellow(c.slice(0, 12));
}
