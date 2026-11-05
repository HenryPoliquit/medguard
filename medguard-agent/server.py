"""HTTP front for the MedGuard agent.

`medguard-api` stays the single front door: the SPA calls POST /api/chat, Fastify
authenticates the pharmacist and proxies here. This service is not meant to be exposed
publicly, and it does no authentication of its own for the same reason medguard-mcp
does none: the credential it needs is the service key it already carries to reach MCP.

One endpoint, one turn, and nothing kept: a follow-up brings its earlier turns with it.
`adk api_server` would also serve the agent, but
its protocol needs a session created in a separate call before every run, and the
report's grounding evaluation needs the tool calls back alongside the answer.
"""

import os
import uuid

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from google.adk.runners import InMemoryRunner
from google.genai import types
from google.genai.errors import ClientError
from pydantic import BaseModel

from agent import CURATED_TOOLS, DECLINE, root_agent

APP_NAME = "medguard"

app = FastAPI(title="MedGuard agent", version="1.0.0")
_runner = None


def runner() -> InMemoryRunner:
    """Built lazily so importing this module (in tests) needs no model credential."""
    global _runner
    if _runner is None:
        _runner = InMemoryRunner(agent=root_agent, app_name=APP_NAME)
    return _runner


class Turn(BaseModel):
    question: str
    answer: str = ""


class Ask(BaseModel):
    message: str
    user_id: str = "pharmacist"
    history: list[Turn] = []


def with_earlier_turns(question: str, history: list[Turn]) -> str:
    """The earlier turns ahead of the question. The instruction says what they are for: working
    out what the question refers to, and never a source for anything stated."""
    if not history:
        return question
    turns = "\n".join(
        f"Asked: {t.question}\nAnswered: {t.answer or '(no verified answer)'}" for t in history
    )
    return f"<earlier_conversation>\n{turns}\n</earlier_conversation>\n\n{question}"


@app.get("/health")
async def health():
    return {"status": "ok", "model": os.environ.get("MEDGUARD_AGENT_MODEL", "gemini-3.6-flash")}


@app.post("/ask")
async def ask(body: Ask):
    question = body.message.strip()
    if not question:
        return JSONResponse(status_code=400, content={"error": "message must not be empty"})

    run = runner()
    session = await run.session_service.create_session(
        app_name=APP_NAME, user_id=body.user_id, session_id=str(uuid.uuid4())
    )

    answer_parts: list[str] = []
    # Every tool call is returned with the answer. The evaluation needs to show that a
    # claim in the answer traces to a lookup, and an answer with no tool calls behind
    # it is exactly the failure this whole architecture exists to prevent.
    tool_calls: list[dict] = []
    # Whether any model call has answered: a turn refused after one has been billed.
    billed = False

    try:
        async for event in run.run_async(
            user_id=body.user_id,
            session_id=session.id,
            new_message=types.Content(
                role="user", parts=[types.Part(text=with_earlier_turns(question, body.history))]
            ),
        ):
            billed = True
            content = getattr(event, "content", None)
            for part in getattr(content, "parts", None) or []:
                if getattr(part, "function_call", None):
                    call = part.function_call
                    tool_calls.append({"tool": call.name, "args": dict(call.args or {})})
                elif getattr(part, "text", None):
                    answer_parts.append(part.text)
    except ClientError as err:
        # Vertex refusing for quota (429 RESOURCE_EXHAUSTED; ADK re-raises it as its own
        # subclass) is a failure, wherever in the turn it lands. What was gathered before it
        # is dropped: a half-finished answer flagged grounded would read as reference data.
        if err.code != 429:
            raise
        return JSONResponse(status_code=503, content={"error": "model_busy", "billed": billed})
    finally:
        # The session holds the question, the earlier turns and every tool result, and the store
        # never drops one by itself: left there, each stays in memory until the instance stops.
        await run.session_service.delete_session(
            app_name=APP_NAME, user_id=body.user_id, session_id=session.id
        )

    answer = "".join(answer_parts).strip()
    return {
        "answer": answer,
        "tool_calls": tool_calls,
        # Grounded means a LOOKUP happened, not that some tool ran. The agent also has
        # local skill loaders, which read Markdown shipped in the package and by design
        # cannot reach drug data — so counting them here would mark an answer that
        # loaded a skill and then recited a severity from training data as reference
        # data, which is the exact failure this topology exists to prevent.
        "grounded": any(c["tool"] in CURATED_TOOLS for c in tool_calls),
        # The refusal has no lookup behind it, rightly, and states nothing about a medicine, so
        # the website does not call it unverified. Only the exact sentence: an answer that merely
        # opens with it could say anything after it, and stays flagged.
        "refused": answer == DECLINE,
    }
