#!/usr/bin/env node

/**
 * AYAAN CLOTHING (AYC) — Local Environment Doctor & Pre-flight Validator
 *
 * Verifies system dependencies, environment configurations, secrets matching,
 * storage symlinks, and port availability before running local development.
 *
 * Usage:
 *   npm run check:local
 *   npm run doctor
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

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

  // --- 1. SYSTEM RUNTIMES ---
  console.log(`${BOLD}[1/5] System Tools & Runtimes${RESET}`);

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

  // PHP
  const phpVerOutput = getCliOutput('php -r "echo PHP_VERSION;"');
  if (phpVerOutput) {
    const phpMajorMinor = parseFloat(phpVerOutput);
    if (phpMajorMinor >= 8.2) {
      pass('PHP runtime', `v${phpVerOutput}`);
    } else {
      fail(`PHP version ${phpVerOutput} is below 8.2`, 'Upgrade PHP to 8.3 or 8.4 (e.g. brew install php or apt install php8.4)');
    }
  } else {
    fail('PHP CLI not found in PATH', 'Install PHP 8.3 or 8.4 and ensure php executable is in your PATH');
  }

  // Composer
  const composerVer = getCliOutput('composer --version');
  if (composerVer) {
    const compMatch = composerVer.match(/Composer version ([0-9.]+)/i);
    pass('Composer dependency manager', compMatch ? `v${compMatch[1]}` : 'installed');
  } else {
    fail('Composer not found', 'Install Composer from https://getcomposer.org');
  }

  // PostgreSQL CLI
  const psqlVer = getCliOutput('psql --version');
  if (psqlVer) {
    pass('PostgreSQL client (psql)', psqlVer.split('\n')[0]);
  } else {
    warn('psql client not found in PATH', 'Install PostgreSQL 16 (e.g. brew install postgresql@16 or apt install postgresql)');
  }

  console.log();

  // --- 2. ENVIRONMENT FILES ---
  console.log(`${BOLD}[2/5] Environment Configurations${RESET}`);

  const frontendEnvPath = path.join(ROOT_DIR, '.env.local');
  const backendEnvPath = path.join(BACKEND_DIR, '.env');
  let frontEnv = {};
  let backEnv = {};

  if (fs.existsSync(frontendEnvPath)) {
    frontEnv = parseEnvFile(frontendEnvPath);
    pass('Frontend configuration (.env.local) exists');
  } else {
    fail('Missing .env.local in repository root', 'cp .env.local.example .env.local');
  }

  if (fs.existsSync(backendEnvPath)) {
    backEnv = parseEnvFile(backendEnvPath);
    pass('Backend configuration (backend/.env) exists');
  } else {
    fail('Missing backend/.env', 'cp backend/.env.example backend/.env && (cd backend && php artisan key:generate)');
  }

  // Backend APP_KEY check
  if (backEnv.APP_KEY && backEnv.APP_KEY.trim() !== '') {
    pass('Backend APP_KEY is generated');
  } else if (fs.existsSync(backendEnvPath)) {
    fail('Backend APP_KEY is empty in backend/.env', 'cd backend && php artisan key:generate');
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

  // --- 3. INTER-SERVICE SECRETS & PORT MAPPINGS ---
  console.log(`${BOLD}[3/5] Inter-Service Secrets & URLs${RESET}`);

  const frontSecret = frontEnv.INTERNAL_API_SECRET;
  const backSecret = backEnv.INTERNAL_API_SECRET;

  if (frontSecret && backSecret) {
    if (frontSecret === backSecret) {
      pass('INTERNAL_API_SECRET matches across frontend & backend');
    } else {
      fail('INTERNAL_API_SECRET mismatch between .env.local and backend/.env', 'Ensure INTERNAL_API_SECRET in .env.local equals INTERNAL_API_SECRET in backend/.env');
    }
  } else {
    if (!frontSecret) fail('INTERNAL_API_SECRET is missing in .env.local', 'Set INTERNAL_API_SECRET in .env.local (copied from backend/.env)');
    if (!backSecret) fail('INTERNAL_API_SECRET is missing in backend/.env', 'Set INTERNAL_API_SECRET in backend/.env');
  }

  // Storage URL Check
  if (frontEnv.NEXT_PUBLIC_STORAGE_URL) {
    if (frontEnv.NEXT_PUBLIC_STORAGE_URL.includes('ayaanclothing.com')) {
      fail('NEXT_PUBLIC_STORAGE_URL points to production domain', 'Change NEXT_PUBLIC_STORAGE_URL=http://127.0.0.1:8000/storage in .env.local to avoid leaking to production');
    } else {
      pass('NEXT_PUBLIC_STORAGE_URL points to local storage', frontEnv.NEXT_PUBLIC_STORAGE_URL);
    }
  }

  // Admin App URL Check
  if (frontEnv.NEXT_PUBLIC_ADMIN_APP_URL) {
    if (frontEnv.NEXT_PUBLIC_ADMIN_APP_URL.includes(':3001')) {
      pass('NEXT_PUBLIC_ADMIN_APP_URL configured for admin proxy', frontEnv.NEXT_PUBLIC_ADMIN_APP_URL);
    } else {
      warn(`NEXT_PUBLIC_ADMIN_APP_URL is ${frontEnv.NEXT_PUBLIC_ADMIN_APP_URL}`, 'Recommended for local admin proxy is http://localhost:3001/ayc');
    }
  }

  console.log();

  // --- 4. STORAGE & SYMLINKS ---
  console.log(`${BOLD}[4/5] Storage & Public Symlinks${RESET}`);

  const storageSymlink = path.join(BACKEND_DIR, 'public', 'storage');
  if (fs.existsSync(storageSymlink)) {
    pass('Backend public storage symlink exists', 'backend/public/storage');
  } else {
    warn('Storage symlink missing in backend/public/storage', 'Run: cd backend && php artisan storage:link');
  }

  console.log();

  // --- 5. NETWORK PORTS ---
  console.log(`${BOLD}[5/5] Port Availability Checks${RESET}`);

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
