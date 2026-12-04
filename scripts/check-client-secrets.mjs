import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const rules = {
  "Supabase secret": /sb_secret_[A-Za-z0-9_-]{20,}/g,
  "GitHub token": /(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{30,})/g,
  "private key": /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g,
  "AWS access key": /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
};

async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (/^(?:\.env(?:\..*)?|\.git(?:modules|config)?|\.npmrc|\.dev\.vars(?:\..*)?)$/i.test(entry.name) || entry.isSymbolicLink()) {
      console.error(`Arquivo ou link privado no build público: ${path}`);
      process.exitCode = 1;
      continue;
    }
    if (entry.isDirectory()) await inspect(path);
    else if (/\.(?:m?js|map|html|css|json)$/.test(entry.name)) {
      const content = await readFile(path, "utf8");
      for (const [label, rule] of Object.entries(rules)) {
        if (content.search(rule) >= 0) {
          console.error(`${label}: ${path}`);
          process.exitCode = 1;
        }
      }
      for (const [, payload] of content.matchAll(/\beyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
        try {
          if (JSON.parse(Buffer.from(payload, "base64url").toString()).role === "service_role") {
            console.error(`Supabase service role: ${path}`);
            process.exitCode = 1;
          }
        } catch { /* Other JWT-like text is outside this check. */ }
      }
    }
  }
}

await inspect(".output/public");
if (!process.exitCode) console.log("Nenhum padrão de credencial privilegiada encontrado no build público.");
