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

function copyStatic() {
  copyDir(PUBLIC, OUT);
}

const buildOptions = {
  entryPoints: {
    background: "src/background/service-worker.js",
    content: "src/content/content.js",
    sidebar: "src/sidebar/index.jsx",
    popup: "src/popup/index.jsx",
  },
  bundle: true,
  outdir: OUT,
  format: "iife",
  target: ["chrome110"],
  jsx: "automatic",
  loader: { ".js": "jsx", ".jsx": "jsx" },
  minify: false,
  sourcemap: "inline",
  logLevel: "info",
  define: {
    "process.env.NODE_ENV": '"production"',
  },
};

clean();
copyStatic();

if (isWatch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log("[gga] watching for changes...");
  // Re-copy static files on demand could be added; manual rebuild works fine for now.
} else {
  await esbuild.build(buildOptions);
  console.log("[gga] build complete → dist/");
}
