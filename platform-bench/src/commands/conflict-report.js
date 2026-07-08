/**
 * platform-bench conflict-report <customerCode>
 *
 * Writes:
 *   <customerRepoPath>/reports/conflict-report.md
 *   <customerRepoPath>/reports/conflict-report.html
 *   <customerRepoPath>/reports/conflict-report.json
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const diffService = require('../services/diff-service');
const reportService = require('../services/report-service');

module.exports = async function conflictReport(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);

  const spinner = ora('Building conflict report...').start();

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

  const { mdPath, htmlPath, jsonPath } = await reportService.writeReports({
    report,
    customerRepoPath,
    coreRepoPath: absCore,
  });

  await manifestService.saveCustomerManifest(customerRepoPath, manifest);

  spinner.succeed('Conflict report generated.');
  console.log('');
  console.log(`  ${chalk.bold('Markdown:')} ${path.relative(process.cwd(), mdPath)}`);
  console.log(`  ${chalk.bold('HTML:')}     ${path.relative(process.cwd(), htmlPath)}`);
  console.log(`  ${chalk.bold('JSON:')}     ${path.relative(process.cwd(), jsonPath)}`);
  console.log('');
  console.log(
    chalk.dim(
      `Safe: ${report.safe.length} | Conflict: ${report.conflict.length} | High-risk: ${report.highRisk.length} | Customer-only: ${report.customerOnly.length}`
    )
  );
};
