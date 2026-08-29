"""Compatibility shim.

The agent itself now lives in the `medguard_agent/` package, because Agent Engine ships
a package (`extra_packages=["medguard_agent"]`) rather than a loose module. This file
keeps `adk run .`, `adk web`, `server.py` and the existing tests importing `agent`
working unchanged.
"""

from medguard_agent.agent import (  # noqa: F401
    CURATED_TOOLS,
    DECLINE,
    INSTRUCTION,
    build_toolset,
    root_agent,
)
