"""Self-contained portable ZIP inventory and bounded HTTP range reader."""
import hashlib
import io
import json
import re
import struct
import urllib.request
import zipfile

INDEX = "TokieEditor/.tokie-update-index.json"
MAX_INDEX = 2 * 1024 * 1024


def append_index(path, version):
    entries = []
    with zipfile.ZipFile(path) as archive, open(path, "rb") as raw:
        for item in archive.infolist():
            if item.is_dir() or item.filename == INDEX:
                continue
            raw.seek(item.header_offset)
            header = raw.read(30)
            if header[:4] != b"PK\x03\x04":
                raise ValueError("Invalid ZIP header")
            name_len, extra_len = struct.unpack_from("<HH", header, 26)
            digest = hashlib.sha256()
            with archive.open(item) as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
            entries.append({"path": item.filename, "size": item.file_size, "sha256": digest.hexdigest(),
                            "method": item.compress_type, "offset": item.header_offset + 30 + name_len + extra_len,
                            "compressedSize": item.compress_size})
    payload = json.dumps({"schema": 1, "version": version, "entries": entries},
                         separators=(",", ":")).encode()
    if len(payload) > MAX_INDEX:
        raise ValueError("Portable index too large")
    with zipfile.ZipFile(path, "a", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(INDEX, payload)


class RangeReader(io.RawIOBase):
    def __init__(self, url, size):
        self.url, self.size, self.position = url, size, 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        position = offset + (self.position if whence == 1 else self.size if whence == 2 else 0)
        if whence not in (0, 1, 2) or position < 0:
            raise ValueError("Invalid ZIP seek")
        self.position = position
        return position

    def read(self, size=-1):
        count = min(self.size - self.position, size if size >= 0 else self.size)
        if count <= 0:
            return b""
        if count > MAX_INDEX:
            raise ValueError("ZIP index range too large")
        start, end = self.position, self.position + count - 1
        request = urllib.request.Request(self.url, headers={"User-Agent": "TokieEditor-Updater",
                                                           "Range": f"bytes={start}-{end}"})
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status != 206 or response.headers.get("Content-Range") != f"bytes {start}-{end}/{self.size}":
                raise ValueError("Server does not support ZIP range requests")
            data = response.read(count + 1)
        if len(data) != count:
            raise ValueError("Incomplete ZIP range")
        self.position += count
        return data


def read_remote_index(url, size, version):
    with zipfile.ZipFile(RangeReader(url, size)) as archive:
        info = archive.getinfo(INDEX)
        if info.file_size > MAX_INDEX or info.compress_size > MAX_INDEX:
            raise ValueError("Portable index too large")
        # ZipFile also reads the local header and filename through the range reader.
        data = json.loads(archive.read(info))
    if data.get("schema") != 1 or data.get("version") != version or not isinstance(data.get("entries"), list):
        raise ValueError("Portable index version mismatch")
    return data["entries"]
