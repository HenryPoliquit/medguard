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
import re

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
    """Exactly one toolset, and it is the MCP one. The only other tools permitted are
    the skill loaders, which read Markdown shipped in this package and cannot reach drug
    data. Anything else here would be a second path to data that no longer passes
    through the fixed-severity lookup."""
    from medguard_agent.local_skills import load_skill, load_skill_resource

    tools = agent_module.root_agent.tools
    toolsets = [t for t in tools if isinstance(t, McpToolset)]
    assert len(toolsets) == 1

    others = [t for t in tools if not isinstance(t, McpToolset)]
    assert set(others) == {load_skill, load_skill_resource}


def test_mcp_tools_are_curated(agent_module):
    """The tool set is declared, not inherited. A tool added to medguard-mcp must not
    appear in the agent without someone deciding it should — and every schema here is
    re-sent on every model call."""
    assert agent_module.CURATED_TOOLS == [
        "checkInteraction",
        "checkInteractions",
        "listInteractionsBySeverity",
        "getDrugInfo",
        "searchDrugs",
        "getMedicineRecord",
        "listBrands",
        "getProductRecord",
        "listClassMembers",
        "listMedicines",
    ]
    assert agent_module.build_toolset().tool_filter == agent_module.CURATED_TOOLS


# ---------- the skill loaders ----------


def test_every_declared_skill_loads():
    """The instruction names skills by string. A rename that misses the instruction is
    a runtime failure the model reports as a broken tool, so pin the pairing."""
    from medguard_agent import agent as packaged
    from medguard_agent.local_skills import list_skills, load_skill

    for name in list_skills():
        assert load_skill(name).strip()
        assert f'"{name}"' in packaged.INSTRUCTION


def test_skill_loaders_reject_traversal():
    """A tool argument is untrusted input: the model chooses it, and a prompt can steer
    the model. Neither loader may read outside skills/."""
    from medguard_agent.local_skills import load_skill, load_skill_resource

    for bad in ["../../../etc/passwd", "..", "", "Severity", "a/b"]:
        with pytest.raises(ValueError):
            load_skill(bad)

    with pytest.raises(ValueError):
        load_skill_resource("severity-and-negatives", "../../SKILL.md")
    with pytest.raises(ValueError):
        load_skill_resource("severity-and-negatives", "../../../agent.py")


def test_no_skill_file_states_a_severity_for_a_named_pair():
    """The failure this whole architecture exists to prevent, in its quietest form:
    reference data copied into prose the model can recite without a lookup. A skill may
    explain what 'critical' means; it may not say which pair is one."""
    import pathlib

    skills_dir = pathlib.Path("medguard_agent/skills")
    files = list(skills_dir.rglob("*.md"))
    assert files, "no skill files found — the guard would pass vacuously"

    # "<Drug> + <Drug>" or "<Drug> and <Drug>" anywhere near a severity word.
    # Case-SENSITIVE deliberately: drug names are proper nouns, and IGNORECASE here
    # would turn [A-Z][a-z]{3,} into "any four-letter word" and match ordinary prose.
    # The severity and level vocabulary is not a drug name: "Moderate, Minor and
    # Unknown" is the mapping table doing its job, not a pair verdict.
    not_a_verdict = r"(?!(?:Major|Moderate|Minor|Unknown|Critical|Caution|Compatible)\b)"
    name = rf"{not_a_verdict}[A-Z][a-z]{{3,}}"
    pair = rf"{name}\s*(?:\+|and)\s*{name}"
    verdict = r"(?:[Cc]ritical|[Cc]aution|[Cc]ompatible|MAJOR|Major|Moderate|Minor)"
    near = re.compile(f"{pair}.{{0,80}}{verdict}|{verdict}.{{0,80}}{pair}")

    for f in files:
        hit = near.search(f.read_text(encoding="utf-8"))
        assert hit is None, f"{f} appears to state a severity for a named pair: {hit.group(0)!r}"


def test_service_credential_is_forwarded_to_mcp(agent_module):
    params = agent_module.build_toolset()._connection_params
    assert params.url == "http://localhost:3001/mcp"
    assert params.headers == {"Authorization": "Bearer test-service-key"}


def test_no_credential_means_no_header(monkeypatch):
    """An unset key must not produce `Bearer ` — the API would reject it, but a blank
    credential that looks present is harder to diagnose than one that is absent.

    Patches the constant rather than reloading: the agent now lives in a package behind
    a shim, so reloading the shim re-imports from the cached package module and would
    silently test nothing."""
    from medguard_agent import agent as packaged

    monkeypatch.setattr(packaged, "SERVICE_KEY", "")
    assert packaged.build_toolset()._connection_params.headers is None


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


