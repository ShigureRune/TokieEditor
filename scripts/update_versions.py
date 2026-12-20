"""SemVer 2.0 precedence (build metadata does not affect precedence)."""
import re

PATTERN = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?\Z")


def version_tuple(value):
    if not isinstance(value, str) or len(value) > 100 or not (match := PATTERN.fullmatch(value)):
        raise ValueError("Invalid application version")
    major, minor, patch, pre, _ = match.groups()
    identifiers = []
    for part in pre.split(".") if pre else []:
        if part.isascii() and part.isdigit():
            if len(part) > 1 and part[0] == "0":
                raise ValueError("Invalid numeric prerelease identifier")
            identifiers.append((0, int(part)))
        else:
            identifiers.append((1, part))
    return int(major), int(minor), int(patch), int(pre is None), tuple(identifiers)
