# medguard-agent

The natural-language enquiry layer. A Google ADK agent that answers pharmacists'
questions using **only** the MedGuard MCP tools.

```
SPA ──Firebase token──▶ medguard-api POST /api/chat ──▶ medguard-agent
                                                            │ Bearer service key
                                                            ▼
                                    medguard-mcp ──▶ medguard-api ──▶ Postgres
```

The agent holds no database handle, no SQL, and no MedGuard REST client. Its only data
tools are the MCP ones, so every drug name and every severity it states has to have come
back from an MCP tool call on that turn. That is what keeps severity a fixed lookup
rather than something a model produced, and `test_agent.py` pins it.

The two non-MCP tools are the skill loaders in `medguard_agent/local_skills.py`. They
read Markdown shipped inside the package and cannot reach drug data, so the invariant is
unchanged — and the tests enforce that too, including a guard that fails if a skill file
ever states a severity for a named drug pair.

## Layout

The agent is a package because Agent Engine deploys one:

```
medguard_agent/
  __init__.py        imports .agent — what makes this a package
  agent.py           root_agent = Agent(...)   ← the entrypoint
  local_skills.py    load_skill / load_skill_resource
  skills/<name>/SKILL.md [+ references/*.md]
  deploy.py          creates the Agent Engine resource
agent.py             shim, so `adk run .`, server.py and the tests keep working
server.py            local HTTP front (POST /ask)
```

Reference material lives in `skills/`, not in the instruction: the instruction is billed
on every turn, a skill only on the turn it is loaded.

## Setup

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt   # Linux/macOS: .venv/bin/python
cp .env.example .env                                      # then fill it in
gcloud auth application-default login                     # Vertex credentials
```

`MEDGUARD_SERVICE_KEY` must match the one in `medguard-api/.env`.

The model is reached through **Vertex AI**, never an API key. Set
`GOOGLE_GENAI_USE_VERTEXAI=TRUE`, `GOOGLE_CLOUD_PROJECT=medguard-501507` and
`GOOGLE_CLOUD_LOCATION=global`, and authenticate with
`gcloud auth application-default login`. That is the same path a deployed Agent Engine
resource uses, so local and deployed runs hit the same backend and there is no key to
leak or rotate.

`GOOGLE_CLOUD_LOCATION=global` is a requirement rather than a default. The shipping
model, `gemini-3.5-flash`, is called through `global` (verified on the Cloud Run
deployment); `gemini-3.1-flash-lite` is not served in `asia-southeast1` or `us-central1`
at all, and a region miss returns a 404 naming the publisher model rather than saying
anything about regions.

`requirements.txt` is fully pinned and `deploy.py` parses it rather than restating it.
Agent Engine builds the agent's pickle locally and unpickles it in the remote runtime,
so the two dependency sets must be identical; an ADK/`mcp` version mismatch makes
`McpToolset` cease to exist and the agent would deploy with **zero tools and no error**.

## Commands

| Command | What it does |
|---|---|
| `pytest -q` | Invariant tests. No model is called, so no key is needed. |
| `uvicorn server:app --port 8000` | The HTTP front `medguard-api` proxies to. |
| `adk run .` | One-off local conversation in the terminal. |
| `adk web` | ADK's dev UI, useful for watching which tools get called. |
| `python medguard_agent/deploy.py` | Creates the Vertex AI Agent Engine resource. **Costs money continuously** — see below. |

### Deploying

`deploy.py` uses the classic `vertexai.agent_engines` SDK, not the `adk deploy
agent_engine` CLI, so what gets deployed is written down rather than inferred. It needs
`MEDGUARD_MCP_URL` and `MEDGUARD_SERVICE_KEY` in the environment and refuses to run
without both.

Agent Engine billing is consumption-based: Agent Compute per vCPU-hour and GiB-hour, prorated hourly, plus Agent Storage per GiB-month. A monthly free tier (50 vCPU-hours, 100 GiB-hours) covers a demonstration workload. Only the storage component accrues regardless of traffic, and it is pennies. The docs do not state whether the runtime idles to zero, so check the project's billing rather than trusting this paragraph.

`medguard-api` reaches this service through `MEDGUARD_AGENT_URL`. With that variable
unset, `POST /api/chat` answers `501` and the enquiry layer is simply absent, which is a
deployment state rather than a failure.

## The endpoint

`POST /ask` takes `{"message": "..."}` and returns:

```json
{
  "answer": "Warfarin + Aspirin: CRITICAL (DDInter level: Major).",
  "tool_calls": [{"tool": "checkInteraction", "args": {"drugA": "Warfarin", "drugB": "Aspirin"}}],
  "grounded": true
}
```

`tool_calls` is returned deliberately. An answer with nothing behind it is exactly the
failure this architecture exists to prevent, and the API forwards the flag so the SPA
can mark such an answer as unverified instead of rendering it like reference data.

## Credentials

The agent presents a static `MEDGUARD_SERVICE_KEY`, which `medguard-mcp` forwards
unchanged to the API's `authenticateClient`. The key was chosen because ADK built its
toolset synchronously with no way to refresh the headers it was given, so a one-hour
token would have gone stale ([adk-python#2759](https://github.com/google/adk-python/issues/2759)).

ADK has since added `McpToolset(header_provider=...)`, a per-session callback, so that
constraint no longer holds. Forwarding the pharmacist's own Firebase token end to end,
which would attribute every lookup to the person who made it rather than to one shared
key, is now possible and is recorded as future work.
