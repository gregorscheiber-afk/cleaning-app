const scrollEl    = document.getElementById('planer-scroll');
const fromInput   = document.getElementById('from-date');
const daysSelect  = document.getElementById('days-select');
const btnToday    = document.getElementById('btn-today');
const houseFilter = document.getElementById('house-filter');
const badgeHeader = document.getElementById('plan-badge');

// Plan-Typ aus URL ermitteln
const urlParams  = new URLSearchParams(window.location.search);
const planType   = urlParams.get('plan') || 'wiwa';
// Hausfilter-Dropdown nur im WIWA-Plan (mainstreet/sonja haben feste Häuser)
const showHouseFilter = planType === 'wiwa';
const isMainstreet = !showHouseFilter; // steuert loadHouses/house_id-Weitergabe

const PLAN_LABELS = {
  wiwa:       'Plan WIWA',
  mainstreet: 'Plan MAINSTREET',
  sonja:      'Plan SONJA',
  helga:      'Plan HELGA',
  richard:    'Plan RICHARD',
};

badgeHeader.textContent = PLAN_LABELS[planType] || 'Belegungsplan';

// "Anreisen"-Knopf auf den aktuellen Plan zeigen lassen (z. B. Richard =
// nur Jordans Lodge ohne Gastname).
const btnArrivals = document.getElementById('btn-arrivals');
if (btnArrivals) btnArrivals.href = '/arrivals.html?plan=' + encodeURIComponent(planType);
document.title = `MYALPS · ${PLAN_LABELS[planType] || 'Belegungsplan'}`;

// "← Admin" nur anzeigen, wenn man aus der App hierher kam (z. B. aus dem
// Admin). Bei direktem QR-Aufruf durch Putztrupp/Richard bleibt er versteckt.
const btnBack = document.getElementById('btn-back');
if (btnBack && document.referrer && document.referrer.startsWith(location.origin)) {
  btnBack.style.display = '';
}

// Hausfilter nur für WIWA
if (showHouseFilter) houseFilter.style.display = 'block';

// Farben pro Haus
const COLORS = ['bk-0','bk-1','bk-2','bk-3','bk-4','bk-5','bk-6','bk-7'];

// Heute
const todayStr = new Date().toISOString().substring(0,10);
const startFrom = new Date(Date.now() - 3*86400000).toISOString().substring(0,10);
fromInput.value = startFrom;

function addDays(str, n) {
  return new Date(new Date(str).getTime() + n*86400000).toISOString().substring(0,10);
}

function getKW(dateStr) {
  const d = new Date(dateStr); d.setHours(0,0,0,0);
  d.setDate(d.getDate() + 3 - (d.getDay()+6)%7);
  const w = new Date(d.getFullYear(),0,4);
  return 'KW '+(1+Math.round(((d-w)/86400000-3+(w.getDay()+6)%7)/7));
}

function dayName(str) { return new Date(str).toLocaleDateString('de-DE',{weekday:'short'}); }
function dayNum(str)  { return new Date(str).getDate(); }
function isWeekend(str) { const d=new Date(str).getDay(); return d===0||d===6; }

function esc(s) { if(!s) return ''; const d=document.createElement('div'); d.textContent=s; return d.innerHTML; }

async function loadHouses(data) {
  if (isMainstreet) return;
  const current = houseFilter.value;
  // Nur Häuser zeigen die tatsächlich Apartments in diesem Plan haben
  const aptHouseIds = new Set(
    (data.apartments || []).map(a => String(a.house_id)).filter(Boolean)
  );
  const relevantHouses = (data.houses || []).filter(h => aptHouseIds.has(String(h.id)));
  houseFilter.innerHTML = '<option value="">Alle Häuser</option>';
  relevantHouses.forEach(h => {
    const opt = document.createElement('option');
    opt.value = h.id; opt.textContent = h.name;
    if (String(h.id) === current) opt.selected = true;
    houseFilter.appendChild(opt);
  });
}

// Storno-/Umbuchungs-Hinweise: kompakter Knopf in der Leiste, der ein eigenes
// Fenster öffnet (spart Platz im Plan).
let _cancellations = [];

function renderCancellations(list) {
  _cancellations = list || [];
  const btn = document.getElementById('btn-cancellations');
  if (!btn) return;
  if (!_cancellations.length) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.textContent = `🔔 Stornierungen (${_cancellations.length})`;
}

