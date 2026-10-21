// RxNav I/O shared by the scripts that call it once per refresh (db/pndf-aliases.js,
// db/rxnorm-products.js). Never imported by db:rebuild, which stays offline.

export const RXNAV = 'https://rxnav.nlm.nih.gov/REST';

// One RxNav GET, retried; a request that still fails throws, so a failed run writes nothing.
export async function get(p) {
  let last;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(RXNAV + p);
      if (res.ok) return await res.json();
      last = `HTTP ${res.status}`;
    } catch (err) {
      last = err.message;
    }
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  throw new Error(`RxNav ${p}: ${last}`);
}

// fn over items, six at a time: RxNav asks for no more than 20 requests a second.
export async function each(items, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}
