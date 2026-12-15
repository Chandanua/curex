// SQLite schema (sql.js / WebAssembly SQLite - no native build needed on Windows).
// Price and evidence rows always carry a source and an update/verification date,
// so the app never shows old information as current.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('patient','doctor','pharmacy','admin')),
  phone TEXT,
  language TEXT DEFAULT 'en',
  city TEXT,
  meta TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS manufacturers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT, country TEXT, established INTEGER,
  licence_no TEXT, licence_authority TEXT, licence_valid_until TEXT,
  about TEXT
);
CREATE TABLE IF NOT EXISTS molecules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  aliases TEXT DEFAULT '[]',
  drug_class TEXT,
  uses TEXT, how_to_take TEXT, cautions TEXT DEFAULT '[]',
  side_effects TEXT DEFAULT '[]', rx TEXT, brands TEXT DEFAULT '[]',
  source TEXT, status TEXT
);
CREATE TABLE IF NOT EXISTS medicines (
  id TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL,
  generic_name TEXT NOT NULL,
  molecule_id TEXT REFERENCES molecules(id),
  ingredients TEXT NOT NULL,
  strength TEXT NOT NULL,
  form TEXT NOT NULL,
  release_type TEXT NOT NULL DEFAULT 'IR',
  route TEXT NOT NULL DEFAULT 'oral',
  pack_size INTEGER NOT NULL,
  pack_unit TEXT NOT NULL DEFAULT 'tablets',
  manufacturer_id TEXT REFERENCES manufacturers(id),
  kind TEXT NOT NULL CHECK (kind IN ('branded','generic')),
  rx_schedule TEXT,
  storage TEXT,
  uses TEXT,
  jan_aushadhi INTEGER DEFAULT 0,
  typical_doses_per_day REAL DEFAULT 1,
  course_days INTEGER
);
CREATE TABLE IF NOT EXISTS evidence_documents (
  id TEXT PRIMARY KEY,
  medicine_id TEXT REFERENCES medicines(id),
  manufacturer_id TEXT REFERENCES manufacturers(id),
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  source TEXT,
  reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('verified','unverified','unavailable','expired','flagged')),
  verified_at TEXT,
  verified_by TEXT,
  valid_until TEXT,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS batch_alerts (
  id TEXT PRIMARY KEY,
  medicine_id TEXT REFERENCES medicines(id),
  batch TEXT NOT NULL,
  source TEXT NOT NULL,
  listed_on TEXT,
  reason TEXT
);
CREATE TABLE IF NOT EXISTS pharmacies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  address TEXT, city TEXT, phone TEXT, hours TEXT,
  distance_km REAL,
  user_id TEXT REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS prices (
  id TEXT PRIMARY KEY,
  medicine_id TEXT NOT NULL REFERENCES medicines(id),
  pharmacy_id TEXT REFERENCES pharmacies(id),
  price REAL NOT NULL,
  mrp REAL,
  pack_size INTEGER NOT NULL,
  in_stock INTEGER DEFAULT 1,
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  source TEXT NOT NULL,
  image_path TEXT,
  ocr_text TEXT,
  ocr_conf REAL,
  fields TEXT DEFAULT '{}',
  level TEXT,
  medicine_id TEXT,
  confidence REAL,
  candidates TEXT DEFAULT '[]',
  checks TEXT DEFAULT '[]',
  engine TEXT,
  ms INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comparisons (
  id TEXT PRIMARY KEY,
  patient_id TEXT REFERENCES users(id),
  scan_id TEXT,
  medicine_a TEXT NOT NULL,
  medicine_b TEXT NOT NULL,
  doses_per_day REAL DEFAULT 1,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS review_requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'substitution',
  comparison_id TEXT REFERENCES comparisons(id),
  scan_id TEXT,
  patient_id TEXT NOT NULL REFERENCES users(id),
  doctor_id TEXT REFERENCES users(id),
  status TEXT NOT NULL,
  patient_note TEXT,
  thread TEXT DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS clinician_reviews (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES review_requests(id),
  doctor_id TEXT NOT NULL REFERENCES users(id),
  outcome TEXT NOT NULL,
  notes TEXT,
  considerations TEXT DEFAULT '{}',
  evidence_checked INTEGER DEFAULT 0,
  pharmacy_id TEXT REFERENCES pharmacies(id),
  schedule TEXT,
  response_seconds INTEGER,
  credits INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  doctor_id TEXT NOT NULL REFERENCES users(id),
  points INTEGER NOT NULL,
  reason TEXT NOT NULL,
  rule TEXT,
  ref_type TEXT,
  ref_id TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS med_plans (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES users(id),
  medicine_id TEXT,
  name TEXT NOT NULL,
  strength TEXT,
  form TEXT DEFAULT 'tablet',
  times TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  stock INTEGER,
  food TEXT,
  start_date TEXT NOT NULL,
  end_date TEXT,
  doctor_id TEXT,
  review_id TEXT,
  scan_id TEXT,
  pharmacy_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  low_notified INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dose_logs (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES med_plans(id),
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  slot TEXT NOT NULL,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL,
  acted_at TEXT,
  snooze_until TEXT,
  snoozes INTEGER DEFAULT 0,
  is_test INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (plan_id, date, slot)
);
CREATE TABLE IF NOT EXISTS refill_requests (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES users(id),
  plan_id TEXT,
  medicine TEXT,
  medicine_id TEXT,
  qty INTEGER,
  pharmacy_id TEXT REFERENCES pharmacies(id),
  status TEXT NOT NULL,
  origin TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  is_read INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  event TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dose_logs_patient ON dose_logs(patient_id, date);
CREATE INDEX IF NOT EXISTS idx_dose_logs_status ON dose_logs(status, due_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_doctor ON credit_ledger(doctor_id);
CREATE INDEX IF NOT EXISTS idx_prices_medicine ON prices(medicine_id);
CREATE INDEX IF NOT EXISTS idx_scans_user ON scans(user_id, created_at);
`;
