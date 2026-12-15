const toastEl = document.getElementById('toast');
let lastTs = null;
let allHouses = [];
let editingAptId = null;
let importRows = [];
let structureRows = [];

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2500);
}

function applyLabels() {
  document.getElementById('lbl-clean').textContent           = t('roleClean');
  document.getElementById('lbl-stat-putzen').textContent     = t('statTodo');
  document.getElementById('lbl-stat-sauber').textContent     = t('statClean');
  document.getElementById('lbl-stat-belegt').textContent     = t('statOccupied');
  document.getElementById('lbl-panel-notif').textContent     = t('panelNotif');
  document.getElementById('lbl-panel-houses').textContent    = t('panelHouses');
  document.getElementById('lbl-panel-apts').textContent      = t('panelApts');
  document.getElementById('lbl-panel-import').textContent    = t('panelImport');
  document.getElementById('lbl-import-hint').textContent     = t('importHintNew') || t('importHint');
  document.getElementById('lbl-panel-import-structure').textContent = t('panelImportStructure');
  document.getElementById('lbl-import-structure-hint').textContent  = t('importStructureHint');
  document.getElementById('lbl-structure-btn').textContent          = t('importBtn');
  document.getElementById('btn-download-template').textContent      = t('importStructureBtn');
  document.getElementById('btn-structure-start').textContent        = t('importStructureStart');
  document.getElementById('lbl-import-btn').textContent      = t('importBtn');
  document.getElementById('btn-import-start').textContent    = t('importStart');
  document.getElementById('lbl-panel-add-house').textContent = t('panelAddHouse');
  document.getElementById('lbl-panel-add-apt').textContent   = t('panelAddApt');
  document.getElementById('th-name-h').textContent           = t('thName');
  document.getElementById('house-name').placeholder          = t('houseName');
  document.getElementById('apt-name').placeholder            = t('aptNamePlaceholder');
  document.getElementById('apt-pms').placeholder             = t('pmsCodePlaceholder');
  document.getElementById('btn-add-house').textContent       = t('btnAdd');
  document.getElementById('btn-add-apt').textContent         = t('btnAdd');
  document.getElementById('modal-lbl-name').textContent      = t('thName');
  document.getElementById('modal-lbl-pms').textContent       = t('pmsCode');
  document.getElementById('modal-lbl-house').textContent     = t('thHouse');
  document.getElementById('modal-cancel').textContent        = t('btnCancel');
  document.getElementById('modal-lbl-time').textContent      = t('checkoutTime');
  document.getElementById('modal-save').textContent          = t('btnSave');
  document.documentElement.lang = localStorage.getItem('ma_lang') || 'de';
}

function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function fmtDate(iso) {
  if (!iso) return '–';
  return new Date(iso).toLocaleDateString(document.documentElement.lang, {
    day: '2-digit', month: '2-digit', year: '2-digit'
  });
}

function fmtDateTime(iso) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString(document.documentElement.lang, {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  });
}

function fmtAge(iso) {
  if (!iso) return '';
  const diff = Math.round((Date.now() - new Date(iso)) / 60000);
  return diff < 1 ? t('justNow') : diff < 60 ? t('minutesAgo', diff) : fmtDateTime(iso);
}

function nightsBetween(s, e) { return Math.round((new Date(e) - new Date(s)) / 86400000); }

function statusLabel(s) {
  return { belegt: t('statusBelegt'), muss_geputzt_werden: t('statusPutzen'), sauber: t('statusSauber') }[s] || s;
}

// ── Notizen-Panel ─────────────────────────────────────────
function renderNotesPanel(apt) {
  const notes = (apt.notes || []).map(n => `
    <div class="note-row">
      <span class="note-row-text">${esc(n.message)}</span>
      <button class="note-del-btn" data-del-note="${n.id}">✕</button>
    </div>`).join('');
  return `
    <div class="notes-panel" id="notes-panel-${apt.id}">
      <div class="notes-panel-title">${t('notesTitle')}</div>
      <div class="note-list">${notes || `<div style="font-size:.8rem;color:var(--ink-muted)">${t('noteEmpty')}</div>`}</div>
      <div class="note-add-row">
        <input class="note-input" id="note-input-${apt.id}" type="text" placeholder="${t('notePlaceholder')}" maxlength="120"/>
        <button class="note-add-btn" data-apt-id="${apt.id}">${t('noteAdd')}</button>
      </div>
    </div>`;
}

// ── José-Notizen (nur Chalet Cecilia; sichtbar nur in Admin & Planer) ──
function isCeciliaApt(apt) {
  const houseName = allHouses.find(h => h.id === apt.house_id)?.name || '';
  return houseName.toLowerCase().includes('cecilia');
}
function isWhitePearlApt(apt) {
  const houseName = allHouses.find(h => h.id === apt.house_id)?.name || '';
  return houseName.toLowerCase().includes('white pearl');
}

function renderJoseNotesPanel(apt) {
  const notes = (apt.jose_notes || []).map(n => `
    <div class="note-row">
      <span class="note-row-text">${esc(n.message)}</span>
      <button class="note-del-btn" data-del-jose="${n.id}">✕</button>
    </div>`).join('');
  return `
    <div class="notes-panel" id="jose-panel-${apt.id}" style="background:rgba(74,143,212,.05);border-top:1px dashed var(--line)">
      <div class="notes-panel-title">📝 Notiz für José <span style="font-weight:400;color:var(--ink-muted)">(nur Admin &amp; Plan – nicht fürs Reinigungs-Team)</span></div>
      <div class="note-list">${notes || `<div style="font-size:.8rem;color:var(--ink-muted)">${t('noteEmpty')}</div>`}</div>
      <div class="note-add-row">
        <input class="note-input" id="jose-input-${apt.id}" type="text" placeholder="z. B. Rasen mähen, Filter tauschen" maxlength="120"/>
        <button class="note-add-btn" data-apt-jose="${apt.id}">${t('noteAdd')}</button>
      </div>
    </div>`;
}

function attachJoseNoteHandlers(apt) {
  const addBtn = document.querySelector(`[data-apt-jose="${apt.id}"].note-add-btn`);
  const input  = document.getElementById(`jose-input-${apt.id}`);
  if (!addBtn || !input) return;
  const doAdd = async () => {
    const msg = input.value.trim(); if (!msg) return;
    addBtn.disabled = true; addBtn.textContent = '…';
    try {
      await fetch(`/api/apartments/${apt.id}/notes`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ message: msg, note_type: 'jose' }),
      });
      input.value = ''; showToast(t('toastAdded')); loadApartments();
    } catch { showToast(t('toastError')); }
    finally { addBtn.textContent = t('noteAdd'); addBtn.disabled = false; }
  };
  addBtn.addEventListener('click', doAdd);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
  document.querySelectorAll(`#jose-panel-${apt.id} [data-del-jose]`).forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/notes/${btn.dataset.delJose}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadApartments();
    });
  });
}

// ── Buchungen-Panel ───────────────────────────────────────
function parsePersons(persons) {
  if (!persons) return { adults: 0, children: 0, babies: 0 };
  const a = (persons.match(/(\d+)\s*Erw/i)  || [0,0])[1];
  const k = (persons.match(/(\d+)\s*Kind/i) || [0,0])[1];
  const b = (persons.match(/(\d+)\s*Baby/i) || [0,0])[1];
  return { adults: Number(a), children: Number(k), babies: Number(b) };
}

// Alt-Werte ('ja'/'nein') als Anzahl deuten: ja→1, nein→0, Ziffer→Ziffer
function svcCount(v) {
  if (v === 'ja')   return '1';
  if (v === 'nein') return '0';
  return /^\d+$/.test(String(v ?? '')) ? String(v) : '';
}

