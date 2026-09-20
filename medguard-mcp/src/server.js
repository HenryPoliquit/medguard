import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { NotFoundError } from './client.js';

// Builds an MCP server over a MedGuard REST client. Every tool is a projection of a
// REST endpoint — this package holds no database handle and writes no SQL, so it can
// only relay a severity, never produce one. That makes "severity is a fixed lookup,
// never model-generated" a property of the deployment topology rather than a rule
// somebody has to remember.
//
// NOTHING in this file may compute, default, or re-map a severity value. If that
// ever becomes tempting, the change belongs in the API's service layer instead.
//
// A fresh server is built per request (stateless transport), closing over a client
// bound to that request's credential.

// Every MedGuard tool is a read-only reference lookup — nothing here writes. Saying
// so lets a client treat them as safe without inferring it from the description.
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

// One place that phrases the "we never looked this up" answer, so all four
// interaction-aware tools refuse identically. The word "compatible" must not appear:
// the caller is a model, and it relays whichever word it is handed.
function unresolvedText(names) {
  return `Not in the reference data: ${names.join(', ')}. No interaction lookup was performed for `
    + `${names.length === 1 ? 'it' : 'them'}, so nothing can be said about `
    + `${names.length === 1 ? 'that drug' : 'those drugs'} — this is NOT a finding of compatibility, `
    + 'safety, or absence of risk. Check the spelling with searchDrugs, or confirm the drug is '
    + 'covered by DDInter 2.0.';
}

// The THIRD negative, phrased once for the same reason as the second: a model relays
// whichever word it is handed, and this one looks exactly like a clean result. DDInter
// publishes no bulk file for ATC C, J, M or N, so when BOTH drugs of a pair sit inside
// those categories no file that could have carried the pair was ever downloaded. The
// absence is evidence of nothing. Neither "compatible" nor "no known interaction" may
// appear here: both are findings, and this is the absence of one.
function unpublishedText(pairs) {
  const listed = pairs.map((p) => `${p.drug_1} + ${p.drug_2}`).join('; ');
  return `NOT CHECKABLE (${listed}): DDInter publishes no data file for the ATC categories `
    + 'both of these drugs belong to (it ships eight of the fourteen, omitting '
    + 'cardiovascular, genito-urinary, systemic anti-infective, musculoskeletal, nervous '
    + 'system and sensory organs), so no interaction lookup of this pair was possible. The absence of a '
    + 'result here is NOT a finding of compatibility, safety, or absence of risk. Consult '
    + 'another reference for this pair.';
}

// An upstream failure must read as a failure, never as an absence of findings. A
// model handed a bare empty result will summarise it as "nothing found", which for
// an interaction checker is the dangerous direction.
function upstreamError(err) {
  return {
    isError: true,
    content: [{
      type: 'text',
      text: `The MedGuard reference API could not be reached or refused the request: ${err.message}. `
        + 'No lookup was performed — do not interpret this as a finding of any kind.',
    }],
  };
}

