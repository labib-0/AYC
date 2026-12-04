#!/usr/bin/env bash

# ==============================================================================
# AYAAN CLOTHING (AYC) — Automated Local Development Setup Script
# ==============================================================================
# Usage:
#   npm run setup:local
#   or: bash scripts/setup-local.sh
# ==============================================================================

set -e

# Terminal formatting
BOLD="\033[1m"
GREEN="\033[32m"
YELLOW="\033[33m"
CYAN="\033[36m"
RED="\033[31m"
RESET="\033[0m"

echo -e "${BOLD}${CYAN}================================================================${RESET}"
echo -e "${BOLD}${CYAN}🚀 AYAAN CLOTHING (AYC) — AUTOMATED LOCAL ENVIRONMENT SETUP${RESET}"
echo -e "${BOLD}${CYAN}================================================================${RESET}\n"

# 1. Directory resolution
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="${ROOT_DIR}/backend"

# Ensure user-local binaries in ~/.local/bin are accessible
if [ -d "${HOME}/.local/bin" ]; then
  export PATH="${HOME}/.local/bin:${PATH}"
fi

cd "${ROOT_DIR}"

# 2. Check Prerequisites
echo -e "${BOLD}[1/8] Checking System Runtimes...${RESET}"

if ! command -v node >/dev/null 2>&1; then
  echo -e "${RED}✗ Node.js is required but not installed.${RESET}"
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo -e "${RED}✗ npm is required but not installed.${RESET}"
  exit 1
fi

echo -e "  ${GREEN}✓${RESET} Node.js: $(node -v)"
echo -e "  ${GREEN}✓${RESET} npm: v$(npm -v)"

HAS_PHP=false
if command -v php >/dev/null 2>&1; then
  PHP_VER=$(php -r "echo PHP_VERSION;" 2>/dev/null || true)
  echo -e "  ${GREEN}✓${RESET} PHP: v${PHP_VER}"
  HAS_PHP=true
else
  echo -e "  ${YELLOW}⚠️  PHP CLI not found in PATH.${RESET}"
  echo -e "     Install PHP 8.3 or 8.4 to run backend services."
fi

HAS_COMPOSER=false
if command -v composer >/dev/null 2>&1; then
  echo -e "  ${GREEN}✓${RESET} Composer installed."
  HAS_COMPOSER=true
else
  echo -e "  ${YELLOW}⚠️  Composer not found in PATH.${RESET}"
fi

# 3. Environment Configuration Files (Preserve developer files)
echo -e "\n${BOLD}[2/8] Initializing Environment Files...${RESET}"

if [ ! -f "${ROOT_DIR}/.env.local" ]; then
  echo -e "  Creating .env.local from .env.local.example..."
  cp "${ROOT_DIR}/.env.local.example" "${ROOT_DIR}/.env.local"
  echo -e "  ${GREEN}✓${RESET} Created .env.local"
else
  echo -e "  ${GREEN}✓${RESET} .env.local already exists (preserving developer settings)."
fi

if [ ! -f "${BACKEND_DIR}/.env" ]; then
  echo -e "  Creating backend/.env from backend/.env.example..."
  cp "${BACKEND_DIR}/.env.example" "${BACKEND_DIR}/.env"
  echo -e "  ${GREEN}✓${RESET} Created backend/.env"
else
  echo -e "  ${GREEN}✓${RESET} backend/.env already exists (preserving developer settings)."
fi

# 4. Critical Production Isolation Checks
echo -e "\n${BOLD}[3/8] Validating Production Isolation Safeguards...${RESET}"

