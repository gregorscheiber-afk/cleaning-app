const express = require('express');
const { pool } = require('../db');
const { getUncleanBeforeCheckin } = require('../services/cleaningAlert');
const { planCondition, SONJA_ORDER } = require('../services/planFilter');
const router = express.Router();

// Storno-Hinweise: nur Aufenthalte, die in den nächsten 2 Wochen beginnen
// (oder schon laufen). Der PMS-Export reicht viel weiter voraus.
const CANCEL_DAYS_AHEAD = 14;
// Ein vor langer Zeit storniertes Zimmer soll nicht wieder auftauchen, nur
// weil sein Termin jetzt näher rückt.
const CANCEL_MAX_AGE_DAYS = 31;

// GET /api/plan?from=YYYY-MM-DD&days=45&house_id=X&plan=wiwa|mainstreet
router.get('/plan', async (req, res, next) => {
  try {
    const days    = parseInt(req.query.days) || 45;
    const from    = req.query.from || new Date().toISOString().substring(0, 10);
    const to      = new Date(new Date(from).getTime() + days * 86400000).toISOString().substring(0, 10);
    const houseId = req.query.house_id || null;
    const plan    = req.query.plan || 'wiwa';

    // Häuser laden
    const { rows: allHouses } = await pool.query(`SELECT * FROM houses ORDER BY name`);

    // Apartments mit Hausinfo
    let aptSql = `SELECT a.*, h.name as house_name FROM apartments a LEFT JOIN houses h ON h.id=a.house_id WHERE 1=1`;
    const aptParams = [];

    const cond = planCondition(plan);
    if (cond) aptSql += ` AND ${cond}`;
    // Hausfilter-Dropdown gibt es nur im WIWA-Plan (feste Häuser bei den anderen)
    const fixedPlan = ['mainstreet', 'sonja', 'helga', 'richard'].includes(plan);
    if (houseId && !fixedPlan) {
      aptParams.push(houseId);
      aptSql += ` AND a.house_id=$${aptParams.length}`;
    }

    // Sonja: Ötztal zuerst, Lodge danach; sonst alphabetisch nach Haus
    const orderBy = plan === 'sonja' ? `${SONJA_ORDER}, h.name, a.name` : 'h.name, a.name';
    aptSql += ` ORDER BY ${orderBy}`;
    const { rows: apartments } = await pool.query(aptSql, aptParams);

    const ids = apartments.map(a => a.id);

    // Buchungen im Zeitraum
    let bookings = [];
    if (ids.length) {
      const ph = ids.map((_,i) => `$${i+1}`).join(',');
      // "end">= : eine Buchung, die exakt am ersten Plantag abreist, muss
      // sichtbar sein (Abreise-Marker!)
      const { rows } = await pool.query(
        `SELECT * FROM bookings WHERE apartment_id IN (${ph}) AND start<$${ids.length+1} AND "end">=$${ids.length+2} ORDER BY start`,
        [...ids, to, from]
      );
      bookings = rows;

      // Zusatzleistungen (Frühstück/Zwischenreinigung) zuordnen
      const { rows: services } = await pool.query(
        `SELECT * FROM booking_services WHERE apartment_id IN (${ph})`, ids
      );
      const svcMap = {};
      services.forEach(s => { svcMap[`${s.apartment_id}|${s.start}`] = s; });
      bookings.forEach(b => {
        const svc = svcMap[`${b.apartment_id}|${String(b.start).substring(0,10)}`];
        b.breakfast     = svc?.breakfast     || null;
        b.interim_clean = svc?.interim_clean || null;
        b.baby_cot      = svc?.baby_cot      || null;
        b.high_chair    = svc?.high_chair    || null;
      });
    }

    // Zugang "Richard" (Jordans Lodge): Gastname NICHT anzeigen (Datenschutz).
    // Alle anderen Infos (Datum, Personen, Zusatzleistungen) bleiben.
    const hideGuest = plan === 'richard';
    if (hideGuest) bookings.forEach(b => { b.guest_name = null; });

    // Notizen pro Apartment (getrennt: Putzfrau-Notizen und José-Notizen)
    let notesByApt = {};
    let joseByApt  = {};
    if (ids.length) {
      const nph = ids.map((_,i) => `$${i+1}`).join(',');
      const { rows: notes } = await pool.query(
        `SELECT apartment_id, message, note_type FROM apartment_notes WHERE apartment_id IN (${nph}) ORDER BY created_at ASC`,
        ids
      );
      notes.forEach(n => {
        if (n.note_type === 'jose') (joseByApt[n.apartment_id] ??= []).push(n.message);
        else                        (notesByApt[n.apartment_id] ??= []).push(n.message);
      });
    }

    const bookingsByApt = {};
    bookings.forEach(b => { (bookingsByApt[b.apartment_id] ??= []).push(b); });

    const result = apartments.map(apt => ({
      ...apt,
      bookings:   bookingsByApt[apt.id] || [],
      notes:      notesByApt[apt.id]    || [],
      jose_notes: joseByApt[apt.id]     || [],
    }));

    // Storno-/Umbuchungs-Hinweise für die Häuser dieses Plans (Aufenthalt
    // endet frühestens am ersten sichtbaren Plantag → noch relevant).
    const cWhere = [
      `LEFT(c."end",10) >= $1`,
      `LEFT(c.start,10) <= $2`,
      `c.created_at >= NOW() - INTERVAL '${CANCEL_MAX_AGE_DAYS} days'`,
    ];
    const viennaToday = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
    const cancelUntil = new Date(new Date(viennaToday).getTime() + CANCEL_DAYS_AHEAD * 86400000)
      .toISOString().substring(0, 10);
    if (cond) cWhere.push(cond);
    const { rows: cancellations } = await pool.query(
      `SELECT c.guest_name, LEFT(c.start,10) AS start, LEFT(c."end",10) AS "end",
              a.name AS apartment_name, h.name AS house_name, c.created_at
         FROM cancellations c
         JOIN apartments a ON a.id = c.apartment_id
         LEFT JOIN houses h ON h.id = a.house_id
        WHERE ${cWhere.join(' AND ')}
        ORDER BY c.created_at DESC
        LIMIT 50`,
      [from, cancelUntil]
    );
    if (hideGuest) cancellations.forEach(c => { c.guest_name = null; });

    res.json({ from, to, days, plan, apartments: result, houses: allHouses, cancellations });
  } catch(e) { next(e); }
});

// GET /api/cleaning-alert?plan=wiwa|mainstreet
router.get('/cleaning-alert', async (req, res, next) => {
  try {
    const rows = await getUncleanBeforeCheckin(req.query.plan || 'wiwa');
    res.json(rows);
  } catch(e) { next(e); }
});

module.exports = router;