function openCancellationsModal() {
  if (!_cancellations.length) return;
  document.getElementById('cancel-overlay')?.remove();
  const fmt = s => { const d = new Date(s); return isNaN(d) ? esc(s) : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }); };
  const items = _cancellations.map(x => {
    const gast = x.guest_name ? esc(x.guest_name) : 'Buchung';
    const haus = x.house_name ? esc(x.house_name) + ' · ' : '';
    return `<div class="cancel-item">⚠️ <strong>${gast}</strong> · ${haus}Ap. ${esc(x.apartment_name)} · ${fmt(x.start)}–${fmt(x.end)} <span class="cancel-tag">storniert / umgebucht</span></div>`;
  }).join('');
  const ov = document.createElement('div');
  ov.id = 'cancel-overlay';
  ov.className = 'cancel-overlay';
  ov.innerHTML = `
    <div class="cancel-box">
      <div class="cancel-box-title">🔔 Stornierungen / Umbuchungen</div>
      <div class="cancel-box-sub">${_cancellations.length} ${_cancellations.length === 1 ? 'Eintrag' : 'Einträge'} · nächste 2 Wochen</div>
      ${items}
      <button class="cancel-close" type="button">Schließen</button>
    </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('.cancel-close').addEventListener('click', close);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
}

document.getElementById('btn-cancellations')?.addEventListener('click', openCancellationsModal);

async function loadPlan() {
  const from    = fromInput.value || startFrom;
  const days    = parseInt(daysSelect.value) || 30;
  const houseId = houseFilter.value;

  scrollEl.innerHTML = '<div class="planer-empty">Wird geladen …</div>';

  try {
    let url = `/api/plan?from=${from}&days=${days}&plan=${planType}`;
    if (houseId && !isMainstreet) url += `&house_id=${houseId}`;
    const res  = await fetch(url);
    const data = await res.json();
    await loadHouses(data);
    renderCancellations(data.cancellations || []);
    renderPlan(data, from, days);
  } catch(e) {
    scrollEl.innerHTML = `<div class="planer-empty">Fehler: ${e.message}</div>`;
  }
}

function renderPlan(data, from, days) {
  const apartments = data.apartments || [];
  if (!apartments.length) {
    scrollEl.innerHTML = '<div class="planer-empty">Keine Apartments gefunden.</div>';
    return;
  }

  // Datumsliste
  const dates = Array.from({length: days}, (_, i) => addDays(from, i));

  // KW-Gruppen
  const kwGroups = [];
  dates.forEach((d, i) => {
    const kw = getKW(d);
    if (!kwGroups.length || kwGroups[kwGroups.length-1].label !== kw)
      kwGroups.push({label: kw, start: i, count: 0});
    kwGroups[kwGroups.length-1].count++;
  });

  // Häuser gruppieren
  const houseMap = new Map();
  apartments.forEach(apt => {
    const hid = apt.house_id || 0;
    if (!houseMap.has(hid)) houseMap.set(hid, {name: apt.house_name || '–', apts: []});
    houseMap.get(hid).apts.push(apt);
  });

  // Apartments innerhalb eines Hauses natürlich/numerisch sortieren
  // (z. B. Ötztal-Zimmer 1, 2, … 10 statt 1, 10, 2, …)
  houseMap.forEach(house => {
    house.apts.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));
  });

  const COL_W = 36; // px pro Tag

  // HTML aufbauen
  let html = `<table class="planer-table">
  <colgroup>
    <col style="width:130px"/>
    ${dates.map(() => `<col style="width:${COL_W}px"/>`).join('')}
  </colgroup>
  <thead>
    <tr class="row-kw">
      <th class="th-name" rowspan="3" style="top:0;z-index:30;vertical-align:middle;text-align:left;font-size:.68rem">
        ${new Date(from).toLocaleDateString('de-DE',{month:'long',year:'numeric'})}
      </th>`;

  kwGroups.forEach(g => {
    html += `<th colspan="${g.count}" style="top:0">${g.label}</th>`;
  });

  html += `</tr><tr class="row-day">`;
  dates.forEach(d => {
    const cls = [isWeekend(d)?'is-weekend':'', d===todayStr?'is-today':''].filter(Boolean).join(' ');
    html += `<th class="${cls}">${dayName(d)}</th>`;
  });

  html += `</tr><tr class="row-date">`;
  dates.forEach(d => {
    const cls = [isWeekend(d)?'is-weekend':'', d===todayStr?'is-today':''].filter(Boolean).join(' ');
    html += `<th class="${cls}">${dayNum(d)}</th>`;
  });

  html += `</tr></thead><tbody>`;

  // Datum → Index Map
  const dateIdx = {};
  dates.forEach((d,i) => dateIdx[d] = i);

  let colorIdx = 0;

  houseMap.forEach((house) => {
    const color = COLORS[colorIdx++ % COLORS.length];

    // Haus-Trennzeile
    // Haus-Trennzeile mit Heute-Highlight pro Zelle
    const houseCells = dates.map(d => {
      const isT = d === todayStr;
      return `<td style="background:${isT ? 'rgba(200,150,58,.18)' : 'var(--surface-3)'};border-bottom:1px solid var(--line);${isT ? 'border-left:1px solid rgba(200,150,58,.4);border-right:1px solid rgba(200,150,58,.4);' : ''}height:28px"></td>`;
    }).join('');
    html += `<tr class="tr-house">
      <td class="td-name" style="background:var(--surface-3);color:var(--accent);font-size:.65rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;height:28px">
        🏠 ${esc(house.name)}
      </td>
      ${houseCells}
    </tr>`;

    // MYALPS Tirol: Zimmernummer (Name) statt PMS-Code zeigen (T1 → 1).
    // PMS-Code bleibt intern für den Buchungs-Abgleich; nur die Anzeige ändert sich.
    const isTirol = /tirol/i.test(house.name || '');

    house.apts.forEach(apt => {
      const aptLabel = isTirol ? (apt.name || apt.pms_code) : (apt.pms_code || apt.name);
      // Notizen für dieses Apartment merken
      const aptNotes = apt.notes || [];
      // Checkout-Tage bestimmen
      const checkoutDays = new Set(apt.bookings.map(b => b.end.substring(0,10)));

      html += `<tr class="tr-apt" data-apt="${apt.id}">
        <td class="td-name">
          <div class="td-name-inner">
            <div>
              <span class="status-dot dot-${apt.status}"></span>
              <span class="apt-code">${esc(aptLabel)}</span>
              ${(apt.jose_notes || []).length ? `<span class="bk-note-icon" data-jose-apt="${apt.id}" style="display:inline-flex;margin-left:.35rem;vertical-align:middle">📝</span>` : ''}
            </div>
            <div class="apt-time-label">⏰ ${esc(apt.checkout_time||'09:30')} Uhr</div>
          </div>
        </td>`;

      dates.forEach(d => {
        const cls = [
          'td-day',
          isWeekend(d) ? 'is-weekend' : '',
          d === todayStr ? 'is-today' : '',
          checkoutDays.has(d) ? 'is-checkout' : '',
        ].filter(Boolean).join(' ');
        html += `<td class="${cls}" data-apt="${apt.id}" data-date="${d}"></td>`;
      });

      html += `</tr>`;
    });
  });

  html += `</tbody></table>`;
  scrollEl.innerHTML = html;

  // Buchungsblöcke einzeichnen
  let ci = 0;
  houseMap.forEach((house) => {
    const color = COLORS[ci++ % COLORS.length];
    house.apts.forEach(apt => {
      const aptNotes = apt.notes || [];
      // Bereits gezeichnete Balken dieser Zeile (für Überlappungs-Stapelung)
      const placed = [];
      // Notiz gilt nur für die nächste kommende Buchung (erste Buchung ab heute)
      const todayISO = new Date().toISOString().substring(0,10);
      const nextBooking = apt.bookings
        .filter(b => b.start.substring(0,10) >= todayISO)
        .sort((a,b) => a.start.localeCompare(b.start))[0];
      const nextBookingId = nextBooking ? nextBooking.id : null;

      apt.bookings.forEach(b => {
        const bStart = b.start.substring(0,10);
        const bEnd   = b.end.substring(0,10);
        const isNextBooking = nextBookingId && b.id === nextBookingId;
        // Kurzfristige/neue Buchung: bis zum Ablauf (24 Std) hervorheben
        const isLM = b.highlighted_until && new Date() < new Date(b.highlighted_until);

        // Sichtbarer Startindex
        const si = dateIdx[bStart] !== undefined ? dateIdx[bStart] : dates.findIndex(d => d >= bStart);
        if (si < 0 || si >= days) return;

        // Sichtbarer Endindex (Checkout-Tag nicht mehr belegt)
        let ei = dateIdx[bEnd] !== undefined ? dateIdx[bEnd] : days;
        ei = Math.min(ei, days);

        const span = ei - si;
        if (span <= 0) return;

        const cell = scrollEl.querySelector(`[data-apt="${apt.id}"][data-date="${dates[si]}"]`);
        if (!cell) return;

        // Mitte-zu-Mitte Positionierung:
        // Block startet in der Mitte des Anreisetages, endet in der Mitte des
        // Abreisetages. WICHTIG: echte Zellbreiten messen – der Browser kann
        // die Tabelle strecken, dann stimmt die feste Spaltenbreite COL_W
        // nicht mehr und Balken würden zu kurz gezeichnet.
        const rowEl = cell.parentElement;
        const startsBeforeView = bStart < dates[0];
        const endsAfterView   = ei >= days;
        const endCell = endsAfterView
          ? rowEl.querySelector(`[data-date="${dates[days-1]}"]`)
          : rowEl.querySelector(`[data-date="${dates[ei]}"]`);
        const leftOffset = startsBeforeView ? 0 : Math.round(cell.offsetWidth / 2);
        const endX = endCell
          ? (endCell.offsetLeft - cell.offsetLeft) +
            (endsAfterView ? endCell.offsetWidth : Math.round(endCell.offsetWidth / 2))
          : span * COL_W;
        const blockWidth = endX - leftOffset - 2;

        const block = document.createElement('div');
        block.className = `bk ${color}${isLM ? ' bk-lm' : ''}`;
        block.style.left  = `${leftOffset + 1}px`;
        block.style.width = `${Math.max(blockWidth, 10)}px`;

        // Überlappende Buchungen (z. B. zwei Gäste im selben Apartment)
        // übereinander stapeln statt verdecken
        const absStart = cell.offsetLeft + leftOffset;
        const absEnd   = absStart + blockWidth;
        const overlapping = placed.filter(p => p.absStart < absEnd && absStart < p.absEnd);
        if (overlapping.length) {
          overlapping.forEach(p => p.el.classList.add('bk-upper'));
          block.classList.add('bk-lower');
        }
        placed.push({ absStart, absEnd, el: block });
        const fmtDE = iso => { const [y,m,d] = iso.split('-'); return `${d}.${m}.${y}`; };
        // Zusatzleistungen auf dem Balken. Kinderbett/Hochstuhl als ANZAHL
        // (🛏️2 = zwei, 🛏️✗ = keins), Frühstück/Zwischenreinigung mit/ohne.
        // Alt-Werte 'ja'/'nein' als 1/0 deuten.
        const svcNum = v => {
          if (v === 'ja')   return 1;
          if (v === 'nein') return 0;
          return /^\d+$/.test(String(v ?? '')) ? parseInt(v, 10) : null;
        };
        const cotN = svcNum(b.baby_cot);
        const chairN = svcNum(b.high_chair);
        const svcTitle =
          (cotN   !== null ? ` · Kinderbett: ${cotN}` : '') +
          (chairN !== null ? ` · Hochstuhl: ${chairN}` : '') +
          (b.breakfast     ? ` · Frühstück: ${b.breakfast === 'ja' ? 'mit' : 'ohne'}` : '') +
          (b.interim_clean ? ` · Zwischenreinigung: ${b.interim_clean === 'ja' ? 'mit' : 'ohne'}` : '');
        block.title = `${b.guest_name||''} · ${b.persons||''} · ${fmtDE(bStart)} → ${fmtDE(bEnd)}${svcTitle}`;
        const svcBadges =
          (cotN   !== null ? `<span class="bk-svc">🛏️${cotN   === 0 ? '✗' : cotN}</span>`   : '') +
          (chairN !== null ? `<span class="bk-svc">🪑${chairN === 0 ? '✗' : chairN}</span>` : '') +
          (b.breakfast     ? `<span class="bk-svc">🥐${b.breakfast === 'ja' ? '✓' : '✗'}</span>` : '') +
          (b.interim_clean ? `<span class="bk-svc">🧹${b.interim_clean === 'ja' ? '✓' : '✗'}</span>` : '');
        const showNote = isNextBooking && aptNotes.length > 0;
        const noteText = aptNotes.map(n => '• ' + n).join('\n');
        // Datum prominent auf dem Balken – für die Reinigungskräfte wichtiger
        // als der Gastname (dieser dünner, wird bei Platzmangel abgekürzt)
        const fmtKurz = iso => { const [y,m,d] = iso.split('-'); return `${d}.${m}.`; };
        block.innerHTML = `
          ${isLM ? '<span class="bk-lm-icon">🔔</span>' : ''}
          <span class="bk-dates">${fmtKurz(bStart)}–${fmtKurz(bEnd)}</span>
          <span class="bk-guest">${esc(b.guest_name||'–')}</span>
          ${b.persons ? `<span class="bk-persons">${esc(b.persons)}</span>` : ''}
          ${svcBadges}
          ${showNote ? `<span class="bk-note-icon">ℹ</span>` : ''}`;
        cell.appendChild(block);

        // Antippen/Klicken des Balkens zeigt die Buchungs-Infos – vor allem
        // am Handy, wo schmale Balken Personen/Datum nicht darstellen können.
        const nights = Math.round((new Date(bEnd) - new Date(bStart)) / 86400000);
        const popHtml = `
          <div class="bk-pop-title">${fmtDE(bStart)} → ${fmtDE(bEnd)}</div>
          <div class="bk-pop-sub">${nights} ${nights === 1 ? 'Nacht' : 'Nächte'}</div>
          ${b.guest_name    ? `<div class="bk-pop-row">👤 ${esc(b.guest_name)}</div>` : ''}
          ${b.persons       ? `<div class="bk-pop-row">👥 ${esc(b.persons)}</div>` : ''}
          ${cotN   !== null ? `<div class="bk-pop-row">🛏️ Kinderbett: ${cotN === 0 ? 'keins' : cotN}</div>` : ''}
          ${chairN !== null ? `<div class="bk-pop-row">🪑 Hochstuhl: ${chairN === 0 ? 'keiner' : chairN}</div>` : ''}
          ${b.breakfast     ? `<div class="bk-pop-row">🥐 Frühstück: ${b.breakfast === 'ja' ? 'mit' : 'ohne'}</div>` : ''}
          ${b.interim_clean ? `<div class="bk-pop-row">🧹 Zwischenreinigung: ${b.interim_clean === 'ja' ? 'mit' : 'ohne'}</div>` : ''}`;
        block.addEventListener('click', (e) => {
          if (e.target.closest('.bk-note-icon')) return; // Notiz-Icon hat eigenes Verhalten
          e.stopPropagation();
          openBookingPop(block, popHtml);
        });

        // Tooltip per JS an den Body hängen (damit er nicht abgeschnitten wird)
        // Funktioniert per Hover (Desktop) UND per Tippen (Handy)
        if (showNote) {
          const icon = block.querySelector('.bk-note-icon');

          const showTip = () => {
            if (icon._tip) return;
            const tip = document.createElement('div');
            tip.className = 'note-tooltip-float';
            tip.textContent = noteText;
            document.body.appendChild(tip);
            const r = icon.getBoundingClientRect();
            let left = r.left + r.width/2;
            // Am Bildschirmrand nicht abschneiden
            const tipW = Math.min(260, window.innerWidth - 20);
            if (left - tipW/2 < 10) left = tipW/2 + 10;
            if (left + tipW/2 > window.innerWidth - 10) left = window.innerWidth - tipW/2 - 10;
            tip.style.left = left + 'px';
            tip.style.top  = (r.top - 8) + 'px';
            icon._tip = tip;
          };
          const hideTip = () => {
            if (icon._tip) { icon._tip.remove(); icon._tip = null; }
          };

          // Desktop
          icon.addEventListener('mouseenter', showTip);
          icon.addEventListener('mouseleave', hideTip);

          // Handy: Antippen öffnet/schließt
          icon.addEventListener('click', (e) => {
            e.stopPropagation();
            if (icon._tip) { hideTip(); } else {
              // andere offene Tooltips schließen
              document.querySelectorAll('.note-tooltip-float').forEach(t => t.remove());
              document.querySelectorAll('.bk-note-icon').forEach(i => i._tip = null);
              showTip();
            }
          });
        }
      });
    });
  });

  // José-Notizen: 📝 beim Apartment-Namen, Tooltip per Hover/Antippen
  apartments.forEach(apt => {
    if (!(apt.jose_notes || []).length) return;
    const icon = scrollEl.querySelector(`[data-jose-apt="${apt.id}"]`);
    if (!icon) return;
    const noteText = apt.jose_notes.map(n => '• ' + n).join('\n');

    const showTip = () => {
      if (icon._tip) return;
      const tip = document.createElement('div');
      tip.className = 'note-tooltip-float';
      tip.textContent = noteText;
      document.body.appendChild(tip);
      const r = icon.getBoundingClientRect();
      let left = r.left + r.width / 2;
      const tipW = Math.min(260, window.innerWidth - 20);
      if (left - tipW / 2 < 10) left = tipW / 2 + 10;
      if (left + tipW / 2 > window.innerWidth - 10) left = window.innerWidth - tipW / 2 - 10;
      tip.style.left = left + 'px';
      tip.style.top  = (r.top - 8) + 'px';
      icon._tip = tip;
    };
    const hideTip = () => { if (icon._tip) { icon._tip.remove(); icon._tip = null; } };

    icon.addEventListener('mouseenter', showTip);
    icon.addEventListener('mouseleave', hideTip);
    icon.addEventListener('click', (e) => {
      e.stopPropagation();
      if (icon._tip) { hideTip(); } else {
        document.querySelectorAll('.note-tooltip-float').forEach(t => t.remove());
        document.querySelectorAll('.bk-note-icon').forEach(i => i._tip = null);
        showTip();
      }
    });
  });

  // Zu Heute scrollen
  const todayCell = scrollEl.querySelector(`[data-date="${todayStr}"]`);
  if (todayCell) {
    setTimeout(() => {
      scrollEl.scrollLeft = Math.max(0, todayCell.offsetLeft - 150);
    }, 50);
  }
}

// Events
fromInput.addEventListener('change', loadPlan);
daysSelect.addEventListener('change', loadPlan);
houseFilter.addEventListener('change', loadPlan);
btnToday.addEventListener('click', () => {
  fromInput.value = new Date(Date.now()-3*86400000).toISOString().substring(0,10);
  loadPlan();
});

async function checkCleaningAlert() {
  const container = document.getElementById('cleaning-alert-container');
  if (!container) return;
  // Plan Helga: kein Reinigungsalarm. In MYALPS Tirol werden die Apartments
  // nicht auf "sauber" gestellt → der Alarm würde dauernd Fehlalarm auslösen.
  if (planType === 'helga') { container.innerHTML = ''; return; }
  try {
    const res = await fetch(`/api/cleaning-alert?plan=${planType}`);
    const apts = await res.json();
    if (!apts.length) { container.innerHTML = ''; return; }

    const list = apts.map(a =>
      `${a.house_name ? '<strong>' + esc(a.house_name) + '</strong> – ' : ''}${esc(a.name)}`
    ).join(' &nbsp;·&nbsp; ');

    container.innerHTML = `
      <div class="cleaning-alert-banner">
        <div class="cleaning-alert-icon">⚠️</div>
        <div class="cleaning-alert-text">
          <div class="cleaning-alert-title">Reinigungsalarm – Anreise heute, noch nicht sauber!</div>
          <div class="cleaning-alert-list">${list}</div>
        </div>
      </div>`;
  } catch { /* still ignore errors */ }
}

// Start
initLangScreen(() => {
  const start = () => {
    loadPlan();
    checkCleaningAlert();
    checkImportWarning();
    setInterval(() => { checkCleaningAlert(); checkImportWarning(); }, 5 * 60 * 1000); // alle 5 Min prüfen
  };
  // Nur der Richard-Zugang (Jordans Lodge) ist mit einem eigenen PIN geschützt.
  if (planType === 'richard' && typeof requirePin === 'function') requirePin('richard', start);
  else start();
});

// Tippen außerhalb eines Info-Zeichens schließt offene Notiz-Tooltips (Handy)
document.addEventListener('click', (e) => {
  if (!e.target.classList || !e.target.classList.contains('bk-note-icon')) {
    document.querySelectorAll('.note-tooltip-float').forEach(t => t.remove());
    document.querySelectorAll('.bk-note-icon').forEach(i => i._tip = null);
  }
});

// ── Buchungs-Info-Karte (Antippen eines Balkens) ──────────
let _bkPop = null;
function closeBookingPop() { if (_bkPop) { _bkPop.remove(); _bkPop = null; } }
function openBookingPop(anchor, html) {
  closeBookingPop();
  document.querySelectorAll('.note-tooltip-float').forEach(t => t.remove());
  const pop = document.createElement('div');
  pop.className = 'bk-info-pop';
  pop.innerHTML = html;
  document.body.appendChild(pop);
  // über dem Balken platzieren, am Rand nicht abschneiden, sonst darunter
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(10, Math.min(left, window.innerWidth - w - 10));
  let top = r.top - h - 8;
  if (top < 10) top = r.bottom + 8;
  pop.style.left = left + 'px';
  pop.style.top  = top + 'px';
  _bkPop = pop;
}
// Tippen außerhalb schließt die Info-Karte
document.addEventListener('click', (e) => {
  if (!e.target.closest('.bk') && !e.target.closest('.bk-info-pop')) closeBookingPop();
});
