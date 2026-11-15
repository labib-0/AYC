# 12. Rebuild Runbook

**Purpose**: Exact, sequential, copy-pasteable instructions to provision and deploy the AYC platform from a bare Ubuntu 24.04 LTS server to fully operational production at commit `38afbff0ca45f468b0f4fff685dc8175936d09cc`.  
**Audience**: DevOps engineers, system administrators, site reliability engineers, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Root or `sudo` access to Ubuntu 24.04 LTS VPS, public IP configured, domain DNS pointing to server.

---

## 1. Operating System Preparation & Dependencies

Execute as `root`:

```bash
# Update package repositories
apt-get update && apt-get upgrade -y

# Install essential system utilities
apt-get install -y curl wget git unzip zip software-properties-common \
    build-essential libpng-dev libjpeg-dev libfreetype6-dev libzip-dev \
    supervisor nginx certbot python3-certbot-nginx jq acl

# Configure UFW firewall
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

---

## 2. PostgreSQL 16 Setup

```bash
# Add official PostgreSQL repository
sh -c 'echo "deb http://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list'
wget --quiet -O - https://www.postgresql.org/media/keys/ACCC4CF8.asc | apt-key add -
apt-get update
apt-get install -y postgresql-16 postgresql-contrib-16

# Start and enable PostgreSQL service
systemctl enable postgresql
systemctl start postgresql

# Create database user and production database
sudo -u postgres psql << 'EOF'
CREATE USER ayaan_user WITH PASSWORD 'YOUR_SECURE_POSTGRES_PASSWORD';
CREATE DATABASE ayaan_production OWNER ayaan_user;
GRANT ALL PRIVILEGES ON DATABASE ayaan_production TO ayaan_user;
\c ayaan_production
GRANT ALL ON SCHEMA public TO ayaan_user;
EOF
```

---

## 3. Redis 7 Setup

```bash
# Add official Redis repository
curl -fsSL https://packages.redis.io/gpg | gpg --dearmor -o /usr/share/keyrings/redis-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb $(lsb_release -cs) main" | tee /etc/apt/sources.list.d/redis.list
apt-get update
apt-get install -y redis

# Ensure Redis binds to 127.0.0.1 and starts on boot
sed -i 's/^bind .*/bind 127.0.0.1 ::1/' /etc/redis/redis.conf
systemctl enable redis-server
systemctl restart redis-server
```

---

## 4. PHP 8.4 Runtime & Composer Setup

```bash
# Add Ondřej Surý PHP repository
add-apt-repository -y ppa:ondrej/php
apt-get update

# Install PHP 8.4 FPM and required extensions
apt-get install -y php8.4-fpm php8.4-cli php8.4-common php8.4-pgsql \
    php8.4-mbstring php8.4-xml php8.4-curl php8.4-zip php8.4-bcmath \
    php8.4-intl php8.4-gd php8.4-redis php8.4-opcache

# Tune PHP-FPM configuration for production (/etc/php/8.4/fpm/pool.d/www.conf)
sed -i 's/^pm = .*/pm = dynamic/' /etc/php/8.4/fpm/pool.d/www.conf
sed -i 's/^pm.max_children = .*/pm.max_children = 50/' /etc/php/8.4/fpm/pool.d/www.conf
sed -i 's/^pm.start_servers = .*/pm.start_servers = 10/' /etc/php/8.4/fpm/pool.d/www.conf
sed -i 's/^pm.min_spare_servers = .*/pm.min_spare_servers = 5/' /etc/php/8.4/fpm/pool.d/www.conf
sed -i 's/^pm.max_spare_servers = .*/pm.max_spare_servers = 20/' /etc/php/8.4/fpm/pool.d/www.conf

# Tune PHP ini limits
sed -i 's/upload_max_filesize = .*/upload_max_filesize = 10M/' /etc/php/8.4/fpm/php.ini
sed -i 's/post_max_size = .*/post_max_size = 12M/' /etc/php/8.4/fpm/php.ini
sed -i 's/memory_limit = .*/memory_limit = 512M/' /etc/php/8.4/fpm/php.ini

systemctl restart php8.4-fpm
systemctl enable php8.4-fpm

# Install Composer v2 globally
curl -sS https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer
```

---

## 5. Node.js 20 LTS & PM2 Setup

```bash
# Install NodeSource Node.js 20 LTS repository
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

# Verify versions
node -v # Expected: v20.x.x
npm -v

