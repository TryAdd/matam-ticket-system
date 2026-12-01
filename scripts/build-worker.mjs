import { build } from "esbuild";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

const clientDirectory = "dist/client";
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

await build({
  entryPoints: ["server/admin-scanner.mjs", "server/admin-clear.mjs", "server/admin-questions.mjs"],
  outdir: clientDirectory, bundle: true, minify: true, platform: "browser",
});

const assets = Object.create(null);
for (const file of await readdir(clientDirectory, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;

  const fullPath = join(file.parentPath, file.name);
  const publicPath = fullPath.slice(clientDirectory.length);
  const type = contentTypes[extname(file.name)];
  if (!type) throw new Error(`No content type registered for ${fullPath}`);

  assets[publicPath] = [type, (await readFile(fullPath)).toString("base64")];
}

const workerAssets = `
const assets = ${JSON.stringify(assets)};

export function serveAsset(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const path = new URL(request.url).pathname;
  const file = path === "/"
    ? "/index.html"
    : (path === "/ticket" || path === "/ticket/")
      ? "/ticket/index.html"
      : path;
  const asset = Object.hasOwn(assets, file) ? assets[file] : null;
  if (!asset) return new Response("Page not found", { status: 404 });

  const [contentType, encoded] = asset;
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": file.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  const body = request.method === "HEAD"
    ? null
    : Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  return new Response(body, { headers });
}
`;
await writeFile("server/generated-assets.mjs", workerAssets);

await build({
  entryPoints: ["server/index.mjs"],
  outfile: "dist/server/index.js",
  format: "esm",
  platform: "browser",
  bundle: true,
  target: "es2022",
  minify: true,
});

await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
