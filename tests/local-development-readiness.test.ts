import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');

function parseEnv(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const env: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      env[key] = val;
    }
  }
  return env;
}

describe('Local Development Readiness & Client Handoff Verification', () => {
  it('1. Environment templates exist and are accessible', () => {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, '.env.example')), '.env.example must exist');
    assert.ok(fs.existsSync(path.join(ROOT_DIR, '.env.local.example')), '.env.local.example must exist');
    assert.ok(fs.existsSync(path.join(BACKEND_DIR, '.env.example')), 'backend/.env.example must exist');
    assert.ok(fs.existsSync(path.join(ROOT_DIR, 'archive', 'legacy-docs', 'AYC_LOCAL_DEVELOPMENT_GUIDE.md')), 'Guide must exist');
    assert.ok(fs.existsSync(path.join(ROOT_DIR, 'archive', 'legacy-docs', 'AYC_LOCAL_ENVIRONMENT_AUDIT.md')), 'Audit must exist');
  });

  it('2. Client handoff folder exists with all deliverables', () => {
    const handoffDir = path.join(ROOT_DIR, 'AYC-LOCAL-DEVELOPMENT');
    assert.ok(fs.existsSync(handoffDir), 'AYC-LOCAL-DEVELOPMENT directory must exist');
    assert.ok(fs.existsSync(path.join(handoffDir, 'README_LOCAL_SETUP.md')), 'README_LOCAL_SETUP.md must exist');
    assert.ok(fs.existsSync(path.join(handoffDir, '.env.local.example')), '.env.local.example must exist in handoff');
    assert.ok(fs.existsSync(path.join(handoffDir, 'backend.env.example')), 'backend.env.example must exist in handoff');
    assert.ok(fs.existsSync(path.join(handoffDir, 'LOCAL_SETUP_TROUBLESHOOTING.md')), 'Troubleshooting guide must exist');
  });

  it('3. Gitignore rules track example files while ignoring real secret files', () => {
    const checkIgnore = (target: string): string => {
      try {
        return execSync(`git check-ignore -v ${target}`, { cwd: ROOT_DIR, encoding: 'utf8' }).trim();
      } catch (err: any) {
        return '';
      }
    };

    // Example files should have negative ignore (tracked)
    const checkBackendExample = checkIgnore('backend/.env.example');
    assert.ok(checkBackendExample.includes('!backend/.env.example') || checkBackendExample === '', 'backend/.env.example must not be ignored');

    const checkFrontendExample = checkIgnore('.env.local.example');
    assert.ok(checkFrontendExample.includes('!.env.local.example') || checkFrontendExample === '', '.env.local.example must not be ignored');

    // Real environment files MUST be ignored
    const checkRealRootEnv = checkIgnore('.env');
    assert.ok(checkRealRootEnv.includes('.env*'), '.env must be ignored');

    const checkRealLocalEnv = checkIgnore('.env.local');
    assert.ok(checkRealLocalEnv.includes('.env*'), '.env.local must be ignored');

    const checkRealBackendEnv = checkIgnore('backend/.env');
    assert.ok(checkRealBackendEnv.includes('.env'), 'backend/.env must be ignored');
  });

  it('4. Database configuration uses PostgreSQL 16 and safe local defaults', () => {
    const backendEnv = parseEnv(path.join(BACKEND_DIR, '.env.example'));
    assert.equal(backendEnv.DB_CONNECTION, 'pgsql', 'DB_CONNECTION must be pgsql');
    assert.equal(backendEnv.DB_PORT, '5432', 'DB_PORT must be 5432');
    assert.equal(backendEnv.DB_HOST, '127.0.0.1', 'DB_HOST must be 127.0.0.1');
    assert.equal(backendEnv.DB_DATABASE, 'ayaan_local', 'DB_DATABASE must be ayaan_local');
    assert.notEqual(backendEnv.DB_HOST, '200.97.169.230', 'DB_HOST must not point to production VPS');
    assert.notEqual(backendEnv.DB_DATABASE, 'ayaan_production', 'DB_DATABASE must not be ayaan_production');
  });

  it('5. Zero secrets leaked in example templates', () => {
    const backendEnv = parseEnv(path.join(BACKEND_DIR, '.env.example'));
    assert.equal(backendEnv.APP_KEY, '', 'APP_KEY must be empty in backend/.env.example');
    assert.equal(backendEnv.APP_ENV, 'local', 'APP_ENV must be local');
    assert.equal(backendEnv.MAIL_MAILER, 'log', 'MAIL_MAILER must be log in local');
    assert.equal(backendEnv.MAIL_PASSWORD, 'null', 'MAIL_PASSWORD must be null');

    const frontendEnv = parseEnv(path.join(ROOT_DIR, '.env.local.example'));
    assert.ok(
      frontendEnv.NEXT_PUBLIC_STORAGE_URL.includes('127.0.0.1:8000') || frontendEnv.NEXT_PUBLIC_STORAGE_URL.includes('localhost:8000'),
      'NEXT_PUBLIC_STORAGE_URL must point to local storage, not production'
    );
    assert.ok(
      !frontendEnv.NEXT_PUBLIC_STORAGE_URL.includes('ayaanclothing.com'),
      'NEXT_PUBLIC_STORAGE_URL must not contain ayaanclothing.com'
    );
  });

  it('6. INTERNAL_API_SECRET matches between frontend and backend templates', () => {
    const backendEnv = parseEnv(path.join(BACKEND_DIR, '.env.example'));
    const frontendEnv = parseEnv(path.join(ROOT_DIR, '.env.local.example'));

    assert.ok(backendEnv.INTERNAL_API_SECRET, 'backend/.env.example must define INTERNAL_API_SECRET');
    assert.ok(frontendEnv.INTERNAL_API_SECRET, '.env.local.example must define INTERNAL_API_SECRET');
    assert.equal(
      backendEnv.INTERNAL_API_SECRET,
      frontendEnv.INTERNAL_API_SECRET,
      'INTERNAL_API_SECRET must be identical across templates'
    );
  });

  it('7. LocalDevelopmentSeeder implements defensive production protection guards', () => {
    const seederPath = path.join(BACKEND_DIR, 'database', 'seeders', 'LocalDevelopmentSeeder.php');
    assert.ok(fs.existsSync(seederPath), 'LocalDevelopmentSeeder.php must exist');

    const seederSource = fs.readFileSync(seederPath, 'utf8');
    assert.ok(seederSource.includes("app()->environment('production')"), 'Seeder must guard against production environment');
    assert.ok(seederSource.includes('200.97.169.230'), 'Seeder must guard against production IP 200.97.169.230');
    assert.ok(seederSource.includes('ayaan_production'), 'Seeder must guard against ayaan_production database');
    assert.ok(seederSource.includes('admin@ayaan-local.test'), 'Seeder must provision local admin');
    assert.ok(seederSource.includes('customer@ayaan-local.test'), 'Seeder must provision local customer');
    assert.ok(seederSource.includes('DevelopmentProductSeeder::class'), 'Seeder must invoke product seeder');
  });

  it('8. Full-stack runner has pre-flight checks and port verification', () => {
    const runnerPath = path.join(ROOT_DIR, 'scripts', 'start-fullstack.js');
    assert.ok(fs.existsSync(runnerPath), 'scripts/start-fullstack.js must exist');

    const runnerSource = fs.readFileSync(runnerPath, 'utf8');
    assert.ok(runnerSource.includes('checkPortAvailable'), 'Runner must check port availability');
    assert.ok(runnerSource.includes('.env.local'), 'Runner must verify .env.local');
    assert.ok(runnerSource.includes('backend/.env'), 'Runner must verify backend/.env');
    assert.ok(runnerSource.includes('INTERNAL_API_SECRET'), 'Runner must verify internal API secret');
  });

  it('9. Environment doctor and setup scripts exist and are executable', () => {
    const doctorPath = path.join(ROOT_DIR, 'scripts', 'check-local.js');
    const setupPath = path.join(ROOT_DIR, 'scripts', 'setup-local.sh');

    assert.ok(fs.existsSync(doctorPath), 'scripts/check-local.js must exist');
    assert.ok(fs.existsSync(setupPath), 'scripts/setup-local.sh must exist');

    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    assert.ok(packageJson.scripts['check:local'], 'package.json must contain check:local script');
    assert.ok(packageJson.scripts['doctor'], 'package.json must contain doctor script');
    assert.ok(packageJson.scripts['setup:local'], 'package.json must contain setup:local script');
    assert.ok(packageJson.scripts['dev:fullstack'], 'package.json must contain dev:fullstack script');
  });

  it('10. Ports 8000, 3000, and 3001 are properly documented across setup guides', () => {
    const guidePath = path.join(ROOT_DIR, 'archive', 'legacy-docs', 'AYC_LOCAL_DEVELOPMENT_GUIDE.md');
    const guideSource = fs.readFileSync(guidePath, 'utf8');

    assert.ok(guideSource.includes('http://localhost:3000'), 'Guide must document customer storefront port 3000');
    assert.ok(guideSource.includes('http://localhost:3001/ayc'), 'Guide must document admin proxy port 3001');
    assert.ok(guideSource.includes('http://127.0.0.1:8000'), 'Guide must document backend API port 8000');
    assert.ok(guideSource.includes('WH-UTTARA-01'), 'Guide must reference single warehouse WH-UTTARA-01');
  });

  it('11. Complete AYC-LOCAL-DEVELOPMENT handoff package structure is verified', () => {
    const handoffDir = path.join(ROOT_DIR, 'AYC-LOCAL-DEVELOPMENT');
    assert.ok(fs.existsSync(path.join(handoffDir, 'backend', '.env.example')), 'AYC-LOCAL-DEVELOPMENT/backend/.env.example must exist');
    assert.ok(fs.existsSync(path.join(handoffDir, 'docs', 'AYC_LOCAL_DEVELOPMENT_GUIDE.md')), 'AYC-LOCAL-DEVELOPMENT/docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md must exist');
    assert.ok(fs.existsSync(path.join(handoffDir, 'docs', 'AYC_LOCAL_ENVIRONMENT_AUDIT.md')), 'AYC-LOCAL-DEVELOPMENT/docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md must exist');
    assert.ok(fs.existsSync(path.join(ROOT_DIR, 'README_LOCAL_SETUP.md')), 'Root README_LOCAL_SETUP.md must exist');
    assert.ok(fs.existsSync(path.join(ROOT_DIR, 'LOCAL_SETUP_TROUBLESHOOTING.md')), 'Root LOCAL_SETUP_TROUBLESHOOTING.md must exist');
  });

  it('12. Automated setup script enforces strict production isolation safeguards', () => {
    const setupScript = fs.readFileSync(path.join(ROOT_DIR, 'scripts', 'setup-local.sh'), 'utf8');
    assert.ok(setupScript.includes('200.97.169.230'), 'setup-local.sh must reject production IP 200.97.169.230');
    assert.ok(setupScript.includes('ayaan_production'), 'setup-local.sh must reject production database');
    assert.ok(setupScript.includes('APP_ENV_VAL'), 'setup-local.sh must check APP_ENV');
  });

  it('13. Environment doctor masks secret values and enforces production isolation', () => {
    const doctorScript = fs.readFileSync(path.join(ROOT_DIR, 'scripts', 'check-local.js'), 'utf8');
    assert.ok(doctorScript.includes('maskSecret'), 'check-local.js must define maskSecret');
    assert.ok(doctorScript.includes('200.97.169.230'), 'check-local.js must reject production IP 200.97.169.230');
    assert.ok(doctorScript.includes('ayaan_production'), 'check-local.js must reject production database');
  });
});
