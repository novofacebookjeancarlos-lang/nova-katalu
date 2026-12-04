import test from 'node:test';
import assert from 'node:assert/strict';
import {proveHostnameExpressions} from '../scripts/fundacao/restore-equivalence.mjs';
const terms=["(length(hostname) >= 5)","(length(hostname) <= 253)","(hostname = lower(hostname))","(hostname ~ '^(www|loja)\\.[a-z0-9][a-z0-9.-]+[a-z0-9]$'::text)"];
const before='(('+terms.slice(0,2).join(' AND ')+') AND '+terms.slice(2).join(' AND ')+')';
const after='('+terms.join(' AND ')+')';
test('restore proof accepts associativity, not changed semantics',()=>{
 assert.equal(proveHostnameExpressions(before,after).length,4);
 for(const bad of [after.replace('253','254'),after.replace(' AND ',' OR '),after.replace('loja','shop'),after.replace('::text','::varchar'),after.replace('>=','>')])assert.throws(()=>proveHostnameExpressions(before,bad));
});
