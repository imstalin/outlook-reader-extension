/**
 * platform-bench register-customer <customerCode> <customerRepoPath>
 */

const path = require('path');
const fs = require('fs-extra');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');

module.exports = async function registerCustomer(customerCode, customerRepoPath) {
  if (!customerCode || !customerRepoPath) {
    throw new Error(
      'Usage: platform-bench register-customer <customerCode> <customerRepoPath>'
    );
  }

  await manifestService.ensureBench(process.cwd());
  const config = await manifestService.loadBenchConfig(process.cwd());
  if (!config.coreRepoPath) {
    throw new Error(
      'No core repo registered. Run "platform-bench register-core <path>" first.'
    );
  }

  const absCore = path.resolve(process.cwd(), config.coreRepoPath);
  const absCustomer = path.resolve(process.cwd(), customerRepoPath);

  const spinner = ora(`Registering customer ${customerCode}...`).start();

  await fs.ensureDir(absCustomer);
  await fs.ensureDir(path.join(absCustomer, 'overrides'));
  await fs.ensureDir(path.join(absCustomer, 'patches'));
  await fs.ensureDir(path.join(absCustomer, 'reports'));

  let baseCommit = '';
  if (await gitService.isGitRepo(absCore)) {
    try {
      baseCommit = await gitService.getCurrentCommit(absCore);
    } catch (e) {
      // ignore
    }
  }

  const templatePath = path.join(__dirname, '..', 'templates', 'customer-manifest.json');
  const template = await fs.readJson(templatePath);

  const manifestPath = manifestService.customerManifestPath(absCustomer);
  let manifest;
  if (await fs.pathExists(manifestPath)) {
    manifest = await fs.readJson(manifestPath);
    manifest.customer = manifest.customer || customerCode;
  } else {
    manifest = { ...template };
    manifest.customer = customerCode;
    manifest.createdAt = new Date().toISOString();
  }

  manifest.coreRepoPath = path.relative(absCustomer, absCore);
  manifest.customerRepoPath = path.relative(absCustomer, absCustomer) || '.';
  manifest.baseCoreCommit = manifest.baseCoreCommit || baseCommit;
  manifest.currentCoreCommit = manifest.currentCoreCommit || baseCommit;
  manifest.latestCoreCommit = manifest.latestCoreCommit || '';
  manifest.overrideStrategy = manifest.overrideStrategy || 'file-override';
  // overrides = classic overrides/ layout; fork-tree = full customer fork of main
  manifest.syncMode = manifest.syncMode || 'fork-tree';
  manifest.forkIgnore = manifest.forkIgnore || [];
  manifest.protectedCorePaths = manifest.protectedCorePaths || [
    'src/lib',
    'src/services',
    'src/app',
  ];
  manifest.allowedOverridePaths = manifest.allowedOverridePaths || [
    'src/components',
    'src/themes',
    'messages',
    'public',
  ];

  await manifestService.saveCustomerManifest(absCustomer, manifest);

  config.customers = config.customers || {};
  config.customers[customerCode] = {
    customerRepoPath: path.relative(process.cwd(), absCustomer) || absCustomer,
    registeredAt: new Date().toISOString(),
  };
  await manifestService.saveBenchConfig(config, process.cwd());

  spinner.succeed(`Customer ${chalk.bold(customerCode)} registered.`);
  console.log('');
  console.log(`  ${chalk.bold('Path:')}             ${config.customers[customerCode].customerRepoPath}`);
  console.log(`  ${chalk.bold('Manifest:')}         ${path.relative(process.cwd(), manifestPath)}`);
  console.log(`  ${chalk.bold('Base core commit:')} ${manifest.baseCoreCommit ? chalk.yellow(manifest.baseCoreCommit.slice(0, 12)) : '(not a git repo)'}`);
  console.log('');
  console.log(chalk.dim('Created folders: overrides/, patches/, reports/'));
};
