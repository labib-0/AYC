# AYC Repository Security Remediation & Access Containment Report

**Report Date**: `2026-12-01`  
**Repository**: `ayaanclproject26-max/ayaan` (`origin`)  
**Current `origin/main` SHA**: `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`  
**Current `origin/development` SHA audited**: `d72bfca3c09cc3cb9cb44743b2126509fad1d3d2`  
**Release Gate Status**: **HOLD / BLOCKED — OWNER ADMIN ACTION REQUIRED**

---

## 1. Executive Decision

Production PR `#87` merge into `main` and Hostinger VPS deployment are **HELD** at Step 1 pending repository-owner (`ayaanclproject26-max`) remediation. Under active CLI credentials (`labib-0`, role `write`, `permissions.admin = false`), GitHub refuses collaborator removal, invitation inspection (`HTTP 403`), and branch protection / ruleset enforcement (`HTTP 404` / `HTTP 403`), while `sumonprodhan-dev` still retains `write` push access to the authoritative repository.

---

## 2. Incident Forensic Timeline & Payload Evidence

GitHub repository activity (`gh api repos/ayaanclproject26-max/ayaan/activity --paginate`) and preserved local Git object inspection (`git show --stat ebf4eb1b`) establish two malicious force-push waves attributed to actor `sumonprodhan-dev`:

1. **Prior Incident Waves (`2026-11-14` / `2026-11-15` & `2026-11-29T17:09Z` / `2026-11-30T08:51Z`)**:
   - Documented in historical tags `forensic/evidence/compromised-*` and [AYC_GITHUB_SECURITY_RECOVERY_AND_CROSS_DEVICE_IMAGE_RELEASE_REPORT.md](file:///Users/labibhasan/Documents/AYC/AYC_GITHUB_SECURITY_RECOVERY_AND_CROSS_DEVICE_IMAGE_RELEASE_REPORT.md).
2. **`2026-11-30T12:54:27Z` – `12:55:40Z` Wave (`ebf4eb1b`)**:
   - `2026-11-30T12:54:27Z`: `sumonprodhan-dev` force-pushed `refs/heads/main` (`before: ad4d468565fcdcaeb0fe001e62a4c0040df367cb` → `after: ebf4eb1ba4cb7bcdda3ed3cf4b528662021ed1f9`).
   - `2026-11-30T12:54:45Z` – `12:55:40Z`: `sumonprodhan-dev` force-pushed 4 sibling branches in the same burst (`backend-development` → `ac631261`, `docs/pr81-fob-ui-and-admin-all-pagination-report` → `595f76b9`, `feat/fob-ui-simplification-and-admin-all-pagination` → `c5c34d5f`, `fix/partial-restoration-reopen-and-physical-return` → `42743255`).
   - **Author Identity Spoofing**: `ebf4eb1b` forged Git commit author/committer metadata (`Author: Labib Ul Hasan <lu.hasann@gmail.com>`, `CommitDate: Mon Nov 30 11:20:30 2026 +0000`) while GitHub audit activity proves the push actor was `sumonprodhan-dev`.
   - **Malicious Payload Observed in `ebf4eb1b`**:
     - `init` & `backend/init`: Added obfuscated JavaScript loader (`var z = '-n9000'`, hex-encoded decoder, `Function` constructor execution) at column >2000 following benign bootstrap boilerplate.
     - `scripts/utils/session.py`: Queries `https://api.ethplorer.io/getAddressTransactions/0x87eeaf7a915e82e91c206a8d27621ae8f63eb1da` and `https://ethereum.publicnode.com` (`eth_getTransactionByHash`), hex-decodes transaction calldata into a temporary `.js` file, and executes `node`.
     - Modified `package.json`, `backend/package.json`, `postcss.config.mjs`, `eslint.config.mjs`, `.gitignore`, and whitespace/CRLF in `scripts/forensic-secret-scanner.py`.

### Cleanliness Verification of Active Workspace, Branches & Production VPS
- `git branch -a --contains ebf4eb1b` and `git tag --contains ebf4eb1b`: **Empty** (`ebf4eb1b` is unreachable from all active local/remote branches and tags).
- Tracked tree check (`git ls-files` on `development` `d72bfca3`): **Zero** `init`, `backend/init`, `scripts/utils/session.py`, `scripts/utils/transport.py`, private keys, or committed `.env` files (only `.env*.example`).
- Local workspace audit (`Part 0.4`): `.git/hooks/` contains only `.sample` scripts; `package.json`, `backend/package.json`, `backend/composer.json`, `postcss.config.mjs`, `next.config.ts`, `scripts/*`, and `.github/workflows/{verify-ci,deploy-production}.yml` contain zero obfuscated payloads.
- Production Hostinger VPS (`srv2010990` / `200.97.169.230`): Confirmed clean on `release_20261130_141034_573ebb1` (`Commit SHA: 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`).

---

## 3. Verified Repository Access, Collaborators & Branch Protection State

| Identity / Control | Observed Role / State | Verification Output | Required Remediation |
| --- | --- | --- | --- |
| `ayaanclproject26-max` | `admin` (`admin: true`) | `gh auth status`: token in local keyring is **invalid** | Owner must sign in interactively & execute containment steps |
| `labib-0` | `write` (`push: true`, `admin: false`) | Active CLI identity; lacks collaborator/protection admin rights | Retain least-privilege `write` access; rotate PAT after incident review |
| `sumonprodhan-dev` | **`write` (`push: true`, `admin: false`)** | `gh api .../collaborators` (`2026-12-01`) | **Revoke collaborator access immediately** until device/account is rebuilt cleanly |
| `aycdevhub` | `write` (`push: true`, `admin: false`) | `gh api .../collaborators` | Owner to confirm legitimacy and rotate credentials if unused |
| Pending Invitations | Unknown (`HTTP 403`) | `gh api .../invitations`: `Must have admin rights to Repository.` | Owner must audit & cancel any unauthorized invitations |
| Deploy Keys | None (`HTTP 404` / empty) | `gh api .../keys`: `Not Found (HTTP 404)` | Owner should double-check Settings → Deploy keys in GitHub UI |
| `main` Branch Protection | **Not Enabled (`HTTP 404`)** | `gh api .../branches/main/protection` | Enable force-push block, deletion block, PR review >= 1, status checks |
| `development` Branch Protection | **Not Enabled (`HTTP 404`)** | `gh api .../branches/development/protection` | Enable force-push & deletion protection |
| Repository Rulesets | **Gated (`HTTP 403`)** | `Upgrade to GitHub Pro or make this repository public to enable this feature.` | Upgrade plan or use standard Branch Protection rules if available on plan |

---

## 4. Secret & Credential Rotation Inventory

The following repository Actions secrets and runtime credentials were verified by name only (`gh secret list -R ayaanclproject26-max/ayaan`):

| Credential / Secret Scope | Current Status | Risk Reason | Mandatory Owner Action |
| --- | --- | --- | --- |
| `PRODUCTION_SSH_KEY`, `PRODUCTION_SSH_PRIVATE_KEY`, `PRODUCTION_HOST`, `PRODUCTION_USER`, `PRODUCTION_KNOWN_HOSTS` | Present in GitHub Actions Secrets | Exposed repo write history / shared workstation risk | Rotate SSH keypair on VPS (`srv2010990` / `200.97.169.230`) & update Actions secrets |
| `sumonprodhan-dev` GitHub PATs / SSH keys | Account active (`write`) | Direct actor on malicious force-pushes | Revoke repo access; user must wipe/reinstall workstation, revoke all PATs/SSH keys, enable 2FA |
| `ayaanclproject26-max` GitHub PATs / Sessions | Local keyring token invalid | Repository owner credential hygiene | Audit GitHub security log, sessions, OAuth apps & rotate PATs |
| `labib-0` & `aycdevhub` GitHub PATs / SSH keys | `labib-0` active | Precaution after cross-collaborator repo incident | Rotate PATs/SSH keys and enforce hardware/app 2FA |
| VPS `/var/www/ayaan/shared/backend.env` (`APP_KEY`, `DB_PASSWORD`, `INTERNAL_API_SECRET`, mail/OAuth secrets) | Active on VPS (never printed) | Shared across deployments prior to containment | Rotate high-privilege runtime secrets cleanly after repository containment |
| GitHub Actions Variable `ENABLE_PRODUCTION_DEPLOYMENT` | `false` (`updated ~20 days ago`) | Safe guard active | Keep `false` until CI billing, security containment, and PR #87 approval complete |

---

## 5. Exact Owner Remediation Checklist (Blocking Step 4 & Production Deployment)

1. Sign in as repository owner `ayaanclproject26-max` on GitHub (`https://github.com/ayaanclproject26-max/ayaan/settings/access`):
   - Remove `sumonprodhan-dev` from repository collaborators.
   - Review pending invitations (`Settings → Collaborators and teams`) and Deploy Keys (`Settings → Deploy keys`).
   - Inspect owner security log (`https://github.com/settings/security-log`) for unexpected token creations or collaborator changes.
2. Enable Branch Protection (`https://github.com/ayaanclproject26-max/ayaan/settings/branches`) on **`main`** and **`development`**:
   - Block force pushes (`Allow force pushes` = unchecked) and branch deletions (`Allow deletions` = unchecked).
   - Require pull request before merging to `main` with `>= 1` approving review and required CI checks once Actions billing is restored.
3. Rotate GitHub PATs, SSH deploy keys on Hostinger VPS (`srv2010990`), and repository Actions secrets (`PRODUCTION_SSH_KEY`, `PRODUCTION_SSH_PRIVATE_KEY`).
4. Ensure `sumonprodhan-dev`'s workstation is wiped/verified malware-free before any future re-invitation under least privilege.