// Schalter für Zusatzleistungen pro Buchung.
// Kinderbett & Hochstuhl: ANZAHL (0–4) bei ALLEN Apartments.
// Frühstück: nur Cecilia. Zwischenreinigung: Cecilia + White Pearl.
// extras = { breakfast: bool, interim: bool }
function renderServiceToggles(b, extras) {
  const btn = (field, val, label, active) => `
    <button class="btn-sync" data-svc="${b.id}" data-field="${field}" data-val="${val}"
      style="${active ? 'background:var(--accent);color:var(--on-accent);border-color:var(--accent);font-weight:700;' : ''}">${label}</button>`;
  // mit/ohne-Gruppe (Frühstück, Zwischenreinigung)
  const ynGroup = (icon, labelText, field, cur) => `
      <span class="persons-label" style="margin-left:.7rem">${icon} ${labelText}:</span>
      ${btn(field, 'ja', 'mit', cur === 'ja')}
      ${btn(field, 'nein', 'ohne', cur === 'nein')}`;
  // Anzahl-Gruppe (Kinderbett, Hochstuhl): 0,1,2,3,4
  const countGroup = (icon, labelText, field, cur) => {
    const c = svcCount(cur);
    return `
      <span class="persons-label" style="margin-left:.7rem">${icon} ${labelText}:</span>
      ${[0,1,2,3,4].map(n => btn(field, String(n), String(n), c === String(n))).join('')}`;
  };
  return `
    <div class="persons-editor" data-svc-wrap
         data-bc="${svcCount(b.baby_cot)}" data-hc="${svcCount(b.high_chair)}"
         data-bf="${b.breakfast || ''}" data-ic="${b.interim_clean || ''}"
         style="margin-top:.35rem;flex-wrap:wrap">
      ${countGroup('🛏️', 'Kinderbett', 'baby_cot', b.baby_cot)}
      ${countGroup('🪑', 'Hochstuhl', 'high_chair', b.high_chair)}
      ${extras.breakfast ? ynGroup('🥐', 'Frühstück', 'breakfast', b.breakfast) : ''}
      ${extras.interim   ? ynGroup('🧹', 'Zwischenreinigung', 'interim_clean', b.interim_clean) : ''}
    </div>`;
}

function renderAdminBookings(bookings, extras) {
  if (!bookings?.length) return `<div style="font-size:.8rem;color:var(--ink-muted)">${t('noUpcoming')}</div>`;
  return bookings.map(b => {
    const p = parsePersons(b.persons);
    const isLM = b.highlighted_until && new Date() < new Date(b.highlighted_until);
    const isManual = b.source === 'manual';
    return `
    <div class="admin-booking-row${isLM ? ' last-minute' : ''}${isManual ? ' manual' : ''}" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.3rem;flex-wrap:wrap">
        ${isLM ? `<span class="last-minute-badge">${t('lastMinute')}</span>` : ''}
        ${isManual ? `<span class="manual-badge">${t('manualBadge')}</span>` : ''}
        ${isManual ? `<button class="btn-del-booking" data-del-booking="${b.id}">✕</button>` : ''}
      </div>
      <div style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
        <div class="admin-booking-in">
          <span class="admin-booking-label">${t('checkin')}</span>
          <span class="admin-booking-date">${fmtDate(b.start)}</span>
        </div>
        <span class="admin-booking-arrow">→</span>
        <div class="admin-booking-out">
          <span class="admin-booking-label">${t('checkout2')}</span>
          <span class="admin-booking-date">${fmtDate(b.end)}</span>
        </div>
        ${b.guest_name ? `<span style="font-size:.75rem;color:var(--ink-soft)">👤 ${esc(b.guest_name)}</span>` : ''}
        <span class="admin-booking-nights">${t('night', nightsBetween(b.start, b.end))}</span>
      </div>
      <div class="persons-editor">
        <span class="persons-label">👥 ${t('personsEdit')}:</span>
        <div class="persons-field">
          <span class="persons-label">${t('adults')}</span>
          <input class="persons-input" type="number" min="0" max="20" value="${p.adults}" data-booking="${b.id}" data-field="adults"/>
        </div>
        <div class="persons-field">
          <span class="persons-label">${t('children')}</span>
          <input class="persons-input" type="number" min="0" max="20" value="${p.children}" data-booking="${b.id}" data-field="children"/>
        </div>
        <div class="persons-field">
          <span class="persons-label">${t('babies')}</span>
          <input class="persons-input" type="number" min="0" max="20" value="${p.babies}" data-booking="${b.id}" data-field="babies"/>
        </div>
        <button class="persons-save-btn" data-save-booking="${b.id}">✓</button>
      </div>
      ${renderServiceToggles(b, extras)}
    </div>`;
  }).join('');
}

function attachNoteHandlers(apt) {
  const addBtn = document.querySelector(`[data-apt-id="${apt.id}"].note-add-btn`);
  const input  = document.getElementById(`note-input-${apt.id}`);
  if (!addBtn || !input) return;
  const doAdd = async () => {
    const msg = input.value.trim(); if (!msg) return;
    addBtn.disabled = true; addBtn.textContent = '…';
    try {
      await fetch(`/api/apartments/${apt.id}/notes`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ message: msg }),
      });
      input.value = ''; showToast(t('toastAdded')); loadApartments();
    } catch { showToast(t('toastError')); }
    finally { addBtn.textContent = t('noteAdd'); addBtn.disabled = false; }
  };
  addBtn.addEventListener('click', doAdd);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
  document.querySelectorAll(`#notes-panel-${apt.id} [data-del-note]`).forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/notes/${btn.dataset.delNote}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadApartments();
    });
  });
}

