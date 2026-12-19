"""Release signature verification with a build-time pinned public key."""
import base64

PUBLIC_KEY = ""


def verify_signature(payload, signature, public_key=None):
    if public_key is None:
        public_key = PUBLIC_KEY
    if not public_key:
        raise ValueError("更新の公開鍵が設定されていません")
    from Cryptodome.Signature import eddsa
    try:
        key = eddsa.import_public_key(base64.b64decode(public_key, validate=True))
        eddsa.new(key, "rfc8032").verify(payload, base64.b64decode(signature, validate=True))
    except Exception as exc:
        raise ValueError("更新マニフェストの署名が不正です") from exc
