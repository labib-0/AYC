# AYC — Dependency & Supply Chain Audit Report (`Phase 2 / SEC-DEP-01`)

**Audit Date:** 2026-12-04  
**Scope:** Root `package.json` / `package-lock.json` (`npm`) and `backend/composer.json` / `backend/composer.lock` (`composer`).

---

## 1. Executive Summary

| Ecosystem | Baseline Vulnerabilities | Post-Remediation (Full) | Post-Remediation (Production Only) | Status |
| --- | --- | --- | --- | --- |
| **Composer (`backend/`)** | `32` advisories across `laravel/framework`, `phpseclib/phpseclib`, `symfony/*` | **`0`** advisories (`composer audit`) | **`0`** advisories | **RESOLVED** |
| **npm (Root Frontend)** | `24` vulnerabilities (`2` Critical, `15` High, `7` Moderate) | `9` High (100% dev-only `puppeteer-core` tree) | **`0`** (`npm audit --omit=dev --json`) | **RESOLVED (Prod)** |

---

## 2. Backend Composer Upgrades Executed
Executed `composer update laravel/framework phpseclib/phpseclib symfony/http-foundation symfony/http-kernel symfony/mailer symfony/mime symfony/routing --with-all-dependencies` cleanly within existing `composer.json` semver bounds (`46` package updates, `2` installs, `1` removal):
- `laravel/framework`: `v13.34.0` -> **`v13.45.0`** (closes `CVE-2026-142610`, `CVE-2026-142612`, `CVE-2026-142645`, `CVE-2026-142647`, and 14 additional Laravel 13.x advisories including signed URL expiration & validation bypasses).
- `phpseclib/phpseclib`: `4.0.1` -> **`4.0.4`** (closes unbounded PBKDF iteration DoS).
- `symfony/http-foundation`, `symfony/http-kernel`, `symfony/mailer`, `symfony/mime`, `symfony/routing`: `v8.1.7`/`v8.1.8` -> **`v8.2.0`** (closes `CVE-2026-121619`, `CVE-2026-133748`, `CVE-2026-135802`, `CVE-2026-135801`, `CVE-2026-118514`, `CVE-2026-133743`, `CVE-2026-133751`, `CVE-2026-133755`, `CVE-2026-45070`, `CVE-2026-133746`, `CVE-2026-133754`, `CVE-2026-118516`).
- **Post-Upgrade Audit (`composer audit --format=json`):** `No security vulnerability advisories found.`

---

## 3. Frontend npm Upgrades Executed
Executed safe non-major semver upgrades (`npm install --save-exact next@16.5.0 eslint-config-next@16.5.0`, `npm install dompurify@^3.4.19`, and `npm audit fix` without `--force`):
- `next` & `eslint-config-next`: `16.3.2` -> **`16.5.0`** (eliminates 2 Critical & 2 High advisories including Image Optimization RCE/AVIF/SVG/SSRF `GHSA-2xp9-vwfh-vxw4`, `GHSA-2464-fhr4-w9xw`, `GHSA-vcvr-r3jv-pc5j`, `GHSA-cjq9-62q9-8jv4`, Server Actions DoS, and Moderate cache/header advisories).
- `dompurify`: `3.4.17` -> **`3.5.1`** (eliminates `GHSA-hrxw-jjj6-2g2j` & `GHSA-qm7q-q8h9-jg8q`).
- Transitive runtime & tooling packages resolved via `npm audit fix`: `brace-expansion`, `cross-spawn` (Critical `GHSA-ghv9-86vm-4v8m`), `js-yaml`, `minimatch`, `sharp`, `source-map-js`, `ws`, `@typescript-eslint/*`, `typescript-eslint`.

### Remaining Dev-Only Advisories (9 High — Explicit Risk Acceptance / Disposition)
`npm audit --omit=dev --json` confirms **`0` vulnerabilities across all `136` production dependencies**.  
The remaining `9` High findings reside solely inside `devDependencies.puppeteer-core@24.43.1` (`@puppeteer/browsers`, `basic-ftp`, `chromium-bidi`, `extract-zip`, `get-uri`, `pac-proxy-agent`, `proxy-agent`, `zod`):
- Not bundled into Next.js production builds (`npm run build`) or deployed to production runtime Node processes; used solely by local QA/E2E browser scripts.
- `npm audit fix` proposes a breaking downgrade to `puppeteer-core@22.4.1`; skipped to preserve headless Chrome compatibility (`24.x`). Review upgrading `puppeteer-core` once upstream releases patched `24.x`/`25.x` transitive deps (`zod >= 4.6.6`, patched `extract-zip`/`basic-ftp`).

---

## 4. Compatibility Verification
- `npx tsc --noEmit`: exit `0` after `next@16.5.0` & `dompurify@3.5.1`.
- Backend Security & Receipt PHPUnit suites: `173/173` passed after `composer update` (`v13.45.0`).
- Phase 3 (`npm run build` & `npx eslint .`) and Phase 8 (`phpunit` full + E2E) will provide final full-stack runtime confirmation on the upgraded packages.
