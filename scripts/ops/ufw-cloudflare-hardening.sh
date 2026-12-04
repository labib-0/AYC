#!/usr/bin/env bash
# ==============================================================================
# Ayaan Clothing (AYC) — UFW Cloudflare-Only Origin Hardening Script
# DRY-RUN by default. Pass `--apply` only with explicit operator authorization.
# Removes catch-all 80/443 ALLOW Anywhere rules and restricts HTTP/HTTPS strictly
# to official Cloudflare IPv4/IPv6 edges while preserving operator SSH access.
# ==============================================================================
set -euo pipefail

APPLY=false
SSH_PORT="${SSH_PORT:-22}"
SSH_ALLOWED_CIDR="${SSH_ALLOWED_CIDR:-}"

if [[ "${1:-}" == "--apply" ]]; then
  APPLY=true
fi

CLOUDFLARE_IPV4=(
  173.245.48.0/20
  103.21.244.0/22
  103.22.200.0/22
  103.31.4.0/22
  141.101.64.0/18
  108.162.192.0/18
  190.93.240.0/20
  188.114.96.0/20
  197.234.240.0/22
  198.41.128.0/17
  162.158.0.0/15
  104.16.0.0/13
  104.24.0.0/14
  172.64.0.0/13
  131.0.72.0/22
)

CLOUDFLARE_IPV6=(
  2400:cb00::/32
  2606:4700::/32
  2803:f800::/32
  2405:b500::/32
  2405:8100::/32
  2a06:98c0::/29
  2c0f:f248::/32
)

run_cmd() {
  if [[ "$APPLY" == "true" ]]; then
    echo "+ $*"
    "$@"
  else
    echo "[DRY-RUN] $*"
  fi
}

echo "=== AYC Origin UFW Hardening Plan (APPLY=${APPLY}) ==="
run_cmd ufw default deny incoming
run_cmd ufw default allow outgoing

if [[ -n "$SSH_ALLOWED_CIDR" ]]; then
  run_cmd ufw limit proto tcp from "$SSH_ALLOWED_CIDR" to any port "$SSH_PORT" comment "AYC Operator SSH (restricted CIDR)"
else
  run_cmd ufw limit "${SSH_PORT}/tcp" comment "AYC SSH rate-limited (set SSH_ALLOWED_CIDR to lock IP)"
fi

for cidr in "${CLOUDFLARE_IPV4[@]}"; do
  run_cmd ufw allow proto tcp from "$cidr" to any port 80,443 comment "Cloudflare IPv4"
done

for cidr in "${CLOUDFLARE_IPV6[@]}"; do
  run_cmd ufw allow proto tcp from "$cidr" to any port 80,443 comment "Cloudflare IPv6"
done

echo ""
echo "Operator Step — Remove legacy wide 80/443 rules sitting above Cloudflare rules:"
echo "  ufw status numbered"
echo "  ufw delete allow 80/tcp"
echo "  ufw delete allow 443/tcp"
if [[ "$APPLY" == "true" ]]; then
  ufw --force reload
  ufw status numbered
fi
