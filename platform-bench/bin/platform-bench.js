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

const program = new Command();

program
  .name('platform-bench')
  .description(
    'Manage core-platform <-> customer customizations: register, diff, report and merge.'
  )
  .version(pkg.version);

program
  .command('init')
  .description('Initialize a platform-bench workspace (.platform-bench/)')
  .action(async () => {
    await safeRun(initCmd);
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
