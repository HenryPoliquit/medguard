"""Create the MedGuard agent as a Vertex AI Agent Engine resource.

Deliberately the classic `vertexai.agent_engines` SDK path, not the `adk deploy
agent_engine` CLI: this file is the record of exactly what gets deployed, and the CLI
hides the staging arrangement that is the easiest thing to get silently wrong.

    python medguard_agent/deploy.py

RUNNING THIS COSTS MONEY. An Agent Engine resource bills for provisioned vCPU and memory
continuously from the moment it exists, not per request. Nothing else in this repo does
that — Cloud Run scales to zero. Delete the resource when you are not demonstrating it.

Required environment:
    MEDGUARD_MCP_URL       the deployed medguard-mcp URL, ending in /mcp
    MEDGUARD_SERVICE_KEY   must match the API's, byte for byte
    GOOGLE_CLOUD_PROJECT   default: medguard-501507
    GOOGLE_CLOUD_LOCATION  where the RESOURCE lives, default: asia-southeast1
    MEDGUARD_MODEL_LOCATION where the MODEL is served, default: global
"""

import os
import pathlib
import sys

PROJECT = os.environ.get("GOOGLE_CLOUD_PROJECT", "medguard-501507")
LOCATION = os.environ.get("GOOGLE_CLOUD_LOCATION", "asia-southeast1")
# Where the MODEL is served, which is not where the resource lives. Agent Engine is
# region-scoped; gemini-3.1-flash-lite is global-only.
MODEL_LOCATION = os.environ.get("MEDGUARD_MODEL_LOCATION", "global")
STAGING_BUCKET = os.environ.get(
    "MEDGUARD_STAGING_BUCKET", f"gs://{PROJECT}-agent-staging"
)

# The pickle is built here and unpickled in the runtime, so the runtime's dependency set
# has to be the one this interpreter actually has. Parsing the single requirements.txt
# rather than restating it is what makes drift between the two impossible: two lists that
# must agree eventually do not.
_REQUIREMENTS_FILE = pathlib.Path(__file__).parent.parent / "requirements.txt"
# Test-only deps have no business in the deployed runtime.
_EXCLUDE_PREFIXES = ("pytest", "httpx")


def pinned_requirements() -> list[str]:
    lines = _REQUIREMENTS_FILE.read_text(encoding="utf-8").splitlines()
    reqs = []
    for line in lines:
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith(_EXCLUDE_PREFIXES):
            continue
        if "==" not in line:
            raise SystemExit(
                f"requirements.txt line is not pinned: {line!r}. Unpinned dependencies "
                "drift into regressions with no code change to explain them, and an "
                "ADK/mcp mismatch makes McpToolset cease to exist — the agent then "
                "deploys with zero tools and no error."
            )
        reqs.append(line)
    return reqs


def main() -> None:
    mcp_url = os.environ.get("MEDGUARD_MCP_URL")
    service_key = os.environ.get("MEDGUARD_SERVICE_KEY")
    if not mcp_url or not service_key:
        raise SystemExit(
            "MEDGUARD_MCP_URL and MEDGUARD_SERVICE_KEY must both be set. An empty key "
            "would deploy an agent that sends no Authorization header and fails every "
            "lookup at runtime, which is a slow and confusing way to find out."
        )

    # Import from the package PARENT so `extra_packages=["medguard_agent"]` resolves as a
    # bare relative name — an absolute path breaks the tarball.
    os.chdir(pathlib.Path(__file__).parent.parent)
    sys.path.insert(0, ".")

    import vertexai
    from vertexai import agent_engines
    from vertexai.agent_engines import AdkApp

    from medguard_agent.agent import root_agent

    vertexai.init(project=PROJECT, location=LOCATION, staging_bucket=STAGING_BUCKET)

    remote = agent_engines.create(
        agent_engine=AdkApp(agent=root_agent),
        requirements=pinned_requirements(),
        extra_packages=["medguard_agent"],
        # Its own directory: the default staging path is shared, and agents overwrite
        # each other's artifacts there silently.
        gcs_dir_name="medguard_agent",
        env_vars={
            "GOOGLE_CLOUD_AGENT_ENGINE_ENABLE_TELEMETRY": "true",
            "MEDGUARD_MCP_URL": mcp_url,
            "MEDGUARD_SERVICE_KEY": service_key,
            # The runtime would otherwise resolve models against the region the resource
            # lives in, and gemini-3.1-flash-lite is served only from `global`. Without
            # this the deploy succeeds and every model call 404s on the publisher model,
            # naming the model rather than the region.
            "GOOGLE_CLOUD_LOCATION": MODEL_LOCATION,
            "MEDGUARD_AGENT_MODEL": os.environ.get(
                "MEDGUARD_AGENT_MODEL", "gemini-3.1-flash-lite"
            ),
        },
        display_name="MedGuard reference agent",
        description=root_agent.description,
    )
    print(f"deployed: {remote.resource_name}")


if __name__ == "__main__":
    main()
