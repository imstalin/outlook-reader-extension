/**
 * platform-bench sync-core <customerCode>
 *
 * - Fetches/pulls latest core master
 * - Updates latestCoreCommit on the customer manifest
 * - Runs diff classification
 * - Generates conflict report
 * - Does NOT auto-merge conflict files
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const diffService = require('../services/diff-service');
const reportService = require('../services/report-service');

module.exports = async function syncCore(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);
  const branch = config.coreBranch || 'master';

  const isRepo = await gitService.isGitRepo(absCore);
  if (!isRepo) {
    throw new Error(
      `Core repo at ${absCore} is not a git repository. Cannot sync.`
    );
  }

  const spinner = ora(`Pulling latest core (${branch})...`).start();
  try {
    await gitService.fetchAll(absCore);
    await gitService.pullBranch(absCore, branch);
    const latest = await gitService.getCurrentCommit(absCore);
    manifest.latestCoreCommit = latest;
    config.coreCurrentCommit = latest;
    await manifestService.saveBenchConfig(config, process.cwd());
    spinner.succeed(`Core synced to ${chalk.yellow(latest.slice(0, 12))}.`);
  } catch (e) {
    spinner.fail('Failed to pull latest core.');
    throw e;
  }

  const spinner2 = ora('Classifying changes and generating report...').start();
  const report = await diffService.classify({
    coreRepoPath: absCore,
    customerRepoPath,
    manifest,
  });
  const { mdPath, htmlPath, jsonPath } = await reportService.writeReports({
    report,
    customerRepoPath,
    coreRepoPath: absCore,
  });
  await manifestService.saveCustomerManifest(customerRepoPath, manifest);
  spinner2.succeed('Report generated.');

  console.log('');
  console.log(`  ${chalk.bold('Base:')}   ${shortCommit(manifest.baseCoreCommit)}`);
  console.log(`  ${chalk.bold('Latest:')} ${shortCommit(manifest.latestCoreCommit)}`);
  console.log('');
  console.log(`  ${chalk.bold('Safe:')}        ${chalk.green(report.safe.length)}`);
  console.log(`  ${chalk.bold('Conflicts:')}   ${chalk.red(report.conflict.length)}`);
  console.log(`  ${chalk.bold('High-risk:')}   ${chalk.red(report.highRisk.length)}`);
  console.log(`  ${chalk.bold('Customer:')}    ${chalk.blue(report.customerOnly.length)}`);
  console.log('');
  console.log(`  ${chalk.bold('Markdown:')} ${path.relative(process.cwd(), mdPath)}`);
  console.log(`  ${chalk.bold('HTML:')}     ${path.relative(process.cwd(), htmlPath)}`);
  console.log(`  ${chalk.bold('JSON:')}     ${path.relative(process.cwd(), jsonPath)}`);
  console.log('');
  console.log(
    chalk.dim(
      `Run "platform-bench merge ${customerCode}" to apply safe changes. Conflicts will be skipped.`
    )
  );
};

function shortCommit(c) {
  return c ? chalk.yellow(c.slice(0, 12)) : chalk.dim('(none)');
}
