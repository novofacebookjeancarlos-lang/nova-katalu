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
# Reconcile ONLY this disposable checkout's manifest to immutable owner SHAs.
# Each merged SQL blob must equal the corresponding object in its OWN source commit;
# neither the team manifest nor any owner branch is changed or silently accepted.
ROOT="$root" ROBERTO_SHA="$roberto" ADAO_SHA="$adao" node --input-type=module <<'NODE'
import fs from "node:fs";
import {execFileSync} from "node:child_process";
const root=process.env.ROOT,manifest=root+"/scripts/fundacao/sql-candidates.json";
const rows=JSON.parse(fs.readFileSync(manifest));
const ownerShas={roberto:process.env.ROBERTO_SHA,adao:process.env.ADAO_SHA,
                 felipe:process.env.FELIPE_SHA};
const expected={roberto:7,adao:3,felipe:6},seen={roberto:0,adao:0,felipe:0};
if(rows.length!==17)throw Error("Unexpected SQL proposal count");
for(const row of rows){
 const sourceSha=ownerShas[row.owner];
 if(!sourceSha)continue; // Eva controller manifest must preserve its own exact entry.
 if(!/^[a-f0-9]{40}$/.test(sourceSha))throw Error("Missing pinned owner revision");
 const actual=execFileSync("git",["-C",root,"hash-object",row.path],{encoding:"utf8"}).trim();
 const source=execFileSync("git",["-C",root,"rev-parse",sourceSha+":"+row.path],{encoding:"utf8"}).trim();
 if(actual!==source)throw Error("SQL differs from source owner's candidate: "+row.path);
 row.blob=actual;
 row.sourceSha=sourceSha;
 seen[row.owner]++;
}
for(const [owner,count] of Object.entries(expected)){
 if(seen[owner]!==count)throw Error("Incomplete owner SQL set: "+owner+" "+seen[owner]);
}
fs.writeFileSync(manifest,JSON.stringify(rows,null,2)+"\n");
console.log("Exact source-SHA verified: Roberto 7, Adão 3, Felipe 6; ephemeral manifest only");
NODE
echo "Integrated worktree at $(git -C "$root" rev-parse HEAD), no refs changed"
