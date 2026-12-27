'use strict';
const VERSION = '5.0 (Schritt 5)';
// Regel für Updates: Datenbankname und Speicher nie umbenennen oder löschen, nur ergänzen.
const DB_NAME = 'blutdruck-app';
const DB_VERSION = 2;

const FAKTOREN = [['kaffee','Kaffee'],['nikotin','Nikotin'],['essen','Essen'],['bewegung','Bewegung'],['aerger','Ärger oder Telefonat']];
const ZAHLEN = ['s1','d1','p1','s2','d2','p2'];
const GRENZEN = { s: [70, 250, 'Oberer Wert'], d: [40, 150, 'Unterer Wert'], p: [35, 200, 'Puls'] };
const TZ_NAME = { frueh: 'früh', mittags: 'mittags', abends: 'abends' };
const ORT_NAME = { zuhause: 'Zuhause', buero: 'Büro', unterwegs: 'unterwegs' };
const ENTWURF = 'bd-entwurf';

const $ = id => document.getElementById(id);
let wahl = {};
let bearbeiten = null;   // gespeicherter Eintrag, der gerade geändert wird
let zeitGeaendert = false;
let tageszeitGewaehlt = false;

/* ---------- Speicher ---------- */
let dbVersprechen;
function db() {
  return dbVersprechen ||= new Promise((ok, fehler) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('messungen')) r.result.createObjectStore('messungen', { keyPath: 'id' });
      if (!r.result.objectStoreNames.contains('werte')) r.result.createObjectStore('werte', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); dbVersprechen = null; };
      r.result.onclose = () => { dbVersprechen = null; };
      ok(r.result);
    };
    r.onerror = () => { dbVersprechen = null; fehler(r.error); };
  });
}
async function tx(art, arbeit, lager = 'messungen') {
  const d = await db();
  return new Promise((ok, fehler) => {
    const t = d.transaction(lager, art);
    const r = arbeit(t.objectStore(lager));
    t.oncomplete = () => ok(r && r.result);
    t.onerror = t.onabort = () => fehler(t.error);
  });
}
const alle = async () => (await tx('readonly', s => s.getAll())).sort((a, b) => b.zeit.localeCompare(a.zeit));

/* ---------- Hilfen ---------- */
const z2 = n => String(n).padStart(2, '0');
const jetzt = () => { const d = new Date(); return `${d.getFullYear()}-${z2(d.getMonth()+1)}-${z2(d.getDate())}T${z2(d.getHours())}:${z2(d.getMinutes())}`; };
const tageszeitAus = zeit => { const h = Number(zeit.slice(11, 13)); return h < 11 ? 'frueh' : h < 16 ? 'mittags' : 'abends'; };
const anzeigeZeit = zeit => new Date(zeit).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const neueId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
const zahl = id => $(id).value === '' ? null : Number($(id).value);
function mittelwert(messungen) {
  const m = k => Math.round(messungen.reduce((s, x) => s + x[k], 0) / messungen.length);
  const mitPuls = messungen.filter(x => x.puls != null);
  return { sys: m('sys'), dia: m('dia'), puls: mitPuls.length ? Math.round(mitPuls.reduce((s, x) => s + x.puls, 0) / mitPuls.length) : null };
}
const istSehrHoch = messungen => messungen.some(x => x.sys >= 180 || x.dia >= 110);
const WARNTEXT = 'Sehr hoher Wert (ab 180 oder 110).\nBitte 5 Minuten ruhen, erneut messen und ärztlich abklären.\nBei Brustschmerz, Atemnot, Sehstörungen oder Lähmungen: sofort 112 anrufen.';

function fragen(text, jaText) {
  return new Promise(ok => {
    const d = $('frage');
    $('frageText').textContent = text;
    $('frageJa').textContent = jaText;
    const fertig = antwort => { d.close(); ok(antwort); };
    $('frageJa').onclick = () => fertig(true);
    $('frageNein').onclick = () => fertig(false);
    d.oncancel = () => ok(false);
    d.showModal();
  });
}

