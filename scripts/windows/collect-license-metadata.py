from __future__ import annotations
import argparse
import importlib.metadata as md
import re
import shutil
import sys
from pathlib import Path
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name


def safe(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", value)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("roots", nargs="+", default=["pyinstaller", "pywebview", "py7zr"])
    args = parser.parse_args()
    by_name = {canonicalize_name(d.metadata["Name"]): d for d in md.distributions() if d.metadata.get("Name")}
    pending = [canonicalize_name(x) for x in args.roots]
    selected = {}
    while pending:
        name = pending.pop()
        if name in selected:
            continue
        dist = by_name.get(name)
        if dist is None:
            raise SystemExit(f"必要な配布パッケージが見つかりません: {name}")
        selected[name] = dist
        for raw in dist.requires or []:
            req = Requirement(raw)
            if req.marker is None or req.marker.evaluate():
                dep = canonicalize_name(req.name)
                if dep in by_name and dep not in selected:
                    pending.append(dep)
    args.output.mkdir(parents=True, exist_ok=True)
    rows = ["TokieEditor Windows EXE Python dependency license inventory", "Generated from installed build distributions.", ""]
    for name, dist in sorted(selected.items()):
        meta = dist.metadata
        license_value = meta.get("License-Expression") or meta.get("License") or "; ".join(meta.get_all("Classifier") or [])
        rows.append(f"{meta.get('Name', name)} {dist.version} — {license_value or 'license metadata not declared'}")
        candidates = []
        for entry in dist.files or []:
            base = Path(str(entry)).name
            if re.match(r"^(LICENSE|LICENCE|COPYING|NOTICE)(\.|$)", base, re.I):
                try:
                    source = dist.locate_file(entry)
                    if source.is_file() and source.stat().st_size <= 512 * 1024:
                        candidates.append(source)
                except OSError:
                    pass
        for source in dict.fromkeys(candidates):
            destination = args.output / f"{safe(name)}-{safe(dist.version)}-{safe(source.name)}"
            shutil.copyfile(source, destination)
            rows.append(f"  included: {destination.name}")
        if not candidates:
            rows.append("  license text not found in installed package; verify source distribution terms before redistributing.")
    for name in ("LICENSE.txt", "LICENSE", "License.txt"):
        source = Path(sys.base_prefix) / name
        if source.is_file() and source.stat().st_size <= 1024 * 1024:
            shutil.copyfile(source, args.output / ("Python-" + source.name))
            rows.append(f"Python runtime {sys.version.split()[0]} — included: Python-{source.name}")
            break
    else:
        rows.append("Python runtime license text not found in sys.base_prefix; verify the Python redistribution terms before distribution.")
    (args.output / "PYTHON_DEPENDENCIES.txt").write_text("\n".join(rows) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
