#!/usr/bin/env node
/**
 * Safety & Regression Suite: Post-SSH VPS Reconciliation & Legacy Backup Pruning
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const PROJECT_ROOT = process.cwd();
const RECONCILE_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'ops', 'post-ssh-vps-reconcile.sh');
const UFW_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'ops', 'ufw-origin-hardening.sh');
const VERIFY_HELPER = path.join(PROJECT_ROOT, 'scripts', 'backup', 'verify-backup-generation.py');

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function createVerifiedGeneration(backupRoot, ts) {
  for (const d of ['manifests', 'database', 'media', 'config']) {
    fs.mkdirSync(path.join(backupRoot, d), { recursive: true });
  }

  const releaseId = 'release_20261206_192056_25de1ae';
  const commitSha = '25de1aef8037795b96ba81aae5daabe8db92f94a';
  const dumpPath = path.join(backupRoot, 'database', `ayaan_production_${ts}.dump`);
  const globalsPath = path.join(backupRoot, 'database', `ayaan_globals_${ts}.sql`);
  const mediaPath = path.join(backupRoot, 'media', `ayaan_media_${ts}.tar.gz`);
  const configPath = path.join(backupRoot, 'config', `ayaan_config_${ts}.tar.gz`);
  const manifestPath = path.join(backupRoot, 'manifests', `backup_${ts}.manifest`);

  fs.writeFileSync(dumpPath, `PGDMP-${ts}\n`);
  fs.writeFileSync(globalsPath, `-- globals ${ts}\n`);

  const pyGen = spawnSync(
    'python3',
    [
      '-c',
      `
import io, json, sys, tarfile

media_path, config_path, release_id, commit_sha = sys.argv[1:5]

with tarfile.open(media_path, 'w:gz') as tf:
    for d in ('public', 'private'):
        ti = tarfile.TarInfo(d)
        ti.type = tarfile.DIRTYPE
        ti.mode = 0o755
        tf.addfile(ti)
    for name, body in [('public/sample.webp', b'webpdata'), ('private/offer.pdf', b'%PDF-1.4')]:
        ti = tarfile.TarInfo(name)
        ti.size = len(body)
        ti.mode = 0o644
        tf.addfile(ti, io.BytesIO(body))

source_cov = json.dumps({
    'release_id': release_id,
    'commit_sha': commit_sha,
    'release_path': f'/var/www/ayaan/releases/{release_id}',
    'public_dir': '/var/www/ayaan/shared/storage/app/public',
    'private_dir': '/var/www/ayaan/shared/storage/app/private',
    'backend_env': '/var/www/ayaan/shared/backend.env',
    'frontend_env': '/var/www/ayaan/shared/.env.production',
    'local_env': '/var/www/ayaan/shared/.env.local',
}).encode()

rel_meta = json.dumps({
    'release_id': release_id,
    'commit_sha': commit_sha,
}).encode()

with tarfile.open(config_path, 'w:gz') as tf:
    for name, body in [
        ('release/source-coverage.json', source_cov),
        ('release/RELEASE_METADATA.json', rel_meta),
        ('env/backend.env', b'APP_KEY=base64:mock\\n'),
        ('env/storefront.env.production', b'NEXT_PUBLIC_APP_NAME=AYC\\n'),
        ('env/storefront.env.local', b'LOCAL=1\\n'),
    ]:
        ti = tarfile.TarInfo(name)
        ti.size = len(body)
        ti.mode = 0o600
        tf.addfile(ti, io.BytesIO(body))
`,
      mediaPath,
      configPath,
      releaseId,
      commitSha,
    ],
    { encoding: 'utf-8' }
  );
  assert.equal(pyGen.status, 0, pyGen.stderr);

  const realRoot = fs.realpathSync(backupRoot);
  const manifestLines = [
    'MANIFEST_VERSION=2.1',
    'BACKUP_STATUS=SUCCESS',
    `BACKUP_TIMESTAMP=${ts}`,
    `APPLICATION_RELEASE_ID=${releaseId}`,
    `APPLICATION_GIT_SHA=${commitSha}`,
    `DATABASE_DUMP_PATH=${path.join(realRoot, 'database', `ayaan_production_${ts}.dump`)}`,
    `DATABASE_DUMP_SHA256=${sha256(dumpPath)}`,
    `DATABASE_DUMP_SIZE=${fs.statSync(dumpPath).size}`,
    `DATABASE_GLOBALS_PATH=${path.join(realRoot, 'database', `ayaan_globals_${ts}.sql`)}`,
    `DATABASE_GLOBALS_SHA256=${sha256(globalsPath)}`,
    `DATABASE_GLOBALS_SIZE=${fs.statSync(globalsPath).size}`,
    `MEDIA_BACKUP_PATH=${path.join(realRoot, 'media', `ayaan_media_${ts}.tar.gz`)}`,
    `MEDIA_BACKUP_SHA256=${sha256(mediaPath)}`,
    `MEDIA_BACKUP_SIZE=${fs.statSync(mediaPath).size}`,
    'PUBLIC_MEDIA_FILE_COUNT=1',
    'PRIVATE_STORAGE_FILE_COUNT=1',
    'MEDIA_FILE_COUNT=2',
    `CONFIG_BACKUP_PATH=${path.join(realRoot, 'config', `ayaan_config_${ts}.tar.gz`)}`,
    `CONFIG_BACKUP_SHA256=${sha256(configPath)}`,
    `CONFIG_BACKUP_SIZE=${fs.statSync(configPath).size}`,
  ];
  fs.writeFileSync(manifestPath, `${manifestLines.join('\n')}\n`);

  return { dumpPath, globalsPath, mediaPath, configPath, manifestPath };
}

describe('Post-SSH VPS Reconciliation & Origin Hardening Scripts', () => {
  let tmpDir;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayc-post-ssh-ops-'));
  });

  after(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('1. ufw-origin-hardening.sh defaults to dry-run and excludes Cloudflare IP allowlists', () => {
    const res = spawnSync('bash', [UFW_SCRIPT], { encoding: 'utf-8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /APPLY=false/);
    assert.match(res.stdout, /\[DRY-RUN\] ufw limit 22\/tcp/);
    assert.match(res.stdout, /\[DRY-RUN\] ufw allow 80\/tcp/);
    assert.match(res.stdout, /\[DRY-RUN\] ufw allow 443\/tcp/);
    assert.match(res.stdout, /\[DRY-RUN\] ufw deny 5432\/tcp/);
    const ufwContent = fs.readFileSync(UFW_SCRIPT, 'utf-8');
    assert.doesNotMatch(ufwContent, /ufw allow.*cloudflare/i);
    assert.doesNotMatch(ufwContent, /173\.245\.48\.0|103\.21\.244\.0/);
  });

  it('2. post-ssh-vps-reconcile.sh refuses legacy pruning when zero verified v2.1 manifests exist', () => {
    const backupRoot = path.join(tmpDir, 'no-verified-v21');
    fs.mkdirSync(path.join(backupRoot, 'manifests'), { recursive: true });
    fs.mkdirSync(path.join(backupRoot, 'media'), { recursive: true });
    const legacyFile = path.join(backupRoot, 'media', 'ayaan_media_2026-10-07.tar.gz');
    fs.writeFileSync(legacyFile, 'legacy');

    const res = spawnSync(
      'bash',
      [
        RECONCILE_SCRIPT,
        '--prune-legacy-backups',
        '--apply',
        '--yes-prune-legacy',
        '--skip-offsite-check',
        '--backup-root',
        backupRoot,
        '--verify-helper',
        VERIFY_HELPER,
      ],
      { encoding: 'utf-8' }
    );

    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Zero verified v2\.1 generations found/);
    assert.ok(fs.existsSync(legacyFile), 'Legacy file must stay intact when zero v2.1 generations pass verification');
  });

  it('3. legacy backup pruning is dry-run unless both --apply and --yes-prune-legacy are passed, then prunes only pre-v2.1 artifacts', () => {
    const backupRoot = path.join(tmpDir, 'legacy-prune-safe');
    const v21First = createVerifiedGeneration(backupRoot, '2026-12-06_19-40-28');
    const v21Second = createVerifiedGeneration(backupRoot, '2026-12-07_02-00-24');

    const legacySameMorning = path.join(backupRoot, 'media', 'ayaan_media_2026-12-06_02-00-01.tar.gz');
    const legacyOlderDate = path.join(backupRoot, 'database', 'ayaan_2026-10-15.dump');
    const legacyCompactDate = path.join(backupRoot, 'manifests', 'backup_20261130.manifest');
    const unknownFile = path.join(backupRoot, 'config', 'notes.txt');
    const laterUnverified = path.join(backupRoot, 'database', 'manual_2026-12-07_10-00-00.sql');

    fs.writeFileSync(legacySameMorning, 'old-morning');
    fs.writeFileSync(legacyOlderDate, 'old-october');
    fs.writeFileSync(legacyCompactDate, 'old-manifest');
    fs.writeFileSync(unknownFile, 'operator-note');
    fs.writeFileSync(laterUnverified, 'manual-later');

    // Dry-run even when --apply is passed without --yes-prune-legacy
    const dryRunRes = spawnSync(
      'bash',
      [
        RECONCILE_SCRIPT,
        '--prune-legacy-backups',
        '--apply',
        '--backup-root',
        backupRoot,
        '--verify-helper',
        VERIFY_HELPER,
      ],
      { encoding: 'utf-8' }
    );
    assert.equal(dryRunRes.status, 0, dryRunRes.stdout + dryRunRes.stderr);
    assert.match(dryRunRes.stdout, /Pre-v2\.1 legacy candidates \(< 2026-12-06_19-40-28\): 3 files/);
    assert.match(dryRunRes.stdout, /Dry-run only: no backup files were modified/);
    assert.ok(fs.existsSync(legacySameMorning));
    assert.ok(fs.existsSync(legacyOlderDate));
    assert.ok(fs.existsSync(legacyCompactDate));

    // Apply with --yes-prune-legacy
    const pruneRes = spawnSync(
      'bash',
      [
        RECONCILE_SCRIPT,
        '--prune-legacy-backups',
        '--apply',
        '--yes-prune-legacy',
        '--skip-offsite-check',
        '--backup-root',
        backupRoot,
        '--verify-helper',
        VERIFY_HELPER,
      ],
      { encoding: 'utf-8' }
    );
    assert.equal(pruneRes.status, 0, pruneRes.stdout + pruneRes.stderr);
    assert.match(pruneRes.stdout, /Removed 3 pre-v2\.1 legacy files/);

    // Pre-v2.1 candidates deleted
    assert.equal(fs.existsSync(legacySameMorning), false);
    assert.equal(fs.existsSync(legacyOlderDate), false);
    assert.equal(fs.existsSync(legacyCompactDate), false);

    // Verified v2.1 generations, unknown files, and later unverified files preserved
    for (const keptPath of [
      ...Object.values(v21First),
      ...Object.values(v21Second),
      unknownFile,
      laterUnverified,
    ]) {
      assert.ok(fs.existsSync(keptPath), `Expected file to remain preserved: ${keptPath}`);
    }
  });

  it('4. ownership and SSHD hardening default to dry-run and reject unsafe SSHD templates', () => {
    const appDir = path.join(tmpDir, 'mock-app');
    fs.mkdirSync(path.join(appDir, 'releases'), { recursive: true });
    fs.mkdirSync(path.join(appDir, 'shared'), { recursive: true });

    const dryRunRes = spawnSync(
      'bash',
      [
        RECONCILE_SCRIPT,
        '--reconcile-ownership',
        '--install-sshd',
        '--app-dir',
        appDir,
      ],
      { encoding: 'utf-8' }
    );
    assert.equal(dryRunRes.status, 0, dryRunRes.stdout + dryRunRes.stderr);
    assert.match(dryRunRes.stdout, /\[DRY-RUN\].*chown ayaan:ayaan/);
    assert.match(dryRunRes.stdout, /\[DRY-RUN\].*sshd -t/);
    assert.match(dryRunRes.stdout, /\[DRY-RUN\].*systemctl reload ssh/);

    const badSshd = path.join(tmpDir, 'unsafe-sshd.conf');
    fs.writeFileSync(badSshd, 'PermitRootLogin yes\nPasswordAuthentication no\n');
    const badRes = spawnSync(
      'bash',
      [
        RECONCILE_SCRIPT,
        '--install-sshd',
        '--sshd-src',
        badSshd,
      ],
      { encoding: 'utf-8' }
    );
    assert.notEqual(badRes.status, 0);
    assert.match(badRes.stderr, /SSHD config template missing required PermitRootLogin\/PasswordAuthentication\/AllowUsers directives/);
  });
});
