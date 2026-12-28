const express = require('express');
const { setAdminCookie } = require('../services/auth');
const { pool } = require('../db');
const { planCondition } = require('../services/planFilter');
const { pruefeTicket, statusErlaubt, einlassAbgelehnt, einlassWeiter } = require('../services/cockpit-einlass');
const router  = express.Router();

// "2 ERW, 1 KI-7" → 3, "2 Erw. · 1 Kind" → 3, "4" → 4. Es zählt nur die Zahl am
// Anfang jedes Teils, das Alter in "KI-7" also nicht. Ohne Angabe: null.
function personenZahl(text) {
  const zahlen = String(text || '').split(/[,·;+]/).map(t => t.match(/^\s*(\d+)/)).filter(Boolean);
  return zahlen.length ? zahlen.reduce((summe, m) => summe + Number(m[1]), 0) : null;
}

// Widget im Cockpit: heutige Anreisen und Abreisen je Apartment, offene Reparaturen.
// Ohne Gastnamen, weil auch das Rezeptions-Cockpit diese Übersicht sieht.
async function cockpitUebersicht() {
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
  const wohnung = z => (z.house_name ? `${z.apartment_name} (${z.house_name})` : z.apartment_name);
  // Aus der PMS-Liste kommt "2 ERW, 1 KI-7", von Hand oft nur eine Zahl.
  const personen = z => (/^\d+$/.test(z.persons || '') ? `${z.persons} Pers.` : z.persons || '');
  // Die PMS-Liste enthält manche Buchungen mehrfach (z. B. je Gast). Deshalb
  // steht jedes Apartment nur einmal da. zusatz = dort läuft eine andere Buchung
  // über den heutigen Tag hinweg, es ist also kein Gästewechsel.
  // gereinigt = die Putz-App führt das Apartment nicht als "muss_geputzt_werden".
  // Eine heutige Abreise setzt diesen Status erst ab 02:00 Uhr, deshalb zählt bei
  // Abreise heute zusätzlich nur eine heute bestätigte Reinigung.
  const reisen = async spalte => (await pool.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (a.id) a.name AS apartment_name, h.name AS house_name, b.persons,
              EXISTS (
                SELECT 1 FROM bookings x
                 WHERE x.apartment_id = b.apartment_id
                   AND LEFT(x.start,10) < $1 AND LEFT(x."end",10) > $1) AS zusatz,
              a.status <> 'muss_geputzt_werden' AND (
                NOT EXISTS (
                  SELECT 1 FROM bookings y
                   WHERE y.apartment_id = a.id AND LEFT(y."end",10) = $1)
                OR EXISTS (
                  SELECT 1 FROM cleanings c
                   WHERE c.apartment_id = a.id
                     AND TO_CHAR(c.confirmed_at AT TIME ZONE 'Europe/Vienna', 'YYYY-MM-DD') = $1)) AS gereinigt
         FROM bookings b
         JOIN apartments a ON a.id = b.apartment_id
         LEFT JOIN houses h ON h.id = a.house_id
        WHERE LEFT(b.${spalte},10) = $1
        ORDER BY a.id, b.start, b."end" DESC, b.id
     ) r
     ORDER BY house_name, apartment_name`, [heute])).rows;
  const alleAnreisen = await reisen('start');
  const anreisen = alleAnreisen.filter(z => !z.zusatz);
  const zusatzgaeste = alleAnreisen.filter(z => z.zusatz);
  const abreisen = (await reisen('"end"')).filter(z => !z.zusatz);
  const { rows: offen } = await pool.query(
    `SELECT a.name AS apartment_name, h.name AS house_name
       FROM defects d
       JOIN apartments a ON a.id = d.apartment_id
       LEFT JOIN houses h ON h.id = a.house_id
      WHERE d.status = 'open'
      ORDER BY h.name, a.name`);
  const reparaturen = [];
  for (const z of offen) {
    const letzte = reparaturen[reparaturen.length - 1];
    if (letzte && wohnung(letzte) === wohnung(z)) letzte.n += 1;
    else reparaturen.push({ ...z, n: 1 });
  }
  return {
    gruppen: [
      { titel: `Anreisen heute: ${anreisen.length}`, leer: 'Heute keine Anreisen.', zeilen: anreisen.map(z => ({ name: wohnung(z), wert: personen(z), ok: z.gereinigt === true })) },
      ...(zusatzgaeste.length ? [{ titel: 'Zusatzgast, bitte im PMS prüfen', leer: 'Keine Zusatzgäste.', zeilen: zusatzgaeste.map(z => ({ name: wohnung(z), wert: personen(z) })) }] : []),
      { titel: `Abreisen heute: ${abreisen.length}`, leer: 'Heute keine Abreisen.', zeilen: abreisen.map(z => ({ name: wohnung(z), wert: personen(z) })) },
      { titel: 'Offene Reparaturen', leer: 'Keine offenen Reparaturen.', zeilen: reparaturen.map(z => ({ name: wohnung(z), wert: z.n === 1 ? '1 Meldung' : `${z.n} Meldungen` })) }
    ]
  };
}

// Gästezahl oben im Cockpit: Gäste und belegte Einheiten je Haus. Es zählt, wer
// heute Nacht da ist, also Bleibende plus heutige Anreisen, ohne heutige
// Abreisen. Überschneiden sich Buchungen in einem Apartment (Mitreisende stehen
// in der PMS-Liste extra), zählt nur die größte Personenzahl.
async function cockpitBelegung() {
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
  const { rows } = await pool.query(
    `SELECT a.id, h.name AS house_name, b.id AS buchung, b.persons
       FROM apartments a
       LEFT JOIN houses h ON h.id = a.house_id
       LEFT JOIN bookings b ON b.apartment_id = a.id
             AND LEFT(b.start,10) <= $1 AND LEFT(b."end",10) > $1
      ORDER BY h.name, a.id`, [heute]);
  const einheiten = new Map();
  for (const z of rows) {
    const e = einheiten.get(z.id) || { haus: z.house_name || 'Ohne Haus', belegt: false, gaeste: null };
    if (z.buchung) e.belegt = true;
    const n = personenZahl(z.persons);
    if (n !== null) e.gaeste = Math.max(e.gaeste || 0, n);
    einheiten.set(z.id, e);
  }
  const summe = { gaeste: 0, belegt: 0, einheiten: 0, ohneZahl: 0 };
  const haeuser = new Map();
  for (const e of einheiten.values()) {
    const haus = haeuser.get(e.haus) || { name: e.haus, gaeste: 0, belegt: 0, einheiten: 0 };
    for (const ziel of [haus, summe]) {
      ziel.einheiten += 1;
      ziel.gaeste += e.gaeste || 0;
      if (e.belegt) ziel.belegt += 1;
    }
    if (e.belegt && e.gaeste === null) summe.ohneZahl += 1;
    haeuser.set(e.haus, haus);
  }
  return { ...summe, haeuser: [...haeuser.values()] };
}

// GET /api/cockpit-status – kleiner Hinweis für die Kachel im Cockpit
router.get('/cockpit-status', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!statusErlaubt(req, 'putz')) return res.status(403).json({ error: 'Kein Zugriff' });
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM defects WHERE status = 'open'`);
    const n = rows[0].n;
    res.json({
      anzahl: n,
      text: n === 1 ? '1 offene Reparatur' : `${n} offene Reparaturen`,
      uebersicht: await cockpitUebersicht(),
      belegung: await cockpitBelegung()
    });
  } catch (e) { next(e); }
});

