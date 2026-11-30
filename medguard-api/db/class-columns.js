
import { ROUTE_ATC } from '../src/services/classes.js';

// The one class a drug is SHOWN under; nothing that decides reads it. Each key is true for the less
// suitable class.
// Before this, Compare called ibuprofen "Other cardiac preparations" (C01EB).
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
