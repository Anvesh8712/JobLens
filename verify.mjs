import { readFileSync as read } from "node:fs";
import { Script } from "node:vm";
const manifest = JSON.parse(read("dist/manifest.json"));
if (manifest.manifest_version !== 3) throw Error("Expected MV3");
new Script(read("dist/" + manifest.background.service_worker, "utf8"));
const html = read("dist/index.html", "utf8");
const paths = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
if (!paths.some((p) => p.endsWith(".js"))) throw Error("Missing dashboard");
for (const p of paths) {
  const file = read("dist/" + p, "utf8");
  if (p.endsWith(".js")) new Script(file);
}
console.log(
  "Verified MV3 manifest, worker, dashboard assets and script syntax",
);