// ── Edit Modal ────────────────────────────────────────────
function openEditModal(apt) {
  editingAptId = apt.id;
  document.getElementById('modal-title').textContent    = t('editTitle');
  document.getElementById('modal-apt-name').value       = apt.name || '';
  document.getElementById('modal-apt-pms').value        = apt.pms_code || '';
  document.getElementById('modal-apt-pms').placeholder  = t('pmsCodePlaceholder');
  document.getElementById('modal-apt-name').placeholder = t('aptNamePlaceholder');
  document.getElementById('modal-apt-time').value       = apt.checkout_time || '09:30';
  document.getElementById('modal-error').textContent    = '';
  const sel = document.getElementById('modal-apt-house');
  sel.innerHTML = `<option value="">${t('houseSelect')}</option>` +
    allHouses.map(h => `<option value="${h.id}" ${h.id == apt.house_id ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
  const modal = document.getElementById('edit-modal');
  modal.style.display = 'flex';
  requestAnimationFrame(() => modal.classList.remove('closing'));
}

function closeEditModal() {
  const modal = document.getElementById('edit-modal');
  modal.classList.add('closing');
  setTimeout(() => { modal.style.display = 'none'; modal.classList.remove('closing'); }, 200);
  editingAptId = null;
}

document.getElementById('modal-cancel').addEventListener('click', closeEditModal);
document.getElementById('edit-modal').addEventListener('click', e => {
  if (e.target === document.getElementById('edit-modal')) closeEditModal();
});

document.getElementById('modal-save').addEventListener('click', async () => {
  if (!editingAptId) return;
  const name          = document.getElementById('modal-apt-name').value.trim();
  const pms_code      = document.getElementById('modal-apt-pms').value.trim();
  const checkout_time = document.getElementById('modal-apt-time').value || '09:30';
  const house_id      = document.getElementById('modal-apt-house').value;
  document.getElementById('modal-error').textContent = '';
  try {
    const res = await fetch(`/api/apartments/${editingAptId}`, {
      method: 'PUT', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ name, pms_code: pms_code||null, checkout_time, house_id: house_id||null }),
    });
    if (!res.ok) { const d = await res.json(); throw new Error(d.error); }
    showToast(t('toastSaved'));
    closeEditModal();
    loadApartments(); loadManageApts(); loadHouses();
  } catch(err) { document.getElementById('modal-error').textContent = err.message; }
});

// ── Excel Import ──────────────────────────────────────────
const fileInput = document.getElementById('excel-file-input');
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  if (!file) return;
  document.getElementById('import-filename').textContent = file.name;
  document.getElementById('import-result').innerHTML = '';
  importRows = [];
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb   = XLSX.read(e.target.result, { type: 'array', cellDates: true });
      const ws   = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false });
      importRows = [];

      // ── Format B (PMS-Export): Kopfzeile "Zi-Nr.", Aufenthalt kombiniert
      //    z. B. "16.06. - 18.06.2026 (2)" – wie in routes/import.js
      let headerRowB = -1, colZi = -1, colName = -1, colPers = -1, colStay = -1;
      for (let i = 0; i < data.length && headerRowB === -1; i++) {
        const row = data[i] || [];
        for (let c = 0; c < row.length; c++) {
          const val = String(row[c] || '').trim().toLowerCase();
          if (val === 'zi-nr.' || val === 'zi-nr' || val === 'zimmer-nr.') {
            headerRowB = i; colZi = c;
            row.forEach((h, cc) => {
              const v = String(h || '').trim().toLowerCase();
              if (v === 'name')            colName = cc;
              if (v.startsWith('pers'))    colPers = cc;
              if (v.startsWith('aufenthalt')) colStay = cc;
            });
            break;
          }
        }
      }

      if (headerRowB !== -1 && colStay !== -1) {
        for (let i = headerRowB + 1; i < data.length; i++) {
          const row = data[i] || [];
          const code = String(row[colZi] || '').trim();
          const stay = String(row[colStay] || '').trim();
          if (!code || !stay) continue;
          const m = stay.match(/(\d{1,2})\.(\d{1,2})\.(?:\s*(\d{4}))?\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
          if (!m) continue;
          const [, d1, m1, y1, d2, m2, yr] = m;
          const year2 = parseInt(yr);
          let year1 = y1 ? parseInt(y1) : year2;
          if (!y1 && parseInt(m1) > parseInt(m2)) year1 = year2 - 1;
          importRows.push({
            zimmer:   code,
            gast:     String(row[colName] || '').trim(),
            personen: String(row[colPers] || '').trim().replace(/\u00a0/g, ' '),
            anreise:  `${year1}-${m1.padStart(2,'0')}-${d1.padStart(2,'0')}`,
            abreise:  `${year2}-${m2.padStart(2,'0')}-${d2.padStart(2,'0')}`,
          });
        }
      } else {
        // ── Format A (altes Excel): Kopfzeile "Zimmer" in Spalte B
        let headerRow = -1;
        for (let i = 0; i < data.length; i++) {
          const row = data[i];
          if (row && String(row[1] || '').trim().toLowerCase() === 'zimmer') { headerRow = i; break; }
        }
        if (headerRow === -1) {
          document.getElementById('import-preview').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">${t('importNoRows')}</div>`;
          return;
        }
        for (let i = headerRow + 1; i < data.length; i++) {
          const row = data[i];
          if (!row || !row[1]) continue;
          importRows.push({
            zimmer:   String(row[1] || '').trim(),
            gast:     String(row[2] || '').trim(),
            personen: String(row[3] || '').trim(),
            anreise:  String(row[4] || '').trim(),
            abreise:  String(row[5] || '').trim(),
          });
        }
      }
      if (!importRows.length) {
        document.getElementById('import-preview').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">${t('importNoRows')}</div>`;
        document.getElementById('btn-import-start').style.display = 'none';
        return;
      }
      const cols = t('importCols');
      const previewRows = importRows.slice(0, 5).map(r => `
        <tr><td>${esc(r.zimmer)}</td><td>${esc(r.gast)}</td>
        <td style="color:var(--accent);font-weight:600">${esc(r.personen)}</td>
        <td>${esc(r.anreise)}</td><td>${esc(r.abreise)}</td></tr>`).join('');
      document.getElementById('import-preview').innerHTML = `
        <div class="section-label" style="margin-bottom:.5rem">${t('importPreview')} (${importRows.length})</div>
        <div class="import-preview"><table>
          <thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead>
          <tbody>${previewRows}</tbody>
        </table></div>`;
      document.getElementById('btn-import-start').style.display = 'block';
    } catch(err) {
      document.getElementById('import-preview').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">Fehler: ${err.message}</div>`;
    }
  };
  reader.readAsArrayBuffer(file);
});

document.getElementById('btn-import-start').addEventListener('click', async () => {
  if (!importRows.length) return;
  const btn = document.getElementById('btn-import-start');
  btn.disabled = true; btn.textContent = '…';
  try {
    const res = await fetch('/api/import-bookings', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ rows: importRows }),
    });
    const data = await res.json();
    const resultEl = document.getElementById('import-result');
    const msg = t('importResult', data.created, data.updated, data.skipped);
    resultEl.className = `import-result ${data.skipped > 0 ? 'partial' : 'success'}`;
    resultEl.textContent = msg;
    if (data.created + data.updated > 0) { showToast(`${data.created + data.updated} ${t('importPersons')} importiert ✓`); loadApartments(); loadHouses(); }
    checkImportWarning();
  } catch(err) {
    document.getElementById('import-result').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">${err.message}</div>`;
  } finally { btn.disabled = false; btn.textContent = t('importStart'); }
});

// ── Struktur-Import ──────────────────────────────────────
document.getElementById('btn-download-template').addEventListener('click', () => {
  const cols = t('importStructureCols');
  const ws = XLSX.utils.aoa_to_sheet([
    cols,
    ['Jordans Lodge', 'Alpenrose', '', 'LODG1'],
    ['Jordans Lodge', 'Enzian',    '', 'LODG2'],
    ['MYALPS Mühlhof','Studio',   '', 'Studi'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Struktur');
  XLSX.writeFile(wb, 'myalps_struktur_vorlage.xlsx');
});

document.getElementById('structure-file-input').addEventListener('change', () => {
  const file = document.getElementById('structure-file-input').files[0];
  if (!file) return;
  document.getElementById('structure-filename').textContent = file.name;
  document.getElementById('structure-result').innerHTML = '';
  structureRows = [];
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb   = XLSX.read(e.target.result, { type: 'array' });
      const ws   = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false });
      let headerRow = 0;
      for (let i = 0; i < data.length; i++) {
        const first = String(data[i]?.[0] || '').toLowerCase();
        if (first === 'haus' || first === 'house') { headerRow = i; break; }
      }
      structureRows = [];
      for (let i = headerRow + 1; i < data.length; i++) {
        const row = data[i];
        if (!row || !row[0]) continue;
        structureRows.push({ haus: String(row[0]||'').trim(), apartment: String(row[1]||'').trim(), ical_url: String(row[2]||'').trim(), pms_code: String(row[3]||'').trim() });
      }
      if (!structureRows.length) {
        document.getElementById('structure-preview').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">${t('importNoRows')}</div>`;
        return;
      }
      const cols = t('importStructureCols');
      const previewRows = structureRows.slice(0,6).map(r => `
        <tr><td>${esc(r.haus)}</td><td>${esc(r.apartment)}</td>
        <td style="color:var(--ink-soft);font-size:.75rem">${r.ical_url?'✓':'–'}</td>
        <td style="color:var(--accent)">${esc(r.pms_code)||'–'}</td></tr>`).join('');
      document.getElementById('structure-preview').innerHTML = `
        <div class="section-label" style="margin-bottom:.5rem">${t('importPreview')} (${structureRows.length})</div>
        <div class="import-preview"><table>
          <thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead>
          <tbody>${previewRows}</tbody>
        </table></div>`;
      document.getElementById('btn-structure-start').style.display = 'block';
    } catch(err) {
      document.getElementById('structure-preview').innerHTML = `<div style="color:var(--putzen);font-size:.82rem">Fehler: ${err.message}</div>`;
    }
  };
  reader.readAsArrayBuffer(file);
});