// GET /api/cockpit-zimmerplan – Buchungen von MYALPS Tirol für den
// Zimmerplan-Optimierer im Cockpit, mit ?haus=oetztal die von MYALPS Ötztal
// (Upgrade-Mail). Andere Häuser gibt es hier nicht. Enthält Gastnamen, deshalb eigene Karte
// ("putz-zimmerplan-status"); die Status-Karte der Kachel reicht hier nicht.
router.get('/cockpit-zimmerplan', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!statusErlaubt(req, 'putz-zimmerplan')) return res.status(403).json({ error: 'Kein Zugriff' });
    const gewaehlt = req.query.haus || 'tirol';
    const plan = gewaehlt === 'tirol' ? 'helga' : gewaehlt === 'oetztal' ? 'oetztal' : null;
    if (!plan) return res.status(400).json({ error: 'Unbekanntes Haus' });
    const haus = planCondition(plan);
    const { rows: zimmer } = await pool.query(
      `SELECT COALESCE(NULLIF(TRIM(a.pms_code), ''), a.name) AS zimmer
         FROM apartments a JOIN houses h ON h.id = a.house_id
        WHERE ${haus} ORDER BY 1`);
    const { rows: buchungen } = await pool.query(
      `SELECT COALESCE(NULLIF(TRIM(a.pms_code), ''), a.name) AS zimmer,
              b.guest_name AS gast, b.persons AS personen,
              LEFT(b.start,10) AS anreise, LEFT(b."end",10) AS abreise
         FROM bookings b
         JOIN apartments a ON a.id = b.apartment_id
         JOIN houses h ON h.id = a.house_id
        WHERE ${haus} AND LEFT(b."end",10) >= $1
        ORDER BY 1, b.start, b.id`,
      [new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' })]);
    const { rows: meta } = await pool.query(
      `SELECT key, value FROM app_meta WHERE key IN ('last_auto_import', 'import_check')`);
    const wert = Object.fromEntries(meta.map(m => [m.key, m.value]));
    res.json({
      haus: gewaehlt,
      stand: wert.last_auto_import || null,
      importOk: wert.import_check ? JSON.parse(wert.import_check).ok : null,
      zimmer: zimmer.map(z => z.zimmer),
      buchungen
    });
  } catch (e) { next(e); }
});

