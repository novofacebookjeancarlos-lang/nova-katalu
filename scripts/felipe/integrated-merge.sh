#!/usr/bin/env bash
# Detached, non-deploy integration of exact reviewed branch heads.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || exit 2
[[ -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || exit 2
[[ "${GITHUB_REF:-}" == refs/heads/fundacao/felipe-commerce ]] || exit 2
[[ "${FELIPE_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || exit 2
root="$(realpath "${1:?Eva workspace required}")"
repo="novofacebookjeancarlos-lang/nova-katalu"
roberto=68d3f05a0d5c2647b36bb4c77f8e74c4fee388af
adao=3d281283a6ccbb5eb4665834a11c18291ec32bce
eva=a4d84d6d6c8bbbfdd50f68eca1abc158824d9c3e
test "$(git -C "$root" rev-parse HEAD)" = "$eva"
git -C "$root" config user.email "felipe-ephemeral@example.invalid"
git -C "$root" config user.name "Felipe ephemeral CI"
git -C "$root" config core.hooksPath /dev/null
git -C "$root" switch --detach
git -C "$root" fetch --no-tags --prune origin \
  refs/heads/fundacao/roberto-billing \
  refs/heads/fundacao/adao-commercial-core \
  refs/heads/fundacao/felipe-commerce
for spec in "fundacao/roberto-billing:$roberto" "fundacao/adao-commercial-core:$adao" "fundacao/felipe-commerce:$FELIPE_SHA"; do
 branch="${spec%%:*}"; sha="${spec##*:}"
 git -C "$root" merge-base --is-ancestor "$sha" "refs/remotes/origin/$branch"
 echo "Ephemeral merge of $branch at $sha"
 if ! git -C "$root" merge --no-ff --no-edit "$sha"; then
   conflicts="$(git -C "$root" diff --name-only --diff-filter=U)"
   if [[ "$branch" != fundacao/felipe-commerce || "$conflicts" != tests/ui-storefront-transparent.cjs ]]; then
     echo "INTEGRATION_CONFLICT $branch: $conflicts"; exit 1
   fi
   git -C "$root" show :3:tests/ui-storefront-transparent.cjs > "$root/tests/ui-storefront-transparent.cjs"
   ROOT="$root" python3 - <<'PY'
from pathlib import Path
import os
p=Path(os.environ["ROOT"])/"tests/ui-storefront-transparent.cjs"
text=p.read_text()
old="for(const width of [390,768,1440])"
if text.count(old)!=1:
    raise SystemExit("Conflict requires new owner review; no silent assertion changes")
p.write_text(text.replace(old,"for(const width of [390,768,1440,1920])"))
PY
   git -C "$root" add tests/ui-storefront-transparent.cjs
   git -C "$root" commit --no-edit
 fi
done
# Eva's old manifest pins M05. Rewrite provenance only inside this disposable
# checkout to current Felipe revision, using recomputed exact git blob hashes.
ROOT="$root" node --input-type=module <<'NODE'
import fs from "node:fs";
import {execFileSync} from "node:child_process";
const root=process.env.ROOT,manifest=root+"/scripts/fundacao/sql-candidates.json";
const rows=JSON.parse(fs.readFileSync(manifest));
let count=0;
for(const row of rows){
 if(row.owner!=="felipe")continue;
 const digest=execFileSync("git",["-C",root,"hash-object",row.path],{encoding:"utf8"}).trim();
 row.blob=digest;row.sourceSha=process.env.FELIPE_SHA;count++;
}
if(count!==6)throw Error("Eva manifest must include exactly six Felipe proposals");
fs.writeFileSync(manifest,JSON.stringify(rows,null,2)+"\n");
console.log("Updated ephemeral manifest of six Felipe SQL blobs; never committed",count);
NODE
echo "Integrated worktree at $(git -C "$root" rev-parse HEAD), no refs changed"
