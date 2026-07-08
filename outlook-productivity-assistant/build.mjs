import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const OUT = path.join(ROOT, "dist");
const PUBLIC = path.join(ROOT, "public");

const isWatch = process.argv.includes("--watch");

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function clean() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
}

const buildOptions = {
  entryPoints: {
    background: "src/background/service-worker.ts",
    content: "src/content/outlook-reader.ts",
    sidepanel: "src/sidepanel/main.tsx",
    popup: "src/popup/main.tsx",
  },
  bundle: true,
  outdir: OUT,
  format: "iife",
  target: ["chrome116"],
  jsx: "automatic",
  loader: { ".ts": "tsx", ".tsx": "tsx" },
  minify: false,
  sourcemap: "inline",
  logLevel: "info",
  define: {
    "process.env.NODE_ENV": '"production"',
  },
};

clean();
copyDir(PUBLIC, OUT);

if (isWatch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log("[opa] watching for changes...");
} else {
  await esbuild.build(buildOptions);
  console.log("[opa] build complete → dist/");
}