// GET /api/cockpit-auslastung – belegte Einheiten je Haus und Nacht für die
// nächsten 365 Nächte ab heute. Ohne Gastnamen. Eigene Karte
// ("putz-auslastung-status"), weil das Rezeptions-Cockpit sie nicht sehen soll.
// Mehrere Buchungen in einem Apartment zählen in derselben Nacht nur einmal,
// am Abreisetag zählt die Nacht nicht mehr.
const AUSLASTUNG_NAECHTE = 365;
router.get('/cockpit-auslastung', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!statusErlaubt(req, 'putz-auslastung')) return res.status(403).json({ error: 'Kein Zugriff' });
    const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
    const { rows: haeuser } = await pool.query(
      `SELECT h.id, h.name, COUNT(a.id)::int AS einheiten
         FROM houses h JOIN apartments a ON a.house_id = h.id
        GROUP BY h.id, h.name ORDER BY h.name`);
    const { rows: naechte } = await pool.query(
      `SELECT a.house_id, t.n, COUNT(DISTINCT a.id)::int AS belegt
         FROM generate_series(0, $2::int - 1) AS t(n)
         JOIN bookings b ON LEFT(b.start,10) <= TO_CHAR($1::date + t.n, 'YYYY-MM-DD')
                        AND LEFT(b."end",10) > TO_CHAR($1::date + t.n, 'YYYY-MM-DD')
         JOIN apartments a ON a.id = b.apartment_id
        WHERE a.house_id IS NOT NULL
        GROUP BY a.house_id, t.n`, [heute, AUSLASTUNG_NAECHTE]);
    const { rows: meta } = await pool.query(
      `SELECT key, value FROM app_meta WHERE key IN ('last_auto_import', 'import_check')`);
    const wert = Object.fromEntries(meta.map(m => [m.key, m.value]));
    const belegt = new Map(haeuser.map(h => [h.id, new Array(AUSLASTUNG_NAECHTE).fill(0)]));
    naechte.forEach(z => { belegt.get(z.house_id)[z.n] = z.belegt; });
    res.json({
      stand: wert.last_auto_import || null,
      importOk: wert.import_check ? JSON.parse(wert.import_check).ok : null,
      ab: heute, // belegt[0] = Nacht von heute auf morgen
      haeuser: haeuser.map(h => ({ name: h.name, einheiten: h.einheiten, belegt: belegt.get(h.id) }))
    });
  } catch (e) { next(e); }
});

// GET /api/cockpit-einlass?ticket=…  – Einstieg aus dem MYALPS Ability Cockpit
router.get('/cockpit-einlass', (req, res) => {
  if (!pruefeTicket(req.query.ticket, 'putz')) return einlassAbgelehnt(res);
  setAdminCookie(req, res);
  einlassWeiter(res, '/admin.html?cockpit=1');
});

// POST /api/auth  { pin, role }
// Bei role "admin" wird zusätzlich ein HttpOnly-Cookie gesetzt, das die
// geschützten Admin-Endpunkte serverseitig freischaltet.
router.post('/auth', (req, res) => {
  const { pin, role } = req.body || {};
  if (!pin || !role) return res.status(400).json({ ok: false, error: 'Fehlende Daten' });

  const pins = {
    admin:   process.env.PIN_ADMIN   || '1234',
    planer:  process.env.PIN_PLANER  || '5678',
    cleaner: process.env.PIN_CLEANER || '9012',
    richard: process.env.PIN_RICHARD || '126', // Zugang Jordans Lodge (änderbar via Env)
  };

  if (!pins[role]) return res.status(400).json({ ok: false, error: 'Unbekannte Rolle' });
  if (pin !== pins[role]) return res.status(401).json({ ok: false, error: 'PIN falsch' });

  if (role === 'admin') setAdminCookie(req, res);
  res.json({ ok: true, role });
});

module.exports = router;
