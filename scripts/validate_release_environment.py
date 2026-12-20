"""Fail closed when GitHub release protection is missing or cannot be read."""
import json
import os
import subprocess

REPO = "ShigureRune/TokieEditor"


def api(path):
    result = subprocess.run(["gh", "api", f"repos/{REPO}/{path}"], capture_output=True, check=True)
    return json.loads(result.stdout)


def check_environment(environment, policies):
    rules = environment.get("protection_rules", [])
    require(environment.get("can_admins_bypass") is False, "Administrator bypass must be disabled")
    require(any(r.get("type") == "required_reviewers" and r.get("prevent_self_review") is False
                and len(r.get("reviewers", [])) == 1
                and r["reviewers"][0].get("type") == "User"
                and r["reviewers"][0].get("reviewer", {}).get("login", "").casefold() == "shigurerune"
                for r in rules), "ShigureRune manual review is required; self-review is permitted")
    policy = environment.get("deployment_branch_policy") or {}
    require(policy.get("custom_branch_policies") is True and policy.get("protected_branches") is False,
            "Custom main-only deployment policy is required")
    rows = policies.get("branch_policies", [])
    require(policies.get("total_count") == len(rows) == 1 and rows[0].get("name") == "main"
            and rows[0].get("type") == "branch", "Environment must allow only main")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_tag_ruleset(ruleset):
    condition = ruleset.get("conditions", {}).get("ref_name", {})
    types = {rule.get("type") for rule in ruleset.get("rules", [])}
    return (ruleset.get("target") == "tag" and ruleset.get("enforcement") == "active"
            and "refs/tags/v*" in condition.get("include", []) and not condition.get("exclude")
            and {"creation", "update", "deletion"} <= types)


def main():
    require(os.environ.get("GITHUB_REPOSITORY") == REPO and os.environ.get("GITHUB_REF") == "refs/heads/main",
            "Trusted repository and main workflow required")
    for name in ("desktop-release", "desktop-publish"):
        check_environment(api("environments/" + name),
                          api("environments/" + name + "/deployment-branch-policies?per_page=100"))
    rules = api("rulesets?targets=tag&per_page=100")
    require(isinstance(rules, list) and len(rules) < 100, "Tag rulesets could not be enumerated")
    require(any(check_tag_ruleset(api("rulesets/" + str(r["id"]))) for r in rules
                if r.get("target") == "tag" and r.get("enforcement") == "active"),
            "Active v* tag creation, update and deletion protection is required")
    print("Release protection configuration verified")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Release protection preflight failed; ask an administrator to review settings") from None
