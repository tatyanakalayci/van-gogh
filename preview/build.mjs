import { build } from "esbuild";
await build({
  entryPoints: ["preview/entry.tsx"],
  bundle: true, minify: true, format: "iife", jsx: "automatic",
  outfile: "preview/dist/app.js",
  alias: { "@": "./src" },
  loader: { ".module.css": "local-css" },
  define: { "process.env.NODE_ENV": '"production"' },
});