document.getElementById('btn-structure-start').addEventListener('click', async () => {
  if (!structureRows.length) return;
  const btn = document.getElementById('btn-structure-start');
  btn.disabled = true; btn.textContent = '…';
  try {
    const res = await fetch('/api/import-structure', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ rows: structureRows }),
    });
    const data = await res.json();
    const resultEl = document.getElementById('structure-result');
    resultEl.className = 'import-result success';
    resultEl.textContent = t('importStructureResult', data.housesCreated, data.housesExisting, data.aptsCreated, data.aptsExisting);
    showToast(`${data.housesCreated + data.aptsCreated} neue Einträge angelegt ✓`);
    loadHouses(); loadApartments();
  } catch(err) {
    document.getElementById('structure-result').textContent = err.message;
  } finally { btn.disabled = false; btn.textContent = t('importStructureStart'); }
});

// ── Apartments Verwaltung (Bearbeiten/Löschen) ───────────
async function loadManageApts() {
  const tbody = document.getElementById('manage-apt-tbody');
  if (!tbody) return;
  const apts = await (await fetch('/api/apartments')).json();
  const houseMap = Object.fromEntries(allHouses.map(h => [h.id, h.name]));

  if (!apts.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="color:var(--ink-muted);padding:1.1rem">${t('noApts')}</td></tr>`;
    return;
  }

  tbody.innerHTML = apts.map(apt => `
    <tr>
      <td style="font-weight:700;color:var(--ink)">${esc(apt.name)}</td>
      <td style="font-size:.82rem;color:var(--ink-soft)">${esc(houseMap[apt.house_id]||'–')}</td>
      <td style="font-size:.82rem;color:var(--accent)">${esc(apt.pms_code||'–')}</td>
      <td style="text-align:right"><button class="btn-edit" data-manage-edit="${apt.id}">${t('editApt')}</button></td>
    </tr>`).join('');

  tbody.querySelectorAll('[data-manage-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const apt = apts.find(a => String(a.id) === btn.dataset.manageEdit);
      if (apt) openEditModal(apt);
    });
  });
}

// ── Verwaltung Toggle ────────────────────────────────────
async function loadLastImport() {
  const el = document.getElementById('last-import-time');
  if (!el) return;
  try {
    const { last_auto_import } = await (await fetch('/api/last-import')).json();
    if (last_auto_import) {
      el.textContent = new Date(last_auto_import).toLocaleString('de-DE', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }) + ' Uhr';
    } else {
      el.textContent = 'noch kein automatischer Import';
    }
  } catch { el.textContent = '–'; }
}

function initVerwaltungToggle() {
  const btn      = document.getElementById('btn-verwaltung-toggle');
  const panels   = document.getElementById('verwaltung-panels');
  const chevron  = document.getElementById('verwaltung-chevron');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const open = panels.style.display === 'none';
    panels.style.display = open ? 'block' : 'none';
    chevron.style.transform = open ? 'rotate(180deg)' : '';
    btn.style.borderColor = open ? 'var(--accent)' : 'var(--line)';
    btn.style.color = open ? 'var(--accent)' : 'var(--ink-soft)';
    if (open) { loadManageApts(); loadLastImport(); }
  });
}

// ── Häuser ────────────────────────────────────────────────
// Gewünschte Reihenfolge der Häuser im Admin (per Stichwort im Namen)
const HOUSE_ORDER = ['historical', 'mühlhof', 'pure', 'lodge', 'cecilia', 'white pearl', 'pirchhof'];
function houseRank(name) {
  const n = (name || '').toLowerCase().replace(/ü/g, 'u');
  for (let i = 0; i < HOUSE_ORDER.length; i++) {
    if (n.includes(HOUSE_ORDER[i].replace(/ü/g, 'u'))) return i;
  }
  return HOUSE_ORDER.length; // unbekannte Häuser ans Ende
}

async function loadHouses() {
  allHouses = (await (await fetch('/api/houses')).json());
  allHouses.sort((a, b) => houseRank(a.name) - houseRank(b.name) || (a.name || '').localeCompare(b.name || ''));
  document.getElementById('houses-tbody').innerHTML = allHouses.map(h => `
    <tr>
      <td><div style="font-size:1rem;font-weight:700;color:var(--ink)">${esc(h.name)}</div></td>
      <td style="font-size:.85rem;color:var(--ink-soft)">${h.total||0}</td>
      <td><button class="btn-sync" data-del-house="${h.id}">${t('btnDelete')}</button></td>
    </tr>`).join('')
    || `<tr><td colspan="3" style="color:var(--ink-muted);padding:1.1rem">${t('noHousesAdmin')}</td></tr>`;

  document.querySelectorAll('[data-del-house]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/houses/${btn.dataset.delHouse}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadHouses(); loadApartments();
    });
  });

  document.getElementById('apt-house').innerHTML =
    `<option value="">${t('houseSelect')}</option>` +
    allHouses.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');

}

// ── Reparaturen (Schadensmeldungen) ──────────────────────
const DEFECT_CAT_LABEL = {
  light: '💡 Licht/Strom', water: '🚿 Wasser/Bad', furniture: '🛋️ Möbel',
  key: '🔑 Schlüssel/Tür', other: '❓ Sonstiges',
};
let openDefectAptIds = new Set();       // Apartment-IDs mit offener Meldung
let openDefectHouseCount = new Map();   // Haus-ID → Anzahl offener Meldungen

async function loadDefects() {
  let defects = [];
  try { defects = await (await fetch('/api/defects')).json(); } catch { return; }
  if (!Array.isArray(defects)) defects = [];

  openDefectAptIds = new Set(defects.map(d => d.apartment_id));
  openDefectHouseCount = new Map();
  defects.forEach(d => openDefectHouseCount.set(d.house_id, (openDefectHouseCount.get(d.house_id) || 0) + 1));

  const panel = document.getElementById('defects-panel');
  const list = document.getElementById('defect-list');
  panel.style.display = defects.length ? 'block' : 'none';

  list.innerHTML = defects.map(d => {
    const when = fmtDate ? '' : '';
    const cat = DEFECT_CAT_LABEL[d.category] || d.category;
    const ort = `${d.house_name ? '🏠 ' + esc(d.house_name) + ' · ' : ''}<strong>${esc(d.apartment_name)}</strong>`;
    const zeit = new Date(d.created_at).toLocaleString('de-DE', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
    return `
    <div style="border:1px solid var(--line);border-left:3px solid var(--putzen);border-radius:8px;padding:.7rem .8rem;margin-bottom:.6rem">
      <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.35rem">
        <span style="font-weight:800;color:var(--ink)">${cat}</span>
        <span style="color:var(--ink-soft);font-size:.85rem">${ort}</span>
        <span style="flex:1"></span>
        <span style="font-size:.72rem;color:var(--ink-muted)">${zeit}${d.reporter ? ' · ' + esc(d.reporter) : ''}</span>
      </div>
      ${d.message ? `<div style="font-size:.9rem;color:var(--ink);white-space:pre-line;margin-bottom:.4rem">${esc(d.message)}</div>` : ''}
      ${d.photo ? `<img src="${d.photo}" alt="" data-defect-photo style="max-width:140px;max-height:140px;border-radius:8px;border:1px solid var(--line);cursor:pointer;display:block;margin-bottom:.4rem"/>` : ''}
      <div style="display:flex;gap:.5rem">
        <button class="btn-primary" data-defect-done="${d.id}" style="font-size:.8rem;padding:.4rem .9rem">✓ Erledigt</button>
        <button data-defect-del="${d.id}" style="background:none;border:1px solid var(--line);border-radius:7px;color:var(--ink-soft);font-size:.8rem;padding:.4rem .7rem;cursor:pointer">Löschen</button>
      </div>
    </div>`;
  }).join('');

  list.querySelectorAll('[data-defect-done]').forEach(b => b.addEventListener('click', async () => {
    await fetch(`/api/defects/${b.dataset.defectDone}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ status:'done' }) });
    showToast('Als erledigt markiert ✓'); loadDefects();
  }));
  list.querySelectorAll('[data-defect-del]').forEach(b => b.addEventListener('click', async () => {
    await fetch(`/api/defects/${b.dataset.defectDel}`, { method:'DELETE' });
    showToast(t('toastDeleted')); loadDefects();
  }));
  list.querySelectorAll('[data-defect-photo]').forEach(img => img.addEventListener('click', () => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:1rem;cursor:zoom-out';
    ov.innerHTML = `<img src="${img.src}" style="max-width:100%;max-height:100%;border-radius:8px"/>`;
    ov.addEventListener('click', () => ov.remove());
    document.body.appendChild(ov);
  }));

  // Werkzeug-Zeichen in der aktuell sichtbaren Apartment-Ansicht auffrischen
  if (allAptsCache.length) { selectedHouseAdmin ? renderHouseApts(selectedHouseAdmin) : renderHouseTiles(); }
}

