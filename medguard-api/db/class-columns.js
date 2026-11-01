// The statement that picks the class each drug is shown under, shared by every script
// that adds class rows (db:enrich, db:pndf) so a drug's display class follows one rule
// whichever source classed it.

import { ROUTE_ATC } from '../src/services/classes.js';

// The one class a drug is SHOWN under: Compare, the class tags on /check, the shelf.
// drug_classes keeps every class, and nothing that decides anything reads this one.
// It was whichever sorted first, so the public Compare page called ibuprofen "Other
// cardiac preparations" (C01EB, for closing a newborn's ductus arteriosus), and topical
// lidocaine, which shares lidocaine's classes, an antiarrhythmic. Each key below is true
// for the less suitable class:
//   1. not the route a variant is named for: "Timolol (ophthalmic)" is S01ED, not C07AA;
//   2. a route-specific group, the ones findDuplications skips: naproxen is M01AE, not
//      the vaginal G02CC;
//   3. an "Other ..." catch-all, except in V, where one holds specific agents: V09IX is
//      iobenguane I-123's own class, and its alternative, V10XA, is iodine-131's;
//   4. A07EA, the gut's locally acting corticosteroids: display only, so prednisone, which
//      is also H02AB, reads as a glucocorticoid, not a gut steroid (2026-11-01). It stays
//      out of ROUTE_ATC, so two corticosteroids sharing it are still a shared class;
//   5. then the code, so the choice is stable.
// Only rows that change are written, so the count it reports is what changed.
export const SET_DISPLAY_CLASS = `
  UPDATE medguard.drugs d
     SET class_atc = p.atc_code, class_name = p.class_name
    FROM (SELECT DISTINCT ON (c.drug_id) c.drug_id, c.atc_code, c.class_name
            FROM medguard.drug_classes c
            JOIN medguard.drugs x ON x.drug_id = c.drug_id
           WHERE c.atc_code IS NOT NULL
           ORDER BY c.drug_id,
                    CASE lower(substring(x.drug_name from '\\(([^()]*)\\)\\s*$'))
                      WHEN 'topical'    THEN c.atc_code !~ '^(D|M02)'
                      WHEN 'ophthalmic' THEN c.atc_code !~ '^S01'
                      WHEN 'nasal'      THEN c.atc_code !~ '^R01A'
                      WHEN 'otic'       THEN c.atc_code !~ '^S02'
                      ELSE false
                    END,
                    c.atc_code ~ '${ROUTE_ATC}',
                    c.class_name ~ '^(Other|Various) ' AND c.atc_code !~ '^V',
                    c.atc_code ~ '^A07EA',
                    c.atc_code) p
   WHERE p.drug_id = d.drug_id
     AND (d.class_atc, d.class_name) IS DISTINCT FROM (p.atc_code, p.class_name)`;
