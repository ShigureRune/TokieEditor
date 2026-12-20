"""Validate the release ref against a reviewed main commit before executing release code."""
import argparse
import os
import re
import subprocess


def git(*args):
    return subprocess.check_output(["git", *args], text=True, stderr=subprocess.PIPE).strip()


def validate(tag, expected, workflow_ref):
    if workflow_ref != "refs/heads/main":
        raise ValueError("Release workflow must be dispatched from main")
    if not re.fullmatch(r"v(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?", tag):
        raise ValueError("Invalid release tag")
    if not re.fullmatch(r"[0-9a-f]{40}", expected):
        raise ValueError("A full approved commit SHA is required")
    resolved = git("rev-parse", "--verify", "refs/tags/" + tag + "^{commit}")
    if resolved != expected:
        raise ValueError("Tag does not point to the approved commit")
    subprocess.run(["git", "merge-base", "--is-ancestor", expected, "refs/remotes/origin/main"], check=True)
    source = git("show", expected + ":scripts/build_info.py")
    match = re.search(r"""(?m)^APP_VERSION\s*=\s*["']([^"']+)["']\s*$""", source)
    if not match or match.group(1) != tag[1:]:
        raise ValueError("Tag and source version differ")
    return resolved


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag", required=True)
    parser.add_argument("--commit", required=True)
    args = parser.parse_args()
    if os.environ.get("GITHUB_REPOSITORY") != "ShigureRune/TokieEditor":
        raise SystemExit("Unexpected repository")
    try:
        print(validate(args.tag, args.commit, os.environ.get("GITHUB_REF")))
    except (ValueError, subprocess.CalledProcessError):
        raise SystemExit("Release ref validation failed") from None
