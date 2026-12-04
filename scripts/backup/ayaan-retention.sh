#!/usr/bin/env bash
# ==============================================================================
# AYC - Generation-Aware Backup Retention Engine (v2.0.0)
# Ensures atomic generation pruning, whitelist protection, verified-generation
# minimum floor safety, and supports both positional and --dry-run CLI calls.
# ==============================================================================
set -euo pipefail

apply_generation_retention() {
    local backup_root="${1:-/var/backups/ayaan}"
    local keep_gens="${2:-7}"
    local dry_run="${3:-0}"

    if ! [[ "$keep_gens" =~ ^[0-9]+$ ]] || [ "$keep_gens" -lt 3 ]; then
        echo "[RETENTION ERROR] KEEP_GENERATIONS (${keep_gens}) is below minimum safety floor (3). Aborting retention." >&2
        return 1
    fi

    if [ ! -d "$backup_root" ]; then
        echo "[RETENTION ERROR] Backup root directory does not exist: ${backup_root}" >&2
        return 1
    fi

    local whitelist_file="${backup_root}/.protected_files"
    local protected_list=()
    if [ -f "$whitelist_file" ]; then
        while IFS= read -r line || [ -n "$line" ]; do
            [[ "$line" =~ ^[[:space:]]*# ]] && continue
            [[ -z "${line// }" ]] && continue
            protected_list+=("$line")
        done < "$whitelist_file"
    fi

    # Discover candidate automated backup generations sorted newest -> oldest
    local timestamps
    timestamps=$(
        {
            find "${backup_root}/manifests" -maxdepth 1 -type f -name 'backup_[0-9]*.manifest' 2>/dev/null | \
                sed -E 's/.*backup_//; s/\.manifest$//'

            if [ -d "${backup_root}/database" ]; then
                for dump in "${backup_root}/database"/ayaan_production_[0-9]*.dump; do
                    [ -f "$dump" ] || continue
                    local dts
                    dts=$(basename "$dump" | sed -E 's/ayaan_production_//; s/\.dump$//')
                    if [ -f "${backup_root}/database/ayaan_globals_${dts}.sql" ]; then
                        echo "$dts"
                    fi
                done
            fi
        } | sort -u
    )

    if [ -z "$timestamps" ]; then
        echo "[RETENTION INFO] No valid standard backup generations found in ${backup_root}."
        return 0
    fi

    local sorted_desc
    sorted_desc=$(echo "$timestamps" | sort -r)

    local total_gens
    total_gens=$(echo "$sorted_desc" | grep -c . || echo 0)

    # Identify verified complete generations (must have non-empty DB dump & media tarball)
    # so failed/partial runs never push old good backups past the retention cutoff.
    local complete_list=()
    while IFS= read -r ts; do
        [ -z "$ts" ] && continue
        local mf="${backup_root}/manifests/backup_${ts}.manifest"
        local dbd="${backup_root}/database/ayaan_production_${ts}.dump"
        local med="${backup_root}/media/ayaan_media_${ts}.tar.gz"
        if [ -s "$dbd" ] && [ -s "$med" ]; then
            if [ ! -f "$mf" ] || grep -q '^BACKUP_STATUS=SUCCESS$' "$mf"; then
                complete_list+=("$ts")
            fi
        fi
    done <<< "$sorted_desc"

    local complete_count="${#complete_list[@]}"
    echo "[RETENTION INFO] Found ${total_gens} backup timestamps (${complete_count} verified complete). Configured to keep newest ${keep_gens}."

    if [ "$total_gens" -le "$keep_gens" ]; then
        echo "[RETENTION INFO] Total generations (${total_gens}) <= KEEP_GENERATIONS (${keep_gens}). No pruning needed."
        return 0
    fi

    # Build quick lookup set of newest $keep_gens verified-complete generations
    local protected_complete_count=0
    local newest_complete_set=""
    for cts in "${complete_list[@]}"; do
        if [ "$protected_complete_count" -lt "$keep_gens" ]; then
            newest_complete_set="${newest_complete_set}|${cts}|"
            protected_complete_count=$((protected_complete_count + 1))
        fi
    done

    local gen_index=0
    while IFS= read -r ts; do
        [ -z "$ts" ] && continue
        gen_index=$((gen_index + 1))

        # Preserve newest $keep_gens verified complete generations OR newest $keep_gens timestamps
        # when fewer than $keep_gens complete generations exist.
        if [[ "$newest_complete_set" == *"|${ts}|"* ]] || { [ "$complete_count" -lt "$keep_gens" ] && [ "$gen_index" -le "$keep_gens" ]; }; then
            echo "[RETENTION KEEP] Generation #${gen_index} [${ts}] (retained within verified quota of ${keep_gens})"
            continue
        fi

        echo "[RETENTION CANDIDATE] Generation #${gen_index} [${ts}] (exceeds verified quota of ${keep_gens})"

        local comp_files=(
            "${backup_root}/manifests/backup_${ts}.manifest"
            "${backup_root}/database/ayaan_production_${ts}.dump"
            "${backup_root}/database/ayaan_globals_${ts}.sql"
            "${backup_root}/media/ayaan_media_${ts}.tar.gz"
            "${backup_root}/config/ayaan_config_${ts}.tar.gz"
        )

        local is_protected=0
        local protect_reason=""

        for f in "${comp_files[@]}"; do
            local base_f
            base_f=$(basename "$f")

            if [ -f "${f}.protected" ] || [ -f "${f}.keep" ]; then
                is_protected=1
                protect_reason="explicit protection marker file (${base_f}.protected/keep)"
                break
            fi

            if [ "${#protected_list[@]}" -gt 0 ]; then
                for prot in "${protected_list[@]}"; do
                    if [[ "$base_f" == "$prot" ]] || [[ "$f" == "$prot" ]] || [[ "$ts" == "$prot" ]]; then
                        is_protected=1
                        protect_reason="matched whitelist rule: ${prot}"
                        break 2
                    fi
                done
            fi
        done

        if [ "$is_protected" -eq 1 ]; then
            echo "[RETENTION SKIP] Generation #${gen_index} [${ts}] is PROTECTED: ${protect_reason}. Preserving entire generation."
            continue
        fi

        for f in "${comp_files[@]}"; do
            if [ -f "$f" ]; then
                if [ "$dry_run" -eq 1 ]; then
                    echo "  [DRY RUN] Would delete: $f"
                else
                    echo "  [PRUNING] Deleting: $f"
                    rm -f "$f"
                fi
            fi
        done
        echo "[RETENTION PRUNED] Generation #${gen_index} [${ts}] processed successfully."

    done <<< "$sorted_desc"

    return 0
}

# Supports both:
#   ayaan-retention.sh /var/backups/ayaan 7 0
#   ayaan-retention.sh --dry-run /var/backups/ayaan 7
if [ "${BASH_SOURCE[0]}" = "${0}" ]; then
    DRY_RUN=0
    POS_ARGS=()
    for arg in "$@"; do
        case "$arg" in
            --dry-run|-n)
                DRY_RUN=1
                ;;
            *)
                POS_ARGS+=("$arg")
                ;;
        esac
    done

    ROOT="${POS_ARGS[0]:-/var/backups/ayaan}"
    GENS="${POS_ARGS[1]:-7}"
    if [ "${#POS_ARGS[@]}" -ge 3 ]; then
        DRY_RUN="${POS_ARGS[2]}"
    fi

    apply_generation_retention "$ROOT" "$GENS" "$DRY_RUN"
fi
