"""Prepare and verify locally signed releases. No network or secret environment variables."""
import argparse
import base64
import dis
import getpass
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import warnings
import zipfile

import release_assets as assets

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_FILE = ROOT / "scripts/keys/production-update.pub"
FINGERPRINT = "2b9e3668840bf70bd4bac14456d2a6b7917858262c8a725ec635e226ceff7122"


def load_public(path=PUBLIC_FILE, fingerprint=FINGERPRINT):
    encoded = path.read_bytes().strip()
    raw = base64.b64decode(encoded, validate=True)
    assets.require(len(raw) == 32 and hashlib.sha256(raw).hexdigest() == fingerprint,
                   "Production public key fingerprint mismatch")
    return encoded.decode("ascii"), raw


def use_public(encoded):
    # release_assets uses this value only as a public verification key.
    os.environ["TOKIE_UPDATE_PUBLIC_KEY"] = encoded


def check_source(commit, version):
    assets.require(re.fullmatch(r"[0-9a-f]{40}", commit), "Full source SHA required")
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()
    assets.require(git("rev-parse", "HEAD") == commit, "Check out the exact release commit")
    assets.require(not git("status", "--porcelain", "--untracked-files=no"), "Tracked source must be clean")
    source = git("show", commit + ":scripts/build_info.py")
    match = re.search(r"""(?m)^APP_VERSION\s*=\s*["']([^"']+)["']\s*$""", source)
    assets.require(match and match.group(1) == version, "Source version mismatch")


def check_embedded_public(directory, encoded):
    # Inspect the packaged module without running the executable.
    from PyInstaller.archive.readers import CArchiveReader
    with tempfile.TemporaryDirectory() as temp, zipfile.ZipFile(directory / assets.PACKAGE) as package:
        exe = Path(temp) / "TokieEditor.exe"
        with package.open("TokieEditor/TokieEditor.exe") as src, exe.open("wb") as dst:
            shutil.copyfileobj(src, dst)
        archive = CArchiveReader(str(exe))
        pyz = archive.open_embedded_archive(next(n for n in archive.toc if n.endswith(".pyz")))
        module = pyz.extract("update_trust")
        instructions = list(dis.get_instructions(module))
        assignments = [instructions[i - 1].argval for i, instruction in enumerate(instructions)
                       if i and instruction.opname == "STORE_NAME" and instruction.argval == "PUBLIC_KEY"
                       and instructions[i - 1].opname == "LOAD_CONST"]
        assets.require(assignments == [encoded], "Packaged public key mismatch")


def verify(directory, version, commit, encoded, raw):
    from Cryptodome.Signature import eddsa
    use_public(encoded)
    assets.validate(directory, version, commit, True, provenance_signed=True)
    verifier = eddsa.new(eddsa.import_public_key(raw), "rfc8032")
    for payload, signature in ((assets.MANIFEST, assets.SIGNATURE),
                               (assets.PROVENANCE, assets.PROVENANCE_SIGNATURE)):
        verifier.verify((directory / payload).read_bytes(),
                        base64.b64decode((directory / signature).read_bytes(), validate=True))


def seal(directory, version, commit, encoded, raw, key_path, password):
    from Cryptodome.PublicKey import ECC
    from Cryptodome.Signature import eddsa
    from Cryptodome.Util.asn1 import DerSequence
    key_path = key_path.resolve(strict=True)
    assets.require(not key_path.is_relative_to(ROOT) and not key_path.is_relative_to(directory.resolve()),
                   "Keep the encrypted key outside the source and release assets")
    use_public(encoded)
    def snapshot():
        return {p.name: assets.file_hash(p) for p in directory.iterdir() if p.is_file()}
    before = snapshot()
    assets.validate(directory, version, commit, False)
    check_embedded_public(directory, encoded)
    payloads = [(assets.MANIFEST, assets.SIGNATURE), (assets.PROVENANCE, assets.PROVENANCE_SIGNATURE)]
    messages = [(payload, signature, (directory / payload).read_bytes()) for payload, signature in payloads]
    assets.require(snapshot() == before, "Assets changed before signing")
    encrypted = key_path.read_bytes()
    structure = DerSequence().decode(encrypted)
    assets.require(len(structure) == 2 and isinstance(structure[0], bytes) and structure[0][0] == 0x30
                   and isinstance(structure[1], bytes) and structure[1][0] == 0x04,
                   "Encrypted PKCS#8 DER required")
    key = ECC.import_key(encrypted, passphrase=password)
    assets.require(key.public_key().export_key(format="raw") == raw, "Signing key mismatch")
    signer = eddsa.new(eddsa.import_private_key(key.seed), "rfc8032")
    signatures = [(payload, signature, signer.sign(message)) for payload, signature, message in messages]
    assets.require(snapshot() == before, "Assets changed during signing")
    for _, signature, value in signatures:
        with (directory / signature).open("xb") as stream:
            stream.write(base64.b64encode(value))
    assets.write_sums(directory)
    verify(directory, version, commit, encoded, raw)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=("public-key", "inspect", "prepare", "seal", "verify"))
    parser.add_argument("--directory", type=Path)
    parser.add_argument("--version")
    parser.add_argument("--commit")
    parser.add_argument("--key", type=Path)
    args = parser.parse_args()
    encoded, raw = load_public()
    if args.operation == "public-key":
        print(encoded)
        return
    if args.operation == "inspect":
        assets.require(args.directory, "Build directory required")
        check_embedded_public(args.directory, encoded)
        print("Packaged production public key verified")
        return
    assets.require(args.directory and args.version and args.commit, "Directory, version and commit required")
    directory = args.directory.resolve(strict=True)
    if args.operation in ("prepare", "seal"):
        check_source(args.commit, args.version)
        assets.require(not directory.is_relative_to(ROOT), "Keep release assets outside the source tree")
    use_public(encoded)
    if args.operation == "prepare":
        assets.record(directory, args.version, args.commit)
    elif args.operation == "seal":
        assets.require(args.key is not None, "Encrypted key path required")
        warnings.simplefilter("error", getpass.GetPassWarning)
        password = getpass.getpass("Encrypted signing key passphrase: ")
        try:
            seal(directory, args.version, args.commit, encoded, raw, args.key, password)
        finally:
            password = None
    else:
        verify(directory, args.version, args.commit, encoded, raw)
    print("Release assets validated")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Local release operation failed; inspect the staging directory before retrying") from None