BACKEND_ENV_FILE="${BACKEND_DIR}/.env"
if [ -f "${BACKEND_ENV_FILE}" ]; then
  DB_HOST_VAL=$(grep -E '^[[:space:]]*DB_HOST=' "${BACKEND_ENV_FILE}" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d ' ' | tr '[:upper:]' '[:lower:]')
  DB_NAME_VAL=$(grep -E '^[[:space:]]*DB_DATABASE=' "${BACKEND_ENV_FILE}" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d ' ' | tr '[:upper:]' '[:lower:]')
  APP_ENV_VAL=$(grep -E '^[[:space:]]*APP_ENV=' "${BACKEND_ENV_FILE}" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d ' ' | tr '[:upper:]' '[:lower:]')

  if [ "${DB_HOST_VAL}" = "200.97.169.230" ] || [[ "${DB_HOST_VAL}" == *"ayaanclothing.com"* ]]; then
    echo -e "${RED}CRITICAL: backend/.env points DB_HOST to production host (${DB_HOST_VAL})! Aborting setup.${RESET}"
    exit 1
  fi

  if [ "${DB_NAME_VAL}" = "ayaan_production" ]; then
    echo -e "${RED}CRITICAL: backend/.env points DB_DATABASE to production database (${DB_NAME_VAL})! Aborting setup.${RESET}"
    exit 1
  fi

  if [ "${APP_ENV_VAL}" = "production" ]; then
    echo -e "${RED}CRITICAL: backend/.env is set to APP_ENV=production! Aborting setup.${RESET}"
    exit 1
  fi

  echo -e "  ${GREEN}✓${RESET} Database target is isolated from production (${DB_HOST_VAL}:${DB_NAME_VAL})."
fi

# 5. Internal API Secret Synchronization & APP_KEY
echo -e "\n${BOLD}[4/8] Cryptographic Secrets Synchronization...${RESET}"

FRONT_SECRET=$(grep -E '^[[:space:]]*INTERNAL_API_SECRET=' "${ROOT_DIR}/.env.local" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d ' ')
BACK_SECRET=$(grep -E '^[[:space:]]*INTERNAL_API_SECRET=' "${BACKEND_DIR}/.env" | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d ' ')

if [[ "${FRONT_SECRET}" == replace-with-* ]] || [[ "${FRONT_SECRET}" == "<"* ]]; then
  FRONT_SECRET=""
fi
if [[ "${BACK_SECRET}" == replace-with-* ]] || [[ "${BACK_SECRET}" == "<"* ]]; then
  BACK_SECRET=""
fi

if [ -z "${FRONT_SECRET}" ] && [ -z "${BACK_SECRET}" ]; then
  NEW_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i.bak '/^[[:space:]]*INTERNAL_API_SECRET=/d' "${ROOT_DIR}/.env.local" && rm -f "${ROOT_DIR}/.env.local.bak"
  sed -i.bak '/^[[:space:]]*INTERNAL_API_SECRET=/d' "${BACKEND_DIR}/.env" && rm -f "${BACKEND_DIR}/.env.bak"
  echo "INTERNAL_API_SECRET=${NEW_SECRET}" >> "${ROOT_DIR}/.env.local"
  echo "INTERNAL_API_SECRET=${NEW_SECRET}" >> "${BACKEND_DIR}/.env"
  echo -e "  ${GREEN}✓${RESET} Generated and synchronized new random INTERNAL_API_SECRET."
elif [ -z "${FRONT_SECRET}" ] && [ -n "${BACK_SECRET}" ]; then
  sed -i.bak '/^[[:space:]]*INTERNAL_API_SECRET=/d' "${ROOT_DIR}/.env.local" && rm -f "${ROOT_DIR}/.env.local.bak"
  echo "INTERNAL_API_SECRET=${BACK_SECRET}" >> "${ROOT_DIR}/.env.local"
  echo -e "  ${GREEN}✓${RESET} Synchronized INTERNAL_API_SECRET to .env.local."
elif [ -n "${FRONT_SECRET}" ] && [ -z "${BACK_SECRET}" ]; then
  sed -i.bak '/^[[:space:]]*INTERNAL_API_SECRET=/d' "${BACKEND_DIR}/.env" && rm -f "${BACKEND_DIR}/.env.bak"
  echo "INTERNAL_API_SECRET=${FRONT_SECRET}" >> "${BACKEND_DIR}/.env"
  echo -e "  ${GREEN}✓${RESET} Synchronized INTERNAL_API_SECRET to backend/.env."
else
  echo -e "  ${GREEN}✓${RESET} INTERNAL_API_SECRET is already configured."
fi

