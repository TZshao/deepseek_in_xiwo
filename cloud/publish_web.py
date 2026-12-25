#!/usr/bin/env python3
"""Build, hash, sign and publish a small Web resource bundle.

Usage (from the project root):
    python cloud/publish_web.py
    python cloud/publish_web.py --version 3
    python cloud/publish_web.py --web ../web --public ./public

Only the RSA public key is shipped in the APK. The private key stays beside
cloud/keys/ (git-ignored) and is used here through Node's crypto.sign helper.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SIGNING_PREFIX = "xiwo-web-bundle-v1"
REQUIRED_FILES = (
    "index.html",
    "app.js",
    "prompts.js",
    "telemetry.js",
    "styles.css",
    "vendor/katex/katex.min.js",
)


def canonical_payload(manifest: dict) -> str:
    return "\n".join(
        [
            SIGNING_PREFIX,
            str(manifest["schema"]),
            str(manifest["version"]),
            str(manifest["bundleUrl"]),
            str(manifest["sha256"]),
            str(manifest["size"]),
            str(manifest["minAppVersionCode"]),
        ]
    )


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(131072), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_bundle_zip(web_dir: Path, destination: Path) -> None:
    missing = [name for name in REQUIRED_FILES if not (web_dir / name).is_file()]
    if missing:
        raise SystemExit("Missing required Web files: " + ", ".join(missing))
    files = []
    for path in sorted(web_dir.rglob("*")):
        if not path.is_file():
            continue
        if path.name in (".DS_Store", "Thumbs.db"):
            continue
        relative = path.relative_to(web_dir).as_posix()
        if relative.startswith("../") or relative.startswith("/"):
            raise SystemExit("Unsafe Web file path: " + relative)
        files.append((path, relative))
    if not files:
        raise SystemExit("No Web files found in " + str(web_dir))

    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path, relative in files:
            info = zipfile.ZipInfo(relative, date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            info.create_system = 3
            archive.writestr(info, path.read_bytes())


def sign_payload(payload: str, private_key: Path, node_executable: str) -> str:
    helper = ROOT / "sign_manifest.mjs"
    result = subprocess.run(
        [node_executable, str(helper), str(private_key)],
        input=payload.encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode != 0:
        raise SystemExit("Signing failed: " + result.stderr.decode("utf-8", "replace").strip())
    return result.stdout.decode("ascii").strip()


def main() -> int:
    parser = argparse.ArgumentParser(description="Publish a signed DeepSeek Learn Web resource bundle")
    parser.add_argument("--web", type=Path, default=ROOT.parent / "web", help="source Web directory")
    parser.add_argument("--public", type=Path, default=ROOT / "public", help="public cloud root")
    parser.add_argument(
        "--private-key",
        type=Path,
        default=ROOT / "keys" / "xiwo-web-signing-private.pem",
        help="RSA PKCS#8 private key",
    )
    parser.add_argument("--node", default=os.environ.get("XIWO_NODE", "node"), help="Node.js executable")
    parser.add_argument("--version", type=int, default=None, help="bundle version; defaults to previous + 1")
    parser.add_argument("--min-app-version-code", type=int, default=1)
    args = parser.parse_args()

    web_dir = args.web.resolve()
    public_dir = args.public.resolve()
    update_dir = public_dir / "update"
    bundles_dir = update_dir / "bundles"
    manifest_path = update_dir / "manifest.json"
    private_key = args.private_key.resolve()

    if not web_dir.is_dir():
        raise SystemExit("Web directory not found: " + str(web_dir))
    if not private_key.is_file():
        raise SystemExit("Private signing key not found: " + str(private_key))
    if shutil.which(args.node) is None and not Path(args.node).is_file():
        raise SystemExit("Node.js executable not found: " + args.node)

    previous_version = 0
    if manifest_path.is_file():
        try:
            previous_version = int(json.loads(manifest_path.read_text(encoding="utf-8")).get("version", 0))
        except Exception:
            previous_version = 0
    version = args.version if args.version is not None else previous_version + 1
    if version <= previous_version:
        raise SystemExit(f"Version must be greater than the published version ({previous_version}).")
    if version <= 0:
        raise SystemExit("Version must be positive.")

    bundles_dir.mkdir(parents=True, exist_ok=True)
    filename = f"xiwo-web-{version}.zip"
    bundle_url = f"bundles/{filename}"
    bundle_path = bundles_dir / filename

    # Use a normal same-directory temp file. Python's tempfile.mkdtemp() creates
    # a user-only directory on Windows that can be inaccessible to DSH's confined
    # process token, which breaks cleanup and the next zip write.
    temp_bundle = bundles_dir / f".{filename}.{os.getpid()}.tmp"
    try:
        write_bundle_zip(web_dir, temp_bundle)
        os.replace(temp_bundle, bundle_path)
    finally:
        if temp_bundle.exists():
            try:
                temp_bundle.unlink()
            except OSError:
                pass

    manifest = {
        "schema": 1,
        "version": version,
        "bundleUrl": bundle_url,
        "sha256": sha256_file(bundle_path),
        "size": bundle_path.stat().st_size,
        "minAppVersionCode": args.min_app_version_code,
        "publishedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    }
    manifest["signature"] = sign_payload(canonical_payload(manifest), private_key, args.node)

    temp_manifest = update_dir / "manifest.json.tmp"
    temp_manifest.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp_manifest, manifest_path)
    print(f"Published Web bundle v{version}: {bundle_path} ({manifest['size']} bytes)")
    print(f"Manifest: {manifest_path}")
    print(f"SHA-256: {manifest['sha256']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