// ── Apartments – Kachel-Ansicht ──────────────────────────
let selectedHouseAdmin = null;
let allAptsCache = [];

async function loadApartments() {
  allAptsCache = await (await fetch('/api/apartments')).json();

  // Stats berechnen
  const c = { muss_geputzt_werden:0, sauber:0, belegt:0 };
  allAptsCache.forEach(a => { if(c[a.status]!==undefined) c[a.status]++; });
  document.getElementById('stat-putzen').textContent = c.muss_geputzt_werden;
  document.getElementById('stat-sauber').textContent = c.sauber;
  document.getElementById('stat-belegt').textContent = c.belegt;

  if (selectedHouseAdmin) {
    renderHouseApts(selectedHouseAdmin);
  } else {
    renderHouseTiles();
  }
}

function renderHouseTiles() {
  const container = document.getElementById('apt-houses-container');

  // Häuser gruppieren
  const houseMap = new Map();
  allHouses.forEach(h => houseMap.set(h.id, { ...h, apts: [] }));
  allAptsCache.forEach(apt => {
    const hid = apt.house_id || 0;
    if (!houseMap.has(hid)) houseMap.set(hid, { id: hid, name: '–', apts: [] });
    houseMap.get(hid).apts.push(apt);
  });
  // Leere Häuser entfernen
  for (const [hid, h] of houseMap) { if (!h.apts.length) houseMap.delete(hid); }

  let html = '<div class="house-grid">';
  houseMap.forEach((house) => {
    const putzen  = house.apts.filter(a => a.status === 'muss_geputzt_werden').length;
    const sauber  = house.apts.filter(a => a.status === 'sauber').length;
    const belegt  = house.apts.filter(a => a.status === 'belegt').length;
    const defekte = openDefectHouseCount.get(house.id) || 0;
    const stats = [
      putzen ? `<span class="house-tile-stat putzen">⚠ ${putzen} ${t('statusPutzen')}</span>` : '',
      sauber ? `<span class="house-tile-stat sauber">✓ ${sauber} ${t('statusSauber')}</span>` : '',
      belegt ? `<span class="house-tile-stat belegt">● ${belegt} ${t('statusBelegt')}</span>` : '',
      defekte ? `<span class="house-tile-stat defect">🔧 ${defekte} Reparatur${defekte !== 1 ? 'en' : ''}</span>` : '',
    ].filter(Boolean).join('');

    html += `
      <div class="house-tile" data-house-tile="${house.id}">
        <div class="house-tile-name">${esc(house.name)}</div>
        <div class="house-tile-count">${house.apts.length} Apartment${house.apts.length !== 1 ? 's' : ''}</div>
        <div class="house-tile-stats">${stats}</div>
        <span class="house-tile-arrow">→</span>
      </div>`;
  });
  html += '</div>';
  container.innerHTML = html;

  container.querySelectorAll('[data-house-tile]').forEach(tile => {
    tile.addEventListener('click', () => {
      selectedHouseAdmin = parseInt(tile.dataset.houseTile);
      renderHouseApts(selectedHouseAdmin);
    });
  });
}

function renderHouseApts(houseId) {
  const container = document.getElementById('apt-houses-container');
  const house = allHouses.find(h => h.id === houseId) || { name: '–' };
  const apts  = allAptsCache.filter(a => a.house_id === houseId);

  let html = `
    <div class="apt-back-bar">
      <button class="btn-back-house" id="btn-back-to-houses">← ${t('panelHouses')}</button>
      <span class="apt-back-house-name">${esc(house.name)}</span>
    </div>`;

  if (!apts.length) {
    html += `<div style="padding:1.25rem;color:var(--ink-muted);font-size:.85rem">${t('noApts')}</div>`;
  } else {
    html += `<table class="apt-table" style="margin:0"><tbody>`;
    apts.forEach(apt => { html += renderAptRow(apt); });
    html += `</tbody></table>`;
  }

  container.innerHTML = html;

  document.getElementById('btn-back-to-houses').addEventListener('click', () => {
    selectedHouseAdmin = null;
    renderHouseTiles();
  });

  apts.forEach(apt => {
    if (isCeciliaApt(apt)) attachJoseNoteHandlers(apt);
  });

  // Zusatzleistungs-Schalter (Kinderbett/Hochstuhl bei allen, Frühstück/
  // Zwischenreinigung nur bei Cecilia). Es wird nur das geklickte Feld
  // gesendet – der Server lässt die übrigen unangetastet.
  const svcKey = { baby_cot: 'bc', high_chair: 'hc', breakfast: 'bf', interim_clean: 'ic' };
  container.querySelectorAll('[data-svc]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const wrap = btn.closest('[data-svc-wrap]');
      const field = btn.dataset.field;
      const currentVal = wrap.dataset[svcKey[field]] || null;
      // Nochmal auf den aktiven Wert klicken = Angabe entfernen
      const newVal = (currentVal === btn.dataset.val) ? null : btn.dataset.val;
      btn.disabled = true;
      try {
        await fetch(`/api/bookings/${btn.dataset.svc}/services`, {
          method: 'PUT', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ [field]: newVal }),
        });
        showToast(t('toastSaved'));
        loadApartments();
      } catch { showToast(t('toastError')); btn.disabled = false; }
    });
  });

  container.querySelectorAll('[data-del-booking]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/bookings/${btn.dataset.delBooking}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadApartments();
    });
  });

  container.querySelectorAll('[data-save-booking]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.saveBooking;
      const adults   = container.querySelector(`[data-booking="${id}"][data-field="adults"]`)?.value   || 0;
      const children = container.querySelector(`[data-booking="${id}"][data-field="children"]`)?.value || 0;
      const babies   = container.querySelector(`[data-booking="${id}"][data-field="babies"]`)?.value   || 0;
      btn.disabled = true; btn.textContent = '…';
      try {
        await fetch(`/api/bookings/${id}/persons`, {
          method: 'PUT', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ adults: Number(adults), children: Number(children), babies: Number(babies) }),
        });
        showToast(t('toastSaved')); loadApartments();
      } catch { showToast(t('toastError')); btn.disabled = false; btn.textContent = '✓'; }
    });
  });

  container.querySelectorAll('[data-apt-time]').forEach(input => {
    input.addEventListener('change', async () => {
      const id = input.dataset.aptTime;
      input.style.borderColor = 'var(--accent)';
      try {
        await fetch(`/api/apartments/${id}`, {
          method: 'PUT', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ checkout_time: input.value || '09:30' }),
        });
        showToast('⏰ Reinigungszeit gespeichert');
        setTimeout(() => input.style.borderColor = '', 1500);
        loadManageApts();
      } catch { input.style.borderColor = 'var(--putzen)'; }
    });
  });
}

