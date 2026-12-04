import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export function inspectMigrations(names) {
  const versions = new Map(), invalid = [];
  for (const name of names.filter(n => n.endsWith('.sql')).sort()) {
    const match = /^(\d{14})_(.+)\.sql$/.exec(name);
    if (!match) { invalid.push(name); continue; }
    const list = versions.get(match[1]) ?? [];
    list.push(name); versions.set(match[1], list);
  }
  return { count: [...versions.values()].flat().length, invalid,
    duplicates: [...versions].filter(([, files]) => files.length > 1).map(([version, files]) => ({version, files})) };
}

export function variableNames(source) {
  return [...new Set(source.split(/\r?\n/).flatMap(line => {
    const match = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(line);
    return match ? [match[1]] : [];
  }))].sort();
}

export function unsafePublicNames(names) {
  return names.filter(n => /^(VITE_|NEXT_PUBLIC_|PUBLIC_)/.test(n) &&
    /(?:SERVICE_ROLE|SECRET|PRIVATE_KEY|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|API_KEY)/.test(n));
}

export function audit(root) {
  const migrations = inspectMigrations(readdirSync(resolve(root,'supabase/migrations')));
  const names = variableNames(readFileSync(resolve(root,'.env.example'),'utf8'));
  const pkg = JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
  const lock = JSON.parse(readFileSync(resolve(root,'package-lock.json'),'utf8'));
  const sha = execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  return { sha, migrations, variableNames:names, unsafePublicNames:unsafePublicNames(names),
    dependencies:Object.keys(pkg.dependencies ?? {}).sort(), devDependencies:Object.keys(pkg.devDependencies ?? {}).sort(),
    lockedPackages:Object.keys(lock.packages ?? {}).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = audit(process.cwd());
  console.log(JSON.stringify(result,null,2));
  if (result.migrations.duplicates.length || result.migrations.invalid.length || result.unsafePublicNames.length) process.exitCode=1;
}
