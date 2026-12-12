import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectMigrations, variableNames, unsafePublicNames } from '../../scripts/fundacao/audit.mjs';

test('detects repeated migration versions without losing filenames', () => {
  const result = inspectMigrations(['20261204160000_a.sql','20261204160000_b.sql','20261204170000_c.sql','README.md']);
  assert.equal(result.count,3);
  assert.deepEqual(result.duplicates,[{version:'20261204160000',files:['20261204160000_a.sql','20261204160000_b.sql']}]);
});
test('reports noncanonical SQL names and ignores docs', () => {
  assert.deepEqual(inspectMigrations(['123_bad.sql','notes.md']).invalid,['123_bad.sql']);
});
test('variable manifest contains names only, never values', () => {
  assert.deepEqual(variableNames('SECRET_TOKEN=not-for-output\n# X=foo\nexport VITE_PUBLIC_URL=https://example.invalid\nSECRET_TOKEN=another'),['SECRET_TOKEN','VITE_PUBLIC_URL']);
});
test('flags private credential names using public prefixes, not publishable keys', () => {
  assert.deepEqual(unsafePublicNames(['VITE_SUPABASE_PUBLISHABLE_KEY','VITE_SUPABASE_SERVICE_ROLE_KEY','NEXT_PUBLIC_MP_CLIENT_SECRET','SUPABASE_SERVICE_ROLE_KEY']),['VITE_SUPABASE_SERVICE_ROLE_KEY','NEXT_PUBLIC_MP_CLIENT_SECRET']);
});
