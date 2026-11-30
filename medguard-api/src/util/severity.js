// The one source of severity: a fixed lookup of DDInter's level, never model-generated.
// Major -> critical; Moderate, Minor, Unknown -> caution; no pair row -> compatible (callers handle
// that).
function severityFromLevel(level) {
  const normalized = String(level || '').trim().toLowerCase();
  if (normalized === 'major') return 'critical';
  if (normalized === 'moderate' || normalized === 'minor' || normalized === 'unknown') {
    return 'caution';
  }
  // Fail safe to caution, never compatible.
  return 'caution';
}

export { severityFromLevel };