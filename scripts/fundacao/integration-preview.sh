#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 2
root="$(git rev-parse --show-toplevel)"
cd "$root"
echo "Controller SHA $(git rev-parse HEAD)"
git -C "$root" switch --detach
git -C "$root" config user.name "EVA ephemeral CI"
git -C "$root" config user.email "eva-ci@example.invalid"
python3 -c 'import json,re; rows=json.load(open("scripts/fundacao/team-requests.json")); order=["fundacao/roberto-billing","fundacao/adao-commercial-core","fundacao/felipe-commerce"]; assert len(rows)==3 and set(r["branch"] for r in rows)==set(order); d={r["branch"]:r["sha"] for r in rows}; assert all(re.fullmatch("[0-9a-f]{40}",s) for s in d.values()); [print(b,d[b]) for b in order]' > "$RUNNER_TEMP/eva-shas"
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
done < "$RUNNER_TEMP/eva-shas"
sha256sum package-lock.json
echo "Ephemeral combined tree $(git -C "$root" rev-parse 'HEAD^{tree}'); no branch refs or push"
