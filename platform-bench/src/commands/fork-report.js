/**
 * platform-bench fork-report <customerCode>
 *
 * Writes fork-sync-report.{md,html,json} under the customer repo reports/.
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const forkDiffService = require('../services/fork-diff-service');
const forkReportService = require('../services/fork-report-service');

module.exports = async function forkReport(customerCode) {
  const { config, customerRepoPath, manifest } =
    await manifestService.loadCustomerByCode(customerCode, process.cwd());

  if (!config.coreRepoPath) {
    throw new Error('No main product repo registered. Run register-core first.');
  }

  const mainRepoPath = path.resolve(process.cwd(), config.coreRepoPath);

  const spinner = ora('Building fork sync report...').start();
  const report = await forkDiffService.classifyFork({
    mainRepoPath,
    customerRepoPath,
    manifest,
  });

  const { mdPath, htmlPath, jsonPath } =
    await forkReportService.writeForkReports({
      report,
      customerRepoPath,
    });

  manifest.syncMode = 'fork-tree';
  manifest.latestMainCommit = '';
  await manifestService.saveCustomerManifest(customerRepoPath, {
    ...manifest,
    lastForkReportAt: new Date().toISOString(),
    lastForkSummary: report.summary,
  });

  spinner.succeed('Fork sync report generated.');
  console.log('');
  console.log(`  ${chalk.bold('Markdown:')} ${path.relative(process.cwd(), mdPath)}`);
  console.log(`  ${chalk.bold('HTML:')}     ${path.relative(process.cwd(), htmlPath)}`);
  console.log(`  ${chalk.bold('JSON:')}     ${path.relative(process.cwd(), jsonPath)}`);
  console.log('');
  console.log(
    chalk.dim(
      `Safe add: ${report.safeAdd.length} | Manual: ${report.manualMerge.length} | Customer-only: ${report.customerOnly.length} | Identical: ${report.identical.length}`
    )
  );
};
