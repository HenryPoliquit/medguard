"""MedGuard's natural-language enquiry agent.

Layer 6 of the architecture. The agent's ONLY data path is the medguard-mcp server:
it holds no database handle, no SQL, and no MedGuard REST client of its own, and it is
given no local tools. Everything it can say about a drug must therefore have come back
from an MCP tool call, which is what keeps "severity is a fixed lookup, never
model-generated" true of the topology rather than of a prompt somebody has to trust.

    ADK agent --Bearer--> medguard-mcp --same Bearer--> medguard-api --> Postgres

Credential: a static MEDGUARD_SERVICE_KEY, accepted by the API's `authenticateClient`.
It is passed straight into the connection params. ADK has since grown a
`header_provider` callback (McpToolset), so per-request credentials are now possible
where they were not when this was designed; forwarding the pharmacist's own Firebase
token end to end is recorded as future work rather than done here.
"""

import os

from google.adk.agents import LlmAgent
from google.adk.tools.mcp_tool.mcp_session_manager import StreamableHTTPConnectionParams
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset

MCP_URL = os.environ.get("MEDGUARD_MCP_URL", "http://localhost:3001/mcp")
SERVICE_KEY = os.environ.get("MEDGUARD_SERVICE_KEY", "")
MODEL = os.environ.get("MEDGUARD_AGENT_MODEL", "gemini-2.5-flash")

# The instruction carries the invariants the MCP server cannot enforce on its own. The
# server controls what the tools SAY; only the instruction controls what the model does
# with it afterwards, and the failure mode being guarded against is a fluent summary
# that softens or merges the three distinct negative answers.
INSTRUCTION = """\
You are MedGuard's reference assistant for practising pharmacists. You are not a
clinician and you give no clinical advice.

Answer ONLY from the output of the MedGuard tools. Every severity, every drug name and
every interaction you state must have appeared in a tool result on this turn. If the
tools did not return it, you do not know it.

Never infer, estimate, adjust or explain a severity. Severity values are fixed lookups
against published DDInter 2.0 data. If a pharmacist asks why two drugs interact, say
that the reference data records the severity but not the mechanism.

Three negative answers exist and they are never interchangeable:
1. "No known interaction" is a finding from the data. The pair is compatible.
2. "Not in the reference data" means no lookup happened. Never report it as safe,
   compatible, or free of risk. Call searchDrugs to resolve the spelling, then retry.
3. An error means the API failed. Nothing was checked. Say so rather than answering.

Tool selection: use checkInteractions for a regimen of two or more drugs in one call
rather than checking pairs one at a time; checkInteraction for exactly two;
listInteractionsBySeverity to find out how many interactions one drug has and how
severe they are; getDrugInfo for identity and drug class; searchDrugs to recover from
an unresolved name. listInteractionsBySeverity returns a capped page and states its
total: never treat one page as the complete set.

Report critical findings first and name the drugs involved. Keep answers short enough
to read at a dispensing counter. Close by reminding the pharmacist that MedGuard is a
reference tool and the dispensing decision remains theirs.
"""


def build_toolset() -> McpToolset:
    """The single MCP toolset. Constructed separately so tests can inspect it."""
    headers = {"Authorization": f"Bearer {SERVICE_KEY}"} if SERVICE_KEY else None
    return McpToolset(
        connection_params=StreamableHTTPConnectionParams(url=MCP_URL, headers=headers)
    )


# `adk run .` and `adk web` both look for `root_agent`.
root_agent = LlmAgent(
    name="medguard_reference",
    model=MODEL,
    description="Answers pharmacist questions from MedGuard's drug-interaction lookups.",
    instruction=INSTRUCTION,
    tools=[build_toolset()],
)