function renderAptRow(apt) {
  return `
    <tr>
      <td colspan="5" style="padding:0">
        <table style="width:100%;border-collapse:collapse">
          <tr>
            <td style="padding:.6rem 1.1rem .75rem;width:28%;border-top:3px solid var(--accent)">
              <div style="text-align:center;padding:.2rem 0 .35rem">
                <span style="display:inline-block;background:var(--accent);color:var(--on-accent);font-size:1.05rem;font-weight:800;letter-spacing:.01em;padding:.32rem 1rem;border-radius:999px">${esc(apt.name)}</span>${openDefectAptIds.has(apt.id) ? '<span class="defect-flag" title="Offene Reparatur">🔧</span>' : ''}
              </div>
              <div style="display:flex;align-items:center;justify-content:center;gap:.4rem;margin-top:.25rem">
                <span style="font-size:.68rem;color:var(--ink-muted)">⏰ ${t('cleanFrom')}:</span>
                <input type="time" step="300" class="apt-time-inline" data-apt-time="${apt.id}"
                  value="${esc(apt.checkout_time||'09:30')}"
                  style="background:var(--surface-3);border:1px solid var(--line);border-radius:6px;color:var(--ink);padding:.2rem .4rem;font-size:.8rem;font-weight:600;outline:none;cursor:pointer;width:80px"/>
              </div>
            </td>
            <td style="padding:.75rem .5rem;width:18%"><span class="badge ${apt.status}">${statusLabel(apt.status)}</span></td>
            <td style="padding:.75rem .5rem;width:18%"></td>
            <td style="padding:.75rem 1.1rem"></td>
          </tr>
          ${isCeciliaApt(apt) ? `<tr><td colspan="5" style="padding:0">${renderJoseNotesPanel(apt)}</td></tr>` : ''}
          <tr>
            <td colspan="5" style="padding:0">
              <div class="admin-bookings-panel">
                <div class="admin-bookings-title">📅 ${t('upcomingBookings')}</div>
                ${renderAdminBookings(apt.upcoming_bookings, { breakfast: isCeciliaApt(apt), interim: isCeciliaApt(apt) || isWhitePearlApt(apt) })}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>`;
}

// ── Benachrichtigungen ────────────────────────────────────
async function loadNotifications() {
  const url = lastTs ? `/api/notifications?since=${encodeURIComponent(lastTs)}` : '/api/notifications';
  const items = await (await fetch(url)).json();
  if (items.length > 0) {
    const active = document.activeElement;
    const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (lastTs && !isTyping) { loadApartments(); loadHouses(); }
    lastTs = items[0].created_at;
  }
  if (!lastTs) lastTs = new Date().toISOString();
  const all = await (await fetch('/api/notifications')).json();
  document.getElementById('notifications').innerHTML = all.slice(0,12).map(n => `
    <div class="notif-item">
      <div class="notif-dot"></div>
      <div class="notif-text">${esc(n.message)}</div>
      <div class="notif-time">${fmtAge(n.created_at)}</div>
    </div>`).join('')
    || `<div style="padding:1.1rem;color:var(--ink-muted);font-size:.85rem">${t('noNotifs')}</div>`;
}

// ── Formulare ─────────────────────────────────────────────
document.getElementById('add-house-form').addEventListener('submit', async e => {
  e.preventDefault();
  document.getElementById('house-form-error').textContent = '';
  const name = document.getElementById('house-name').value.trim();
  try {
    const res = await fetch('/api/houses', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      let msg = `Fehler ${res.status}`;
      try { const d = await res.json(); msg = d.error || msg; } catch {}
      throw new Error(msg);
    }
    e.target.reset(); showToast(t('toastAdded')); loadHouses();
  } catch(err) { document.getElementById('house-form-error').textContent = err.message; }
});

document.getElementById('add-apt-form').addEventListener('submit', async e => {
  e.preventDefault();
  document.getElementById('apt-form-error').textContent = '';
  const name     = document.getElementById('apt-name').value.trim();
  const pms_code = document.getElementById('apt-pms').value.trim();
  const house_id = document.getElementById('apt-house').value;
  try {
    const res = await fetch('/api/apartments', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ name, pms_code: pms_code||null, house_id: house_id||null }),
    });
    if (!res.ok) {
      let msg = `Fehler ${res.status}`;
      try { const d = await res.json(); msg = d.error || msg; } catch {}
      throw new Error(msg);
    }
    e.target.reset(); showToast(t('toastAdded')); loadApartments(); loadManageApts(); loadHouses();
  } catch(err) { document.getElementById('apt-form-error').textContent = err.message; }
});



// Plan-Dropdown
const planMenuBtn  = document.getElementById('btn-plan-menu');
const planDropdown = document.getElementById('plan-dropdown');
if (planMenuBtn) {
  planMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    planDropdown.style.display = planDropdown.style.display === 'none' ? 'block' : 'none';
  });
  document.addEventListener('click', () => { if(planDropdown) planDropdown.style.display = 'none'; });
}