function buildMcpServer(client) {
  const server = new McpServer(
    { name: 'medguard', version: '1.0.0' },
    {
      // Every rule that applies to more than one tool lives HERE, once. The tool
      // descriptions used to repeat this paragraph four times, which is paid on every
      // single turn; instructions are sent once per session. Tools keep only a short
      // pointer plus whatever is specific to them.
      instructions:
        'MedGuard is a professional drug-interaction reference for pharmacists. Results are ' +
        'fixed lookups against published data (DDInter 2.0), not generated clinical advice: ' +
        'report only what the tools return and never infer a severity one did not give you.\n' +
        'Four negative results, never interchangeable:\n' +
        '1. "no known interaction" — a finding from the data; the pair is compatible.\n' +
        '2. "not in the reference data" — NO lookup happened. Never report it as safe, ' +
        'compatible, or free of risk. Use searchDrugs to resolve the spelling, then retry.\n' +
        '3. "not checkable" — both drugs sit in the six ATC categories DDInter publishes no ' +
        'file for, ' +
        'so the pair could not be looked up at all. It resembles result 1 and means result 2: ' +
        'report the gap, never an all-clear.\n' +
        '4. an error — the API failed. Nothing was checked; say so rather than answering.\n' +
        'listInteractionsBySeverity is paged and returns a capped page, never the full set; ' +
        'read its total before treating a page as complete.',
    }
  );

  server.registerTool(
    'checkInteraction',
    {
      title: 'Check two drugs for an interaction',
      description:
        'Interaction between exactly TWO drugs (name, generic, or brand). Returns the ' +
        'fixed-lookup severity, "no known interaction" (compatible), or "not in the reference ' +
        'data" — which is NOT compatibility. ' +
        'Use checkInteractions for 3+ drugs; listInteractionsBySeverity for everything one drug hits.',
      inputSchema: {
        drugA: z.string(),
        drugB: z.string(),
      },
      annotations: READ_ONLY,
    },
    async ({ drugA, drugB }) => {
      let res;
      try {
        res = await client.checkInteractions([drugA, drugB]);
      } catch (err) {
        return upstreamError(err);
      }
      const unresolved = res.unresolved || [];
      if (unresolved.length) {
        return {
          content: [{ type: 'text', text: unresolvedText(unresolved) }],
          structuredContent: { unresolved },
        };
      }
      const row = (res.data || [])[0];
      if (!row) {
        // Order matters: an unpublishable pair reaches this branch looking identical to a
        // genuine all-clear, so it is checked first.
        const unpublished = res.unpublished || [];
        if (unpublished.length) {
          return {
            content: [{ type: 'text', text: unpublishedText(unpublished) }],
            structuredContent: { unpublished },
          };
        }
        return {
          content: [{ type: 'text', text: `No known interaction between ${drugA} and ${drugB} (compatible).` }],
        };
      }
      // No mechanism: DDInter's export carries none, so the API stopped projecting a
      // column that was NULL on all 138,628 rows.
      const text = `${row.drug_1} + ${row.drug_2}: ${row.severity.toUpperCase()} (DDInter level: ${row.level}).`;
      return { content: [{ type: 'text', text }], structuredContent: row };
    }
  );

  server.registerTool(
    'checkInteractions',
    {
      title: 'Cross-check a whole regimen',
      description:
        'Cross-check a LIST of drugs (2-25) against each other in one call — use this for a ' +
        'patient regimen rather than calling checkInteraction per pair. Returns every known pair ' +
        'with its severity; pairs not returned have no known interaction UNLESS listed as not ' +
        'checkable, which means DDInter publishes nothing for them. Also reports drugs in ' +
        'the set that share an ATC class, which is a shared classification and NOT an ' +
        'interaction: it carries no severity, so never give it one. ' +
        'Any name reported unresolved was never looked up, so the regimen is NOT fully checked.',
      inputSchema: {
        drugs: z.array(z.string().min(1)).min(2).max(25),
      },
      annotations: READ_ONLY,
    },
    async ({ drugs }) => {
      let res;
      try {
        res = await client.checkInteractions(drugs);
      } catch (err) {
        return upstreamError(err);
      }
      const interactions = res.data || [];
      const unresolved = res.unresolved || [];
      const duplications = res.duplications || [];
      const unpublished = res.unpublished || [];
      const critical = interactions.filter((r) => r.severity === 'critical');
      const caution = interactions.filter((r) => r.severity !== 'critical');
      const pair = (r) => `${r.drug_1} + ${r.drug_2} (DDInter level: ${r.level})`;

      // Criticals first and named explicitly — a model summarising a long list should
      // not have to infer which findings matter most.
      const lines = [
        `Checked ${drugs.length - unresolved.length} of ${drugs.length} drugs: `
          + `${interactions.length} known interaction(s) — ${critical.length} critical, ${caution.length} caution.`,
      ];
      if (critical.length) lines.push(`CRITICAL: ${critical.map(pair).join('; ')}.`);
      if (caution.length) lines.push(`CAUTION: ${caution.map(pair).join('; ')}.`);
      if (!interactions.length && !unresolved.length && !unpublished.length) {
        lines.push('No recorded interaction among these drugs (compatible).');
      }
      // Before the shared-class and unresolved notes: this is the one a reader is most
      // likely to mistake for an all-clear.
      if (unpublished.length) lines.push(unpublishedText(unpublished));
      // A separate kind of finding, so it is phrased so a model cannot fold it into the
      // interaction list or attach a severity to it. Sharing a class is not an interaction.
      if (duplications.length) {
        lines.push(
          `SAME CLASS (not an interaction, and not graded): ${
            duplications.map((d) => `${d.drugs.join(' + ')} are both ${d.class_name} (${d.atc_code})`).join('; ')
          }. Report this as a shared classification only.`
        );
      }
      // Always last, so it is the note the model ends on.
      if (unresolved.length) lines.push(unresolvedText(unresolved));

      return {
        content: [{ type: 'text', text: lines.join(' ') }],
        structuredContent: {
          count: interactions.length,
          criticalCount: critical.length,
          cautionCount: caution.length,
          interactions,
          duplications,
          unpublished,
          unresolved,
        },
      };
    }
  );

  server.registerTool(
    'searchDrugs',
    {
      title: 'Find drugs by partial name',
      description:
        'Resolve a partial or misspelled name to the canonical names the other tools accept. ' +
        'The recovery path when a tool reports a drug is not in the reference data. ' +
        'IDENTITY only — no interaction or severity data, and not a safety check.',
      inputSchema: {
        q: z.string().min(1).describe('Partial name, generic, or brand'),
        limit: z.number().int().min(1).max(25).optional().describe('default 10'),
      },
      annotations: READ_ONLY,
    },
    async ({ q, limit }) => {
      let res;
      try {
        res = await client.searchDrugs(q, limit || 10);
      } catch (err) {
        return upstreamError(err);
      }
      const rows = res.data || [];
      if (!rows.length) {
        return {
          content: [{ type: 'text', text: `No drug in the reference data matches "${q}".` }],
          structuredContent: { count: 0, drugs: [] },
        };
      }
      const text = rows
        .map((r) => {
          const hit = r.matched_brand || r.matched_alias;
          return hit ? `${hit} -> ${r.drug_name}` : r.drug_name;
        })
        .join('; ');
      return {
        content: [{ type: 'text', text: `${rows.length} match(es) for "${q}": ${text}.` }],
        structuredContent: { count: rows.length, drugs: rows },
      };
    }
  );

  server.registerTool(
    'getDrugInfo',
    {
      title: 'Get one drug’s identity and class',
      description:
        'Identity of ONE drug already known by name, generic, or brand: resolved generic/brand ' +
        'names and ATC class tags. No interaction data. Use searchDrugs for a partial name.',
      inputSchema: { name: z.string().describe('Name, generic, or brand') },
      annotations: READ_ONLY,
    },
    async ({ name }) => {
      let res;
      try {
        res = await client.getDrug(name);
      } catch (err) {
        // A 404 here is an answer, not a failure: the drug simply isn't on file.
        if (err instanceof NotFoundError) {
          return { content: [{ type: 'text', text: `No drug found matching "${name}".` }] };
        }
        return upstreamError(err);
      }
      const drug = res.data;
      const classNames = (drug.classes || []).map((c) => `${c.class_name} (${c.atc_code})`).join('; ') || 'none on file';
      const brands = (drug.brand_names || []).join(', ') || 'none on file';
      const text = `${drug.drug_name} — generic: ${drug.generic_name || 'n/a'}; brands: ${brands}; classes: ${classNames}.`;
      return { content: [{ type: 'text', text }], structuredContent: drug };
    }
  );

  server.registerTool(
    'listInteractionsBySeverity',
    {
      title: 'Count and list what one drug interacts with',
      description:
        'Totals plus a CAPPED page of what ONE drug interacts with, most-severe-first, ' +
        'optionally filtered to critical or caution. Always returns the full total and the ' +
        'critical/caution split, so ask this to find out HOW MANY without paging. ' +
        'The rows are one page (default 20, max 200) — never assume they are the whole set; ' +
        'use offset for more. To check a specific combination use checkInteraction or ' +
        'checkInteractions, which is far cheaper than paging this.',
      inputSchema: {
        drug: z.string().describe('Name, generic, or brand'),
        level: z.enum(['critical', 'caution']).optional(),
        limit: z.number().int().min(1).max(200).optional().describe('default 20'),
        offset: z.number().int().min(0).optional().describe('for paging'),
      },
      annotations: READ_ONLY,
    },
    async ({ drug, level, limit, offset }) => {
      let res;
      try {
        res = await client.listForDrug(drug, { severity: level, limit, offset });
      } catch (err) {
        // The API answers 404 for a drug absent from the dataset. That is precisely
        // the not-in-reference-data case, and it must NOT surface as an error — an
        // error would invite the model to retry or to hedge, rather than report it.
        if (err instanceof NotFoundError) {
          return {
            content: [{ type: 'text', text: unresolvedText([drug]) }],
            structuredContent: { unresolved: [drug] },
          };
        }
        return upstreamError(err);
      }

      const rows = res.data || [];
      const counts = res.counts || { critical: 0, caution: 0 };
      const total = res.total ?? rows.length;
      const from = res.offset || 0;

      if (!total) {
        return {
          content: [{ type: 'text', text: `${drug}: no interactions on record${level ? ` at severity ${level}` : ''}.` }],
          structuredContent: { total: 0, counts, shown: [] },
        };
      }

      // Lead with the totals — for most questions ("does Warfarin interact with much?")
      // that IS the answer, and it costs a line instead of hundreds of rows.
      const head = `${drug}: ${total} interaction(s) on record`
        + `${level ? ` at severity ${level}` : ` — ${counts.critical} critical, ${counts.caution} caution`}.`;

      // State the cap explicitly. A silently truncated list is worse than a long one:
      // the model would treat 20 of 864 as exhaustive and reason from it.
      const range = `Showing ${rows.length} of ${total}, most severe first`
        + `${from ? `, from offset ${from}` : ''}`
        + `${from + rows.length < total ? ` — use offset ${from + rows.length} for more` : ''}.`;

      const list = rows
        .map((r) => `${r.drug} (${r.severity}/${r.level}${r.class_atc ? `, ${r.class_atc}` : ''})`)
        .join('; ');

      return {
        content: [{ type: 'text', text: `${head} ${range} ${list}.` }],
        // Mirrors the text and nothing more. Clients disagree about which field
        // reaches the model, so both must carry the answer and both must stay small.
        structuredContent: { total, counts, offset: from, shown: rows },
      };
    }
  );

  return server;
}

export { buildMcpServer };