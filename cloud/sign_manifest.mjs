// Internal helper for publish_web.py. Reads the canonical payload from stdin
// and writes the Base64 SHA-256 RSA signature to stdout.
import crypto from "node:crypto";
import fs from "node:fs";

const keyPath = process.argv[2];
if (!keyPath) {
  console.error("Usage: node sign_manifest.mjs <private-key.pem> < payload");
  process.exit(2);
}
const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  try {
    const key = fs.readFileSync(keyPath);
    const signature = crypto.sign("sha256", Buffer.concat(chunks), key);
    process.stdout.write(signature.toString("base64"));
  } catch (error) {
    console.error("Signing failed: " + error.message);
    process.exit(1);
  }
});