// ── Reinigungslog ────────────────────────────────────────
async function loadCleaningLog() {
  const body = document.getElementById('cleaning-log-body');
  if (!body) return;
  try {
    const { total, slots, recent, recentOetztal = [] } = await (await fetch('/api/cleanings/stats')).json();

    if (!total) {
      body.innerHTML = `<div style="color:var(--ink-muted);font-size:.82rem">Noch keine Reinigungen bestätigt.</div>`;
      return;
    }

    // Balkendiagramm
    const maxCount = Math.max(...slots.map(s => s.count), 1);
    const bars = slots.map(s => {
      const pct = total > 0 ? Math.round(s.count / total * 100) : 0;
      const barW = Math.round(s.count / maxCount * 100);
      return `
        <div style="display:grid;grid-template-columns:90px 1fr 38px;align-items:center;gap:.6rem;margin-bottom:.55rem">
          <div style="font-size:.72rem;color:var(--ink-soft);text-align:right">${s.label}</div>
          <div style="height:22px;background:var(--surface-3);border-radius:4px;overflow:hidden">
            <div style="height:100%;width:${barW}%;background:var(--accent);border-radius:4px;transition:width .4s ease;display:flex;align-items:center;padding:0 .4rem">
              ${s.count > 0 ? `<span style="font-size:.65rem;font-weight:700;color:var(--on-accent);white-space:nowrap">${s.count}×</span>` : ''}
            </div>
          </div>
          <div style="font-size:.72rem;font-weight:700;color:var(--ink-soft)">${pct}%</div>
        </div>`;
    }).join('');

    // Eine Liste von Reinigungen als Zeilen rendern (Hausname optional)
    const renderList = (list, showHouse = true) => list.slice(0,8).map(r => {
      const d = new Date(r.confirmed_at);
      const dateStr = d.toLocaleDateString('de-DE', { day:'2-digit', month:'2-digit', year:'2-digit' });
      const timeStr = d.toLocaleTimeString('de-DE', { hour:'2-digit', minute:'2-digit' });
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:.4rem 0;border-bottom:1px solid var(--line)">
          <div>
            <span style="font-size:.82rem;font-weight:600;color:var(--ink)">${esc(r.apt_name)}</span>
            ${showHouse && r.house_name ? `<span style="font-size:.72rem;color:var(--ink-muted)"> · ${esc(r.house_name)}</span>` : ''}
          </div>
          <div style="font-size:.72rem;color:var(--ink-soft);white-space:nowrap">${dateStr} ${timeStr}</div>
        </div>`;
    }).join('');

    const sectionTitle = txt => `<div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-muted);margin:1.1rem 0 .6rem">${txt}</div>`;

    // Separater Abschnitt für MYALPS Ötztal (nur wenn es dort Reinigungen gibt)
    const oetztalSection = recentOetztal.length ? `
      ${sectionTitle('🏔️ MYALPS Ötztal')}
      ${renderList(recentOetztal, false)}` : '';

    body.innerHTML = `
      <div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:.8rem">
        Zeitverteilung · ${total} Reinigungen gesamt
      </div>
      ${bars}
      ${oetztalSection}
      ${sectionTitle('Letzte Reinigungen · übrige Häuser')}
      ${renderList(recent)}`;
  } catch(e) {
    document.getElementById('cleaning-log-body').innerHTML =
      `<div style="color:var(--putzen);font-size:.82rem">Fehler beim Laden.</div>`;
  }
}

// ── Reinigungslog zurücksetzen (z. B. zum Saisonstart) ────
document.getElementById('btn-reset-log')?.addEventListener('click', async () => {
  const sure = confirm(
    'Reinigungslog und "Letzte Bestätigungen" komplett auf 0 setzen?\n\n' +
    'Achtung: Apartments, die zuletzt als sauber bestätigt wurden, springen ' +
    'dadurch zurück auf "Zu reinigen", bis das Team sie neu bestätigt.'
  );
  if (!sure) return;
  const sure2 = confirm('Wirklich sicher? Das kann nicht rückgängig gemacht werden.');
  if (!sure2) return;
  try {
    const res = await fetch('/api/reset-cleaning-log', { method: 'POST' });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Fehler');
    showToast(`Zurückgesetzt: ${d.cleanings} Reinigungen, ${d.notifications} Meldungen gelöscht ✓`);
    lastTs = null;
    loadNotifications(); loadCleaningLog(); loadApartments(); loadHouses();
  } catch (err) { showToast('Fehler: ' + err.message); }
});

// ── Start ─────────────────────────────────────────────────
// Läuft die Admin-Session serverseitig ab (Cookie ungültig), PIN erneut abfragen
const _origFetch = window.fetch.bind(window);
window.fetch = async (...args) => {
  const res = await _origFetch(...args);
  if (res.status === 401 && !String(args[0]).includes('/api/auth')) {
    sessionStorage.removeItem('ma_auth_admin');
    location.reload();
  }
  return res;
};

// ── Infos (Reinigung + App-Upgrades) ─────────────────────
const INFO_FREQ_LABEL = { daily: 'Täglich', weekly: 'Wöchentlich', biweekly: 'Alle 2 Wochen' };
const INFO_PLAN_LABEL = { wiwa: 'Häuser WIWA', mainstreet: 'Häuser MAINSTREET', sonja: 'Häuser SONJA', helga: 'Häuser HELGA' };

// Zwei Formulare: normal (Reinigung) und update (App-Upgrades)
const INFO_FORMS = [
  { prefix: 'info',   kind: 'normal', listId: 'info-list',   empty: 'Noch keine Infos angelegt.' },
  { prefix: 'infoup', kind: 'update', listId: 'infoup-list', empty: 'Noch keine Neuerungen angelegt.' },
];

// Baukasten: fertige App-Upgrade-Texte (DE Pflicht, Rest optional)
const INFO_TEMPLATES = [
  {
    label: 'App aktualisiert (allgemein)',
    de: 'Die App wurde verbessert. Bitte einmal schließen und neu öffnen, damit alles aktuell ist. Danke!',
    hr: 'Aplikacija je poboljšana. Molimo zatvori je i ponovno otvori kako bi sve bilo ažurno. Hvala!',
    tr: 'Uygulama güncellendi. Lütfen kapatıp yeniden aç, böylece her şey güncel olur. Teşekkürler!',
    en: 'The app has been improved. Please close and reopen it so everything is up to date. Thank you!',
  },
  {
    label: 'Neu: Schaden melden',
    de: 'Neu: Du kannst jetzt bei jedem Apartment einen Schaden melden – tippe auf „🔧 Schaden melden". Du kannst auch ein Foto machen.',
    hr: 'Novo: sada kod svakog apartmana možeš prijaviti kvar – dodirni „🔧 Prijavi kvar". Možeš i fotografirati.',
    tr: 'Yeni: artık her dairede arıza bildirebilirsin – „🔧 Arıza bildir"e dokun. Fotoğraf da ekleyebilirsin.',
    en: 'New: you can now report damage in every apartment – tap “🔧 Report damage”. You can also add a photo.',
  },
  {
    label: 'Neu: Wichtige Hinweise als Fenster',
    de: 'Neu: Wichtige Hinweise erscheinen jetzt als Fenster, das du mit „Verstanden" bestätigst.',
    hr: 'Novo: važne obavijesti sada se prikazuju kao prozor koji potvrđuješ s „Razumijem".',
    tr: 'Yeni: önemli bilgiler artık „Anladım" ile onayladığın bir pencere olarak görünür.',
    en: 'New: important notes now appear as a window you confirm with “Understood”.',
  },
];

function fillInfoHouseSelect(selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML =
    '<option value="">Alle Häuser</option>' +
    '<optgroup label="Plan-Ansichten">' +
      Object.entries(INFO_PLAN_LABEL).map(([k, v]) => `<option value="plan:${k}">${v}</option>`).join('') +
    '</optgroup>' +
    '<optgroup label="Einzelne Häuser">' +
      (allHouses || []).map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('') +
    '</optgroup>';
  sel.value = cur;
}

function daysLeft(endDate) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
  return Math.max(0, Math.round((new Date(endDate) - new Date(today)) / 86400000));
}

function renderInfoList(infos, listId, empty) {
  const list = document.getElementById(listId);
  if (!list) return;
  if (!infos.length) {
    list.innerHTML = `<div style="color:var(--ink-muted);font-size:.82rem;padding:.4rem 0">${empty}</div>`;
    return;
  }
  list.innerHTML = infos.map(i => {
    const ziel = i.plan ? `📋 ${INFO_PLAN_LABEL[i.plan] || i.plan}`
               : i.house_name ? `🏠 ${esc(i.house_name)}`
               : 'Alle Häuser';
    const rest = daysLeft(i.end_date);
    const aus = i.active ? '' : 'opacity:.5;';
    const langs = ['🇦🇹'].concat(
      i.message_hr ? ['🇭🇷'] : [], i.message_tr ? ['🇹🇷'] : [], i.message_en ? ['🇬🇧'] : []
    ).join(' ');
    return `
    <div style="border:1px solid var(--line);border-radius:8px;padding:.6rem .7rem;margin-bottom:.5rem;${aus}">
      <div style="font-size:.88rem;color:var(--ink);white-space:pre-line;margin-bottom:.35rem">${esc(i.message)}</div>
      <div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;font-size:.72rem;color:var(--ink-muted)">
        <span>${ziel}</span>
        <span>· ${INFO_FREQ_LABEL[i.frequency] || i.frequency}</span>
        <span>· ${langs}</span>
        <span>· ${i.active ? `noch ${rest} Tage` : 'inaktiv'}</span>
        <span style="flex:1"></span>
        <button data-info-toggle="${i.id}" data-active="${i.active}" style="background:var(--surface-2);border:1px solid var(--line);border-radius:6px;color:var(--ink-soft);font-size:.72rem;padding:.25rem .6rem;cursor:pointer">${i.active ? 'Ausschalten' : 'Einschalten'}</button>
        <button data-info-del="${i.id}" style="background:none;border:none;color:var(--putzen);font-size:1rem;cursor:pointer" title="Löschen">✕</button>
      </div>
    </div>`;
  }).join('');

  list.querySelectorAll('[data-info-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/infos/${btn.dataset.infoToggle}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: btn.dataset.active !== '1' }),
      });
      loadInfos();
    });
  });
  list.querySelectorAll('[data-info-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/infos/${btn.dataset.infoDel}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadInfos();
    });
  });
}

