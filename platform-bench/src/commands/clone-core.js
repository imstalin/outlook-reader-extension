/**
 * platform-bench clone-core <gitUrl>
 *
 * Clone the main product (webapp) repo and optionally register it.
 * Auth: PLATFORM_BENCH_GIT_TOKEN or GITLAB_TOKEN env, or oauth2:token@ in URL.
 * Credentials are stripped from origin after clone and never written to config.
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');
const registerCoreCmd = require('./register-core');

function defaultDirFromUrl(url) {
  const clean = gitService.sanitizeGitUrl(url).replace(/\.git$/, '');
  const name = clean.split('/').filter(Boolean).pop() || 'webapp';
  return path.join('repos', name);
}

module.exports = async function cloneCore(gitUrl, options = {}) {
  if (!gitUrl) {
    throw new Error(
      'Usage: platform-bench clone-core <gitUrl> [--dir <path>] [--branch development] [--depth 50]'
    );
  }

  await manifestService.ensureBench(process.cwd());

  const targetDir = path.resolve(
    process.cwd(),
    options.dir || defaultDirFromUrl(gitUrl)
  );
  const branch = options.branch || null;
  const depth =
    options.depth === undefined || options.depth === null
      ? 50
      : Number(options.depth);

  const spinner = ora(
    `Cloning main product into ${path.relative(process.cwd(), targetDir) || targetDir}...`
  ).start();

  let result;
  try {
    result = await gitService.cloneRepo(gitUrl, targetDir, {
      branch,
      depth: depth > 0 ? depth : null,
    });
  } catch (e) {
    spinner.fail('Failed to clone main product.');
    throw e;
  }

  if (result.reused) {
    spinner.succeed(
      `Reused existing clone at ${path.relative(process.cwd(), result.targetDir)}.`
    );
  } else {
    spinner.succeed('Main product cloned.');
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
    await registerCoreCmd(result.targetDir);
  } else {
    console.log('');
    console.log(
      chalk.dim(
        `Next: platform-bench register-core ${path.relative(process.cwd(), result.targetDir) || result.targetDir}`
      )
    );
  }

  return result;
};
