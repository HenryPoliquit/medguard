// Text is kept as the label publishes it, never summarised.

export const OPENFDA_FILE = 'openfda-labels.json';

const text = (field) => {
  const t = Array.isArray(field) ? field.join(' ').trim() : '';
  return t || null;
};

// Capitalised starts only, so a heading or mid-sentence "store" is not read; "2.5 mg" does not end
// a sentence.
const STORAGE_SENTENCE = /\b(?:Store|Keep|Protect|Refrigerate|Excursions|Dispense|Do not (?:store|freeze|refrigerate))\b[^]*?(?:[.!?](?=\s|$)|$)/g;

export function storageOf(result) {
  const field = text(result.storage_and_handling);
  if (field) return field;
  const supplied = text(result.how_supplied);
  if (!supplied) return null;
  const sentences = [...new Set(supplied.match(STORAGE_SENTENCE) ?? [])].filter((x) => !/reach of children/i.test(x));
  return sentences.length ? sentences.join(' ') : null;
}

// An OTC label's boxed-warning field holds other things (a tamper notice), so it is not read.
const isOverTheCounter = (result) => (result.openfda?.product_type ?? []).includes('HUMAN OTC DRUG');

export function labelFacts(result) {
  const e = result.effective_time;
  return {
    setId: result.set_id,
    effective: `${e.slice(0, 4)}-${e.slice(4, 6)}-${e.slice(6, 8)}`,
    rxcuis: result.openfda?.rxcui ?? [],
    ingredients: result.openfda?.substance_name ?? [],
    boxedWarning: isOverTheCounter(result) ? null : text(result.boxed_warning),
    storage: storageOf(result),
  };
}