async function loadInfos() {
  INFO_FORMS.forEach(f => fillInfoHouseSelect(`${f.prefix}-house`));
  if (!document.getElementById('info-list')) return;
  let infos = [];
  try { infos = await (await fetch('/api/infos')).json(); } catch { return; }
  if (!Array.isArray(infos)) infos = [];
  INFO_FORMS.forEach(f => renderInfoList(infos.filter(i => (i.kind || 'normal') === f.kind), f.listId, f.empty));
}

async function addInfoFromForm(form) {
  const btn = document.getElementById(`btn-${form.prefix}-add`);
  const message = document.getElementById(`${form.prefix}-message`).value.trim();
  if (!message) { showToast('Bitte einen deutschen Text eingeben'); return; }
  btn.disabled = true;
  try {
    const target = document.getElementById(`${form.prefix}-house`).value;
    const body = {
      message,
      message_hr: document.getElementById(`${form.prefix}-message-hr`).value,
      message_tr: document.getElementById(`${form.prefix}-message-tr`).value,
      message_en: document.getElementById(`${form.prefix}-message-en`).value,
      frequency: document.getElementById(`${form.prefix}-frequency`).value,
      kind: form.kind,
    };
    if (target.startsWith('plan:')) body.plan = target.slice(5);
    else if (target) body.house_id = target;
    await fetch('/api/infos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    ['message', 'message-hr', 'message-tr', 'message-en']
      .forEach(s => { document.getElementById(`${form.prefix}-${s}`).value = ''; });
    const tmpl = document.getElementById(`${form.prefix}-template`);
    if (tmpl) tmpl.value = '';
    showToast(form.kind === 'update' ? 'Neuerung hinzugefügt ✓' : 'Info hinzugefügt ✓');
    loadInfos();
  } catch { showToast(t('toastError')); }
  finally { btn.disabled = false; }
}

function initInfos() {
  INFO_FORMS.forEach(form => {
    document.getElementById(`btn-${form.prefix}-add`)?.addEventListener('click', () => addInfoFromForm(form));
  });

  // Baukasten: Vorlage wählen → füllt die Felder des Upgrade-Formulars
  const tmplSel = document.getElementById('infoup-template');
  if (tmplSel) {
    tmplSel.innerHTML = '<option value="">— Vorlage wählen (füllt die Felder) —</option>' +
      INFO_TEMPLATES.map((t, i) => `<option value="${i}">${esc(t.label)}</option>`).join('');
    tmplSel.addEventListener('change', () => {
      const tpl = INFO_TEMPLATES[tmplSel.value];
      if (!tpl) return;
      document.getElementById('infoup-message').value = tpl.de || '';
      document.getElementById('infoup-message-hr').value = tpl.hr || '';
      document.getElementById('infoup-message-tr').value = tpl.tr || '';
      document.getElementById('infoup-message-en').value = tpl.en || '';
    });
  }

  // Aufklappbare Menüs (Reinigung / App-Upgrades)
  document.querySelectorAll('.info-acc-head').forEach(head => {
    head.addEventListener('click', () => {
      const body = document.getElementById(head.dataset.infoAcc);
      const open = body.style.display !== 'none';
      body.style.display = open ? 'none' : 'block';
      const chev = head.querySelector('.info-acc-chevron');
      if (chev) chev.style.transform = open ? '' : 'rotate(180deg)';
    });
  });
}

// ── Reinigungs-Checkliste (fixe Punkte je Haus) ──────────
function fillChecklistHouseSelect() {
  const sel = document.getElementById('checklist-house');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">Alle Häuser</option>' +
    (allHouses || []).map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
  sel.value = cur;
}

async function loadChecklist() {
  fillChecklistHouseSelect();
  const list = document.getElementById('checklist-list');
  if (!list) return;
  let items = [];
  try { items = await (await fetch('/api/checklist')).json(); } catch { return; }
  if (!Array.isArray(items) || !items.length) {
    list.innerHTML = `<div style="color:var(--ink-muted);font-size:.82rem;padding:.4rem 0">Noch keine Checklisten-Punkte angelegt.</div>`;
    return;
  }
  list.innerHTML = items.map(i => {
    const langs = ['🇦🇹'].concat(
      i.label_hr ? ['🇭🇷'] : [], i.label_tr ? ['🇹🇷'] : [], i.label_en ? ['🇬🇧'] : []
    ).join(' ');
    return `
    <div style="display:flex;align-items:center;gap:.6rem;border:1px solid var(--line);border-radius:8px;padding:.55rem .7rem;margin-bottom:.45rem">
      <span style="font-size:.7rem;font-weight:700;color:var(--accent);white-space:nowrap">${i.house_name ? '🏠 ' + esc(i.house_name) : 'Alle Häuser'}</span>
      <span style="flex:1;font-size:.9rem;color:var(--ink)">✅ ${esc(i.label)}</span>
      <span style="font-size:.72rem;white-space:nowrap">${langs}</span>
      <button data-checklist-del="${i.id}" style="background:none;border:none;color:var(--putzen);font-size:1rem;cursor:pointer" title="Löschen">✕</button>
    </div>`;
  }).join('');
  list.querySelectorAll('[data-checklist-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/checklist/${btn.dataset.checklistDel}`, { method: 'DELETE' });
      showToast(t('toastDeleted')); loadChecklist();
    });
  });
}

async function addChecklistItem() {
  const btn = document.getElementById('btn-checklist-add');
  const input = document.getElementById('checklist-label');
  if (!btn || !input) return;
  const label = input.value.trim();
  if (!label) { showToast('Bitte einen deutschen Text eingeben'); return; }
  btn.disabled = true;
  try {
    const house_id = document.getElementById('checklist-house').value;
    await fetch('/api/checklist', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        house_id: house_id || null,
        label,
        label_hr: document.getElementById('checklist-label-hr').value,
        label_tr: document.getElementById('checklist-label-tr').value,
        label_en: document.getElementById('checklist-label-en').value,
      }),
    });
    ['checklist-label', 'checklist-label-hr', 'checklist-label-tr', 'checklist-label-en']
      .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    showToast('Punkt hinzugefügt ✓');
    loadChecklist();
  } catch { showToast(t('toastError')); }
  finally { btn.disabled = false; }
}

function initChecklist() {
  document.getElementById('btn-checklist-add')?.addEventListener('click', addChecklistItem);
  ['checklist-label', 'checklist-label-hr', 'checklist-label-tr', 'checklist-label-en'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', e => { if (e.key === 'Enter') addChecklistItem(); });
  });
}

// Der Admin ist nur auf Deutsch – kein Sprach-Startscreen, keine Umschaltung.
try { localStorage.setItem('ma_lang', 'de'); } catch (e) {}
requirePin('admin', async () => {
  applyLabels();
  await loadHouses();
  loadApartments();
  loadNotifications();
  checkImportWarning();
  initInfos();
  loadInfos();
  initChecklist();
  loadChecklist();
  loadDefects();
  setInterval(loadDefects, 20000);
  setInterval(() => {
    // Nicht neu laden wenn gerade jemand in einem Eingabefeld schreibt
    const active = document.activeElement;
    const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
    if (!isTyping) loadApartments();
  }, 30000);
  setInterval(loadNotifications,  8000);
  setInterval(checkImportWarning, 5 * 60 * 1000);
  loadCleaningLog();
  initVerwaltungToggle();
});
