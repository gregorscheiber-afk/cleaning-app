const express = require('express');
const { setAdminCookie } = require('../services/auth');
const { pool } = require('../db');
const { pruefeTicket, statusErlaubt, einlassAbgelehnt, einlassWeiter } = require('../services/cockpit-einlass');
const router  = express.Router();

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
  const reisen = async spalte => (await pool.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (a.id) a.name AS apartment_name, h.name AS house_name, b.persons,
              EXISTS (
                SELECT 1 FROM bookings x
                 WHERE x.apartment_id = b.apartment_id
                   AND LEFT(x.start,10) < $1 AND LEFT(x."end",10) > $1) AS zusatz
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
      { titel: `Anreisen heute: ${anreisen.length}`, leer: 'Heute keine Anreisen.', zeilen: anreisen.map(z => ({ name: wohnung(z), wert: personen(z) })) },
      ...(zusatzgaeste.length ? [{ titel: 'Zusatzgast, bitte im PMS prüfen', leer: 'Keine Zusatzgäste.', zeilen: zusatzgaeste.map(z => ({ name: wohnung(z), wert: personen(z) })) }] : []),
      { titel: `Abreisen heute: ${abreisen.length}`, leer: 'Heute keine Abreisen.', zeilen: abreisen.map(z => ({ name: wohnung(z), wert: personen(z) })) },
      { titel: 'Offene Reparaturen', leer: 'Keine offenen Reparaturen.', zeilen: reparaturen.map(z => ({ name: wohnung(z), wert: z.n === 1 ? '1 Meldung' : `${z.n} Meldungen` })) }
    ]
  };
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
      uebersicht: await cockpitUebersicht()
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
