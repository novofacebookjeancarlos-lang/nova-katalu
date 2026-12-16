import {defineConfig} from "vite";
import {legacyCssLayers} from "../../scripts/legacy-css-layer.ts";
export default defineConfig({
  root:process.cwd(),publicDir:"public",server:{host:"127.0.0.1",port:4271,strictPort:true},
  resolve:{dedupe:["react","react-dom"]},
  css:{postcss:{plugins:[legacyCssLayers()]}},
});
