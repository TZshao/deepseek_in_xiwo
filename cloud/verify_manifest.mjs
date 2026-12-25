// Verify a published signed manifest and its bundle without any dependencies.
// Usage: node cloud/verify_manifest.mjs [cloud/public/update/manifest.json] [public-key.pem]
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(process.argv[2] || path.join(here, "public/update/manifest.json"));
const publicKeyPath = path.resolve(process.argv[3] || path.join(here, "keys/xiwo-web-signing-public.pem"));
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const canonical = [
  "xiwo-web-bundle-v1", manifest.schema, manifest.version, manifest.bundleUrl,
  manifest.sha256, manifest.size, manifest.minAppVersionCode
].join("\n");
const key = fs.readFileSync(publicKeyPath, "utf8");
const ok = crypto.verify("sha256", Buffer.from(canonical, "utf8"), key, Buffer.from(manifest.signature || "", "base64"));
if (!ok) {
  console.error("Manifest signature: INVALID");
  process.exit(1);
}
const bundlePath = path.join(path.dirname(manifestPath), manifest.bundleUrl);
const bytes = fs.readFileSync(bundlePath);
const sha = crypto.createHash("sha256").update(bytes).digest("hex");
if (bytes.length !== manifest.size || sha !== manifest.sha256) {
  console.error("Bundle size/SHA-256: INVALID");
  process.exit(1);
}
console.log(`OK: version=${manifest.version} size=${manifest.size} sha256=${manifest.sha256}`);
