"""Invariant tests for the MedGuard agent.

These pin the properties the architecture depends on, not the model's wording. No test
here calls a model: a live Gemini call is neither deterministic nor free, and the things
worth guarding are structural — that the agent has no data path except MCP, that it
carries the service credential to it, and that the instruction still forbids the two
failures the whole design exists to prevent (inventing a severity, and reporting an
unlooked-up drug as safe).
"""

import importlib
import os

import pytest
from fastapi.testclient import TestClient
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset


@pytest.fixture(scope="module")
def agent_module():
    os.environ["MEDGUARD_SERVICE_KEY"] = "test-service-key"
    os.environ["MEDGUARD_MCP_URL"] = "http://localhost:3001/mcp"
    import agent

    return importlib.reload(agent)


def test_mcp_is_the_only_data_path(agent_module):
    """One toolset, and it is the MCP one. A local tool here would be a second path
    to data that no longer passes through the fixed-severity lookup."""
    tools = agent_module.root_agent.tools
    assert len(tools) == 1
    assert isinstance(tools[0], McpToolset)


def test_service_credential_is_forwarded_to_mcp(agent_module):
    params = agent_module.build_toolset()._connection_params
    assert params.url == "http://localhost:3001/mcp"
    assert params.headers == {"Authorization": "Bearer test-service-key"}


def test_no_credential_means_no_header(monkeypatch):
    """An unset key must not produce `Bearer ` — the API would reject it, but a blank
    credential that looks present is harder to diagnose than one that is absent."""
    monkeypatch.setenv("MEDGUARD_SERVICE_KEY", "")
    import agent

    reloaded = importlib.reload(agent)
    assert reloaded.build_toolset()._connection_params.headers is None


def test_instruction_forbids_generating_severity(agent_module):
    text = agent_module.INSTRUCTION.lower()
    assert "never infer, estimate, adjust or explain a severity" in text
    assert "fixed lookups" in text


def test_instruction_keeps_the_three_negatives_distinct(agent_module):
    # Collapsed, because the instruction is hard-wrapped and the phrases straddle lines.
    text = " ".join(agent_module.INSTRUCTION.lower().split())
    assert "no known interaction" in text
    assert "not in the reference data" in text
    assert "never report it as safe, compatible, or free of risk" in text
    assert "an error means the api failed" in text


def test_instruction_prefers_the_regimen_tool(agent_module):
    """A model that fans out pairwise instead of calling checkInteractions is the
    predictable and expensive failure, so the instruction has to name the preference."""
    assert "checkInteractions for a regimen" in agent_module.INSTRUCTION


# ---------- the HTTP front ----------


class _StubEvent:
    def __init__(self, content):
        self.content = content


class _Part:
    def __init__(self, text=None, function_call=None):
        self.text = text
        self.function_call = function_call


class _Content:
    def __init__(self, parts):
        self.parts = parts


class _Call:
    def __init__(self, name, args):
        self.name = name
        self.args = args


class _StubSession:
    id = "s1"


class _StubSessionService:
    async def create_session(self, **_kwargs):
        return _StubSession()


class _StubRunner:
    """Stands in for InMemoryRunner. Replays a fixed event stream so the response
    assembly can be tested without a model."""

    def __init__(self, events):
        self._events = events
        self.session_service = _StubSessionService()

    async def run_async(self, **_kwargs):
        for event in self._events:
            yield event


@pytest.fixture
def client(agent_module, monkeypatch):
    import server

    events = [
        _StubEvent(_Content([_Part(function_call=_Call("checkInteraction", {"drugA": "Warfarin", "drugB": "Aspirin"}))])),
        _StubEvent(_Content([_Part(text="Warfarin + Aspirin: CRITICAL (DDInter level: Major).")])),
    ]
    monkeypatch.setattr(server, "runner", lambda: _StubRunner(events))
    return TestClient(server.app)


def test_ask_returns_the_answer_and_the_lookups_behind_it(client):
    res = client.post("/ask", json={"message": "Can warfarin be given with aspirin?"})
    assert res.status_code == 200
    body = res.json()
    assert "CRITICAL" in body["answer"]
    assert body["tool_calls"] == [
        {"tool": "checkInteraction", "args": {"drugA": "Warfarin", "drugB": "Aspirin"}}
    ]
    assert body["grounded"] is True


def test_ask_rejects_an_empty_question(client):
    assert client.post("/ask", json={"message": "   "}).status_code == 400
