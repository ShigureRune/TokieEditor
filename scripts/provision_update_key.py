"""Offline Ed25519 custody helper. Run only after separate owner approvals.

No private key is printed or written unencrypted. The vault directory and its
ACLs must be established and independently reviewed by the key custodian.
"""
import argparse
import base64
import getpass
import hashlib
import hmac
import os
from pathlib import Path
import secrets
import subprocess
import warnings

from Cryptodome.PublicKey import ECC
from Cryptodome.Signature import eddsa

REPO = "ShigureRune/TokieEditor"
ENVIRONMENT = "desktop-release"
SECRET = "TOKIE_UPDATE_SIGNING_KEY"


def vault_path(value):
    path = Path(value).resolve(strict=True)
    source = Path(__file__).resolve().parents[1]
    if not path.is_dir() or path.is_relative_to(source):
        raise ValueError("Vault must be an existing directory outside the source tree")
    return path


def public_bytes(key):
    return key.public_key().export_key(format="raw")


def fingerprint(raw):
    return hashlib.sha256(raw).hexdigest()


def check_pair(key, expected):
    public = public_bytes(key)
    if not hmac.compare_digest(public, expected):
        raise ValueError("Public key mismatch")
    private = eddsa.import_private_key(key.seed)
    signature = eddsa.new(private, "rfc8032").sign(b"TokieEditor key custody check")
    eddsa.new(eddsa.import_public_key(expected), "rfc8032").verify(b"TokieEditor key custody check", signature)


def encrypt_key(key, password):
    return key.export_key(format="DER", use_pkcs8=True, passphrase=password.encode("utf-8"),
                          protection="PBKDF2WithHMAC-SHA512AndAES256-CBC",
                          prot_params={"iteration_count": 600000})


def write_exclusive(path, data):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def generate(vault):
    if (vault / "tokie-ed25519.p8").exists() or (vault / "tokie-ed25519.pub").exists():
        raise ValueError("Vault already contains a key")
    if input("Type GENERATE TOKIE PRODUCTION KEY to continue: ") != "GENERATE TOKIE PRODUCTION KEY":
        raise ValueError("Generation cancelled")
    warnings.simplefilter("error", getpass.GetPassWarning)
    password = getpass.getpass("Encrypted backup passphrase: ")
    if len(password) < 16 or password != getpass.getpass("Confirm passphrase: "):
        raise ValueError("Passphrase confirmation failed")
    key = ECC.generate(curve="Ed25519", randfunc=secrets.token_bytes)
    public = public_bytes(key)
    encrypted = encrypt_key(key, password)
    check_pair(ECC.import_key(encrypted, passphrase=password), public)
    write_exclusive(vault / "tokie-ed25519.p8", encrypted)
    write_exclusive(vault / "tokie-ed25519.pub", base64.b64encode(public) + b"\n")
    print("Encrypted backup written. Public key SHA-256:", fingerprint(public))


def register(vault, expected_fingerprint):
    public = base64.b64decode((vault / "tokie-ed25519.pub").read_bytes().strip(), validate=True)
    if len(public) != 32 or not hmac.compare_digest(fingerprint(public), expected_fingerprint):
        raise ValueError("Public fingerprint mismatch")
    if input("Type REGISTER TOKIE SIGNING SECRET to continue: ") != "REGISTER TOKIE SIGNING SECRET":
        raise ValueError("Registration cancelled")
    warnings.simplefilter("error", getpass.GetPassWarning)
    password = getpass.getpass("Encrypted backup passphrase: ")
    key = ECC.import_key((vault / "tokie-ed25519.p8").read_bytes(), passphrase=password)
    check_pair(key, public)
    # gh encrypts the secret locally. The seed is supplied through stdin only.
    subprocess.run(["gh", "secret", "set", SECRET, "--env", ENVIRONMENT, "--repo", REPO],
                   input=base64.b64encode(key.seed), stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, check=True)
    print("Environment secret registered. Public key SHA-256:", fingerprint(public))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=("generate", "register"))
    parser.add_argument("--vault", required=True)
    parser.add_argument("--fingerprint")
    args = parser.parse_args()
    try:
        vault = vault_path(args.vault)
        if args.operation == "generate":
            generate(vault)
        else:
            if not args.fingerprint or len(args.fingerprint) != 64:
                raise ValueError("Verified public fingerprint required")
            register(vault, args.fingerprint)
    except (Exception, KeyboardInterrupt):
        raise SystemExit("Key operation failed or was cancelled. Check the vault and approvals.") from None
