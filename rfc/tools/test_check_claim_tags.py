"""Regression tests for Markdown unit boundaries in check-claim-tags.py."""

import importlib.util
import unittest
from pathlib import Path


spec = importlib.util.spec_from_file_location(
    "check_claim_tags", Path(__file__).with_name("check-claim-tags.py")
)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class UnitBoundaryTests(unittest.TestCase):
    def test_issue_reference_at_wrapped_line_start_is_not_a_heading(self):
        text = "A tagged claim [proposed: #123] continues\n#123) and MUST stay in one unit.\n"
        found = list(checker.units(text))
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0][1], text.splitlines())
        self.assertTrue(checker.KEYWORD.search(" ".join(found[0][1])))
        self.assertTrue(checker.TAG.search(" ".join(found[0][1])))

    def test_atx_heading_still_starts_a_separate_unit(self):
        found = list(checker.units("Paragraph\n### Heading\nNext paragraph\n"))
        self.assertEqual([lines for _, lines in found],
                         [["Paragraph"], ["### Heading"], ["Next paragraph"]])


if __name__ == "__main__":
    unittest.main()
