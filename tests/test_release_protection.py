import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import validate_release_environment as protection


class ProtectionTest(unittest.TestCase):
    def test_environment_requires_review_and_main_only(self):
        env = {"can_admins_bypass": False,
               "protection_rules": [{"type": "required_reviewers", "prevent_self_review": False,
                                     "reviewers": [{"type": "User", "reviewer": {"login": "ShigureRune"}}]}],
               "deployment_branch_policy": {"custom_branch_policies": True, "protected_branches": False}}
        policies = {"total_count": 1, "branch_policies": [{"name": "main", "type": "branch"}]}
        protection.check_environment(env, policies)
        with self.assertRaises(ValueError):
            protection.check_environment({**env, "can_admins_bypass": True}, policies)
        with self.assertRaises(ValueError):
            protection.check_environment({**env, "protection_rules": [{"type": "required_reviewers",
                "prevent_self_review": False, "reviewers": [{"type": "User", "reviewer": {"login": "other"}}]}]}, policies)
        with self.assertRaises(ValueError):
            protection.check_environment({**env, "protection_rules": []}, policies)
        with self.assertRaises(ValueError):
            protection.check_environment(env, {"total_count": 1, "branch_policies": [{"name": "*", "type": "branch"}]})

    def test_tag_rules_require_active_full_coverage(self):
        rule = {"target": "tag", "enforcement": "active",
                "conditions": {"ref_name": {"include": ["refs/tags/v*"], "exclude": []}},
                "rules": [{"type": t} for t in ("creation", "update", "deletion")]}
        self.assertTrue(protection.check_tag_ruleset(rule))
        self.assertFalse(protection.check_tag_ruleset({**rule, "enforcement": "disabled"}))
        self.assertFalse(protection.check_tag_ruleset({**rule, "rules": [{"type": "creation"}]}))


if __name__ == "__main__":
    unittest.main()
