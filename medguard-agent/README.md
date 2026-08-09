# medguard-agent

The natural-language enquiry layer. A Google ADK agent that answers pharmacists'
questions using **only** the MedGuard MCP tools.

```
SPA ──Firebase token──▶ medguard-api POST /api/chat ──▶ medguard-agent
                                                            │ Bearer service key
                                                            ▼
                                    medguard-mcp ──▶ medguard-api ──▶ Postgres
```

The agent holds no database handle, no SQL, and no MedGuard REST client. It is given no
local tools at all, so every drug name and every severity it states has to have come
back from an MCP tool call on that turn. That is what keeps severity a fixed lookup
rather than something a model produced, and `test_agent.py` pins it.

## Setup

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt   # Linux/macOS: .venv/bin/python
cp .env.example .env                                      # then fill in the keys
```

`MEDGUARD_SERVICE_KEY` must match the one in `medguard-api/.env`, and `GOOGLE_API_KEY`
is a Google AI Studio key (no GCP project or billing required).

## Commands

| Command | What it does |
|---|---|
| `pytest -q` | Invariant tests. No model is called, so no key is needed. |
| `uvicorn server:app --port 8000` | The HTTP front `medguard-api` proxies to. |
| `adk run .` | One-off local conversation in the terminal. |
| `adk web` | ADK's dev UI, useful for watching which tools get called. |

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
