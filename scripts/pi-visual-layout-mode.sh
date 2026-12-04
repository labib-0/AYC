#!/usr/bin/env bash

# Dynamic totals-card layout was introduced in v13 and remains active in later versions.
pi_uses_dynamic_layout() {
  local version="${1:-}" upgrade="${2:-0}"
  if [[ "$upgrade" == 1 ]]; then
    return 0
  fi
  if [[ "$version" =~ ^v([0-9]+)\. ]]; then
    (( 10#${BASH_REMATCH[1]} >= 13 ))
  else
    return 1
  fi
}
