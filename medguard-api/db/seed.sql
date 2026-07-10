-- ============================================================
-- MedGuard — demo seed (patients + medication ledger only)
-- Idempotent. Run AFTER schema.sql AND import-ddinter.js, so the demo
-- medications can reference real imported DDInter drugs by name.
--
-- No users seed: authentication is handled by Firebase Auth.
-- No drug/interaction seed: that data comes from the DDInter import.
-- ============================================================

-- ---------- patients ----------
INSERT INTO medguard.patients
  (id, code, name, age, sex, date_of_birth, address, contact_number, national_id) VALUES
  (1, 'JDC2003', 'Juan Dela Cruz',    21, 'Male',   '2003-07-21', 'Upper Buntis, Bacong, Negros Oriental',      '09123254321', 'PHL-2025-07-21-00012345'),
  (2, 'KCK1995', 'Katik C. Konjuyko', 29, 'Female', '1995-03-15', 'Poblacion, Dumaguete City, Negros Oriental', '09187654321', 'PHL-2024-03-15-00054321'),
  (3, 'RDI1988', 'River D. Ilog',      36, 'Male',   '1988-11-08', 'Bantayan, Sibulan, Negros Oriental',         '09234567890', 'PHL-2023-11-08-00067890')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name, age = EXCLUDED.age, sex = EXCLUDED.sex,
  date_of_birth = EXCLUDED.date_of_birth, address = EXCLUDED.address,
  contact_number = EXCLUDED.contact_number, national_id = EXCLUDED.national_id;

SELECT setval(pg_get_serial_sequence('medguard.patients','id'), (SELECT MAX(id) FROM medguard.patients));

-- ---------- patient_medications ----------
-- Reference drugs by DDInter name via JOIN, so any name not present in the
-- imported dataset is simply skipped (no FK failure). NOT EXISTS makes re-runs
-- idempotent. Drug names below are chosen to exist in DDInter 2.0 and to
-- surface a real interaction during the demo (e.g. Warfarin + Acetylsalicylic acid).
INSERT INTO medguard.patient_medications (patient_id, drug_id, dosage, frequency, start_date, prescriber)
SELECT p.id, d.drug_id, m.dosage, m.frequency, m.start_date::date, m.prescriber
FROM (VALUES
  ('JDC2003', 'Warfarin',        '5mg',   'Once daily',       '2024-11-02', 'Dr. Santos'),
  ('JDC2003', 'Simvastatin',     '20mg',  'Once at night',    '2024-12-11', 'Dr. Arroyo'),
  ('KCK1995', 'Metformin',       '500mg', 'Twice daily',      '2024-01-10', 'Dr. Reyes'),
  ('KCK1995', 'Lisinopril',      '10mg',  'Once daily',       '2024-03-05', 'Dr. Mendoza'),
  ('RDI1988', 'Clarithromycin',  '500mg', 'Twice daily',      '2025-05-12', 'Dr. Garcia'),
  ('RDI1988', 'Theophylline',    '300mg', 'Twice daily',      '2024-10-02', 'Dr. Lim')
) AS m(code, drug_name, dosage, frequency, start_date, prescriber)
JOIN medguard.patients p ON p.code = m.code
JOIN medguard.drugs d    ON d.drug_name = m.drug_name
WHERE NOT EXISTS (
  SELECT 1 FROM medguard.patient_medications pm
  WHERE pm.patient_id = p.id AND pm.drug_id = d.drug_id
);
