#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 2
root="$(git rev-parse --show-toplevel)"
git -C "$root" switch --detach
git -C "$root" config user.name "EVA ephemeral CI"
git -C "$root" config user.email "eva-ci@example.invalid"
while read -r branch sha; do
  case "$branch" in fundacao/roberto-billing|fundacao/adao-commercial-core|fundacao/felipe-commerce) ;; *) exit 2;; esac
  [[ "$sha" =~ ^[a-f0-9]{40}$ ]]
  git -C "$root" merge-base --is-ancestor "$sha" "refs/remotes/origin/$branch"
  echo "Ephemeral merge: $branch @ $sha"
  if ! git -C "$root" -c core.hooksPath=/dev/null merge --no-ff --no-edit "$sha" >/dev/null 2>&1; then
    echo "Conflicting paths:"
    git -C "$root" diff --name-only --diff-filter=U
    git -C "$root" merge --abort || true
    exit 1
  fi
done <<'SHAS'
fundacao/roberto-billing 9f75595e7869772defeaeba53aafcb6a3bd77ca2
fundacao/adao-commercial-core f0a3af48bfb1d3683a0e2373044c21d9a1ede91b
fundacao/felipe-commerce f086155ad2fad45c5db36dd43a161e9325c7d5d8
SHAS
echo "Ephemeral combined tree $(git -C "$root" rev-parse 'HEAD^{tree}'); no branch refs or push"
