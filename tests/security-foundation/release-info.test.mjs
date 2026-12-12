import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeReleaseInfo} from '../../src/features/security-foundation/release-info.ts';
import {safeEvent} from '../../src/features/security-foundation/safe-event.ts';
test('public release metadata allowlist, no accidental environment exposure',()=>{
 const gitSha='a'.repeat(40);
 const input={gitSha,releaseId:'12345-1',builtAt:'2026-12-04T12:00:00Z',artifactVersion:gitSha.slice(0,12),schemaContract:'katalu-schema-'+'b'.repeat(16),secret:'synthetic-secret'};
 assert.deepEqual(Object.keys(sanitizeReleaseInfo(input)).sort(),['artifactVersion','builtAt','gitSha','releaseId','schemaContract']);
 assert.equal(sanitizeReleaseInfo({...input,gitSha:'invalid'}),null);
 assert.equal(sanitizeReleaseInfo({...input,schemaContract:'token-123'}),null);
});
test('structured event drops arbitrary PII, secrets, and error text',()=>{
 assert.deepEqual(safeEvent({operation:'auth',outcome:'denied',code:'not_authorized',status:403,durationMs:12.4,body:{email:'fixture@example.invalid'},token:'synthetic'}),{operation:'auth',outcome:'denied',code:'not_authorized',status:403,durationMs:12});
 assert.equal(safeEvent({operation:'arbitrary string',outcome:'ok',code:'none'}),null);
});
