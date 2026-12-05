import fs from 'node:fs';
import assert from 'node:assert/strict';
const [beforePath,afterPath,expectedPath]=process.argv.slice(2);
const before=fs.readFileSync(beforePath,'utf8'),after=fs.readFileSync(afterPath,'utf8');
const manifest=JSON.parse(fs.readFileSync('docs/reconstrucao/eva/integration.json','utf8'));
assert.equal(manifest.protectedTransition.mode,'exact_single_trigger_removal');
assert.equal(manifest.protectedTransition.object,'auth.users.ai_trial_on_signup');
// Exact pg_dump block from artifact 15934031588. No regex or generic exclusion.
const block="--\n-- Name: users ai_trial_on_signup; Type: TRIGGER; Schema: auth; Owner: postgres\n--\n\nCREATE TRIGGER ai_trial_on_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION ai_private.grant_trial_on_signup();\n\n\n";
assert.equal(before.split(block).length,2,'expected original trigger must exist exactly once');
const expected=before.replace(block,'');
fs.writeFileSync(expectedPath,expected);
assert.equal(after,expected,'protected schema changed beyond reviewed trigger retirement');
console.log('PASS: exact removal of auth.users.ai_trial_on_signup only; all other Auth/Storage/extensions bytes unchanged');
