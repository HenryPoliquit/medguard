"""Progressive disclosure for the agent's own reference material.

The instruction is re-sent on every turn, so anything that is only true *sometimes*
lives here instead: severity vocabulary, the regimen-review procedure, the recovery
path for an unresolved name. The model pays for a skill only on the turn it loads one.

These are the agent's only non-MCP tools, and they are deliberately incapable of being
a second data path: they read Markdown files shipped inside this package. There is no
network call, no database handle, and no way to reach drug data through them. The skill
files themselves are held to that too — `test_agent.py` fails if one ever states a
severity for a named drug pair, which is exactly how reference data would leak out of
the fixed lookup and into prose a model could recite.

Tool arguments are untrusted input, so both loaders resolve the final path and refuse
anything that lands outside `skills/`.
"""

import re
from pathlib import Path

SKILLS_DIR = Path(__file__).parent / "skills"

# Skill and reference names are ours, not the model's, so they can be strict.
_SKILL_NAME = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def _skill_dir(name: str) -> Path:
    """Resolve a skill directory, or raise. Rejects traversal before touching disk."""
    if not _SKILL_NAME.match(name or ""):
        raise ValueError(
            f"Unknown skill '{name}'. Available skills: {', '.join(list_skills())}."
        )
    path = (SKILLS_DIR / name).resolve()
    if not path.is_relative_to(SKILLS_DIR.resolve()) or not path.is_dir():
        raise ValueError(
            f"Unknown skill '{name}'. Available skills: {', '.join(list_skills())}."
        )
    return path


def list_skills() -> list[str]:
    """The skill names that exist, for error messages and tests."""
    if not SKILLS_DIR.is_dir():
        return []
    return sorted(p.name for p in SKILLS_DIR.iterdir() if p.is_dir())


def load_skill(skill_name: str) -> str:
    """Load a MedGuard reference skill and return its full text.

    Call this when the question matches a skill's purpose. Loading a skill does NOT
    end your turn and is not an answer: read what comes back, then carry on with the
    lookups and the reply in the same turn.

    Args:
        skill_name: One of the skill names named in your instruction, e.g.
            "regimen-review".

    Returns:
        The skill's guidance as Markdown.
    """
    body = _skill_dir(skill_name) / "SKILL.md"
    if not body.is_file():
        raise ValueError(f"Skill '{skill_name}' has no SKILL.md.")
    return body.read_text(encoding="utf-8")


def load_skill_resource(skill_name: str, resource_path: str) -> str:
    """Load one deeper reference file that a skill told you to read.

    Only call this when a SKILL.md you have already loaded names the file. Loading a
    resource does NOT end your turn.

    Args:
        skill_name: The skill the resource belongs to.
        resource_path: The file's name as the SKILL.md gave it, relative to that
            skill's `references/` directory.

    Returns:
        The reference file's text.
    """
    root = (_skill_dir(skill_name) / "references").resolve()
    target = (root / resource_path).resolve()
    if not target.is_relative_to(root) or not target.is_file():
        available = sorted(p.name for p in root.iterdir()) if root.is_dir() else []
        raise ValueError(
            f"No resource '{resource_path}' in skill '{skill_name}'. "
            f"Available: {', '.join(available) or 'none'}."
        )
    return target.read_text(encoding="utf-8")
