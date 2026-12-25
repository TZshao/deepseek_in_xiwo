// Creates the RSA keypair used to sign Android Web resource manifests.
// Run once: node cloud/keygen.mjs cloud/keys
// The private key is never committed and is only needed by publish_web.py.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const targetDir = path.resolve(process.argv[2] || "cloud/keys");
const privatePath = path.join(targetDir, "xiwo-web-signing-private.pem");
const publicPath = path.join(targetDir, "xiwo-web-signing-public.pem");

if (fs.existsSync(privatePath) || fs.existsSync(publicPath)) {
  console.error("Refusing to overwrite existing signing keys: " + targetDir);
  process.exit(1);
}

fs.mkdirSync(targetDir, { recursive: true });
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 3072,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});
fs.writeFileSync(privatePath, privateKey, { mode: 0o600 });
fs.writeFileSync(publicPath, publicKey);
console.log("Private key: " + privatePath);
console.log("Public key:  " + publicPath);