# Install PM2 globally
npm install -g pm2
pm2 startup systemd -u www-data --hp /var/www
```

---

## 6. Shared Directory Layout & Permissions

The production architecture enforces a single-pointer shared-release directory layout:

```bash
# Create shared directory hierarchy
mkdir -p /var/www/ayaan/shared/storage/app/public
mkdir -p /var/www/ayaan/shared/storage/framework/cache/data
mkdir -p /var/www/ayaan/shared/storage/framework/sessions
mkdir -p /var/www/ayaan/shared/storage/framework/views
mkdir -p /var/www/ayaan/shared/storage/logs
mkdir -p /var/www/ayaan/shared/cache/offer-sheets
mkdir -p /var/www/ayaan/shared/cache/proforma-invoices
mkdir -p /var/www/ayaan/releases
mkdir -p /var/backups/ayaan/database
mkdir -p /var/backups/ayaan/media
mkdir -p /var/backups/ayaan/config

# Set ownership to www-data
chown -R www-data:www-data /var/www/ayaan
chmod -R 775 /var/www/ayaan/shared/storage
chmod -R 775 /var/www/ayaan/shared/cache
```

### 6.1 Create Shared Environment File (`/var/www/ayaan/shared/.env`)

```bash
cat << 'EOF' > /var/www/ayaan/shared/.env
APP_NAME="AYAAN CLOTHING"
APP_ENV=production
APP_KEY=base64:GENERATE_VIA_ARTISAN_KEY_GENERATE
APP_DEBUG=false
APP_URL=https://ayaanclothing.com
FRONTEND_URL=https://ayaanclothing.com
CUSTOMER_FRONTEND_URL=https://ayaanclothing.com
INTERNAL_API_SECRET=REPLACE_WITH_SECURE_RANDOM_32_CHAR_STRING

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=ayaan_production
DB_USERNAME=ayaan_user
DB_PASSWORD=YOUR_SECURE_POSTGRES_PASSWORD

CACHE_STORE=redis
QUEUE_CONNECTION=redis
SESSION_DRIVER=cookie

REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=null
REDIS_DB=0
REDIS_QUEUE_DB=1

MAIL_MAILER=resend
RESEND_API_KEY=re_YOUR_RESEND_API_KEY
MAIL_FROM_ADDRESS=orders@ayaanclothing.com
MAIL_FROM_NAME="Ayaan Clothing"

GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
GOOGLE_REDIRECT_URI=https://ayaanclothing.com/api/v1/auth/google/callback

LOCATION_MAXMIND_PATH=maxmind/GeoLite2-Country.mmdb
EOF

chown www-data:www-data /var/www/ayaan/shared/.env
chmod 600 /var/www/ayaan/shared/.env
```

---

## 7. Clone & Build Release at Pinned SHA

```bash
RELEASE_TIMESTAMP=$(date +%Y%m%d_%H%M%S)
RELEASE_SHA="38afbff"
RELEASE_DIR="/var/www/ayaan/releases/release_${RELEASE_TIMESTAMP}_${RELEASE_SHA}"

# Clone repository into release directory
git clone https://github.com/ayaanclproject26-max/ayaan.git "${RELEASE_DIR}"
cd "${RELEASE_DIR}"
git checkout 38afbff0ca45f468b0f4fff685dc8175936d09cc

# Verify clean workspace without lifecycle vulnerabilities
git grep -n "postinstall" -- package.json backend/package.json || true
test ! -f init && test ! -f backend/init

# Symlink persistent storage and .env
rm -rf backend/storage
ln -s /var/www/ayaan/shared/storage backend/storage
ln -s /var/www/ayaan/shared/.env backend/.env
ln -s /var/www/ayaan/shared/.env .env.production

# Generate ReleaseIdentity class
cat << PHP > backend/app/Support/ReleaseIdentity.php
<?php
namespace App\Support;
class ReleaseIdentity {
    public const COMMIT_SHA = '38afbff0ca45f468b0f4fff685dc8175936d09cc';
    public const RELEASE_ID = 'release_${RELEASE_TIMESTAMP}_${RELEASE_SHA}';
    public const BUILD_ID = 'build_${RELEASE_TIMESTAMP}';
    public const BUILT_AT = '$(date -u +"%Y-%m-%dT%H:%M:%SZ")';
    public static function commitSha(): ?string { return self::COMMIT_SHA; }
    public static function releaseId(): ?string { return self::RELEASE_ID; }
    public static function buildId(): ?string { return self::BUILD_ID; }
    public static function builtAt(): ?string { return self::BUILT_AT; }
}
PHP

# Build Backend
cd "${RELEASE_DIR}/backend"
composer install --no-dev --no-scripts --prefer-dist --optimize-autoloader
php artisan key:generate --force # Only on initial setup if key is unset
php artisan migrate --force
php artisan db:seed --class=RbacPermissionCatalogSeeder --force
php artisan storage:link --force
php artisan config:cache
php artisan route:cache
php artisan view:cache

