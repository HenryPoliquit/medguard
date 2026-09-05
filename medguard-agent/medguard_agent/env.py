"""Loads medguard-agent/.env into the environment.

This has to run before `medguard_agent.agent` is imported, because that module reads
MEDGUARD_MCP_URL, MEDGUARD_SERVICE_KEY and MEDGUARD_AGENT_MODEL at import time. The
package's __init__ calls it first for exactly that reason.

`adk run .` and `adk web` load .env themselves, so the gap only showed when the agent
was started another way: `uvicorn server:app` and run_grounding_eval.py both saw an
empty environment while the values sat in a file beside them, and the failure surfaced
as "No API key was provided" from google-genai rather than anything pointing at .env.

Two behaviours, matching medguard-api/src/config/env.js so the two sides of the project
behave the same way:

  1. A variable already set in the environment WINS over the file, so
     `MEDGUARD_AGENT_MODEL=... uvicorn ...` overrides .env and a deployed runtime's
     injected configuration is never clobbered. This is python-dotenv's default.
  2. A missing .env is silent. Agent Engine and Cloud Run inject configuration directly
     and have no file at all, and the test suite runs without one.
"""

from pathlib import Path

from dotenv import load_dotenv

# medguard_agent/env.py -> medguard_agent/ -> medguard-agent/.env
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def load_env(path: Path = ENV_FILE) -> bool:
    """Load `path` into os.environ. Existing values win. Returns True if a file was read."""
    return load_dotenv(path, override=False)
