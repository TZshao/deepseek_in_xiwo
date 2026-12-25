# Web update signing keys

- `xiwo-web-signing-public.pem` is the RSA-3072 public key shipped in the APK
  (`android/app/src/main/assets/xiwo_web_public_key.pem`). It is committed.
- `xiwo-web-signing-private.pem` is **local only** and git-ignored. Back it up
  in a private place; the publisher (`../publish_web.py`) needs it to sign new
  manifests.
- To rotate: `node ../keygen.mjs <new-dir>`, copy the new public key into the
  Android assets, rebuild/release the APK, then publish with the new private
  key. Old APKs intentionally cannot accept bundles signed by another key.
- Never send the private key to a server. The cloud service only needs the
  public files under `cloud/public/update/`.
