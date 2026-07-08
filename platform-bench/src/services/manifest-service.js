/**
 * manifest-service
 *
 * Reads and writes:
 *   .platform-bench/config.json          -> bench-level config
 *   <customerRepoPath>/platform-bench.json -> per-customer manifest
 */

const fs = require('fs-extra');
const path = require('path');

const BENCH_DIR = '.platform-bench';
const BENCH_CONFIG = 'config.json';
const CUSTOMER_MANIFEST = 'platform-bench.json';

function benchRoot(cwd = process.cwd()) {
  return path.resolve(cwd, BENCH_DIR);
}

function benchConfigPath(cwd = process.cwd()) {
  return path.join(benchRoot(cwd), BENCH_CONFIG);
}

async function ensureBench(cwd = process.cwd()) {
  const dir = benchRoot(cwd);
  await fs.ensureDir(dir);
  await fs.ensureDir(path.join(dir, 'reports'));
  await fs.ensureDir(path.join(dir, 'customers'));
  const cfg = benchConfigPath(cwd);
  if (!(await fs.pathExists(cfg))) {
    await fs.writeJson(
      cfg,
      {
        version: 1,
        coreRepoPath: '',
        coreBranch: 'master',
        coreCurrentCommit: '',
        customers: {},
        createdAt: new Date().toISOString(),
      },
      { spaces: 2 }
    );
  }
  return cfg;
}

async function loadBenchConfig(cwd = process.cwd()) {
  const cfg = benchConfigPath(cwd);
  if (!(await fs.pathExists(cfg))) {
    throw new Error(
      `platform-bench is not initialized in this directory. Run "platform-bench init" first.`
    );
  }
  return fs.readJson(cfg);
}

async function saveBenchConfig(config, cwd = process.cwd()) {
  config.updatedAt = new Date().toISOString();
  await fs.writeJson(benchConfigPath(cwd), config, { spaces: 2 });
}

function customerManifestPath(customerRepoPath) {
  return path.join(customerRepoPath, CUSTOMER_MANIFEST);
}

async function loadCustomerManifest(customerRepoPath) {
  const p = customerManifestPath(customerRepoPath);
  if (!(await fs.pathExists(p))) {
    throw new Error(`Customer manifest not found at ${p}`);
  }
  return fs.readJson(p);
}

async function saveCustomerManifest(customerRepoPath, manifest) {
  manifest.updatedAt = new Date().toISOString();
  await fs.writeJson(customerManifestPath(customerRepoPath), manifest, { spaces: 2 });
}

async function loadCustomerByCode(customerCode, cwd = process.cwd()) {
  const config = await loadBenchConfig(cwd);
  const entry = config.customers && config.customers[customerCode];
  if (!entry) {
    throw new Error(
      `Customer "${customerCode}" is not registered. Run "platform-bench register-customer ${customerCode} <path>" first.`
    );
  }
  const customerRepoPath = path.resolve(cwd, entry.customerRepoPath);
  const manifest = await loadCustomerManifest(customerRepoPath);
  return { config, entry, customerRepoPath, manifest };
}

module.exports = {
  BENCH_DIR,
  ensureBench,
  benchRoot,
  benchConfigPath,
  loadBenchConfig,
  saveBenchConfig,
  customerManifestPath,
  loadCustomerManifest,
  saveCustomerManifest,
  loadCustomerByCode,
};