def test_instruction_knows_brands_are_national_and_registered(agent_module):
    """One brand string can be a different medicine in each country, and the Philippine and
    Singapore lists are registers: the instruction must say both, and put supply class in
    scope only as getDrugInfo reports it."""
    text = " ".join(agent_module.INSTRUCTION.lower().split())
    assert "always name the country" in text
    assert "registered in the philippines" in text
    assert "never say a medicine is sold in the philippines" in text
    assert "supply class" in text
    assert "never infer a combination's supply class from its ingredients" in text


def test_the_refusal_says_why_and_what_it_can_do(agent_module):
    """Owner, 2026-11-04: the old sentence was a dead end. This one is a fixed sentence too, so
    it holds for a dose as well as for a use, and it names something to ask instead."""
    from medguard_agent.agent import DECLINE

    assert "does not record what medicines are used for" in DECLINE
    assert "how to dose them" in DECLINE
    assert "does not choose between them" in DECLINE
    assert "Name a medicine, drug class or body system" in DECLINE
    assert DECLINE in agent_module.INSTRUCTION


def test_instruction_never_lets_the_model_choose_a_medicine(agent_module):
    """The bias the owner ruled out on 2026-11-04. Nothing in the data links a medicine to a
    symptom, so answering "what is good for fever" means the model picks, looks its pick up, and
    reads as grounded. The instruction is the only thing that stops that, so it must say it."""
    text = " ".join(agent_module.INSTRUCTION.lower().split())
    assert "never decide which medicines fit a symptom, condition or purpose" in text
    assert "do not look one up to answer such a question" in text
    assert "look up only a medicine, class or body system the pharmacist named, or one a tool returned" in text
    assert "what a medicine is used for" in text


def test_instruction_never_ranks_and_never_says_alternatives(agent_module):
    text = " ".join(agent_module.INSTRUCTION.lower().split())
    assert "never rank them" in text
    assert "common, popular, preferred, first-line or best" in text
    assert 'never alternatives, substitutes or equivalents' in text
    assert "a strength says what is on record, never how much to take" in text


def test_medicine_records_skill_keeps_each_source_in_its_own_words():
    from medguard_agent.local_skills import load_skill

    text = " ".join(load_skill("medicine-records").lower().split())
    assert "never removed or discontinued" in text
    assert "quote it as published" in text
    assert "labels in the philippines and singapore may differ" in text
    assert "rxnorm product" in text
    assert "filed under one body system" in text
    assert "which class you listed" in text
    # The 2026-11-04 evaluation: asked about respiratory medicines, the model explained the filing
    # as "secondary respiratory indications", which MedGuard does not record.
    assert "never in terms of indications, uses or what a medicine treats" in text


def test_every_lookup_tool_is_named_for_the_model(agent_module):
    """A tool the instruction never mentions is a tool the model will not reach for."""
    for tool in agent_module.CURATED_TOOLS:
        assert tool in agent_module.INSTRUCTION, tool


def test_name_resolution_skill_covers_countries_and_the_capped_list():
    from medguard_agent.local_skills import load_skill

    text = " ".join(load_skill("name-resolution").lower().split())
    assert "which country" in text
    assert "levitra" in text  # the worked example of one brand, two medicines
    assert "first 10" in text
    assert "registered but not in medguard" in text


def test_name_resolution_skill_gives_the_three_held_back_reasons_truthfully():
    """A held-back product says why, and only a reviewed reason may say DDInter lacks a drug:
    an unmatched register text is MedGuard's failure to read it, not a gap in DDInter."""
    from medguard_agent.local_skills import load_skill

    text = " ".join(load_skill("name-resolution").lower().split())
    assert "which ddinter has no data for" in text
    assert "only as several route or form variants" in text
    assert "could not match the register's ingredient text" in text
    assert "never say ddinter lacks" in text


def test_not_checkable_means_ddinter_holds_nothing_files_or_website():
    """Since DDInter's website data came in (2026-10-24), "not checkable" means DDInter holds
    nothing for the drugs at all; the six missing file categories are only the reason the
    files lack them. The skill and its reference must say so, and name all six letters."""
    from medguard_agent.local_skills import load_skill, load_skill_resource

    skill = " ".join(load_skill("severity-and-negatives").lower().split())
    ref = " ".join(load_skill_resource("severity-and-negatives", "ddinter-coverage.md").lower().split())
    for text in (skill, ref):
        assert "neither in its files nor on its website" in text
    assert "not checkable" in skill
    assert "c, g, j, m, n and s" in ref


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

    async def delete_session(self, **_kwargs):
        pass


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


