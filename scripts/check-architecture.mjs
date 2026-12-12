import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const base = process.argv[2] || process.env.GITHUB_BASE_REF && `origin/${process.env.GITHUB_BASE_REF}` || "HEAD^";
const maxLines = 300;
const exclusions = [/\.gen\.[jt]sx?$/, /\.d\.ts$/];

function trackedPaths() {
  try {
    return execFileSync("git", ["diff", "--name-only", "-z", `${base}...HEAD`], {
      encoding: "utf8",
    }).split("\0").filter(Boolean);
  } catch (error) {
    console.error(`Não foi possível comparar alterações com ${base}. Verifique o histórico Git do checkout.`);
    process.exitCode = 2;
    return [];
  }
}

function authoredSource(path) {
  return path.startsWith("src/") &&
    /\.(css|ts|tsx|js|jsx)$/.test(path) &&
    !exclusions.some(pattern => pattern.test(path)) &&
    existsSync(path);
}

const changed = trackedPaths().filter(authoredSource);
const violations = changed.flatMap(path => {
  const contents = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const lines = contents.replace(/\n$/, "").split("\n").length;
  return lines > maxLines ? [`${path}: ${lines} linhas (limite ${maxLines})`] : [];
});
console.log(`Arquitetura: ${changed.length} arquivos autorais alterados verificados; limite: ${maxLines} linhas.`);
for (const issue of violations) console.error(`FALHA: ${issue}`);
if (violations.length) process.exitCode = 1;
