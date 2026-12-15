"""Acquire approved planetary maps; validate and downsize without inventing detail."""
import argparse
import hashlib
import json
import re
import urllib.request
import urllib.parse
from html.parser import HTMLParser
from pathlib import Path
from io import BytesIO
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 150 * 1024 * 1024
ALLOWED = {"assets.science.nasa.gov", "svs.gsfc.nasa.gov", "maps.jpl.nasa.gov", "space.jpl.nasa.gov", "planetarymaps.usgs.gov", "archive.stsci.edu", "stdatu.stsci.edu", "asc-pds-services.s3.us-west-2.amazonaws.com"}
Image.MAX_IMAGE_PIXELS = 100_000_000

def approved(url):
    parsed = urllib.parse.urlsplit(url)
    return parsed.scheme == "https" and parsed.hostname in ALLOWED and parsed.username is None and parsed.password is None and parsed.port in (None, 443)

class ApprovedRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not approved(newurl):
            raise ValueError("unapproved redirect host: " + str(urllib.parse.urlsplit(newurl).hostname))
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def get(url):
    if not approved(url):
        raise ValueError("unapproved URL")
    req = urllib.request.Request(url, headers={"User-Agent": "TokieEditor planetary map acquisition/1.0"})
    with urllib.request.build_opener(ApprovedRedirect()).open(req, timeout=70) as response:
        if not approved(response.geturl()):
            raise ValueError("unapproved final host: " + str(urllib.parse.urlsplit(response.geturl()).hostname))
        b = response.read(LIMIT + 1)
    if len(b) > LIMIT:
        raise ValueError("download exceeds size limit")
    return b

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.href = None
        self.label = ""
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.label = ""
    def handle_data(self, data):
        if self.href:
            self.label += data
    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            self.links.append((self.href, self.label.strip()))
            self.href = None

def candidates(entry):
    yield entry["url"]
    yield from entry["alternates"]
    if entry["opal"]:
        # Official cycle page provides its rotation-A color composite link.
        parser = Links()
        parser.feed(get(entry["page"]).decode("utf-8", errors="replace"))
        for href, label in parser.links:
            url = urllib.parse.urljoin(entry["page"], href)
            if ("color" in label.lower() and re.search(r"rot(?:ation)?\s*a\b", label, re.I)) or re.search(r"-\d{4}a_f\w+-f\w+-f\w+_v1_globalmap\.(tif|png)$", url, re.I):
                yield url

def decode(raw, opal):
    with Image.open(BytesIO(raw)) as src:
        if src.format not in ("JPEG", "PNG", "TIFF"):
            raise ValueError("unexpected image format")
        if src.width < 256 or abs(src.width - 2*src.height) > 2:
            raise ValueError(f"not a 2:1 global map: {src.size}")
        rgba = src.convert("RGBA")
    if opal:
        # Missing observation areas in OPAL previews are black or transparent.
        # Preserve them as no-data instead of fabricating cloud texture.
        p = rgba.load()
        for y in range(rgba.height):
            for x in range(rgba.width):
                r,g,b,a = p[x,y]
                if max(r,g,b) <= 2:
                    p[x,y] = (0,0,0,0)
    return rgba

def acquire(entry, out):
    errors = []
    for url in candidates(entry):
        try:
            raw = get(url)
            image = decode(raw, entry["opal"])
            break
        except Exception as e:
            errors.append(f"{url}: {e}")
    else:
        raise RuntimeError("; ".join(errors))
    files = {}
    for label, limit in (("pc", 4096), ("mobile", 1024)):
        width = min(limit, image.width - image.width % 2)
        resized = image.resize((width,width//2),Image.Resampling.LANCZOS)
        name = entry["id"] + "-" + label + ".webp"
        resized.save(out/name, "WEBP", quality=92, method=4)
        files[label] = {"file": name, "width": width, "height": width//2, "sha256": hashlib.sha256((out/name).read_bytes()).hexdigest()}
    return {**entry, "downloaded_from":url, "source_size":list(image.size), "source_sha256":hashlib.sha256(raw).hexdigest(), "files":files}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    sources = json.loads((ROOT/"data/planet-texture-sources.json").read_text())
    records, failures = [], []
    for entry in sources:
        try:
            result = acquire(entry,args.output)
            records.append(result)
            print(entry["id"], result["source_size"], flush=True)
        except Exception as e:
            failures.append(entry["id"]+": "+str(e))
            print("FAILED", failures[-1], flush=True)
    (args.output/"manifest.json").write_text(json.dumps({"version":1,"maps":records,"failures":failures},ensure_ascii=False,indent=2)+"\n")
    lines = ["# TokieEditor planetary textures","Observation-derived maps; converted to WebP. No NASA endorsement implied.","NASA media guidance: https://www.nasa.gov/nasa-brand-center/images-and-media/","OPAL: https://doi.org/10.17909/T9G593 — CC BY 4.0 https://creativecommons.org/licenses/by/4.0/","OPAL data: NASA/ESA Hubble Space Telescope, PI Amy Simon, GO13937; archived by STScI, operated by AURA under NASA contract NAS 5-26555.","Missing OPAL regions are transparent; all maps are historical snapshots.",""]
    for record in records:
        lines.extend(["## "+record["id"],record["credit"],record["page"],record["downloaded_from"],record["note"],""])
    (args.output/"README.md").write_text("\n".join(lines)+"\n")
    if failures:
        raise SystemExit("One or more maps failed; no incomplete pack will be published.")

if __name__ == "__main__":
    main()
