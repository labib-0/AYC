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

cd "${ROOT_DIR}"

# 2. Check Prerequisites
echo -e "${BOLD}[1/7] Checking System Runtimes...${RESET}"

if ! command -v node >/dev/null 2>&1; then
  echo -e "${RED}✗ Node.js is required but not installed.${RESET}"
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo -e "${RED}✗ npm is required but not installed.${RESET}"
  exit 1
fi

if ! command -v php >/dev/null 2>&1; then
  echo -e "${RED}✗ PHP CLI is required but not installed.${RESET}"
  exit 1
fi

if ! command -v composer >/dev/null 2>&1; then
  echo -e "${RED}✗ Composer is required but not installed.${RESET}"
  exit 1
fi

echo -e "  ${GREEN}✓${RESET} Node.js: $(node -v)"
echo -e "  ${GREEN}✓${RESET} npm: v$(npm -v)"
echo -e "  ${GREEN}✓${RESET} PHP: $(php -r "echo PHP_VERSION;")"
echo -e "  ${GREEN}✓${RESET} Composer installed."

# 3. Environment Configuration Files
echo -e "\n${BOLD}[2/7] Initializing Environment Files...${RESET}"

if [ ! -f "${ROOT_DIR}/.env.local" ]; then
  echo -e "  Creating .env.local from .env.local.example..."
  cp "${ROOT_DIR}/.env.local.example" "${ROOT_DIR}/.env.local"
  echo -e "  ${GREEN}✓${RESET} Created .env.local"
else
  echo -e "  ${GREEN}✓${RESET} .env.local already exists."
fi

if [ ! -f "${BACKEND_DIR}/.env" ]; then
  echo -e "  Creating backend/.env from backend/.env.example..."
  cp "${BACKEND_DIR}/.env.example" "${BACKEND_DIR}/.env"
  echo -e "  ${GREEN}✓${RESET} Created backend/.env"
else
  echo -e "  ${GREEN}✓${RESET} backend/.env already exists."
fi

# 4. Install Node.js Dependencies
echo -e "\n${BOLD}[3/7] Installing Node.js Dependencies...${RESET}"
if [ ! -d "${ROOT_DIR}/node_modules" ]; then
  echo -e "  Running npm install..."
  npm install
else
  echo -e "  ${GREEN}✓${RESET} node_modules directory already exists."
fi

# 5. Install Composer Dependencies
echo -e "\n${BOLD}[4/7] Installing PHP Composer Dependencies...${RESET}"
cd "${BACKEND_DIR}"
if [ ! -d "${BACKEND_DIR}/vendor" ]; then
  echo -e "  Running composer install..."
  composer install --no-interaction --prefer-dist
else
  echo -e "  ${GREEN}✓${RESET} backend/vendor directory already exists."
fi

# 6. Generate Application Key & Link Storage
echo -e "\n${BOLD}[5/7] Backend Application Initialization...${RESET}"

APP_KEY_VAL=$(grep -E '^APP_KEY=' "${BACKEND_DIR}/.env" | cut -d '=' -f2-)
if [ -z "${APP_KEY_VAL}" ]; then
  echo -e "  Generating application encryption key (APP_KEY)..."
  php artisan key:generate --ansi
  echo -e "  ${GREEN}✓${RESET} Application key generated."
else
  echo -e "  ${GREEN}✓${RESET} APP_KEY is already configured."
fi

echo -e "  Linking public storage directory..."
php artisan storage:link --ansi 2>/dev/null || true
echo -e "  ${GREEN}✓${RESET} Storage link confirmed."

# 7. Database Migration & Local Demo Seeding
echo -e "\n${BOLD}[6/7] Database Preparation...${RESET}"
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
  echo -e "  Please ensure PostgreSQL is running and database 'ayaan_local' exists:"
  echo -e "    ${CYAN}createdb ayaan_local${RESET}  or  ${CYAN}psql -U postgres -c \"CREATE DATABASE ayaan_local;\"${RESET}"
  echo -e "  After creating the database, run:"
  echo -e "    ${CYAN}cd backend && php artisan migrate && php artisan db:seed --class=LocalDevelopmentSeeder${RESET}"
fi

cd "${ROOT_DIR}"

# 8. Run Diagnostics Doctor
echo -e "\n${BOLD}[7/7] Running Final Environment Doctor Diagnostics...${RESET}\n"
node scripts/check-local.js || true

echo -e "\n${BOLD}${GREEN}================================================================${RESET}"
echo -e "${BOLD}${GREEN}🎉 SETUP SCRIPT COMPLETE!${RESET}"
echo -e "${BOLD}${GREEN}================================================================${RESET}"
echo -e "To start your full-stack local development environment:"
echo -e "  ${BOLD}${CYAN}npm run dev:fullstack${RESET}\n"
