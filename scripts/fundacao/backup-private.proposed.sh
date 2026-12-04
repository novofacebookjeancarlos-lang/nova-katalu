#!/usr/bin/env bash
# Proposal for an approved operator on a private host; not for CI.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" != true && "${CI:-}" != true ]] || { echo "No production backup in CI"; exit 2; }
[[ "${EVA_BACKUP_APPROVAL:-}" = APPROVED-PRIVATE-CAPTURE ]] || { echo "Specific coordinator approval required"; exit 2; }
[[ "${PGHOST:-}" = db.kzimrbknxnmczssirguu.supabase.co && "${PGSSLMODE:-}" = verify-full && "${PGDATABASE:-}" = postgres ]] || { echo "Wrong source/TLS"; exit 2; }
[[ -z "${DATABASE_URL:-}${PGSERVICE:-}${PGPASSWORD:-}" ]] || { echo "Use a private PGPASSFILE; no URL or password env"; exit 2; }
[[ -n "${PGPASSFILE:-}" && -f "$PGPASSFILE" && "$(stat -c %a "$PGPASSFILE")" = 600 ]] || { echo "Private PGPASSFILE required"; exit 2; }
dest="$(realpath "${EVA_PRIVATE_BACKUP_DIR:?private directory required}")"
[[ -d "$dest" && "$(stat -c %a "$dest")" = 700 ]] || { echo "Private directory mode 700 required"; exit 2; }
if git -C "$dest" rev-parse --is-inside-work-tree >/dev/null 2>&1; then echo "Git destination forbidden"; exit 2; fi
[[ -n "${EVA_AGE_RECIPIENT:-}" ]] || exit 2
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$dest/kataluu-$stamp.dump.age"; tmp="$(mktemp "$dest/.encrypted.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
# Confirm source identity against dashboard, role and scope BEFORE operator runs.
PGOPTIONS='-c default_transaction_read_only=on' pg_dump --no-password -Fc | age -r "$EVA_AGE_RECIPIENT" -o "$tmp"
mv -n "$tmp" "$out"
sha256sum "$out" > "$out.sha256"
echo "Encrypted backup created; verify Auth, managed schemas and separate R2/roles coverage."
