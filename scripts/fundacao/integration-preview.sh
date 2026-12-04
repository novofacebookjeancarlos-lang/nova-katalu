#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 2
root="$(git rev-parse --show-toplevel)"
cd "$root"
echo "Controller SHA $(git rev-parse HEAD)"
node scripts/fundacao/verify-release-candidate.mjs
authorized_manifest="$(git hash-object scripts/fundacao/release-candidate.json)"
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
    # Only this exact test-only conflict is authorized by the combined harness.
    # Keep all Felipe assertions (axe/overflow) and EVA's fourth viewport.
    conflict="$(git diff --name-only --diff-filter=U)"
    if [[ "$branch" = fundacao/felipe-commerce && "$sha" = 1a03e7196ef4e5cc2cb5c67eaa44fa4a3ce53655 && "$conflict" = tests/ui-storefront-transparent.cjs && "$(git rev-parse :2:tests/ui-storefront-transparent.cjs)" = f614b85f48acb5a75da828db053f22eee1f38192 && "$(git rev-parse :3:tests/ui-storefront-transparent.cjs)" = 06e3fac5ed22b7189d4a9b4fdda47599dce34ec5 ]]; then
      git show :3:tests/ui-storefront-transparent.cjs > tests/ui-storefront-transparent.cjs
      python3 - <<'PY'
from pathlib import Path
p=Path('tests/ui-storefront-transparent.cjs')
s=p.read_text()
old='for(const width of [390,768,1440])'
assert s.count(old)==1
s=s.replace(old,"for(const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[390,768,1440,1920].includes(w)) : [390,768,1440,1920]))")
p.write_text(s)
PY
      git add tests/ui-storefront-transparent.cjs
      git -c core.hooksPath=/dev/null commit --no-edit
      echo 'Resolved ONLY known test harness conflict; retained all assertions and four viewports'
    else
      git -C "$root" merge --abort || true
      exit 1
    fi
  fi
done < "$RUNNER_TEMP/eva-shas"
# Replace only the exact reviewed Felipe service. No second media handler survives.
test "$(git hash-object src/features/commerce/media-service.server.ts)" = ffa2494a84cdc0b41c825764327026d9473caad5
cp docs/fundacao/eva/m09-media-service.reviewed.ts.txt src/features/commerce/media-service.server.ts
git rm docs/fundacao/eva/m09-media-service.reviewed.ts.txt
git add src/features/commerce/media-service.server.ts
node scripts/fundacao/apply-m09-media-overlays.mjs
git -c core.hooksPath=/dev/null commit -m 'Integrate reviewed M09 media service; exact source blob'
test ! -e src/features/security-foundation/media-handler.server.ts

# No application dependency may resurrect the retired shared-code view.
if git grep -n -E 'ControlCode|control/access-code|\./access-code' -- src; then
  echo 'Retired ControlCode has an application consumer'; exit 1
fi
test "$(git hash-object scripts/fundacao/release-candidate.json)" = "$authorized_manifest"
node scripts/fundacao/verify-release-candidate.mjs integrated
sha256sum package-lock.json
echo "Ephemeral combined tree $(git -C "$root" rev-parse 'HEAD^{tree}'); no branch refs or push"
