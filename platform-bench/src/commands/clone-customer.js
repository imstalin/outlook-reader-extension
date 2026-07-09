/**
 * platform-bench clone-customer <customerCode> <gitUrl>
 *
 * Clone a customer fork and optionally register it.
 * Auth: PLATFORM_BENCH_GIT_TOKEN or GITLAB_TOKEN env, or oauth2:token@ in URL.
 * Credentials are stripped from origin after clone and never written to config.
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const registerCustomerCmd = require('./register-customer');

function defaultDirFromCode(customerCode) {
  return path.join('repos', customerCode);
}

module.exports = async function cloneCustomer(customerCode, gitUrl, options = {}) {
  if (!customerCode || !gitUrl) {
    throw new Error(
      'Usage: platform-bench clone-customer <customerCode> <gitUrl> [--dir <path>] [--branch development] [--depth 50]'
    );
  }

  await manifestService.ensureBench(process.cwd());

  const config = await manifestService.loadBenchConfig(process.cwd());
  if (!config.coreRepoPath && options.register !== false) {
    throw new Error(
      'No main product registered yet. Run "platform-bench clone-core <url>" (or register-core) first.'
    );
  }

  const targetDir = path.resolve(
    process.cwd(),
    options.dir || defaultDirFromCode(customerCode)
  );
  const branch = options.branch || null;
  const depth =
    options.depth === undefined || options.depth === null
      ? 50
      : Number(options.depth);

  const spinner = ora(
    `Cloning customer ${customerCode} into ${path.relative(process.cwd(), targetDir) || targetDir}...`
  ).start();

  let result;
  try {
    result = await gitService.cloneRepo(gitUrl, targetDir, {
      branch,
      depth: depth > 0 ? depth : null,
    });
  } catch (e) {
    spinner.fail(`Failed to clone customer ${customerCode}.`);
    throw e;
  }

  if (result.reused) {
    spinner.succeed(
      `Reused existing clone at ${path.relative(process.cwd(), result.targetDir)}.`
    );
  } else {
    spinner.succeed(`Customer ${chalk.bold(customerCode)} cloned.`);
  }

  console.log('');
  console.log(`  ${chalk.bold('Path:')}   ${path.relative(process.cwd(), result.targetDir) || result.targetDir}`);
  console.log(`  ${chalk.bold('Remote:')} ${result.cleanUrl}`);
  console.log(`  ${chalk.bold('Branch:')} ${result.branch || '(unknown)'}`);
  console.log(
    `  ${chalk.bold('HEAD:')}   ${result.commit ? chalk.yellow(result.commit.slice(0, 12)) : '(none)'}`
  );

  if (options.register !== false) {
    console.log('');
    await registerCustomerCmd(customerCode, result.targetDir);
  } else {
    console.log('');
    console.log(
      chalk.dim(
        `Next: platform-bench register-customer ${customerCode} ${path.relative(process.cwd(), result.targetDir) || result.targetDir}`
      )
    );
  }

  return result;
};
