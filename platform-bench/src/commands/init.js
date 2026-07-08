/**
 * platform-bench init
 *
 * Creates `.platform-bench/` in the current working directory with:
 *   - config.json
 *   - reports/
 *   - customers/
 */

const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const manifestService = require('../services/manifest-service');

module.exports = async function init() {
  const spinner = ora('Initializing platform-bench workspace...').start();
  try {
    const configPath = await manifestService.ensureBench(process.cwd());
    spinner.succeed('platform-bench workspace ready.');
    console.log('');
    console.log(chalk.bold('Created:'));
    console.log(`  ${chalk.green('.platform-bench/')}`);
    console.log(`  ${chalk.green('.platform-bench/config.json')}`);
    console.log(`  ${chalk.green('.platform-bench/reports/')}`);
    console.log(`  ${chalk.green('.platform-bench/customers/')}`);
    console.log('');
    console.log(chalk.dim(`Config: ${path.relative(process.cwd(), configPath)}`));
    console.log('');
    console.log(chalk.bold('Next steps:'));
    console.log(
      `  ${chalk.cyan('platform-bench register-core')} ../core-platform`
    );
    console.log(
      `  ${chalk.cyan('platform-bench register-customer')} gm-canada ../customers/gm-canada`
    );
  } catch (err) {
    spinner.fail('Failed to initialize platform-bench workspace.');
    throw err;
  }
};
