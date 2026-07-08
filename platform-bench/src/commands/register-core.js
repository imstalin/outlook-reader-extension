/**
 * platform-bench register-core <coreRepoPath>
 */

const path = require('path');
const fs = require('fs-extra');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');
const gitService = require('../services/git-service');

module.exports = async function registerCore(coreRepoPath) {
  if (!coreRepoPath) {
    throw new Error('Usage: platform-bench register-core <coreRepoPath>');
  }
  const absCore = path.resolve(process.cwd(), coreRepoPath);
  if (!(await fs.pathExists(absCore))) {
    throw new Error(`Core repo path not found: ${absCore}`);
  }

  await manifestService.ensureBench(process.cwd());
  const config = await manifestService.loadBenchConfig(process.cwd());

  const spinner = ora('Inspecting core repo...').start();
  let isRepo = await gitService.isGitRepo(absCore);
  let commit = '';
  let info = { branch: '', remote: '' };

  if (isRepo) {
    try {
      commit = await gitService.getCurrentCommit(absCore);
      info = await gitService.getRepoInfo(absCore);
    } catch (e) {
      spinner.warn(`Could not read HEAD: ${e.message}`);
    }
  } else {
    spinner.warn(
      `${absCore} is not a git repo. Storing path only; commits will not be tracked.`
    );
  }

  config.coreRepoPath = path.relative(process.cwd(), absCore) || absCore;
  config.coreBranch = info.branch || config.coreBranch || 'master';
  config.coreCurrentCommit = commit;
  config.coreRemote = info.remote || '';
  await manifestService.saveBenchConfig(config, process.cwd());

  spinner.succeed('Core repo registered.');
  console.log('');
  console.log(`  ${chalk.bold('Path:')}   ${config.coreRepoPath}`);
  console.log(`  ${chalk.bold('Branch:')} ${config.coreBranch || '(unknown)'}`);
  console.log(`  ${chalk.bold('Remote:')} ${config.coreRemote || '(none)'}`);
  console.log(
    `  ${chalk.bold('HEAD:')}   ${commit ? chalk.yellow(commit.slice(0, 12)) : '(not a git repo)'}`
  );
};