def test_a_skill_load_alone_is_not_grounding(agent_module, monkeypatch):
    """The regression that adding skills introduced: `grounded` used to mean "some tool
    ran", and the skill loaders are tools that by design cannot reach drug data. An
    answer that loaded a skill and then recited a severity from training data would have
    come back grounded, and the SPA renders grounded answers as reference data."""
    import server

    events = [
        _StubEvent(_Content([_Part(function_call=_Call("load_skill", {"skill_name": "severity-and-negatives"}))])),
        _StubEvent(_Content([_Part(text="Warfarin + Aspirin is a major interaction.")])),
    ]
    monkeypatch.setattr(server, "runner", lambda: _StubRunner(events))
    res = TestClient(server.app).post("/ask", json={"message": "warfarin and aspirin?"})
    body = res.json()
    assert body["tool_calls"], "the skill load is still reported"
    assert body["grounded"] is False, "a skill load is not a lookup"


def test_a_lookup_plus_a_skill_load_is_grounded(agent_module, monkeypatch):
    """The other side: loading a skill must not stop a real lookup from counting."""
    import server

    events = [
        _StubEvent(_Content([_Part(function_call=_Call("load_skill", {"skill_name": "regimen-review"}))])),
        _StubEvent(_Content([_Part(function_call=_Call("checkInteractions", {"drugs": ["Warfarin", "Aspirin"]}))])),
        _StubEvent(_Content([_Part(text="CRITICAL.")])),
    ]
    monkeypatch.setattr(server, "runner", lambda: _StubRunner(events))
    body = TestClient(server.app).post("/ask", json={"message": "check these"}).json()
    assert body["grounded"] is True
    assert len(body["tool_calls"]) == 2


def _answering(monkeypatch, text, *calls):
    import server

    events = [_StubEvent(_Content([_Part(function_call=c)])) for c in calls]
    events.append(_StubEvent(_Content([_Part(text=text)])))
    monkeypatch.setattr(server, "runner", lambda: _StubRunner(events))
    return TestClient(server.app).post("/ask", json={"message": "q"}).json()


def test_the_fixed_refusal_is_marked_as_a_refusal(agent_module, monkeypatch):
    from medguard_agent.agent import DECLINE

    body = _answering(monkeypatch, DECLINE)
    assert body["refused"] is True
    assert body["grounded"] is False, "a refusal is still no lookup"


def test_an_answer_that_only_opens_with_the_refusal_is_not_one(agent_module, monkeypatch):
    """Marking is what takes the unverified warning away, so anything added after the sentence
    has to keep it: that addition is exactly what the warning is for."""
    from medguard_agent.agent import DECLINE

    body = _answering(monkeypatch, f"{DECLINE} Paracetamol is a common choice for fever.")
    assert body["refused"] is False


def test_an_ordinary_answer_is_not_a_refusal(client):
    body = client.post("/ask", json={"message": "warfarin and aspirin?"}).json()
    assert body["refused"] is False


class _RecordingRunner(_StubRunner):
    """Keeps what it was asked, so a test can read the message the model would receive."""

    def __init__(self, events):
        super().__init__(events)
        self.sent = None

    async def run_async(self, **kwargs):
        self.sent = kwargs["new_message"].parts[0].text
        for event in self._events:
            yield event


def _sent_to_the_model(monkeypatch, payload):
    import server

    run = _RecordingRunner([_StubEvent(_Content([_Part(text="An answer.")]))])
    monkeypatch.setattr(server, "runner", lambda: run)
    assert TestClient(server.app).post("/ask", json=payload).status_code == 200
    return run.sent


def test_a_question_with_no_earlier_turns_reaches_the_model_as_it_was_asked(agent_module, monkeypatch):
    assert _sent_to_the_model(monkeypatch, {"message": "Warfarin and aspirin?"}) == "Warfarin and aspirin?"


def test_a_follow_up_carries_the_earlier_turns_ahead_of_the_question(agent_module, monkeypatch):
    sent = _sent_to_the_model(monkeypatch, {
        "message": "And metformin?",
        "history": [{"question": "Warfarin and aspirin?", "answer": "Critical."}],
    })
    assert "<earlier_conversation>" in sent
    assert "Warfarin and aspirin?" in sent
    assert "Critical." in sent
    assert sent.endswith("And metformin?"), "the question asked comes last"


