# AYAAN CLOTHING (AYC) — Local Setup Troubleshooting Guide

This document provides quick diagnostics and solutions for issues you might encounter when setting up or running AYAAN CLOTHING locally.

---

## 1. Quick Doctor Diagnostics

Before troubleshooting manually, run the built-in diagnostic doctor:

```bash
npm run doctor
```

The doctor automatically tests:
- Node.js, npm, PHP, Composer, and psql CLI versions.
- Presence of `.env.local` and `backend/.env`.
- Backend `APP_KEY` presence.
- Matching `INTERNAL_API_SECRET` across both environment files.
- Safe local storage URL (`http://127.0.0.1:8000/storage`).
- Existence of backend storage symlink (`backend/public/storage`).
- Port availability on 8000, 3000, and 3001.

---

## 2. Common Issues & Solutions

### A. Port Conflict (`EADDRINUSE`)
- **Error**: `Error: listen EADDRINUSE: address already in use 127.0.0.1:8000` (or `3000` / `3001`).
- **Cause**: A previous instance of Next.js, Laravel, or another local development server is still running on the required port.
- **Solution**:
  Find the process occupying the port:
  ```bash
  # Check port 8000
  lsof -i :8000

  # Kill the process
  kill -9 $(lsof -ti :8000)
  ```
  Repeat for port `3000` or `3001` if necessary.

---

### B. Database Connection Refused
- **Error**: `SQLSTATE[08006] [7] could not connect to server: Connection refused`.
- **Cause**: PostgreSQL is not running or is listening on a non-standard socket/port.
- **Solution**:
  - **macOS (Homebrew)**:
    ```bash
    brew services restart postgresql@16
    ```
  - **Ubuntu / Debian Linux**:
    ```bash
    sudo systemctl restart postgresql
    ```
  - **Verify Connection**:
    ```bash
    psql -U postgres -h 127.0.0.1 -p 5432 -d ayaan_local
    ```
    If database `ayaan_local` does not exist:
    ```bash
    createdb ayaan_local
    ```

---

### C. Admin Portal "Unauthorized" (HTTP 401)
- **Error**: When accessing `http://localhost:3001/efg27`, requests fail with 401 Unauthorized or Next.js server actions report internal secret failure.
- **Cause**: The `INTERNAL_API_SECRET` in `.env.local` does not match `INTERNAL_API_SECRET` in `backend/.env`.
- **Solution**:
  1. Open `.env.local` and locate `INTERNAL_API_SECRET=...`.
  2. Open `backend/.env` and locate `INTERNAL_API_SECRET=...`.
  3. Ensure both strings are identical (generate one with `openssl rand -hex 32`, or run `./scripts/setup-local.sh`).
  4. Run `npm run doctor` to verify.

---

### D. HTTP 500 "No application encryption key has been specified"
- **Error**: The backend API returns HTTP 500 on all requests.
- **Cause**: The Laravel encryption key (`APP_KEY`) in `backend/.env` is blank.
- **Solution**:
  ```bash
  cd backend
  php artisan key:generate
  cd ..
  ```

---

### E. Missing Images or 404 on Offer Sheet PDFs
- **Error**: Product images are broken or clicking "Download Offer Sheet" results in 404 Not Found.
- **Cause**: The Laravel public storage symlink does not exist, or `.env.local` points to a broken URL.
- **Solution**:
  1. Create the symlink:
     ```bash
     cd backend
     php artisan storage:link
     cd ..
     ```
  2. Verify that `.env.local` contains:
     ```ini
     NEXT_PUBLIC_STORAGE_URL=http://127.0.0.1:8000/storage
     ```

---

### F. Customer Checkout Blocked on "Email Verification Required"
- **Error**: Placing a test order fails with a validation error stating the customer email is unverified.
- **Cause**: `EMAIL_VERIFICATION_ENABLED=true` in `backend/.env`.
- **Solution**:
  For rapid local development and testing, set:
  ```ini
  EMAIL_VERIFICATION_ENABLED=false
  ```
  in `backend/.env`. If you want to test email verification, keep it `true` and check the verification link written to `backend/storage/logs/laravel.log`.

---

### G. Database Seeding Aborted ("LocalDevelopmentSeeder rejected...")
- **Error**: Seeder throws `RuntimeException: CRITICAL: LocalDevelopmentSeeder cannot be executed in production environment` or rejected execution against database.
- **Cause**: The seeder has active security guards preventing it from wiping or modifying production databases. It detected `APP_ENV=production`, `DB_HOST=200.97.169.230`, or `DB_DATABASE=ayaan_production`.
- **Solution**:
  Ensure `backend/.env` is set to local development:
  ```ini
  APP_ENV=local
  DB_HOST=127.0.0.1
  DB_DATABASE=ayaan_local
  ```
