const express = require('express');
const { pool } = require('../db');
const { requireAdmin } = require('../services/auth');
const router = express.Router();

// Feste Checklisten-Punkte je Haus (vom Admin verwaltet). Die Putzkraft bekommt
// sie eingebettet über GET /api/apartments. Verwaltung nur für den Admin –
// requireAdmin pro Route (NICHT router.use, siehe notes.js).

router.get('/checklist', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.*, h.name AS house_name
         FROM checklist_items c
         LEFT JOIN houses h ON h.id = c.house_id
        ORDER BY (c.house_id IS NOT NULL), h.name, c.sort_order, c.id`
    );
    res.json(rows);
  } catch(e) { next(e); }
});

router.post('/checklist', requireAdmin, async (req, res, next) => {
  try {
    const { house_id, label } = req.body || {};
    if (!label || !label.trim()) return res.status(400).json({ error: 'Text ist erforderlich' });
    const { rows } = await pool.query(
      `INSERT INTO checklist_items (house_id, label) VALUES ($1,$2) RETURNING *`,
      [house_id || null, label.trim()]
    );
    res.status(201).json(rows[0]);
  } catch(e) { next(e); }
});

router.delete('/checklist/:id', requireAdmin, async (req, res, next) => {
  try {
    await pool.query(`DELETE FROM checklist_items WHERE id=$1`, [req.params.id]);
    res.status(204).end();
  } catch(e) { next(e); }
});

module.exports = router;
