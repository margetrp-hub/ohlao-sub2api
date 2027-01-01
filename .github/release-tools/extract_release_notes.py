#!/usr/bin/env python3
"""Extract structured GitHub Release notes for ohlao-sub2api.

Priority:
1. Matching section in CHANGELOG.md (## [v<ver>] or ## [<ver>]).
2. Otherwise combine any substantive annotated tag summary (ignoring generic
   boilerplate such as "Release v0.2.33-OL.1.34") WITH categorized non-merge
   commits between the previous ancestor tag and the target tag.
3. Append Full Changelog compare link when a previous tag is found.
"""

from __future__ import annotations

import argparse
import os
import re
import secrets
import subprocess
import sys
from pathlib import Path

BOILERPLATE_TAG_RE = re.compile(
    r"^(?:release\s+|chore(?:\(release\))?:\s*release\s+)?v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$",
    re.IGNORECASE,
)
VERSION_BUMP_ONLY_RE = re.compile(
    r"^(?:chore(?:\(release\))?|release):\s*(?:bump|release)\s+v?\d+\.\d+\.\d+",
    re.IGNORECASE,
)


def normalize_version(raw: str) -> str:
    return raw.strip().lstrip("vV")


def is_boilerplate_tag_message(msg: str, tag: str, version: str) -> bool:
    trimmed = msg.strip()
    if not trimmed:
        return True
    if trimmed in {tag, version, f"v{version}"}:
        return True
    return bool(BOILERPLATE_TAG_RE.match(trimmed))


def extract_from_changelog(changelog_text: str, tag: str, version: str) -> str:
    if not changelog_text:
        return ""
    norm = normalize_version(version or tag)
    candidates = {tag.strip(), version.strip(), norm, f"v{norm}"}
    lines = changelog_text.replace("\r\n", "\n").splitlines()
    start_idx = None
    for i, line in enumerate(lines):
        m = re.match(r"^##\s+\[?([^\]]+?)\]?(?:\s+-\s+.*)?$", line.strip())
        if m:
            found = m.group(1).strip()
            if found in candidates or normalize_version(found) == norm:
                start_idx = i + 1
                break
    if start_idx is None:
        return ""
    body: list[str] = []
    for line in lines[start_idx:]:
        if line.startswith("## "):
            break
        body.append(line)
    text = "\n".join(body).strip()
    return text if len(text) >= 10 else ""


def format_categorized_commits(commits: list[tuple[str, str]]) -> str:
    buckets: dict[str, list[str]] = {"feat": [], "fix": [], "perf": [], "other": []}
    for short_hash, subject in commits:
        subj = subject.strip()
        if not subj:
            continue
        if len(commits) > 1 and VERSION_BUMP_ONLY_RE.match(subj):
            continue
        bullet = f"- {subj} (`{short_hash}`)" if short_hash else f"- {subj}"
        if re.match(r"^feat(?:\([^)]*\))?!?:", subj, re.IGNORECASE):
            buckets["feat"].append(bullet)
        elif re.match(r"^fix(?:\([^)]*\))?!?:", subj, re.IGNORECASE):
            buckets["fix"].append(bullet)
        elif re.match(r"^(?:perf|refactor|style)(?:\([^)]*\))?!?:", subj, re.IGNORECASE):
            buckets["perf"].append(bullet)
        else:
            buckets["other"].append(bullet)

    sections: list[str] = []
    if buckets["feat"]:
        sections.append("### ✨ 新功能\n\n" + "\n".join(buckets["feat"]))
    if buckets["fix"]:
        sections.append("### 🐛 问题修复\n\n" + "\n".join(buckets["fix"]))
    if buckets["perf"]:
        sections.append("### ⚡ 优化与重构\n\n" + "\n".join(buckets["perf"]))
    if buckets["other"]:
        sections.append("### 🔧 其他变更\n\n" + "\n".join(buckets["other"]))
    return "\n\n".join(sections)


def build_release_notes(
    *,
    tag: str,
    version: str,
    repo: str = "",
    changelog_text: str = "",
    tag_message: str = "",
    commits: list[tuple[str, str]] | None = None,
    prev_tag: str = "",
) -> str:
    notes = extract_from_changelog(changelog_text, tag, version)
    if not notes:
        parts: list[str] = []
        if not is_boilerplate_tag_message(tag_message, tag, version):
            parts.append(f"### 📋 版本摘要\n\n{tag_message.strip()}")
        categorized = format_categorized_commits(commits or [])
        if categorized:
            parts.append(categorized)
        notes = "\n\n".join(parts).strip()

    if not notes:
        notes = f"发布 `{tag}`。"

    if prev_tag and repo and f"/compare/{prev_tag}...{tag}" not in notes:
        notes = f"{notes}\n\n**Full Changelog**: https://github.com/{repo}/compare/{prev_tag}...{tag}"

    return notes


def run_git(args: list[str], cwd: Path) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return proc.stdout.strip() if proc.returncode == 0 else ""


def find_prev_tag(cur_tag: str, cwd: Path) -> str:
    tags = [
        t.strip()
        for t in run_git(["tag", "--merged", cur_tag, "--sort=-creatordate"], cwd).splitlines()
        if t.strip() and t.strip() != cur_tag
    ]
    return tags[0] if tags else ""


def collect_commits(prev_tag: str, cur_tag: str, cwd: Path) -> list[tuple[str, str]]:
    rev_range = f"{prev_tag}..{cur_tag}" if prev_tag else f"{cur_tag}~15..{cur_tag}"
    raw = run_git(["log", "--no-merges", "--pretty=format:%h\x1f%s", rev_range], cwd)
    result: list[tuple[str, str]] = []
    for line in raw.splitlines():
        if "\x1f" not in line:
            continue
        short_hash, subject = line.split("\x1f", 1)
        result.append((short_hash.strip(), subject.strip()))
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Extract structured GitHub Release notes.")
    parser.add_argument("--tag", required=True)
    parser.add_argument("--version", default="")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    parser.add_argument("--cwd", default=".")
    parser.add_argument("--output", default="")
    parser.add_argument("--github-output", default="")
    args = parser.parse_args(argv)

    cwd = Path(args.cwd).resolve()
    tag = args.tag.strip()
    version = args.version.strip() or normalize_version(tag)
    changelog_path = cwd / "CHANGELOG.md"
    changelog_text = changelog_path.read_text(encoding="utf-8") if changelog_path.is_file() else ""

    tag_body = run_git(["tag", "-l", "--format=%(contents:body)", tag], cwd)
    tag_subject = run_git(["tag", "-l", "--format=%(contents:subject)", tag], cwd)
    tag_message = f"{tag_subject}\n\n{tag_body}".strip() if tag_body else tag_subject

    prev_tag = find_prev_tag(tag, cwd)
    commits = collect_commits(prev_tag, tag, cwd)

    notes = build_release_notes(
        tag=tag,
        version=version,
        repo=args.repo.strip(),
        changelog_text=changelog_text,
        tag_message=tag_message,
        commits=commits,
        prev_tag=prev_tag,
    )

    if args.github_output:
        delimiter = "TAG_MESSAGE_" + secrets.token_hex(16)
        with open(args.github_output, "a", encoding="utf-8") as fh:
            fh.write(f"message<<{delimiter}\n{notes}\n{delimiter}\n")

    if args.output:
        out_file = Path(args.output)
        out_file.parent.mkdir(parents=True, exist_ok=True)
        out_file.write_text(notes + "\n", encoding="utf-8")
    elif not args.github_output:
        sys.stdout.write(notes + "\n")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
