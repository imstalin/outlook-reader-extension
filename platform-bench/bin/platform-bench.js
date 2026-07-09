#!/usr/bin/env node

/**
 * platform-bench
 *
 * A CLI utility to register customers, track core-platform versions, and
 * surface conflicts between core changes and customer overrides.
 */

const { Command } = require('commander');
const chalk = require('chalk');
const pkg = require('../package.json');

const initCmd = require('../src/commands/init');
const registerCoreCmd = require('../src/commands/register-core');
const registerCustomerCmd = require('../src/commands/register-customer');
const statusCmd = require('../src/commands/status');
const diffCoreCmd = require('../src/commands/diff-core');
const conflictReportCmd = require('../src/commands/conflict-report');
const syncCoreCmd = require('../src/commands/sync-core');
const mergeCmd = require('../src/commands/merge');
const forkDiffCmd = require('../src/commands/fork-diff');
const forkReportCmd = require('../src/commands/fork-report');
const forkMergeCmd = require('../src/commands/fork-merge');
const cloneCoreCmd = require('../src/commands/clone-core');
const cloneCustomerCmd = require('../src/commands/clone-customer');
const cloneCmd = require('../src/commands/clone');

const program = new Command();

program
  .name('platform-bench')
  .description(
    'Manage core-platform <-> customer customizations: register, diff, report and merge. Also supports fork-tree sync (main product → customer fork).'
  )
  .version(pkg.version);

program
  .command('init')
  .description('Initialize a platform-bench workspace (.platform-bench/)')
  .action(async () => {
    await safeRun(initCmd);
  });

program
  .command('clone-core <gitUrl>')
  .description(
    'Clone main product (webapp) repo and register it (auth via GITLAB_TOKEN)'
  )
  .option('--dir <path>', 'Local clone directory (default: repos/webapp)')
  .option('--branch <name>', 'Branch to checkout (e.g. development)')
  .option('--depth <n>', 'Shallow clone depth (default: 50; 0 = full)', '50')
  .option('--no-register', 'Clone only; do not register-core')
  .action(async (gitUrl, options) => {
    await safeRun(() =>
      cloneCoreCmd(gitUrl, {
        dir: options.dir,
        branch: options.branch,
        depth: options.depth,
        register: options.register,
      })
    );
  });

program
  .command('clone-customer <customerCode> <gitUrl>')
  .description(
    'Clone customer fork and register it (auth via GITLAB_TOKEN)'
  )
  .option('--dir <path>', 'Local clone directory (default: repos/<code>)')
  .option('--branch <name>', 'Branch to checkout (e.g. development)')
  .option('--depth <n>', 'Shallow clone depth (default: 50; 0 = full)', '50')
  .option('--no-register', 'Clone only; do not register-customer')
  .action(async (customerCode, gitUrl, options) => {
    await safeRun(() =>
      cloneCustomerCmd(customerCode, gitUrl, {
        dir: options.dir,
        branch: options.branch,
        depth: options.depth,
        register: options.register,
      })
    );
  });

program
  .command('clone')
  .description(
    'Clone main product + customer in one step, then register both'
  )
  .requiredOption('--main <gitUrl>', 'Main product (webapp) git URL')
  .requiredOption('--customer <gitUrl>', 'Customer fork git URL')
  .requiredOption('--customer-code <code>', 'Customer code (e.g. lamborghini)')
  .option('--dir <path>', 'Parent directory for clones (default: repos)', 'repos')
  .option('--branch <name>', 'Branch to checkout', 'development')
  .option('--depth <n>', 'Shallow clone depth (default: 50; 0 = full)', '50')
  .action(async (options) => {
    await safeRun(() =>
      cloneCmd({
        main: options.main,
        customer: options.customer,
        customerCode: options.customerCode,
        dir: options.dir,
        branch: options.branch,
        depth: options.depth,
      })
    );
  });

program
  .command('register-core <coreRepoPath>')
  .description('Register the core-platform git repository')
  .action(async (coreRepoPath) => {
    await safeRun(() => registerCoreCmd(coreRepoPath));
  });

program
  .command('register-customer <customerCode> <customerRepoPath>')
  .description('Register a customer project and create its manifest')
  .action(async (customerCode, customerRepoPath) => {
    await safeRun(() => registerCustomerCmd(customerCode, customerRepoPath));
  });

program
  .command('status <customerCode>')
  .description('Show status for a customer (core commits, overrides, conflicts)')
  .action(async (customerCode) => {
    await safeRun(() => statusCmd(customerCode));
  });

program
  .command('diff-core <customerCode>')
  .description('Diff core base commit vs latest core master; classify files')
  .action(async (customerCode) => {
    await safeRun(() => diffCoreCmd(customerCode));
  });

program
  .command('conflict-report <customerCode>')
  .description('Generate Markdown + HTML conflict report for a customer')
  .action(async (customerCode) => {
    await safeRun(() => conflictReportCmd(customerCode));
  });

program
  .command('sync-core <customerCode>')
  .description('Pull latest core, update latestCoreCommit, diff and report')
  .action(async (customerCode) => {
    await safeRun(() => syncCoreCmd(customerCode));
  });

program
  .command('merge <customerCode>')
  .description('Apply safe core changes; skip conflicts; update currentCoreCommit')
  .option('--dry-run', 'Show what would be merged without writing files')
  .action(async (customerCode, options) => {
    await safeRun(() => mergeCmd(customerCode, options));
  });

program
  .command('fork-diff <customerCode>')
  .description(
    'Compare main product tree vs customer fork; classify safe-add / manual-merge / customer-only'
  )
  .action(async (customerCode) => {
    await safeRun(() => forkDiffCmd(customerCode));
  });

program
  .command('fork-report <customerCode>')
  .description(
    'Generate Markdown + HTML + JSON fork-sync report (main → customer)'
  )
  .action(async (customerCode) => {
    await safeRun(() => forkReportCmd(customerCode));
  });

program
  .command('fork-merge <customerCode>')
  .description(
    'Add main-only files into customer; never overwrite diverged or delete customer-only files'
  )
  .option('--dry-run', 'Show what would be added without writing files')
  .option(
    '--branch <name>',
    'Create/checkout this feature branch on the customer repo (required for writes)'
  )
  .option(
    '--allow-dirty',
    'Allow writing when the customer worktree has uncommitted changes'
  )
  .option(
    '--force',
    'Bypass protected-branch / dirty / missing --branch checks (not recommended)'
  )
  .action(async (customerCode, options) => {
    await safeRun(() =>
      forkMergeCmd(customerCode, {
        dryRun: options.dryRun,
        branch: options.branch,
        allowDirty: options.allowDirty,
        force: options.force,
      })
    );
  });

async function safeRun(fn) {
  try {
    await fn();
  } catch (err) {
    console.error(chalk.red('\n[platform-bench] Error:'), err.message);
    if (process.env.PLATFORM_BENCH_DEBUG) {
      console.error(err.stack);
    }
    process.exit(1);
  }
}

program.parseAsync(process.argv);