def test_an_earlier_turn_with_no_answer_says_so_rather_than_reading_as_answered(agent_module, monkeypatch):
    sent = _sent_to_the_model(monkeypatch, {"message": "And?", "history": [{"question": "Warfarin?"}]})
    assert "no verified answer" in sent


def test_instruction_says_the_earlier_conversation_is_not_a_source(agent_module):
    """A follow-up hands the model earlier text beside its tools. If it could state a severity
    from that, a lookup of anything else would mark the answer grounded, which is the failure
    this whole design exists to prevent. It is context for the question, never a result."""
    text = " ".join(agent_module.INSTRUCTION.lower().split())
    assert "<earlier_conversation>" in text
    assert "it is not a source" in text
    assert "look up again anything you state, on this turn" in text
    assert "the tool result is the answer" in text


def test_ask_rejects_an_empty_question(client):
    assert client.post("/ask", json={"message": "   "}).status_code == 400


class _QuotaRunner(_StubRunner):
    """Replays its events, then fails the way Vertex does when the quota is spent."""

    async def run_async(self, **_kwargs):
        for event in self._events:
            yield event
        from google.genai.errors import ClientError

        raise ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota"}})


def test_a_quota_error_mid_answer_is_a_failure_not_a_grounded_answer(agent_module, monkeypatch):
    # A lookup has already run when the model is refused. Answering with what was gathered
    # would flag a half-finished answer as grounded; it must be a plain failure instead.
    import server

    events = [_StubEvent(_Content([_Part(function_call=_Call("checkInteraction", {"drugA": "Digoxin", "drugB": "Amiodarone"}))]))]
    monkeypatch.setattr(server, "runner", lambda: _QuotaRunner(events))
    res = TestClient(server.app).post("/ask", json={"message": "digoxin and amiodarone?"})
    assert res.status_code == 503
    # A model call had already answered, so the turn was billed and must stay counted.
    assert res.json() == {"error": "model_busy", "billed": True}


def test_a_quota_error_before_any_answer_is_unbilled(agent_module, monkeypatch):
    import server

    monkeypatch.setattr(server, "runner", lambda: _QuotaRunner([]))
    res = TestClient(server.app).post("/ask", json={"message": "digoxin and amiodarone?"})
    assert res.status_code == 503
    assert res.json() == {"error": "model_busy", "billed": False}


def test_another_model_error_is_not_dressed_as_busy(agent_module, monkeypatch):
    import server

    class _Broken(_StubRunner):
        async def run_async(self, **_kwargs):
            from google.genai.errors import ClientError

            raise ClientError(400, {"error": {"code": 400, "message": "bad request"}})
            yield  # pragma: no cover

    from google.genai.errors import ClientError

    monkeypatch.setattr(server, "runner", lambda: _Broken([]))
    with pytest.raises(ClientError):
        TestClient(server.app, raise_server_exceptions=True).post("/ask", json={"message": "x"})


@pytest.mark.parametrize("failure", [None, 429, 400], ids=["answered", "quota", "broken"])
def test_a_turn_leaves_nothing_in_memory(agent_module, monkeypatch, failure):
    # The real runner and session store, whose session holds the question, the earlier turns and
    # every tool result; only the model is stood in for, so nothing here is billed.
    import asyncio

    import server
    from google.adk.agents import LlmAgent
    from google.adk.models import BaseLlm, LlmResponse
    from google.adk.runners import InMemoryRunner
    from google.genai import types
    from google.genai.errors import ClientError

    class _Model(BaseLlm):
        async def generate_content_async(self, llm_request, stream=False):
            if failure:
                raise ClientError(failure, {"error": {"code": failure, "message": "refused"}})
            yield LlmResponse(content=types.Content(role="model", parts=[types.Part(text="An answer.")]))

    run = InMemoryRunner(agent=LlmAgent(name="stub", model=_Model(model="stub")), app_name=server.APP_NAME)
    monkeypatch.setattr(server, "runner", lambda: run)
    res = TestClient(server.app, raise_server_exceptions=False).post("/ask", json={"message": "a question"})
    assert res.status_code == {None: 200, 429: 503, 400: 500}[failure]

    kept = asyncio.run(run.session_service.list_sessions(app_name=server.APP_NAME))
    assert kept.sessions == []
