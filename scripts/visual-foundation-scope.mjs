// Emenda 11 — exact initial scope; no directory/glob-based legacy exclusions.
// Future migration paths require review, proof of new-system compliance and no legacy relocation.
export const foundationPaths=Object.freeze([
  "src/ui/tokens.css",
  "src/ui/reset.css",
  "src/ui/foundation.css",
  "src/ui/island.tsx",
  "src/ui/index.ts",
  "src/ui/primitives/button.css",
  "src/ui/primitives/button.tsx",
  "src/ui/primitives/form.css",
  "src/ui/primitives/form.tsx",
  "src/ui/primitives/surface.css",
  "src/ui/primitives/surface.tsx",
  "src/ui/primitives/overlay.css",
  "src/ui/primitives/overlay.tsx",
  "src/ui/primitives/navigation.css",
  "src/ui/primitives/navigation.tsx",
  "src/ui/primitives/data-list.css",
  "src/ui/primitives/data-list.tsx",
  "src/ui/patterns/layout.tsx",
  "src/ui/patterns/layout.css",
  "src/ui/patterns/dashboard.tsx",
  "src/ui/patterns/dashboard.css",
  "src/ui/patterns/admin-shell.css",
  "src/ui/screens/dashboard.css",
  "src/ui/patterns/appearance.css",
  "src/ui/screens/appearance.css",
  "tests/fixtures/ui-foundation.css",
  "tests/fixtures/ui-foundation.tsx",
  "tests/fixtures/ui-foundation.html"
]);
export const isFoundationPath=path=>foundationPaths.includes(path.replaceAll("\\","/"));
export const foundationOrder="theme, base, components, utilities, legacy, reset, tokens, primitives, patterns, screens";
export const foundationBase="e5218f490e920acc4f73ffa8b0bbf3a0d8f2d795";
