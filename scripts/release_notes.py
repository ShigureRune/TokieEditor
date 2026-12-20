from pathlib import Path
import re
import sys

version, output = sys.argv[1:]
text = Path("CHANGELOG.md").read_text(encoding="utf-8")
base = version.split("-")[0].split("+")[0]
sections = re.split(r"(?m)^## ", text)
section = next((s for s in sections[1:] if s.splitlines()[0].split()[0] == base), None)
if section is None:
    raise ValueError("Changelog entry missing")
Path(output).write_text("## " + section, encoding="utf-8")
