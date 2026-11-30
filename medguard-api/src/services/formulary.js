// Dates leave SQL as text: node-postgres reads a DATE as local time, the day before in Manila.

const NAMES_SQL = `
  SELECT n.name, d.drug_name AS "drugName",
         (SELECT json_agg(json_build_object('name', p.part->>'name', 'drugName', pd.drug_name) ORDER BY p.i)
            FROM jsonb_array_elements(n.parts) WITH ORDINALITY p(part, i)
            LEFT JOIN medguard.drugs pd ON pd.drug_id = (p.part->>'drugId')::int) AS parts,
         (SELECT min(c.issued)::text
            FROM medguard.formulary_additions a JOIN medguard.formulary_changes c USING (circular)
           WHERE a.country_code = n.country_code AND a.source = n.source AND a.name = n.name) AS added
    FROM medguard.formulary_names n LEFT JOIN medguard.drugs d ON d.drug_id = n.drug_id
   WHERE n.country_code = 'PH' AND n.source = $1
   ORDER BY lower(n.name), n.name`;

export async function getFormulary(pg, { edition } = {}) {
  const { rows: editions } = await pg.query(
    `SELECT source, label, title, url FROM medguard.formulary_editions
      WHERE country_code = 'PH' ORDER BY as_of DESC`
  );
  const chosen = edition ?? editions[0]?.source;
  if (!editions.some((e) => e.source === chosen)) return null;
  const [changes, names] = await Promise.all([
    pg.query(
      `SELECT c.circular, c.issued::text AS issued, c.url,
              json_agg(json_build_object('name', a.name, 'drugName', d.drug_name) ORDER BY lower(a.name)) AS added
         FROM medguard.formulary_changes c
         JOIN medguard.formulary_additions a USING (circular)
         JOIN medguard.formulary_names n
           ON n.country_code = a.country_code AND n.source = a.source AND n.name = a.name
         LEFT JOIN medguard.drugs d ON d.drug_id = n.drug_id
        WHERE c.country_code = 'PH'
        GROUP BY c.circular
        ORDER BY c.issued DESC, c.circular DESC`
    ),
    pg.query(NAMES_SQL, [chosen]),
  ]);
  return { edition: chosen, editions, changes: changes.rows, names: names.rows };
}

export async function formularyRecordOf(pg, drugId) {
  const [editions, added] = await Promise.all([
    pg.query(
      `SELECT e.source, e.label FROM medguard.drug_formulary f
         JOIN medguard.formulary_editions e ON e.country_code = f.country_code AND e.source = f.source
        WHERE f.drug_id = $1 ORDER BY e.as_of`,
      [drugId]
    ),
    pg.query(
      `SELECT c.circular, c.issued::text AS issued, c.url
         FROM medguard.formulary_additions a
         JOIN medguard.formulary_names n
           ON n.country_code = a.country_code AND n.source = a.source AND n.name = a.name
         JOIN medguard.formulary_changes c ON c.circular = a.circular
        WHERE n.drug_id = $1
        ORDER BY c.issued LIMIT 1`,
      [drugId]
    ),
  ]);
  return { editions: editions.rows, added: added.rows[0] ?? null };
}
