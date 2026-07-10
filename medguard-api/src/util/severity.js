// Single source of truth for severity.
//
// MedGuard is a professional reference tool: severity is a FIXED LOOKUP against
// pre-existing structured data (DDInter 2.0 interaction levels), never a
// model-generated or inferred clinical judgment. This function is the one place
// that maps a DDInter interaction level to the app's severity vocabulary; the
// import script, REST services, MCP tools, and chat all go through it.
//
//   DDInter level   -> severity
//   Major           -> 'critical'
//   Moderate        -> 'caution'
//   Minor           -> 'caution'
//   Unknown         -> 'caution'   (a listed-but-uncharacterised interaction still warrants caution)
//   (no pair row)   -> 'compatible' (DDInter only lists interactions; absence = no known interaction)
//
// Callers that look up a specific pair and find no row should treat that as
// 'compatible' — this function only classifies rows that exist.
function severityFromLevel(level) {
  const normalized = String(level || '').trim().toLowerCase();
  if (normalized === 'major') return 'critical';
  if (normalized === 'moderate' || normalized === 'minor' || normalized === 'unknown') {
    return 'caution';
  }
  // Unrecognised level: fail safe to caution rather than silently compatible.
  return 'caution';
}

module.exports = { severityFromLevel };
