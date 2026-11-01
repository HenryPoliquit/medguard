// What MedGuard keeps of one US label from openFDA's drug label API
// (https://open.fda.gov/apis/drug/label/): its set id and date, the RxNorm codes it covers,
// its ingredients, its boxed warning and its storage text. Pure; the harvest is
// db/openfda-harvest.js. Text is kept as the label publishes it, never summarised.

export const OPENFDA_FILE = 'openfda-labels.json';

const text = (field) => {
  const t = Array.isArray(field) ? field.join(' ').trim() : '';
  return t || null;
};

// The storage sentences of a how-supplied section, in order, each once: those beginning
// "Store", "Keep", "Protect", "Refrigerate", "Excursions" (the range a label allows, which
// matters where rooms reach 30°C), "Dispense" (the container) and "Do not store, freeze or
// refrigerate". Capitalised, so "Storage" (a heading) and a mid-sentence "store" are not
// read; a sentence ends at a stop followed by a space or the end, so "2.5 mg" does not end one.
const STORAGE_SENTENCE = /\b(?:Store|Keep|Protect|Refrigerate|Excursions|Dispense|Do not (?:store|freeze|refrigerate))\b[^]*?(?:[.!?](?=\s|$)|$)/g;

/** The label's storage text: its storage field as published, else the storage sentences of how-supplied, else null. */
export function storageOf(result) {
  const field = text(result.storage_and_handling);
  if (field) return field;
  const supplied = text(result.how_supplied);
  if (!supplied) return null;
  // Keeping a medicine from children is advice, not a storage condition.
  const sentences = [...new Set(supplied.match(STORAGE_SENTENCE) ?? [])].filter((x) => !/reach of children/i.test(x));
  return sentences.length ? sentences.join(' ') : null;
}

// A boxed warning is a prescription label's (21 CFR 201.57), a biologic's included (Yescarta's
// label is typed CELLULAR THERAPY). An over-the-counter label's boxed-warning field holds other
// things, such as a tamper notice (CounterAct Pain), so on an OTC label it is not read.
const isOverTheCounter = (result) => (result.openfda?.product_type ?? []).includes('HUMAN OTC DRUG');

/** One openFDA label result, reduced to what MedGuard keeps. */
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
