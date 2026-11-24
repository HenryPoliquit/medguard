# Consistency sweep (2026-11-24)

The owner asked for every statement that no longer matches the system to be noted and fixed.
Dated plans, specs and audits are records of their own time and were left as written; where one
is still read as current (the 20 September blocker list), a dated note was added instead.
Statements were checked against the code, the schema and the committed data, not against other
documents.

## Found and fixed

| # | Where | Said | True | Fix |
|---|---|---|---|---|
| 1 | `medguard-agent/medguard_agent/agent.py` | "Three negative answers exist": no known interaction, not in the reference data, an error | Four: "not checkable" is missing, though the `severity-and-negatives` skill and every other layer have it | Lists the four, wording matching the skill |
| 2 | `medguard-mcp/src/server.js` | `DDInter level: Unknown` in a pair line, and `caution/Unknown` in a list | The website calls DDInter's Unknown "Not graded" (owner, 2026-10-26) | `Unknown, not graded` and `caution/not graded`; three tests changed, one added |
| 3 | Privacy page | Stores the email and whether the account has professional access | `app_users` also keeps `created_at` and `last_seen_at` | Says it keeps when the account was created and last used |
| 4 | Privacy page | Says what a sent photo keeps | The administrator sees the sender's name, profession and licence number while it waits | Says so |
| 5 | Privacy page | "MedGuard keeps no hidden copies" | The database exports in `gs://medguard-501507-db-backups` (`deployments.md`, Backups) keep deleted rows, with no lifecycle rule | Says a backup is the one copy that outlives a deletion, and why |
| 6 | About page | openFDA labels "retrieved October 2026" | Harvested 2026-11-01 | November 2026 |
| 7 | About page | No credit for ATC codes | They are the WHO Collaborating Centre's classification, via RxClass | A credit line, and the test that every source is credited now names it |
| 8 | `medguard-api/CLAUDE.md` | "279 names on 232 drugs (65 hand-seeded)"; "There are THREE negatives" | 282 names on 233 drugs, 68 hand-seeded (counted from the two alias files); four negatives across the layers | Corrected; the fourth is named as the MCP's |
| 9 | `docs/audit/report-notes.md` | Photo contributions "Not released" | Released 2026-11-14 (main 8f06227, PR #122) | Marked released, the original kept |
| 10 | `docs/audit/report-notes.md` | "Retake the screenshots in `docs/report/`" | The report has no screenshots, only four diagrams | Says to take new ones |
| 11 | `docs/audit/2026-09-20-audit.md` §4 | Sign-up disabled is what keeps the Firebase key safe; there is no `LICENSE` | Patients sign themselves up since 2026-10-27; the key is safe because a new account is a patient and data routes need the service key or professional access. `LICENSE` added today | A dated "superseded" note; the referrer restriction is still owed |
| 12 | `docs/audit/README.md` | Indexed nothing after 2026-10-25 but two entries | 21 records from 2026-10-26 to 2026-11-14 | All indexed |

Fixed earlier the same day in PR #126: the READMEs (Supabase, the Auth emulator, a `/mcp` route on
the API, a deferred chat, "no local tools", 1,939 drugs) and the MCP README's `npx -y medguard-mcp`.

## Not live yet

Items 1 to 7 change the website, the MCP server and the agent, so live keeps the old words until a
release. **Item 1 changes the agent's instruction, and the agent's notes say the grounding
evaluation must be re-run when it does**: 34 billed turns, the owner's call.

## Found, not fixed

- The database exports have no lifecycle rule, so a deleted medicine list survives in every export
  taken while it existed. Privacy now says a backup outlives a deletion; a rule (for example,
  delete after 30 days) would bound how long. The owner's call.
- `medguard-api/db/data/README.md` says 513 keys were reviewed absent of 1,550, and
  `report-notes.md` says 529; they may be two dates. Not checked.
