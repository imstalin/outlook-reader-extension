/**
 * platform-bench clone
 *
 * Clone main product + customer in one step, then register both.
 *
 *   platform-bench clone \
 *     --main <webapp-git-url> \
 *     --customer-code lamborghini \
 *     --customer <lamborghini-git-url> \
 *     [--dir repos] \
 *     [--branch development] \
 *     [--depth 50]
 */

const path = require('path');
const chalk = require('chalk');

const manifestService = require('../services/manifest-service');
const cloneCoreCmd = require('./clone-core');
const cloneCustomerCmd = require('./clone-customer');

module.exports = async function cloneBoth(options = {}) {
  const mainUrl = options.main;
  const customerUrl = options.customer;
  const customerCode = options.customerCode;

  if (!mainUrl || !customerUrl || !customerCode) {
    throw new Error(
      [
        'Usage:',
        '  platform-bench clone \\',
        '    --main <webapp-git-url> \\',
        '    --customer-code <code> \\',
        '    --customer <customer-git-url> \\',
        '    [--dir repos] [--branch development] [--depth 50]',
        '',
        'Auth: export GITLAB_TOKEN=...  (or PLATFORM_BENCH_GIT_TOKEN)',
        'Do not put tokens into committed files.',
      ].join('\n')
    );
  }

  await manifestService.ensureBench(process.cwd());

  const baseDir = options.dir || 'repos';
  const shared = {
    branch: options.branch || 'development',
    depth: options.depth === undefined ? 50 : Number(options.depth),
    register: true,
  };

  console.log(chalk.bold('1/2  Cloning main product (webapp)...'));
  console.log('');
  const main = await cloneCoreCmd(mainUrl, {
    ...shared,
    dir: path.join(baseDir, 'webapp'),
  });

  console.log('');
  console.log(chalk.bold(`2/2  Cloning customer (${customerCode})...`));
  console.log('');
  const customer = await cloneCustomerCmd(customerCode, customerUrl, {
    ...shared,
    dir: path.join(baseDir, customerCode),
  });

  console.log('');
  console.log(chalk.green('Clone + register complete.'));
  console.log('');
  console.log(chalk.bold('Next:'));
  console.log(`  ${chalk.cyan('platform-bench fork-diff')} ${customerCode}`);
  console.log(`  ${chalk.cyan('platform-bench fork-report')} ${customerCode}`);
  console.log(
    `  ${chalk.cyan('platform-bench fork-merge')} ${customerCode} --dry-run`
  );
  console.log(
    `  ${chalk.cyan('platform-bench fork-merge')} ${customerCode} --branch feature/sync-from-webapp`
  );

  return { main, customer };
};