# Build Frontend
cd "${RELEASE_DIR}"
npm ci --omit=dev --ignore-scripts
npm run build

# Set permissions
chown -R www-data:www-data "${RELEASE_DIR}"
```

---

## 8. Atomic Symlink Activation

```bash
# Point active pointer to the newly built release
ln -sfn "${RELEASE_DIR}" /var/www/ayaan/current_tmp
mv -Tf /var/www/ayaan/current_tmp /var/www/ayaan/current
```

---

## 9. Supervisor Queue Worker Setup

Create `/etc/supervisor/conf.d/ayaan-worker.conf`:

```ini
[program:ayaan-worker]
process_name=%(program_name)s_%(process_num)02d
command=php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
user=www-data
numprocs=2
redirect_stderr=true
stdout_logfile=/var/log/supervisor/ayaan-worker.log
```

Reread and start workers:
```bash
supervisorctl reread
supervisorctl update
supervisorctl start all
```

---

## 10. PM2 Process Setup (Next.js & Admin Proxy)

Create `/var/www/ayaan/ecosystem.config.cjs`:

```javascript
module.exports = {
  apps: [
    {
      name: 'ayaan-frontend',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      cwd: '/var/www/ayaan/current',
      instances: 'max',
      exec_mode: 'cluster',
      user: 'www-data',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
    {
      name: 'ayaan-admin-proxy',
      script: 'scripts/admin-proxy.js',
      cwd: '/var/www/ayaan/current',
      instances: 1,
      user: 'www-data',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        TARGET_PORT: 3000,
      },
    },
  ],
};
```

Launch PM2 processes:
```bash
sudo -u www-data pm2 start /var/www/ayaan/ecosystem.config.cjs
sudo -u www-data pm2 save
```

---

## 11. Nginx & SSL Setup

1. Copy virtual host configuration:
   ```bash
   cp /var/www/ayaan/current/backend/security/nginx-virtual-host.conf /etc/nginx/sites-available/ayaan.conf
   cp /var/www/ayaan/current/backend/security/nginx-security-limits.conf /etc/nginx/conf.d/security-limits.conf
   ln -s /etc/nginx/sites-available/ayaan.conf /etc/nginx/sites-enabled/
   rm -f /etc/nginx/sites-enabled/default
   ```
2. Test configuration:
   ```bash
   nginx -t
   systemctl reload nginx
   ```
3. Issue SSL Certificate via Let's Encrypt:
   ```bash
   certbot --nginx -d ayaanclothing.com -d www.ayaanclothing.com --non-interactive --agree-tos -m admin@ayaanclothing.com
   ```

---

## 12. Post-Deployment Verification & Smoke Tests

Run smoke tests against the running services:

```bash
# 1. Verify Health API
curl -s http://127.0.0.1/api/health | jq .

# 2. Verify Release Identity
curl -s http://127.0.0.1/api/v1/health | jq -r '.data.commit_sha'
# Expected: 38afbff0ca45f468b0f4fff685dc8175936d09cc

# 3. Verify Storefront HTTP 200
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1/
# Expected: 200

# 4. Verify Admin Header Proxy (Port 3001)
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3001/ayc
# Expected: 200 or 307
```

---

## 13. Local Development Variant

For engineers developing locally on macOS or Linux:

```bash
# 1. Clone repository
git clone https://github.com/ayaanclproject26-max/ayaan.git ayc-local
cd ayc-local
git checkout 38afbff0ca45f468b0f4fff685dc8175936d09cc

# 2. Backend Setup
cd backend
cp .env.example .env
composer install
php artisan key:generate
# Configure local Postgres/SQLite in .env
php artisan migrate --seed
php artisan serve --port=8000 &

# 3. Frontend Setup
cd ..
npm install
npm run dev
# Storefront: http://localhost:3000
# Admin Proxy: npm run start:admin-proxy -> http://localhost:3001/ayc
```

---

## Source files
- [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh)
- [migrate-to-shared-release.sh](file:///Users/labibhasan/Documents/AYC/scripts/migrate-to-shared-release.sh)
- [nginx-virtual-host.conf](file:///Users/labibhasan/Documents/AYC/backend/security/nginx-virtual-host.conf)
- [nginx-security-limits.conf](file:///Users/labibhasan/Documents/AYC/backend/security/nginx-security-limits.conf)
- [admin-proxy.js](file:///Users/labibhasan/Documents/AYC/scripts/admin-proxy.js)

## Evidence
- `scripts/deploy-production.sh` (tested via `tests/deploy-production-script.test.mjs`, 75/75 passing)
- `.github/workflows/deploy-production.yml` (CI/CD build pipeline verified on Ubuntu runner)
- `tests/release-identity-and-certification.test.ts`
