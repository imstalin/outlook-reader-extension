/**
 * diff-service
 *
 * Classifies each touched file into one of:
 *   - safe          : core changed, no customer override, not under protected paths
 *   - conflict      : core changed AND customer override exists
 *   - high-risk     : customer directly modified a protected core file in customer repo
 *   - customer-only : override exists, core file unchanged (or doesn't exist)
 *   - protected-violation : customer override sits under protectedCorePaths
 */

const path = require('path');
const fs = require('fs-extra');
const { createTwoFilesPatch } = require('diff');

const gitService = require('./git-service');
const fileService = require('./file-service');

/**
 * Build the full classification report.
 *
 * @param {object} args
 * @param {string} args.coreRepoPath    absolute path to core repo
 * @param {string} args.customerRepoPath absolute path to customer repo
 * @param {object} args.manifest        customer manifest
 * @returns {Promise<object>} report
 */
async function classify({ coreRepoPath, customerRepoPath, manifest }) {
  const baseCommit = manifest.baseCoreCommit;
  const latestCommit =
    manifest.latestCoreCommit ||
    (await gitService.getCurrentCommit(coreRepoPath));

  const coreChanges = await gitService.getChangedFiles(
    coreRepoPath,
    baseCommit,
    latestCommit
  );

  const overridesDir = path.join(customerRepoPath, 'overrides');
  const overrideFiles = await fileService.listFilesRecursive(overridesDir);

  const overrideToCore = new Map();
  for (const ov of overrideFiles) {
    const overridePosix = path.posix.join('overrides', ov);
    const corePath = fileService.overrideToCorePath(overridePosix, coreRepoPath);
    overrideToCore.set(corePath, overridePosix);
  }

  const protectedPaths = manifest.protectedCorePaths || [];
  const allowedPaths = manifest.allowedOverridePaths || [];

  const safe = [];
  const conflict = [];
  const highRisk = [];
  const customerOnly = [];
  const protectedViolations = [];

  const seenCoreFiles = new Set();

  for (const change of coreChanges) {
    const coreFile = change.file;
    seenCoreFiles.add(coreFile);

    const overridePath = overrideToCore.has(coreFile)
      ? overrideToCore.get(coreFile)
      : null;

    const directCustomerCopy = path.join(customerRepoPath, coreFile);
    const hasDirectCopy =
      (await fs.pathExists(directCustomerCopy)) &&
      fileService.isUnderAny(coreFile, protectedPaths);

    if (hasDirectCopy) {
      const customerContent =
        (await fileService.readFileSafe(directCustomerCopy)) || '';
      const currentCoreContent =
        (await gitService.getFileAtCommit(
          coreRepoPath,
          manifest.currentCoreCommit || baseCommit,
          coreFile
        )) || '';
      const isHandModified = customerContent !== currentCoreContent;

      if (isHandModified) {
        highRisk.push({
          file: coreFile,
          coreStatus: change.status,
          override: overridePath,
          reason:
            'Customer repo contains a hand-modified copy of a protected core file. ' +
            'Move customizations into overrides/ or request an extension point.',
        });
        continue;
      }
    }

    if (overridePath) {
      conflict.push({
        file: coreFile,
        coreStatus: change.status,
        override: overridePath,
        reason: 'Core file changed and customer override exists.',
      });
      continue;
    }

    safe.push({
      file: coreFile,
      coreStatus: change.status,
      reason: 'Core changed; customer has no override.',
    });
  }

  for (const [coreFile, overridePath] of overrideToCore.entries()) {
    if (seenCoreFiles.has(coreFile)) continue;

    if (
      protectedPaths.length &&
      fileService.isUnderAny(coreFile, protectedPaths)
    ) {
      protectedViolations.push({
        file: coreFile,
        override: overridePath,
        reason: `Override targets a protected core path (${protectedPaths.join(
          ', '
        )}). Consider exposing an extension point instead.`,
      });
    }

    customerOnly.push({
      file: coreFile,
      override: overridePath,
      reason: 'Customer-only override; core has no matching change.',
    });
  }

  return {
    customer: manifest.customer,
    baseCoreCommit: baseCommit,
    latestCoreCommit: latestCommit,
    coreChangedCount: coreChanges.length,
    overrideCount: overrideFiles.length,
    safe,
    conflict,
    highRisk,
    customerOnly,
    protectedViolations,
    allowedOverridePaths: allowedPaths,
    protectedCorePaths: protectedPaths,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Build a unified diff string for a single conflict, comparing the override
 * file against the latest core file content. Useful for HTML rendering.
 */
async function buildUnifiedDiffForConflict({
  coreRepoPath,
  customerRepoPath,
  latestCommit,
  conflictEntry,
}) {
  const corePath = path.join(coreRepoPath, conflictEntry.file);
  const overridePath = path.join(customerRepoPath, conflictEntry.override);

  const coreLatest =
    (await gitService.getFileAtCommit(
      coreRepoPath,
      latestCommit,
      conflictEntry.file
    )) ||
    (await fileService.readFileSafe(corePath)) ||
    '';

  const overrideContent = (await fileService.readFileSafe(overridePath)) || '';

  return createTwoFilesPatch(
    `core/${conflictEntry.file}`,
    `customer/${conflictEntry.override}`,
    coreLatest,
    overrideContent,
    `@${(latestCommit || '').slice(0, 7)}`,
    '@override'
  );
}

module.exports = {
  classify,
  buildUnifiedDiffForConflict,
};
