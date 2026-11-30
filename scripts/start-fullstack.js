#!/usr/bin/env node

/**
 * AYAAN CLOTHING (AYC) — Full-Stack Local Development Launcher
 *
 * Orchestrates:
 *  1. Laravel Backend API (127.0.0.1:8000)
 *  2. Next.js Customer Storefront (localhost:3000)
 *  3. Admin Gateway Proxy (localhost:3001 -> localhost:3000 with admin headers)
 *
 * Includes pre-flight environment verification and port availability checks.
 */

const { spawn } = require('child_process');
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

// ANSI Color Codes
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
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        resolve(false);
      } else {
        resolve(false);
      }
    });
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function runPreflightChecks() {
  console.log(`${BOLD}${CYAN}🔍 Running pre-flight environment & port checks...${RESET}\n`);
  let hasErrors = false;

  // 1. Check .env.local
  const frontendEnvPath = path.join(ROOT_DIR, '.env.local');
  if (!fs.existsSync(frontendEnvPath)) {
    console.error(`${RED}❌ Missing Next.js environment file: .env.local${RESET}`);
    console.error(`   Run: ${YELLOW}cp .env.local.example .env.local${RESET} to initialize it.`);
    hasErrors = true;
  } else {
    console.log(`${GREEN}✓ Frontend configuration (.env.local) found.${RESET}`);
  }

  // 2. Check backend/.env
  const backendEnvPath = path.join(BACKEND_DIR, '.env');
  if (!fs.existsSync(backendEnvPath)) {
    console.error(`${RED}❌ Missing Laravel environment file: backend/.env${RESET}`);
    console.error(`   Run: ${YELLOW}cp backend/.env.example backend/.env && cd backend && php artisan key:generate${RESET}`);
    hasErrors = true;
  } else {
    console.log(`${GREEN}✓ Backend configuration (backend/.env) found.${RESET}`);
  }

  // 3. Check INTERNAL_API_SECRET parity
  if (fs.existsSync(frontendEnvPath) && fs.existsSync(backendEnvPath)) {
    const frontEnv = parseEnvFile(frontendEnvPath);
    const backEnv = parseEnvFile(backendEnvPath);
    const frontSecret = frontEnv.INTERNAL_API_SECRET;
    const backSecret = backEnv.INTERNAL_API_SECRET;

    if (!frontSecret || !backSecret) {
      console.warn(`${YELLOW}⚠️  Warning: INTERNAL_API_SECRET is unset in one of the environment files.${RESET}`);
    } else if (frontSecret !== backSecret) {
      console.error(`${RED}❌ INTERNAL_API_SECRET mismatch between .env.local and backend/.env!${RESET}`);
      console.error(`   Frontend: ${frontSecret.slice(0, 8)}...`);
      console.error(`   Backend:  ${backSecret.slice(0, 8)}...`);
      console.error(`   Both files must share the exact same secret for admin/internal calls to succeed.`);
      hasErrors = true;
    } else {
      console.log(`${GREEN}✓ INTERNAL_API_SECRET matched across frontend & backend.${RESET}`);
    }
  }

  // 4. Check Ports: 8000, 3000, 3001
  const ports = [
    { port: 8000, name: 'Laravel Backend API' },
    { port: 3000, name: 'Next.js Customer Storefront' },
    { port: 3001, name: 'Admin Gateway Proxy' },
  ];

  for (const { port, name } of ports) {
    const available = await checkPortAvailable(port);
    if (!available) {
      console.error(`${RED}❌ Port ${port} (${name}) is already in use!${RESET}`);
      console.error(`   To find and terminate the occupying process, run:`);
      console.error(`   ${YELLOW}lsof -i :${port}${RESET} or ${YELLOW}kill -9 $(lsof -ti :${port})${RESET}`);
      hasErrors = true;
    } else {
      console.log(`${GREEN}✓ Port ${port} (${name}) is available.${RESET}`);
    }
  }

  if (hasErrors) {
    console.error(`\n${RED}${BOLD}Pre-flight checks failed. Please resolve the issues above and re-run.${RESET}\n`);
    process.exit(1);
  }

  console.log(`\n${GREEN}${BOLD}✓ All pre-flight checks passed! Starting services...${RESET}\n`);
}

async function start() {
  await runPreflightChecks();

  console.log('================================================================');
  console.log(`${BOLD}${CYAN}🚀 AYAAN CLOTHING — LOCAL FULL-STACK DEVELOPMENT SUITE${RESET}`);
  console.log('================================================================');
  console.log(`🛍️  Customer Storefront:  ${BOLD}http://localhost:3000${RESET}`);
  console.log(`👑 Admin Portal:          ${BOLD}http://localhost:3001/efg27${RESET}`);
  console.log(`🐘 Backend API:           ${BOLD}http://127.0.0.1:8000/api/v1${RESET}`);
  console.log(`🩺 API Health:            ${BOLD}http://127.0.0.1:8000/api/v1/health${RESET}`);
  console.log('----------------------------------------------------------------');
  console.log(`${BOLD}Default Demo Credentials (after running db:seed --class=LocalDevelopmentSeeder):${RESET}`);
  console.log(`Super Admin:  ${YELLOW}admin@ayaan-local.test${RESET}  /  ${YELLOW}AdminLocal!12345${RESET}`);
  console.log(`Customer:     ${YELLOW}customer@ayaan-local.test${RESET}  /  ${YELLOW}CustomerLocal!12345${RESET}`);
  console.log('================================================================\n');

  const children = [];

  // 1. Laravel Backend API
  console.log(`[1/3] ${BLUE}🐘 Starting Laravel Backend API on http://127.0.0.1:8000...${RESET}`);
  const laravelApi = spawn('php', ['artisan', 'serve', '--host=127.0.0.1', '--port=8000'], {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    shell: true,
  });
  children.push({ name: 'Laravel API', proc: laravelApi });

  // 2. Next.js Customer Storefront
  console.log(`[2/3] ${CYAN}🌐 Starting Next.js Dev Server on http://localhost:3000...${RESET}`);
  const nextDev = spawn('npx', ['next', 'dev', '-p', '3000'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
  });
  children.push({ name: 'Next.js Frontend', proc: nextDev });

  // 3. Admin Gateway Proxy
  console.log(`[3/3] ${YELLOW}⚡ Starting Admin Gateway Proxy on http://localhost:3001...${RESET}`);
  const adminProxy = spawn('node', [path.join(__dirname, 'admin-proxy.js')], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
  });
  children.push({ name: 'Admin Proxy', proc: adminProxy });

  // Child process exit monitor
  children.forEach(({ name, proc }) => {
    proc.on('exit', (code, signal) => {
      if (code !== 0 && code !== null) {
        console.error(`\n${RED}⚠️  Service [${name}] exited unexpectedly with code ${code}.${RESET}`);
        cleanup(code);
      }
    });
  });

  let shuttingDown = false;
  function cleanup(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n${YELLOW}🛑 Shutting down all local fullstack services...${RESET}`);
    children.forEach(({ name, proc }) => {
      try {
        proc.kill('SIGINT');
      } catch (err) {
        // ignore
      }
    });
    setTimeout(() => {
      process.exit(exitCode);
    }, 500);
  }

  process.on('SIGINT', () => cleanup(0));
  process.on('SIGTERM', () => cleanup(0));
}

start().catch((err) => {
  console.error(`${RED}Unexpected fatal error in fullstack runner:${RESET}`, err);
  process.exit(1);
});