/* ---------- Eingabe ---------- */
function setzeWahl(feld, wert) {
  wahl[feld] = wert;
  document.querySelectorAll(`[data-feld="${feld}"] button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.w === String(wert))));
}

function lesen() {
  const messungen = [];
  for (const n of [1, 2]) {
    const sys = zahl('s' + n), dia = zahl('d' + n), puls = zahl('p' + n);
    if (sys != null || dia != null || puls != null) messungen.push({ nr: n, sys, dia, puls });
  }
  return messungen;
}

function anzeigenLive() {
  const gueltig = lesen().filter(m => m.sys >= 70 && m.dia >= 40);
  if (gueltig.length) {
    const m = mittelwert(gueltig);
    $('mittel').textContent = `${gueltig.length > 1 ? 'Mittelwert' : 'Bisher'}: ${m.sys} / ${m.dia}${m.puls ? ', Puls ' + m.puls : ''}`;
  } else $('mittel').textContent = '';
  const hoch = istSehrHoch(gueltig);
  $('warnung').hidden = !hoch;
  $('warnung').textContent = hoch ? WARNTEXT : '';
  $('warnung').style.whiteSpace = 'pre-line';
}

function entwurfSpeichern() {
  if (bearbeiten) return;
  const e = { werte: ZAHLEN.map(id => $(id).value), wahl, zeit: zeitGeaendert ? $('zeit').value : null, tz: tageszeitGewaehlt, am: Date.now() };
  const leer = e.werte.every(v => !v) && Object.entries(wahl).every(([k, v]) => k === 'tageszeit' || v == null);
  try { leer ? localStorage.removeItem(ENTWURF) : localStorage.setItem(ENTWURF, JSON.stringify(e)); } catch {}
}

function formularLeeren() {
  bearbeiten = null; zeitGeaendert = false; tageszeitGewaehlt = false;
  ZAHLEN.forEach(id => $(id).value = '');
  $('zeit').value = jetzt();
  ['stress', 'ort', 'ruhe', ...FAKTOREN.map(f => f[0])].forEach(f => setzeWahl(f, null));
  setzeWahl('tageszeit', tageszeitAus($('zeit').value));
  $('bearbeitenHinweis').hidden = true;
  $('speichern').textContent = 'Speichern';
  diktatLeeren();
  anzeigenLive();
}

function formularFuellen(e) {
  formularLeeren();
  bearbeiten = e;
  $('zeit').value = e.zeit; zeitGeaendert = true; tageszeitGewaehlt = true;
  setzeWahl('tageszeit', e.tageszeit);
  e.messungen.forEach((m, i) => {
    const n = m.nr || i + 1;
    $('s' + n).value = m.sys; $('d' + n).value = m.dia; $('p' + n).value = m.puls ?? '';
  });
  setzeWahl('stress', e.stress ?? null);
  setzeWahl('ort', e.ort ?? null);
  setzeWahl('ruhe', e.ruhe ?? null);
  FAKTOREN.forEach(([k]) => setzeWahl(k, e.faktoren?.[k] ?? null));
  $('bearbeitenHinweis').hidden = false;
  $('speichern').textContent = 'Änderung speichern';
  anzeigenLive();
}

function entwurfLaden() {
  try {
    const e = JSON.parse(localStorage.getItem(ENTWURF));
    if (!e || Date.now() - e.am > 2 * 3600e3) return;
    ZAHLEN.forEach((id, i) => $(id).value = e.werte[i] || '');
    if (e.zeit) { $('zeit').value = e.zeit; zeitGeaendert = true; }
    tageszeitGewaehlt = e.tz;
    Object.entries(e.wahl).forEach(([k, v]) => setzeWahl(k, v));
    anzeigenLive();
  } catch {}
}

function meldung(text) {
  $('meldung').textContent = text;
  clearTimeout(meldung.t);
  meldung.t = setTimeout(() => $('meldung').textContent = '', 5000);
}

let speichertGerade = false;
async function speichern(ev) {
  ev.preventDefault();
  if (speichertGerade) return;
  speichertGerade = true;
  try { await speichernAblauf(); }
  catch (f) { meldung('Nicht gespeichert: ' + (f?.message || 'Fehler') + '. Bitte nochmal tippen.'); }
  finally { speichertGerade = false; }
}

async function speichernAblauf() {
  const messungen = lesen();
  if (!messungen.length) return meldung('Bitte mindestens eine Messung eintragen.');
  for (const m of messungen) {
    if (m.sys == null || m.dia == null || (m.nr === 1 && m.puls == null)) return meldung(m.nr === 1 ? '1. Messung: Bitte Oben, Unten und Puls ausfüllen.' : '2. Messung: Bitte Oben und Unten ausfüllen.');
  }
  if (messungen.some(m => m.nr === 1) === false && messungen[0].puls == null) return meldung('Bitte den Puls ausfüllen.');
  if ($('diktat').value.trim() && !diktatUebernommen) {
    if (!await fragen('Im Diktierfeld steht Text, der noch nicht übernommen wurde.\n\nTrotzdem speichern?', 'Ja, ohne Diktat speichern')) return;
  }
  for (const m of messungen) {
  }
  if (!$('zeit').value) return meldung('Bitte Datum und Uhrzeit angeben.');
  // Ohne Änderung von Hand gilt der Zeitpunkt des Speicherns
  if (!zeitGeaendert) { $('zeit').value = jetzt(); if (!tageszeitGewaehlt) setzeWahl('tageszeit', tageszeitAus($('zeit').value)); }

  const zweifel = [];
  for (const m of messungen) {
    for (const [k, v] of [['s', m.sys], ['d', m.dia], ['p', m.puls]]) {
      if (v == null) continue;
      const [von, bis, name] = GRENZEN[k];
      if (v < von || v > bis) zweifel.push(`${m.nr}. Messung: ${name} ${v} ist ungewöhnlich.`);
    }
    if (m.dia >= m.sys) zweifel.push(`${m.nr}. Messung: Der untere Wert ist nicht kleiner als der obere.`);
  }
  if ($('zeit').value > jetzt()) zweifel.push('Der Zeitpunkt liegt in der Zukunft.');
  if (zweifel.length && !await fragen(zweifel.join('\n') + '\n\nStimmt das so?', 'Ja, so speichern')) return;

  const stand = new Date().toISOString();
  const eintrag = {
    ...(bearbeiten || { id: neueId(), erstellt: stand }),
    geaendert: stand,
    zeit: $('zeit').value,
    tageszeit: wahl.tageszeit || tageszeitAus($('zeit').value),
    messungen,
    stress: wahl.stress == null ? null : Number(wahl.stress),
    faktoren: Object.fromEntries(FAKTOREN.map(([k]) => [k, wahl[k] ?? null])),
    ort: wahl.ort ?? null,
    ruhe: wahl.ruhe ?? null
  };
  await tx('readwrite', s => s.put(eintrag));
  if (!bearbeiten) localStorage.removeItem(ENTWURF);
  navigator.storage?.persist?.();
  const war = bearbeiten;
  formularLeeren();
  document.activeElement?.blur();
  const m = mittelwert(messungen);
  meldung(`Gespeichert: ${m.sys} / ${m.dia}${messungen.length === 1 ? ' (nur 1 Messung)' : ''}`);
  if (istSehrHoch(messungen)) { $('warnung').hidden = false; $('warnung').textContent = WARNTEXT; $('warnung').style.whiteSpace = 'pre-line'; $('warnung').scrollIntoView({ block: 'center' }); }
  else scrollTo(0, 0);
  if (war) zeige('liste');
  erinnerungPruefen();
}

/* ---------- Diktat ---------- */
let diktatUebernommen = false;
let autoNein = new Set();   // beim Diktat auf Nein gesetzt, weil nicht erwähnt
const JA_NEIN = [...FAKTOREN, ['ruhe', '5 Minuten Ruhe']];

function markierungenLoeschen() {
  document.querySelectorAll('.unklar').forEach(e => e.classList.remove('unklar'));
}
function diktatLeeren() {
  $('diktat').value = ''; diktatUebernommen = false; autoNein.clear();
  $('diktatErgebnis').hidden = true; $('diktatErgebnis').textContent = '';
  markierungenLoeschen();
}
const zielFuer = feld => feld === 'zeit' ? $('zeit') : ZAHLEN.includes(feld) ? $(feld) : document.querySelector(`[data-feld="${feld}"]`);

function diktatUebernehmen() {
  const text = $('diktat').value.trim();
  if (!text) return meldung('Das Diktierfeld ist leer.');
  const { werte, hinweise, unklar } = Diktat.auswerten(text);
  markierungenLoeschen();
  const ersetzt = [];
  for (const [k, v] of Object.entries(werte)) {
    if (ZAHLEN.includes(k)) {
      if ($(k).value && Number($(k).value) !== v) ersetzt.push(`${$(k).value} → ${v}`);
      $(k).value = v;
    } else {
      if (k === 'tageszeit') tageszeitGewaehlt = true;
      setzeWahl(k, String(v));
      autoNein.delete(k);
    }
  }
  // Nicht erwähnt heißt Nein (Wunsch vom 27.12.2026). Unklares bleibt leer.
  const ergaenzt = [];
  if (Object.keys(werte).length) for (const [k, name] of JA_NEIN) {
    if (k in werte) continue;
    if (unklar.includes(k)) { if (autoNein.delete(k)) setzeWahl(k, null); continue; }
    if (wahl[k] == null) { setzeWahl(k, 'nein'); autoNein.add(k); }
    if (autoNein.has(k)) ergaenzt.push(name);
  }
  unklar.forEach(f => zielFuer(f)?.classList.add('unklar'));
  diktatUebernommen = true;
  const box = $('diktatErgebnis');
  box.textContent = '';
  const n = Object.keys(werte).length;
  box.append(el('p', n ? `${n} Angaben übernommen. Bitte unten prüfen.` : 'Nichts erkannt. Bitte unten von Hand eintragen.'));
  if (ergaenzt.length) box.append(el('p', 'Nicht erwähnt, daher „Nein“: ' + ergaenzt.join(', ')));
  if (ersetzt.length) box.append(el('p', 'Ersetzt: ' + ersetzt.join(', ')));
  if (hinweise.length) {
    const ul = el('ul'); hinweise.forEach(h => ul.append(el('li', h)));
    box.append(el('p', 'Bitte selbst prüfen (orange markiert):'), ul);
  }
  box.hidden = false;
  $('diktat').blur();
  anzeigenLive(); entwurfSpeichern();
}

/* ---------- Liste ---------- */
function el(tag, text, klasse) { const e = document.createElement(tag); if (text) e.textContent = text; if (klasse) e.className = klasse; return e; }

async function listeZeigen() {
  const eintraege = await alle();
  const ul = $('liste');
  ul.textContent = '';
  if (!eintraege.length) ul.append(el('li', 'Noch keine Einträge.'));
  for (const e of eintraege) {
    const m = mittelwert(e.messungen);
    const li = el('li');
    li.append(el('div', `${anzeigeZeit(e.zeit)} · ${TZ_NAME[e.tageszeit] || ''}`, 'leise'));
    li.append(el('div', `${m.sys} / ${m.dia}   Puls ${m.puls ?? '–'}`, 'gross'));
    li.append(el('div', e.messungen.length === 1 ? 'Nur 1 Messung: ' + einzeln(e) : einzeln(e), 'leise'));
    const extra = [];
    if (e.stress != null) extra.push('Stress ' + e.stress);
    FAKTOREN.forEach(([k, n]) => { if (e.faktoren?.[k] === 'ja') extra.push(n); });
    if (e.ort) extra.push(ORT_NAME[e.ort]);
    if (e.ruhe) extra.push(e.ruhe === 'ja' ? 'mit Ruhe' : 'ohne Ruhe');
    if (extra.length) li.append(el('div', extra.join(', '), 'leise'));
    if (istSehrHoch(e.messungen)) li.append(el('div', 'Sehr hoher Wert', 'warnung'));
    const k = el('div', '', 'knoepfe');
    const b1 = el('button', 'Bearbeiten'), b2 = el('button', 'Löschen');
    b1.type = b2.type = 'button';
    b1.onclick = () => { formularFuellen(e); zeige('neu'); };
    b2.onclick = async () => {
      if (!await fragen(`Eintrag vom ${anzeigeZeit(e.zeit)} wirklich löschen?`, 'Ja, löschen')) return;
      await tx('readwrite', s => s.delete(e.id));
      if (bearbeiten?.id === e.id) formularLeeren();
      listeZeigen();
    };
    k.append(b1, b2); li.append(k); ul.append(li);
  }
}
const einzeln = e => e.messungen.map(x => `${x.sys}/${x.dia}, Puls ${x.puls ?? '–'}`).join('  |  ');

/* ---------- Sicherung ---------- */
function sicherungsInfo() {
  const t = localStorage.getItem('bd-gesichert');
  $('letzteSicherung').textContent = t ? 'Letzte Sicherung: ' + new Date(Number(t)).toLocaleDateString('de-DE') : 'Noch keine Sicherung erstellt.';
}
async function erinnerungPruefen() {
  const eintraege = [...await alle(), ...await tx('readonly', s => s.getAll(), 'werte')];
  const t = Number(localStorage.getItem('bd-gesichert') || 0);
  const erster = Math.min(...eintraege.map(e => Date.parse(e.erstellt || e.geaendert) || Date.now()));
  const faellig = eintraege.length > 0 && Date.now() - (t || erster) > 7 * 864e5;
  $('erinnerung').hidden = !faellig || !$('v-sicherung').hidden;
}

let sicherungsDatei = null;
async function sicherungVorbereiten() {
  const inhalt = JSON.stringify({ app: 'blutdruck-app', format: 1, erstellt: new Date().toISOString(), messungen: await alle(), werte: await tx('readonly', s => s.getAll(), 'werte') }, null, 1);
  sicherungsDatei = new File([inhalt], `blutdruck-sicherung-${jetzt().slice(0, 10)}.json`, { type: 'application/json' });
}
function sichern() {
  // Direkt beim Antippen aufrufen, sonst öffnet das iPhone das Teilen-Menü nicht
  const f = sicherungsDatei;
  if (!f) return;
  const erledigt = () => { localStorage.setItem('bd-gesichert', String(Date.now())); sicherungsInfo(); };
  const laden = () => {
    const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    erledigt();
  };
  if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f] }).then(erledigt, e => { if (e.name !== 'AbortError') laden(); });
  else laden();
}

const gueltigerEintrag = e => e && typeof e.id === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(e.zeit) &&
  Array.isArray(e.messungen) && e.messungen.length > 0 && e.messungen.every(m => m && Number.isFinite(m.sys) && Number.isFinite(m.dia));

const gueltigerWert = w => w && typeof w.werte === 'object' && w.werte !== null &&
  (w.id === 'einmalig' ? w.art === 'einmalig' : /^(tag|woche):\d{4}-\d\d-\d\d$/.test(w.id) && w.id === w.art + ':' + w.datum);

async function wiederherstellen(ev) {
  const datei = ev.target.files[0];
  ev.target.value = '';
  if (!datei) return;
  try {
    const d = JSON.parse(await datei.text());
    if (d.app !== 'blutdruck-app' || !Array.isArray(d.messungen)) throw new Error('keine Sicherung dieser App');
    const vorhanden = new Map((await alle()).map(e => [e.id, e]));
    let neu = 0, aktualisiert = 0, uebersprungen = 0;
    const schreiben = [];
    for (const e of d.messungen) {
      if (!gueltigerEintrag(e)) { uebersprungen++; continue; }
      const alt = vorhanden.get(e.id);
      if (!alt) { neu++; schreiben.push(e); }
      else if ((e.geaendert || '') > (alt.geaendert || '')) { aktualisiert++; schreiben.push(e); }
    }
    await tx('readwrite', s => { schreiben.forEach(e => s.put(e)); });
    // Tages-, Wochen- und einmalige Werte (in älteren Sicherungen nicht enthalten)
    const da = new Map((await tx('readonly', s => s.getAll(), 'werte')).map(w => [w.id, w]));
    const holen = [];
    for (const w of Array.isArray(d.werte) ? d.werte : []) {
      if (!gueltigerWert(w)) { uebersprungen++; continue; }
      const alt = da.get(w.id);
      if (!alt) { neu++; holen.push(w); }
      else if ((w.geaendert || '') > (alt.geaendert || '')) { aktualisiert++; holen.push(w); }
    }
    await tx('readwrite', s => { holen.forEach(w => s.put(w)); }, 'werte');
    $('wiederMeldung').textContent = `Fertig: ${neu} neu, ${aktualisiert} aktualisiert.` + (uebersprungen ? ` ${uebersprungen} unlesbar.` : '');
    await sicherungVorbereiten();
  } catch (f) {
    $('wiederMeldung').textContent = 'Das hat nicht geklappt: ' + (f instanceof SyntaxError ? 'Datei ist nicht lesbar' : f.message) + '. Deine Daten sind unverändert.';
  }
}

/* ---------- Ansichten ---------- */
const TITEL = { neu: 'Neue Messung', werte: 'Tag und Woche', auswertung: 'Auswertung', liste: 'Einträge', sicherung: 'Sicherung und Export' };
function zeige(v) {
  for (const n of Object.keys(TITEL)) $('v-' + n).hidden = n !== v;
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  $('titel').textContent = v === 'neu' && bearbeiten ? 'Eintrag bearbeiten' : TITEL[v];
  if (v === 'liste') listeZeigen();
  if (v === 'werte') Werte.zeigen();
  if (v === 'auswertung') Auswertung.zeigen();
  if (v === 'sicherung') { sicherungsInfo(); sicherungVorbereiten(); Export.vorbereiten(); $('wiederMeldung').textContent = ''; }
  scrollTo(0, 0);
  erinnerungPruefen();
}

/* ---------- Start ---------- */
for (const [k, name] of FAKTOREN) {
  const zeile = el('div', '', 'faktor wahl');
  zeile.dataset.feld = k;
  zeile.append(el('span', name));
  for (const [w, t] of [['ja', 'Ja'], ['nein', 'Nein']]) {
    const b = el('button', t); b.type = 'button'; b.dataset.w = w;
    b.setAttribute('aria-label', `${name}: ${t}`);
    zeile.append(b);
  }
  $('faktoren').append(zeile);
}

document.querySelectorAll('[data-feld]').forEach(gruppe => gruppe.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const feld = gruppe.dataset.feld;
  autoNein.delete(feld);
  if (feld === 'tageszeit') { tageszeitGewaehlt = true; setzeWahl(feld, b.dataset.w); }
  else setzeWahl(feld, String(wahl[feld]) === b.dataset.w ? null : b.dataset.w);
  entwurfSpeichern();
}));

ZAHLEN.forEach((id, i) => $(id).addEventListener('input', ev => {
  const feld = $(id);
  feld.value = feld.value.replace(/\D/g, '');
  const v = feld.value;
  // 3 Stellen bei Werten, die mit 1 oder 2 beginnen, sonst 2 Stellen
  const fertig = v.length === 3 || (v.length === 2 && !/^[12]/.test(v));
  if (fertig && ev.inputType?.startsWith('insert')) {
    if (i + 1 < ZAHLEN.length) { $(ZAHLEN[i + 1]).focus(); $(ZAHLEN[i + 1]).select(); }
    else feld.blur();
  }
  anzeigenLive(); entwurfSpeichern();
}));

$('zeit').addEventListener('input', () => {
  zeitGeaendert = !!$('zeit').value;
  if (zeitGeaendert && !tageszeitGewaehlt) setzeWahl('tageszeit', tageszeitAus($('zeit').value));
  entwurfSpeichern();
});
$('form').addEventListener('submit', speichern);
$('uebernehmen').onclick = diktatUebernehmen;
$('diktat').addEventListener('input', () => diktatUebernommen = false);
// Von Hand geändert oder angetippt: Markierung entfernen
for (const art of ['input', 'click']) $('form').addEventListener(art, ev => ev.target.closest('.unklar')?.classList.remove('unklar'));
$('abbrechen').onclick = async () => {
  if (lesen().length && !await fragen('Eingabe verwerfen? Gespeicherte Einträge bleiben erhalten.', 'Ja, verwerfen')) return;
  localStorage.removeItem(ENTWURF); formularLeeren(); scrollTo(0, 0); zeige('neu');
};
document.querySelectorAll('nav button').forEach(b => b.onclick = () => zeige(b.dataset.v));
$('zurSicherung').onclick = () => zeige('sicherung');
$('sichern').onclick = sichern;
$('datei').addEventListener('change', wiederherstellen);
$('version').textContent = VERSION;

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!bearbeiten && !zeitGeaendert && !lesen().length) { $('zeit').value = jetzt(); if (!tageszeitGewaehlt) setzeWahl('tageszeit', tageszeitAus($('zeit').value)); }
  erinnerungPruefen();
});

formularLeeren();
entwurfLaden();
zeige('neu');
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r =>
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && r.update().catch(() => {})));
