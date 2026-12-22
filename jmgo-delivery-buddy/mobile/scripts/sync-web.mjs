import { cp, mkdir, rm, access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontendDist = path.resolve(mobileRoot, "..", "front", ".output", "public");
const mobileWww = path.resolve(mobileRoot, "www");

async function syncWebAssets() {
  await access(path.join(frontendDist, "_shell.html"));
  await rm(mobileWww, { recursive: true, force: true });
  await mkdir(mobileWww, { recursive: true });
  await cp(frontendDist, mobileWww, { recursive: true });

  const shellHtml = await readFile(path.join(mobileWww, "_shell.html"), "utf8");
  const indexHtml = shellHtml
    .replaceAll('"/./', '"./')
    .replaceAll('href="/favicon.png"', 'href="./favicon.png"');
  await writeFile(path.join(mobileWww, "index.html"), indexHtml);

  console.log("front/.output/public sincronizado en mobile/www");
}

syncWebAssets().catch((error) => {
  console.error(
    `${error.message || "No existe front/.output/public/_shell.html"}. Ejecuta npm run build en front.`,
  );
  process.exit(1);
});
