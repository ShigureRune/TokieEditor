"""Public GitHub release discovery, bounded downloads and conditional requests."""
import email.utils
import hashlib
import json
import logging
import os
from pathlib import Path
import random
import time
import urllib.error
import urllib.parse
import urllib.request

from update_versions import version_tuple
import update_trust

REPO = "ShigureRune/TokieEditor"
API = f"https://api.github.com/repos/{REPO}/releases"
PREFIX = f"https://github.com/{REPO}/releases/download/"
MAX_JSON = 8 * 1024 * 1024
HOSTS = {"api.github.com", "github.com", "release-assets.githubusercontent.com",
         "objects.githubusercontent.com", "github-releases.githubusercontent.com"}


def trusted_url(url):
    p = urllib.parse.urlsplit(url)
    if p.scheme != "https" or p.hostname not in HOSTS or p.username or p.password or p.port not in (None, 443):
        raise ValueError("信頼できない更新元です")
    return url


class TrustedRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, trusted_url(newurl))


def trusted_open(request, timeout=30):
    trusted_url(request.full_url if isinstance(request, urllib.request.Request) else request)
    return urllib.request.build_opener(TrustedRedirect()).open(request, timeout=timeout)


def atomic_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


class ReleaseClient:
    def __init__(self, cache, opener=None, clock=time.time):
        self.cache = Path(cache)
        self.open = opener or (lambda *args, **kwargs: trusted_open(*args, **kwargs))
        self.clock = clock
        self.retry_at = 0
        self.failures = 0
        try:
            saved = json.loads(self.cache.with_name("release-backoff.json").read_text(encoding="utf-8"))
            self.retry_at, self.failures = float(saved["retryAt"]), int(saved["failures"])
        except (OSError, ValueError, KeyError, TypeError):
            pass

    def _cached(self):
        try:
            return json.loads(self.cache.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def _page(self, url):
        if self.clock() < self.retry_at:
            raise RuntimeError("通信の再試行を待っています")
        cache = self._cached()
        entry = cache.get(url, {})
        headers = {"Accept": "application/vnd.github+json", "User-Agent": "TokieEditor-Updater"}
        if entry.get("etag"):
            headers["If-None-Match"] = entry["etag"]
        try:
            try:
                with self.open(urllib.request.Request(url, headers=headers), timeout=20) as response:
                    raw = response.read(MAX_JSON + 1)
                    if len(raw) > MAX_JSON:
                        raise ValueError("リリース情報が大きすぎます")
                    value = json.loads(raw)
                    hdr = getattr(response, "headers", {})
                    etag = hdr.get("ETag", "")
                    cache[url] = {"etag": etag, "value": value}
                    atomic_json(self.cache, cache)
            except urllib.error.HTTPError as exc:
                if exc.code == 304 and "value" in entry:
                    value = entry["value"]
                else:
                    raise
            self.failures = 0
            self.retry_at = 0
            self.cache.with_name("release-backoff.json").unlink(missing_ok=True)
            return value
        except (OSError, ValueError, RuntimeError) as exc:
            self.failures += 1
            delay = min(3600, 30 * 2 ** min(self.failures - 1, 7)) + random.uniform(0, 5)
            if isinstance(exc, urllib.error.HTTPError) and exc.code in (403, 429):
                hdr = exc.headers or {}
                try:
                    delay = max(delay, int(hdr.get("Retry-After", "0")))
                    if hdr.get("X-RateLimit-Remaining") == "0":
                        delay = max(delay, int(hdr.get("X-RateLimit-Reset", "0")) - self.clock())
                except ValueError:
                    pass
            self.retry_at = self.clock() + delay
            try:
                atomic_json(self.cache.with_name("release-backoff.json"), {"retryAt": self.retry_at, "failures": self.failures})
            except OSError:
                pass
            logging.warning("Release API failed; retry after %.0fs: %s", delay, exc)
            raise

    def release(self, channel):
        if channel == "stable":
            rows = [self._page(API + "/latest")]
        elif channel == "preview":
            rows = []
            for page in range(1, 6):
                batch = self._page(API + f"?per_page=100&page={page}")
                if not isinstance(batch, list):
                    raise ValueError("リリース一覧が不正です")
                rows.extend(batch)
                if len(batch) < 100:
                    break
        else:
            raise ValueError("不正な更新チャンネルです")
        eligible = []
        for row in rows:
            if not isinstance(row, dict) or row.get("draft"):
                continue
            tag = row.get("tag_name", "")
            if not isinstance(tag, str) or not tag.startswith("v"):
                continue
            try:
                key = version_tuple(tag[1:])
            except ValueError:
                continue
            prerelease = key[3] == 0
            if bool(row.get("prerelease")) != prerelease or (channel == "stable" and prerelease):
                continue
            eligible.append((key, row))
        if not eligible:
            raise RuntimeError("対象の正式リリースがありません")
        return max(eligible, key=lambda pair: pair[0])[1]

    def asset(self, release, name, limit):
        tag = release["tag_name"]
        expected = PREFIX + urllib.parse.quote(tag, safe="") + "/" + name
        asset = next((a for a in release.get("assets", []) if a.get("name") == name), None)
        if not asset or asset.get("browser_download_url") != expected:
            raise ValueError("公式リリースの更新ファイルが見つかりません: " + name)
        digest, size = asset.get("digest", ""), asset.get("size")
        import re
        if not isinstance(digest, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest) or type(size) is not int or not 0 < size <= limit:
            raise ValueError("更新ファイルの検証情報が不正です")
        return {"url": expected, "size": size, "sha256": digest[7:]}

    def bytes(self, asset, limit):
        with self.open(asset["url"], timeout=30) as response:
            data = response.read(limit + 1)
        if len(data) != asset["size"] or len(data) > limit or hashlib.sha256(data).hexdigest() != asset["sha256"]:
            raise ValueError("更新マニフェストのサイズまたはSHA-256が一致しません")
        return data

    def manifest(self, release):
        if not update_trust.PUBLIC_KEY:
            raise ValueError("更新の公開鍵が設定されていません。署名済み配布版が必要です")
        asset = self.asset(release, "TokieEditor-Update.json", MAX_JSON)
        raw = self.bytes(asset, MAX_JSON)
        signature = self.bytes(self.asset(release, "TokieEditor-Update.sig", 1024), 1024)
        update_trust.verify_signature(raw, signature)
        data = json.loads(raw)
        version = release["tag_name"][1:]
        if data.get("schema") != 2 or data.get("version") != version:
            raise ValueError("更新マニフェストのバージョンが一致しません")
        core = self.asset(release, "TokieEditor-Windows.zip", 1024 ** 3)
        package = data.get("package", {})
        if any(package.get(k) != core[k] for k in ("size", "sha256")):
            raise ValueError("更新パッケージ情報が一致しません")
        entries = data.get("entries")
        if not isinstance(entries, list) or not 0 < len(entries) <= 100000:
            raise ValueError("更新ファイル一覧が不正です")
        core.update(format="onedir-v1", entries=entries)
        result = {"schema": 2, "version": version, "coreHash": core["sha256"],
                  "platforms": {"windows-x64": core}, "files": [],
                  "releaseDate": str(release.get("published_at") or ""),
                  "notes": str(release.get("body") or "")[:30000],
                  "releaseUrl": f"https://github.com/{REPO}/releases/tag/" + urllib.parse.quote(release["tag_name"], safe="")}
        if data.get("delta"):
            delta = data["delta"]
            version_tuple(delta.get("baseVersion"))
            asset = self.asset(release, "TokieEditor-Delta.zip", 1024 ** 3)
            if any(delta.get(k) != asset[k] for k in ("size", "sha256")):
                raise ValueError("差分パッケージ情報が一致しません")
            core["delta"] = {**asset, "baseVersion": delta["baseVersion"]}
        return result
