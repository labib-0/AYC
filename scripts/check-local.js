#!/usr/bin/env node

/**
 * AYAAN CLOTHING (AYC) — Local Environment Doctor & Pre-flight Validator
 *
 * Verifies system dependencies, environment configurations, secrets matching,
 * production isolation safeguards, storage symlinks, and port availability.
 *
 * Usage:
 *   npm run check:local
 *   npm run doctor
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

// Ensure ~/.local/bin is present in PATH for local runtimes
const localBin = path.join(process.env.HOME || '', '.local', 'bin');
if (fs.existsSync(localBin) && !process.env.PATH?.includes(localBin)) {
  process.env.PATH = `${localBin}:${process.env.PATH || ''}`;
}

const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');

// ANSI Colors
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const CYAN = '\x1b[36m';

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const env = {};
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

function checkPortAvailable(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

function getCliOutput(command) {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    return null;
  }
}

function maskSecret(val) {
  if (!val) return '(empty)';
  if (val.length <= 8) return '********';
  return val.slice(0, 4) + '...' + val.slice(-4);
}

async function runDiagnostics() {
  console.log('================================================================');
  console.log(`${BOLD}${CYAN}🩺 AYAAN CLOTHING — LOCAL ENVIRONMENT DOCTOR${RESET}`);
  console.log('================================================================\n');

  let passed = 0;
  let warnings = 0;
  let errors = 0;
  const remediation = [];

  function pass(title, detail = '') {
    passed++;
    console.log(`  ${GREEN}✓${RESET} ${BOLD}${title}${RESET}${detail ? ` (${detail})` : ''}`);
  }

  function warn(title, fix = '') {
    warnings++;
    console.log(`  ${YELLOW}⚠️  ${title}${RESET}`);
    if (fix) remediation.push({ level: 'warn', title, fix });
  }

  function fail(title, fix = '') {
    errors++;
    console.log(`  ${RED}✗ ${title}${RESET}`);
    if (fix) remediation.push({ level: 'error', title, fix });
  }

  function info(title, detail = '') {
    console.log(`  ${BLUE}ℹ${RESET} ${title}${detail ? ` (${detail})` : ''}`);
  }

  // --- 1. SYSTEM RUNTIMES & DEPENDENCIES ---
  console.log(`${BOLD}[1/6] System Tools & Runtimes${RESET}`);

  // Node.js
  const nodeVer = process.version;
  const nodeMajor = parseInt(nodeVer.replace('v', '').split('.')[0], 10);
  if (nodeMajor >= 18) {
    pass('Node.js runtime', nodeVer);
  } else {
    fail(`Node.js version is ${nodeVer}`, 'Install Node.js 18.x or 20.x LTS from https://nodejs.org');
  }

  // npm
  const npmVer = getCliOutput('npm --version');
  if (npmVer) {
    pass('npm package manager', `v${npmVer}`);
  } else {
    fail('npm package manager not found', 'Install Node.js which includes npm');
  }

  // Frontend Dependencies (node_modules)
  const nodeModulesPath = path.join(ROOT_DIR, 'node_modules');
  if (fs.existsSync(nodeModulesPath)) {
    pass('Frontend dependencies installed', 'node_modules directory found');
  } else {
    fail('Frontend node_modules missing', 'Run: npm install or npm ci');
  }

  // PHP CLI
  const phpVerOutput = getCliOutput('php -r "echo PHP_VERSION;"');
  let hasPhp = false;
  if (phpVerOutput) {
    const phpMajorMinor = parseFloat(phpVerOutput);
    if (phpMajorMinor >= 8.2) {
      pass('PHP runtime', `v${phpVerOutput}`);
      hasPhp = true;
    } else {
      fail(`PHP version ${phpVerOutput} is below 8.2`, 'Upgrade PHP to 8.3 or 8.4 (e.g. brew install php or apt install php8.4)');
    }
  } else {
    fail('PHP CLI not found in PATH', 'Install PHP 8.3 or 8.4 and ensure php is in your PATH');
  }

  // PHP Extensions Check (if PHP is available)
  if (hasPhp) {
    const rawModules = getCliOutput('php -m');
    const modules = rawModules ? rawModules.toLowerCase().split('\n').map((m) => m.trim()) : [];
    const requiredExtensions = ['pdo_pgsql', 'mbstring', 'openssl', 'tokenizer', 'xml', 'ctype', 'json', 'bcmath', 'curl'];
    const hasPdoPgsql = modules.includes('pdo_pgsql') || (modules.includes('pdo') && modules.includes('pgsql'));
    const missingExts = requiredExtensions.filter((ext) => {
      if (ext === 'pdo_pgsql') return !hasPdoPgsql;
      return !modules.includes(ext);
    });

    if (missingExts.length === 0) {
      pass('Required PHP extensions present', requiredExtensions.join(', '));
    } else {
      warn(`Missing optional/recommended PHP extensions: ${missingExts.join(', ')}`, `Install missing extensions via package manager: php8.4-${missingExts.join(' php8.4-')}`);
    }
  }

  // Composer
  const composerVer = getCliOutput('composer --version');
  if (composerVer) {
    const compMatch = composerVer.match(/Composer version ([0-9.]+)/i);
    pass('Composer dependency manager', compMatch ? `v${compMatch[1]}` : 'installed');
  } else {
    fail('Composer not found in PATH', 'Install Composer from https://getcomposer.org');
  }

  // Backend Dependencies (backend/vendor)
  const vendorPath = path.join(BACKEND_DIR, 'vendor');
  if (fs.existsSync(vendorPath)) {
    pass('Backend dependencies installed', 'backend/vendor directory found');
  } else {
    warn('Backend dependencies missing', 'Run: cd backend && composer install');
  }

  // PostgreSQL Client
  const psqlVer = getCliOutput('psql --version');
  if (psqlVer) {
    pass('PostgreSQL client (psql)', psqlVer.split('\n')[0]);
  } else {
    warn('psql client not found in PATH', 'Install PostgreSQL 16 (e.g. brew install postgresql@16 or apt install postgresql)');
  }

  console.log();

  // --- 2. ENVIRONMENT FILES & CONFIGURATIONS ---
  console.log(`${BOLD}[2/6] Environment Configurations${RESET}`);

  const frontendEnvPath = path.join(ROOT_DIR, '.env.local');
  const backendEnvPath = path.join(BACKEND_DIR, '.env');
  let frontEnv = {};
  let backEnv = {};

  if (fs.existsSync(frontendEnvPath)) {
    frontEnv = parseEnvFile(frontendEnvPath);
    pass('Frontend configuration (.env.local) exists');
  } else {
    fail('Missing .env.local in repository root', 'Run: cp .env.local.example .env.local');
  }

  if (fs.existsSync(backendEnvPath)) {
    backEnv = parseEnvFile(backendEnvPath);
    pass('Backend configuration (backend/.env) exists');
  } else {
    fail('Missing backend/.env', 'Run: cp backend/.env.example backend/.env && (cd backend && php artisan key:generate)');
  }

  // Backend APP_KEY check
  if (backEnv.APP_KEY && backEnv.APP_KEY.trim() !== '') {
    pass('Backend APP_KEY is generated', maskSecret(backEnv.APP_KEY));
  } else if (fs.existsSync(backendEnvPath)) {
    fail('Backend APP_KEY is empty in backend/.env', 'Run: cd backend && php artisan key:generate');
  }

  // Backend APP_ENV check
  if (backEnv.APP_ENV) {
    if (backEnv.APP_ENV === 'production') {
      fail('Backend APP_ENV is set to "production" in local environment!', 'Change APP_ENV=local in backend/.env');
    } else {
      pass(`Backend APP_ENV is "${backEnv.APP_ENV}"`);
    }
  }

  // DB Connection Driver Check
  if (backEnv.DB_CONNECTION) {
    if (backEnv.DB_CONNECTION === 'pgsql') {
      pass('Database driver configured for PostgreSQL (pgsql)');
    } else {
      warn(`Database driver is set to "${backEnv.DB_CONNECTION}"`, 'AYC standard is pgsql (PostgreSQL 16). Set DB_CONNECTION=pgsql in backend/.env');
    }
  }

  console.log();

  // --- 3. PRODUCTION ISOLATION SAFEGUARDS ---
  console.log(`${BOLD}[3/6] Production Isolation Safeguards${RESET}`);

  // DB_HOST Guard
  if (backEnv.DB_HOST) {
    const lowerHost = backEnv.DB_HOST.toLowerCase();
    if (lowerHost === '200.97.169.230' || lowerHost.includes('ayaanclothing.com')) {
      fail(`CRITICAL: DB_HOST points to production host (${backEnv.DB_HOST})!`, 'Set DB_HOST=127.0.0.1 in backend/.env immediately.');
    } else {
      pass('DB_HOST is isolated from production', backEnv.DB_HOST);
    }
  }

  // DB_DATABASE Guard
  if (backEnv.DB_DATABASE) {
    const lowerDb = backEnv.DB_DATABASE.toLowerCase();
    if (lowerDb === 'ayaan_production' || (lowerDb.includes('prod') && !lowerDb.includes('dev'))) {
      fail(`CRITICAL: DB_DATABASE points to production database (${backEnv.DB_DATABASE})!`, 'Set DB_DATABASE=ayaan_local in backend/.env.');
    } else {
      pass('DB_DATABASE is isolated from production', backEnv.DB_DATABASE);
    }
  }

  // Storage URL Guard
  if (frontEnv.NEXT_PUBLIC_STORAGE_URL) {
    if (frontEnv.NEXT_PUBLIC_STORAGE_URL.includes('ayaanclothing.com')) {
      fail('NEXT_PUBLIC_STORAGE_URL points to production domain (ayaanclothing.com)!', 'Change NEXT_PUBLIC_STORAGE_URL=http://127.0.0.1:8000/storage in .env.local to avoid leaking to production');
    } else {
      pass('NEXT_PUBLIC_STORAGE_URL points to local storage', frontEnv.NEXT_PUBLIC_STORAGE_URL);
    }
  }

  // Mail Mailer Guard
  if (backEnv.MAIL_MAILER) {
    if (backEnv.MAIL_MAILER === 'log') {
      pass('Mail driver configured to safe local log driver (MAIL_MAILER=log)');
    } else {
      info(`Mail driver is set to "${backEnv.MAIL_MAILER}"`, 'Recommended for local dev is MAIL_MAILER=log');
    }
  }

  console.log();

  // --- 4. INTER-SERVICE SECRETS & URL PARITY ---
  console.log(`${BOLD}[4/6] Inter-Service Secrets & URL Parity${RESET}`);

  const frontSecret = frontEnv.INTERNAL_API_SECRET;
  const backSecret = backEnv.INTERNAL_API_SECRET;

  if (frontSecret && backSecret) {
    if (frontSecret === backSecret) {
      pass('INTERNAL_API_SECRET matches across frontend & backend', maskSecret(frontSecret));
    } else {
      fail('INTERNAL_API_SECRET mismatch between .env.local and backend/.env', 'Ensure INTERNAL_API_SECRET in .env.local equals INTERNAL_API_SECRET in backend/.env');
    }
  } else {
    if (!frontSecret) fail('INTERNAL_API_SECRET is missing in .env.local', 'Set INTERNAL_API_SECRET in .env.local (copied from backend/.env)');
    if (!backSecret) fail('INTERNAL_API_SECRET is missing in backend/.env', 'Set INTERNAL_API_SECRET in backend/.env');
  }

  // Admin App URL Check
  if (frontEnv.NEXT_PUBLIC_ADMIN_APP_URL) {
    if (frontEnv.NEXT_PUBLIC_ADMIN_APP_URL.includes(':3001')) {
      pass('NEXT_PUBLIC_ADMIN_APP_URL configured for admin proxy', frontEnv.NEXT_PUBLIC_ADMIN_APP_URL);
    } else {
      warn(`NEXT_PUBLIC_ADMIN_APP_URL is ${frontEnv.NEXT_PUBLIC_ADMIN_APP_URL}`, 'Recommended for local admin proxy is http://localhost:3001/efg27');
    }
  }

  // Optional External Integrations
  if (!backEnv.GOOGLE_CLIENT_ID || backEnv.GOOGLE_CLIENT_ID.trim() === '') {
    info('Google OAuth not configured', 'Email & password login remains 100% active');
  } else {
    info('Google OAuth configured');
  }

  if (!backEnv.MAXMIND_LICENSE_KEY || backEnv.MAXMIND_LICENSE_KEY.trim() === '') {
    info('MaxMind GeoIP not configured', 'Loopback requests (127.0.0.1) fail-open safely without blocking storefront access');
  }

  console.log();

  // --- 5. STORAGE & PUBLIC SYMLINKS ---
  console.log(`${BOLD}[5/6] Storage & File Permissions${RESET}`);

  const storageSymlink = path.join(BACKEND_DIR, 'public', 'storage');
  if (fs.existsSync(storageSymlink)) {
    pass('Backend public storage symlink exists', 'backend/public/storage');
  } else {
    warn('Storage symlink missing in backend/public/storage', 'Run: cd backend && php artisan storage:link');
  }

  // Storage directories check
  const storageDirs = [
    path.join(BACKEND_DIR, 'storage', 'framework', 'views'),
    path.join(BACKEND_DIR, 'storage', 'framework', 'cache'),
    path.join(BACKEND_DIR, 'storage', 'framework', 'sessions'),
    path.join(BACKEND_DIR, 'storage', 'logs'),
  ];
  let storageDirsOk = true;
  for (const dir of storageDirs) {
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        storageDirsOk = false;
      }
    }
  }
  if (storageDirsOk) {
    pass('Backend storage framework directories present');
  } else {
    warn('Some storage framework directories could not be confirmed', 'Ensure backend/storage permissions allow writing');
  }

  console.log();

  // --- 6. NETWORK PORTS ---
  console.log(`${BOLD}[6/6] Port Availability Checks${RESET}`);

  const portChecks = [
    { port: 8000, name: 'Laravel Backend API' },
    { port: 3000, name: 'Next.js Customer Storefront' },
    { port: 3001, name: 'Admin Gateway Proxy' },
  ];

  for (const { port, name } of portChecks) {
    const isAvail = await checkPortAvailable(port);
    if (isAvail) {
      pass(`Port ${port} (${name}) is free`);
    } else {
      warn(`Port ${port} (${name}) is currently occupied`, `If another dev process is running, stop it: lsof -i :${port}`);
    }
  }

  console.log();
  console.log('================================================================');
  console.log(`${BOLD}SUMMARY: ${GREEN}${passed} passed${RESET}, ${YELLOW}${warnings} warnings${RESET}, ${RED}${errors} errors${RESET}`);
  console.log('================================================================\n');

  if (remediation.length > 0) {
    console.log(`${BOLD}Actionable Remediation Steps:${RESET}`);
    remediation.forEach((item, idx) => {
      const icon = item.level === 'error' ? `${RED}✗` : `${YELLOW}⚠️ `;
      console.log(`  ${idx + 1}. ${icon} ${item.title}${RESET}`);
      console.log(`     ${CYAN}Fix:${RESET} ${item.fix}\n`);
    });
  }

  if (errors === 0) {
    console.log(`${GREEN}${BOLD}🎉 SUCCESS: READY FOR LOCAL DEVELOPMENT!${RESET}`);
    console.log(`To start all services, run: ${BOLD}${CYAN}npm run dev:fullstack${RESET}\n`);
    process.exit(0);
  } else {
    console.log(`${RED}${BOLD}❌ RESOLUTION REQUIRED: Please address the errors above before launching.${RESET}\n`);
    process.exit(1);
  }
}

runDiagnostics().catch((err) => {
  console.error(`${RED}Fatal error during diagnostics:${RESET}`, err);
  process.exit(1);
});
