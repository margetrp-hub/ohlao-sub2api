import unittest
from pathlib import Path

from extract_release_notes import build_release_notes, extract_from_changelog


class ExtractReleaseNotesTests(unittest.TestCase):
    def test_prefers_changelog_when_present(self) -> None:
        changelog = (
            "# Changelog\n\n"
            "## [v0.2.33-OL.1.36] - 2027-01-01\n\n"
            "### 前端体验修复\n"
            "- 修复 Toast 与下拉菜单双层圆角边角并外露常用密钥操作。\n\n"
            "## [v0.2.33-OL.1.35] - 2027-01-01\n\n"
            "- 旧版本。\n"
        )
        notes = extract_from_changelog(changelog, "v0.2.33-OL.1.36", "0.2.33-OL.1.36")
        self.assertIn("修复 Toast 与下拉菜单", notes)
        self.assertNotIn("旧版本", notes)

    def test_ignores_boilerplate_release_tag_and_lists_commits(self) -> None:
        notes = build_release_notes(
            tag="v0.2.33-OL.1.34",
            version="0.2.33-OL.1.34",
            repo="ohlao/ohlao-sub2api",
            tag_message="Release v0.2.33-OL.1.34",
            prev_tag="v0.2.33-OL.1.33",
            commits=[
                ("0292c70", "release: v0.2.33-OL.1.34 — upgrade Craft UI to v27.101.1"),
                ("5b6bbfb", "feat(ui): overhaul React C-end UX and overlays"),
                ("65f9416", "fix(ui): clean toast corners and localize points ledger"),
            ],
        )
        self.assertNotIn("### 📋 版本摘要", notes)
        self.assertIn("### ✨ 新功能", notes)
        self.assertIn("overhaul React C-end UX", notes)
        self.assertIn("### 🐛 问题修复", notes)
        self.assertIn("clean toast corners", notes)
        self.assertIn("compare/v0.2.33-OL.1.33...v0.2.33-OL.1.34", notes)

    def test_preserves_substantive_tag_summary_alongside_commits(self) -> None:
        notes = build_release_notes(
            tag="v0.2.33-OL.1.35",
            version="0.2.33-OL.1.35",
            repo="ohlao/ohlao-sub2api",
            tag_message="v0.2.33-OL.1.35: Haolema 4-Realm Multi-Currency",
            prev_tag="v0.2.33-OL.1.34",
            commits=[
                ("ac47af7", "feat(haolema): 3A Space Station & Planetary Colony"),
            ],
        )
        self.assertIn("### 📋 版本摘要", notes)
        self.assertIn("Haolema 4-Realm Multi-Currency", notes)
        self.assertIn("### ✨ 新功能", notes)
        self.assertIn("3A Space Station", notes)

    def test_release_workflow_uses_extract_release_notes_script(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        wf = (repo_root / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
        self.assertIn("extract_release_notes.py", wf)


if __name__ == "__main__":
    unittest.main()
