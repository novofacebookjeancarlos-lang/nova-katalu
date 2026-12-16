// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { legacyCssLayers } from "./scripts/legacy-css-layer";

export default defineConfig({ nitro: true, vite: {
  // Browser evidence is written during measurements, not during source edits.
  // Keep normal source HMR active; never reload CSS on generated reports/screenshots.
  server: { watch: { ignored: ["**/artifacts/**"] } },
  css: { postcss: { plugins: [legacyCssLayers()] } },
  optimizeDeps: { exclude: ["cloudflare:workers"], include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@supabase/supabase-js", "motion/react", "lucide-react"] },
} });