# Generate Laravel APP_KEY if empty
APP_KEY_VAL=$(grep -E '^[[:space:]]*APP_KEY=' "${BACKEND_DIR}/.env" | cut -d '=' -f2- | tr -d ' ')
if [ -z "${APP_KEY_VAL}" ]; then
  if [ "${HAS_PHP}" = true ]; then
    echo -e "  Generating application encryption key (APP_KEY) via Artisan..."
    (cd "${BACKEND_DIR}" && php artisan key:generate --ansi)
  else
    NEW_KEY="base64:$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")"
    if [[ "$OSTYPE" == "darwin"* ]]; then
      sed -i '' "s|^APP_KEY=.*|APP_KEY=${NEW_KEY}|" "${BACKEND_DIR}/.env"
    else
      sed -i "s|^APP_KEY=.*|APP_KEY=${NEW_KEY}|" "${BACKEND_DIR}/.env"
    fi
    echo -e "  ${GREEN}✓${RESET} Generated secure 256-bit APP_KEY."
  fi
else
  echo -e "  ${GREEN}✓${RESET} APP_KEY is already configured."
fi

# 6. Install Node.js Dependencies
echo -e "\n${BOLD}[5/8] Installing Node.js Dependencies...${RESET}"
if [ ! -d "${ROOT_DIR}/node_modules" ]; then
  echo -e "  Running npm install..."
  npm install
else
  echo -e "  ${GREEN}✓${RESET} node_modules directory already exists."
fi

# 7. Install PHP Composer Dependencies & Link Storage
echo -e "\n${BOLD}[6/8] Installing PHP Composer Dependencies...${RESET}"
if [ "${HAS_COMPOSER}" = true ]; then
  cd "${BACKEND_DIR}"
  if [ ! -d "${BACKEND_DIR}/vendor" ]; then
    echo -e "  Running composer install..."
    composer install --no-interaction --prefer-dist
  else
    echo -e "  ${GREEN}✓${RESET} backend/vendor directory already exists."
  fi

  echo -e "  Linking public storage directory..."
  php artisan storage:link --ansi 2>/dev/null || true
  cd "${ROOT_DIR}"
else
  echo -e "  ${YELLOW}⚠️  Skipping composer install (Composer not in PATH).${RESET}"
fi

# Ensure storage directories exist
mkdir -p "${BACKEND_DIR}/storage/framework/views" \
         "${BACKEND_DIR}/storage/framework/cache" \
         "${BACKEND_DIR}/storage/framework/sessions" \
         "${BACKEND_DIR}/storage/logs"

# 8. Database Preparation & Demo Seeding
echo -e "\n${BOLD}[7/8] Database Preparation & Demo Seeding...${RESET}"

if [ "${HAS_PHP}" = true ]; then
  cd "${BACKEND_DIR}"
  echo -e "  Checking database connection..."
  if php artisan db:monitor >/dev/null 2>&1; then
    echo -e "  ${GREEN}✓${RESET} Database connection successful."
    echo -e "  Running migrations..."
    php artisan migrate --force
    echo -e "  Seeding local demo catalog and accounts..."
    php artisan db:seed --class=LocalDevelopmentSeeder --force
    echo -e "  ${GREEN}✓${RESET} Database seeded with demo catalog."
  else
    echo -e "  ${YELLOW}⚠️  Could not connect to PostgreSQL database.${RESET}"
    echo -e "  Ensure PostgreSQL is running locally and database 'ayaan_local' exists:"
    echo -e "    ${CYAN}createdb ayaan_local${RESET}  or  ${CYAN}psql -U postgres -c \"CREATE DATABASE ayaan_local;\"${RESET}"
    echo -e "  Then run:"
    echo -e "    ${CYAN}cd backend && php artisan migrate && php artisan db:seed --class=LocalDevelopmentSeeder${RESET}"
  fi
  cd "${ROOT_DIR}"
else
  echo -e "  ${YELLOW}⚠️  PHP is required to run database migrations and seeding.${RESET}"
fi

# 9. Run Diagnostics Doctor
echo -e "\n${BOLD}[8/8] Running Environment Doctor Diagnostics...${RESET}\n"
node scripts/check-local.js || true

echo -e "\n${BOLD}${GREEN}================================================================${RESET}"
echo -e "${BOLD}${GREEN}🎉 SETUP SCRIPT COMPLETE!${RESET}"
echo -e "${BOLD}${GREEN}================================================================${RESET}"
echo -e "To start your full-stack local development environment:"
echo -e "  ${BOLD}${CYAN}npm run dev:fullstack${RESET}\n"
