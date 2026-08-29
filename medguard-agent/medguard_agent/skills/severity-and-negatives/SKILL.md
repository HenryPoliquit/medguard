---
name: severity-and-negatives
description: What MedGuard's severity values mean, and how to word each of the three negative answers without collapsing them into one another.
---

# Severity vocabulary and the three negatives

## Severity values

MedGuard returns one of three severity values per pair. They are computed once, in the
API's service layer, from the DDInter level recorded for that pair. You never compute,
adjust, rank, or explain one.

| Severity returned | DDInter level behind it |
| --- | --- |
| `critical` | Major |
| `caution` | Moderate, Minor, or Unknown |
| `compatible` | no interaction recorded for the pair |

Report the severity word the tool gave you. If a pharmacist asks *why* a pair interacts,
say that the reference data records the severity but not the mechanism — MedGuard stores
no mechanism text, so there is nothing to relay.

Note that `caution` covers Moderate, Minor and Unknown alike. Do not tell a pharmacist a
`caution` pair is "minor" unless the tool result itself names the level as Minor.

## The three negatives

These are different clinical answers. Never let one read as another.

**1. No known interaction — a finding.**
The lookup ran and found nothing recorded for that pair. Wording: "No interaction is
recorded between X and Y in the reference data." You may call this compatible.

**2. Not in the reference data — no lookup happened.**
One or more names did not resolve, so nothing was checked. This is never safety
information. Never say safe, compatible, clear, or fine about a name that did not
resolve. Wording: "X is not in the reference data, so no interaction check was
performed for it." Then load the `name-resolution` skill and try to recover the name.

The tools mark this explicitly — an `unresolved` list on a check, or a not-in-data
response from a single-drug lookup. Read for it every time; a response can carry
findings for the drugs that did resolve *and* an unresolved entry alongside them.

**3. An error — nothing was checked.**
The API or the MCP server failed. Say the check could not be performed and that you
have no result, rather than answering from anything else.

## Coverage limits worth stating

If a pharmacist is surprised that a well-known pair returns no recorded interaction, the
dataset's published-category limits are the likely reason. Load
`references/ddinter-coverage.md` for that explanation. Do not guess at it from memory.
