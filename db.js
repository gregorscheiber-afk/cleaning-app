const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway.internal')
    ? false
    : { rejectUnauthorized: false }
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS houses (
      id         SERIAL PRIMARY KEY,
      name       TEXT NOT NULL,
      address    TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS apartments (
      id              SERIAL PRIMARY KEY,
      house_id        INTEGER REFERENCES houses(id) ON DELETE SET NULL,
      name            TEXT NOT NULL,
      ical_url        TEXT,
      pms_code        TEXT,
      checkout_time   TEXT DEFAULT '09:30',
      status          TEXT NOT NULL DEFAULT 'sauber',
      last_checkout   TEXT,
      last_sync_error TEXT,
      created_at      TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS apartment_notes (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      message      TEXT NOT NULL,
      note_type    TEXT DEFAULT 'team',
      created_at   TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      uid          TEXT,
      start        TEXT NOT NULL,
      "end"        TEXT NOT NULL,
      summary      TEXT,
      persons      TEXT,
      synced_at    TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(apartment_id, uid)
    );

    CREATE TABLE IF NOT EXISTS cleanings (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      cleaner_name TEXT NOT NULL,
      confirmed_at TIMESTAMPTZ DEFAULT NOW(),
      note         TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL,
      message      TEXT NOT NULL,
      created_at   TIMESTAMPTZ DEFAULT NOW(),
      read         INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    -- Zusatzleistungen pro Buchung (z. B. Frühstück/Zwischenreinigung für José).
    -- Bewusst NICHT in bookings: der Excel-Import ersetzt Buchungen komplett,
    -- diese Tabelle bleibt bestehen. Anker = Apartment + Anreisedatum.
    CREATE TABLE IF NOT EXISTS booking_services (
      id            SERIAL PRIMARY KEY,
      apartment_id  INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      start         TEXT NOT NULL,
      breakfast     TEXT,
      interim_clean TEXT,
      baby_cot      TEXT,
      high_chair    TEXT,
      UNIQUE(apartment_id, start)
    );

    -- Info-Pop-ups für die Reinigungsansicht: erscheinen beim Öffnen eines
    -- Hauses und müssen von der Putzkraft weggeklickt werden.
    --   house_id NULL  = gilt für alle Häuser
    --   frequency      = 'daily' | 'weekly' | 'biweekly' (wie oft erneut zeigen)
    --   start_date/end_date = Laufzeit (fix 30 Tage)
    CREATE TABLE IF NOT EXISTS reinigung_infos (
      id          SERIAL PRIMARY KEY,
      message     TEXT NOT NULL,
      house_id    INTEGER REFERENCES houses(id) ON DELETE CASCADE,
      frequency   TEXT NOT NULL DEFAULT 'daily',
      start_date  TEXT NOT NULL,
      end_date    TEXT NOT NULL,
      active      INTEGER NOT NULL DEFAULT 1,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    );

    -- Schadens-/Reparaturmeldungen der Putzkräfte pro Apartment.
    --   category = stabiler Schlüssel (light|water|furniture|key|other),
    --              damit der Admin sie immer auf Deutsch sieht
    --   photo    = verkleinertes JPEG als data:-URL (optional)
    --   status   = 'open' | 'done'
    -- Storno-/Umbuchungs-Hinweise: eine Buchung, die beim Import aus der Excel
    -- verschwunden ist (storniert/umgebucht). Wird im Reinigungsplan angezeigt.
    CREATE TABLE IF NOT EXISTS cancellations (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      guest_name   TEXT,
      start        TEXT NOT NULL,
      "end"        TEXT NOT NULL,
      created_at   TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS defects (
      id           SERIAL PRIMARY KEY,
      apartment_id INTEGER NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
      category     TEXT NOT NULL DEFAULT 'other',
      message      TEXT,
      reporter     TEXT,
      photo        TEXT,
      status       TEXT NOT NULL DEFAULT 'open',
      created_at   TIMESTAMPTZ DEFAULT NOW(),
      resolved_at  TIMESTAMPTZ
    );

    -- Feste Checklisten-Punkte, die die Putzkraft beim "Fertig"-Melden eines
    -- Apartments zusätzlich abhaken muss (z. B. "Fenster geschlossen").
    --   house_id NULL = gilt für alle Häuser; sonst nur für dieses Haus.
    -- Verwaltet der Admin selbst.
    CREATE TABLE IF NOT EXISTS checklist_items (
      id         SERIAL PRIMARY KEY,
      house_id   INTEGER REFERENCES houses(id) ON DELETE CASCADE,
      label      TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await pool.query(`ALTER TABLE apartments ADD COLUMN IF NOT EXISTS pms_code     TEXT`);
  await pool.query(`ALTER TABLE apartments ADD COLUMN IF NOT EXISTS checkout_time TEXT DEFAULT '09:30'`);
  await pool.query(`ALTER TABLE bookings   ADD COLUMN IF NOT EXISTS persons           TEXT`);
  await pool.query(`ALTER TABLE apartment_notes ADD COLUMN IF NOT EXISTS note_type    TEXT DEFAULT 'team'`);
  await pool.query(`ALTER TABLE bookings   ADD COLUMN IF NOT EXISTS source            TEXT DEFAULT 'ical'`);
  await pool.query(`ALTER TABLE bookings   ADD COLUMN IF NOT EXISTS guest_name        TEXT`);
  await pool.query(`ALTER TABLE bookings   ADD COLUMN IF NOT EXISTS highlighted_until TEXT`);
  await pool.query(`ALTER TABLE booking_services ADD COLUMN IF NOT EXISTS baby_cot   TEXT`);
  await pool.query(`ALTER TABLE booking_services ADD COLUMN IF NOT EXISTS high_chair TEXT`);
  // Info-Übersetzungen: message = Deutsch/Standard, message_* = weitere Sprachen
  await pool.query(`ALTER TABLE reinigung_infos ADD COLUMN IF NOT EXISTS message_hr TEXT`);
  await pool.query(`ALTER TABLE reinigung_infos ADD COLUMN IF NOT EXISTS message_tr TEXT`);
  await pool.query(`ALTER TABLE reinigung_infos ADD COLUMN IF NOT EXISTS message_en TEXT`);
  // Info kann auch für einen ganzen Plan gelten (wiwa|mainstreet|sonja|helga)
  await pool.query(`ALTER TABLE reinigung_infos ADD COLUMN IF NOT EXISTS plan TEXT`);
  // Art der Info: 'normal' oder 'update' (App-Neuerung – sieht anders aus)
  await pool.query(`ALTER TABLE reinigung_infos ADD COLUMN IF NOT EXISTS kind TEXT DEFAULT 'normal'`);
  // Checklisten-Punkte: label = Deutsch/Standard, label_* = weitere Sprachen
  await pool.query(`ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS label_hr TEXT`);
  await pool.query(`ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS label_tr TEXT`);
  await pool.query(`ALTER TABLE checklist_items ADD COLUMN IF NOT EXISTS label_en TEXT`);

  console.log('Datenbank bereit.');
}

module.exports = { pool, initDb };
