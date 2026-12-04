#!/usr/bin/env bash
set -euo pipefail
source "$(cd "$(dirname "$0")/../scripts" && pwd)/pi-visual-layout-mode.sh"

for version in v13.0_dynamic v14.0 v15.0_per_piece_product_shipping_pricing v16.1 v100.0; do
  if ! pi_uses_dynamic_layout "$version" 0; then
    echo "Expected dynamic layout for $version" >&2
    exit 1
  fi
done
for version in v1.0 v12.9 unknown '' 'legacy_v13.0'; do
  if pi_uses_dynamic_layout "$version" 0; then
    echo "Expected fixed layout for '$version'" >&2
    exit 1
  fi
done
pi_uses_dynamic_layout v12.0 1
printf '%s\n' 'PI layout-mode tests: 11/11 passed.'
