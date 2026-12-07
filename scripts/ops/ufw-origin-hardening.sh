#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing (AYC) — Direct-Origin UFW Firewall Hardening Script
# DRY-RUN by default. Pass `--apply` only with explicit operator authorization.
#
# Replaces earlier unused Cloudflare whitelist rules: traffic reaches origin
# directly with Nginx TLS (Certbot), connection/rate limits, Fail2Ban, and BD
# IP/admin-cookie gating. Ensures rate-limited SSH (port 22) is confirmed BEFORE
# removing any legacy wide ALLOW 22/tcp rules.
# ==============================================================================
set -euo pipefail

APPLY=false
SSH_PORT="${SSH_PORT:-22}"
SSH_ALLOWED_CIDR="${SSH_ALLOWED_CIDR:-}"

if [[ "${1:-}" == "--apply" ]]; then
  APPLY=true
fi

run_cmd() {
  if [[ "$APPLY" == "true" ]]; then
    echo "+ $*"
    "$@"
  else
    echo "[DRY-RUN] $*"
  fi
}

echo "=== AYC Direct-Origin UFW Hardening Plan (APPLY=${APPLY}) ==="
run_cmd ufw default deny incoming
run_cmd ufw default allow outgoing

if [[ -n "$SSH_ALLOWED_CIDR" ]]; then
  run_cmd ufw limit proto tcp from "$SSH_ALLOWED_CIDR" to any port "$SSH_PORT" comment "AYC Operator SSH (restricted CIDR)"
else
  run_cmd ufw limit "${SSH_PORT}/tcp" comment "AYC SSH rate-limited"
fi

# Verify a LIMIT rule exists BEFORE deleting legacy ALLOW 22 rules so SSH is never dropped.
if [[ "$APPLY" == "true" ]]; then
  if ! ufw status | grep -qE "^${SSH_PORT}/tcp[[:space:]]+LIMIT[[:space:]]"; then
    echo "ERROR: ${SSH_PORT}/tcp LIMIT rule not active; refusing to delete existing SSH rules." >&2
    exit 1
  fi
  OLD_SSH_ALLOW=$(ufw status numbered | awk -v p="${SSH_PORT}/tcp" '$0 ~ p && /ALLOW IN/ { if (match($0, /^\[[[:space:]]*[0-9]+/)) { n=substr($0, RSTART+1, RLENGTH-1); gsub(/[[:space:]]/, "", n); print n } }' | sort -rn)
  for num in $OLD_SSH_ALLOW; do
    ufw --force delete "$num"
  done
  CF_NUMS=$(ufw status numbered | awk '/Cloudflare/ { if (match($0, /^\[[[:space:]]*[0-9]+/)) { n=substr($0, RSTART+1, RLENGTH-1); gsub(/[[:space:]]/, "", n); print n } }' | sort -rn)
  for num in $CF_NUMS; do
    ufw --force delete "$num"
  done
fi

run_cmd ufw allow 80/tcp comment "HTTP"
run_cmd ufw allow 443/tcp comment "HTTPS"
run_cmd ufw deny 3000/tcp comment "Next.js Customer private"
run_cmd ufw deny 3001/tcp comment "Next.js Admin private"
run_cmd ufw deny 5432/tcp comment "PostgreSQL private"
run_cmd ufw deny 6379/tcp comment "Redis private"

if [[ "$APPLY" == "true" ]]; then
  ufw --force reload
  ufw status numbered
fi
