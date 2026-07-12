const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { z } = require('zod');
const { getDrug } = require('../services/drugs');
const { checkPair, listForDrug } = require('../services/interactions');

// Builds an MCP server exposing the SAME service functions the REST API uses —
// no reimplementation. Severity is a fixed lookup from published DDInter data,
// never generated advice; tool output reflects only what the lookup returns.
//
// A fresh server is built per request (stateless transport), closing over the
// request's pg handle.
function buildMcpServer(pg) {
  const server = new McpServer(
    { name: 'medguard', version: '1.0.0' },
    {
      instructions:
        'MedGuard is a professional drug-interaction reference for pharmacists. ' +
        'All results are fixed lookups against published data (DDInter 2.0); they are ' +
        'not generated clinical advice. Report only what the tools return.',
    }
  );

  server.registerTool(
    'checkInteraction',
    {
      description:
        'Look up the known interaction between two drugs (by name, generic, or brand). ' +
        'Returns the fixed-lookup severity (critical/caution) or reports no known interaction (compatible).',
      inputSchema: {
        drugA: z.string().describe('First drug name'),
        drugB: z.string().describe('Second drug name'),
      },
    },
    async ({ drugA, drugB }) => {
      const row = await checkPair(pg, drugA, drugB);
      if (!row) {
        return {
          content: [{ type: 'text', text: `No known interaction between ${drugA} and ${drugB} (compatible).` }],
        };
      }
      const text = `${row.drug_1} + ${row.drug_2}: ${row.severity.toUpperCase()} (DDInter level: ${row.level}).`
        + (row.mechanism ? ` Mechanism: ${row.mechanism}.` : '');
      return { content: [{ type: 'text', text }], structuredContent: row };
    }
  );

  server.registerTool(
    'getDrugInfo',
    {
      description:
        'Get reference info for a drug (by name, generic, or brand): resolved generic/brand names and ATC drug-class tags.',
      inputSchema: { name: z.string().describe('Drug name, generic, or brand') },
    },
    async ({ name }) => {
      const drug = await getDrug(pg, name);
      if (!drug) return { content: [{ type: 'text', text: `No drug found matching "${name}".` }] };
      const classNames = drug.classes.map((c) => `${c.class_name} (${c.atc_code})`).join('; ') || 'none on file';
      const brands = (drug.brand_names || []).join(', ') || 'none on file';
      const text = `${drug.drug_name} — generic: ${drug.generic_name || 'n/a'}; brands: ${brands}; classes: ${classNames}.`;
      return { content: [{ type: 'text', text }], structuredContent: drug };
    }
  );

  server.registerTool(
    'listInteractionsBySeverity',
    {
      description:
        'List all interactions for a drug, optionally filtered to a severity level (critical/caution). ' +
        'Drugs with no stored interaction are simply absent (compatible).',
      inputSchema: {
        drug: z.string().describe('Drug name, generic, or brand'),
        level: z.enum(['critical', 'caution']).optional().describe('Severity filter'),
      },
    },
    async ({ drug, level }) => {
      const rows = await listForDrug(pg, drug, level);
      const summary = `${rows.length} interaction(s) for ${drug}${level ? ` at severity ${level}` : ''}.`;
      return { content: [{ type: 'text', text: summary }], structuredContent: { count: rows.length, interactions: rows } };
    }
  );

  return server;
}

module.exports = { buildMcpServer };
