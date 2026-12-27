'use strict';
// Tageswerte, Wochenwerte und einmalige Angaben. Alles freiwillig; leer heißt "unbekannt".
// Wird bei jeder Änderung sofort gespeichert. Nutzt Hilfen aus app.js.
const Werte = (() => {
  const EINS_BIS_5 = [['1','1'],['2','2'],['3','3'],['4','4'],['5','5']];
  const JA_NEIN_W = [['ja','Ja'],['nein','Nein']];
  const BEREICHE = {
    tag: [
      { k: 'schlafStunden', t: 'Schlaf in Stunden', zahl: [0, 16] },
      { k: 'schlafQualitaet', t: 'Schlafqualität (1 = schlecht, 5 = sehr gut)', wahl: EINS_BIS_5 },
      { k: 'salz', t: 'Salz', wahl: [['wenig','wenig'],['normal','normal'],['viel','viel']] },
      { k: 'alkohol', t: 'Alkohol (Gläser)', wahl: [['0','keiner'],['1-2','1–2'],['3+','3 oder mehr']] },
      { k: 'koffein', t: 'Koffein (Tassen/Dosen)', wahl: [['0','0'],['1','1'],['2','2'],['3','3'],['4+','4+']] },
      { k: 'bewegung', t: 'Bewegung', wahl: [['keine','keine'],['wenig','unter 30 Min.'],['viel','30 Min. +']] },
      { k: 'arbeitsstunden', t: 'Arbeitsstunden', zahl: [0, 18] },
      { k: 'belastung', t: 'Belastung (1 = leicht, 5 = sehr hoch)', wahl: EINS_BIS_5 },
      { k: 'medikamente', t: 'Medikamente heute (mehrere möglich)', ausschliesslich: 'keine', mehr: ['keine','Dauermedikamente','Schmerzmittel','Nasenspray'] },
      { k: 'medikamenteText', t: 'Weitere Medikamente', text: 1 },
      { k: 'beschwerden', t: 'Beschwerden (mehrere möglich)', mehr: ['Kopfschmerz','Schwindel','Herzklopfen','Müdigkeit','Nasenbluten','Brustschmerz','Atemnot','Sehstörung','Lähmung'] },
      { k: 'beschwerdenText', t: 'Weitere Beschwerden', text: 1 },
      { k: 'notiz', t: 'Notiz', text: 3 }
    ],
    woche: [
      { k: 'gewicht', t: 'Gewicht in kg', zahl: [35, 250] },
      { k: 'bauch', t: 'Bauchumfang in cm', zahl: [50, 180] }
    ],
    einmalig: [
      { k: 'geburtsjahr', t: 'Geburtsjahr', zahl: [1900, new Date().getFullYear() - 10] },
      { k: 'groesse', t: 'Größe in cm', zahl: [120, 220] },
      { k: 'vorerkrankungen', t: 'Vorerkrankungen', text: 3 },
      { k: 'familie', t: 'Familiäre Belastung (z. B. Bluthochdruck, Herzinfarkt, Schlaganfall)', text: 3 },
      { k: 'dauermedikamente', t: 'Dauermedikamente', text: 3 },
      { k: 'schnarchen', t: 'Schnarchen', wahl: JA_NEIN_W },
      { k: 'atemaussetzer', t: 'Atemaussetzer im Schlaf', wahl: JA_NEIN_W }
    ]
  };
  const NOTFALL = ['Brustschmerz','Atemnot','Sehstörung','Lähmung'];

  let bereich = 'tag';
  let daten = {};
  let id = null;
  let kette = Promise.resolve();   // Speichervorgänge nacheinander

  const tagText = d => `${d.getFullYear()}-${z2(d.getMonth()+1)}-${z2(d.getDate())}`;
  function heute() {   // nach Mitternacht zählt noch der Vortag
    const d = new Date(); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return tagText(d);
  }
  function montag(text) { const d = new Date(text + 'T12:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return tagText(d); }
  const datumAnzeige = t => new Date(t + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

  const holen = async k => await tx('readonly', s => s.get(k), 'werte');
  const alleWerte = async () => await tx('readonly', s => s.getAll(), 'werte');

  function speichern() {
    const satz = { id, art: bereich, datum: bereich === 'einmalig' ? null : id.split(':')[1], werte: structuredClone(daten), geaendert: new Date().toISOString() };
    const leer = !Object.keys(satz.werte).length;
    kette = kette.then(() => tx('readwrite', s => leer ? s.delete(satz.id) : s.put(satz), 'werte'))
      .then(() => { $('werteStatus').textContent = 'Gespeichert ✓'; localStorage.removeItem('bd-fehler'); navigator.storage?.persist?.(); uebersicht(); })
      .catch(() => { $('werteStatus').textContent = 'Nicht gespeichert! Bitte nochmal ändern.'; });
  }

  function setzen(k, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete daten[k]; else daten[k] = v;
    warnen(); speichern();
  }
  function warnen() {
    const not = bereich === 'tag' && daten.beschwerden?.some(b => NOTFALL.includes(b));
    $('werteWarnung').hidden = !not;
    $('werteWarnung').textContent = not ? 'Bei Brustschmerz, Atemnot, Sehstörungen oder Lähmungen: sofort 112 anrufen.' : '';
  }

  function feldBauen(f) {
    const box = el('div', '', 'feld');
    box.append(el('h2', f.t));
    if (f.wahl || f.mehr) {
      const reihe = el('div', '', f.mehr ? 'wahl mehrfach' : 'wahl');
      const liste = f.wahl || f.mehr.map(m => [m, m]);
      for (const [w, t] of liste) {
        const b = el('button', t); b.type = 'button';
        const an = () => f.mehr ? !!daten[f.k]?.includes(w) : daten[f.k] === w;
        b.setAttribute('aria-pressed', String(an()));
        b.onclick = () => {
          if (f.mehr) {
            const alt = daten[f.k] || [];
            const solo = f.ausschliesslich;
            const neu = alt.includes(w) ? alt.filter(x => x !== w) : w === solo ? [w] : [...alt.filter(x => x !== solo), w];
            setzen(f.k, neu);
            [...reihe.children].forEach((c, i) => c.setAttribute('aria-pressed', String(!!daten[f.k]?.includes(liste[i][0]))));
          } else {
            setzen(f.k, an() ? null : w);
            [...reihe.children].forEach((c, i) => c.setAttribute('aria-pressed', String(daten[f.k] === liste[i][0])));
          }
        };
        reihe.append(b);
      }
      box.append(reihe);
    } else if (f.zahl) {
      const i = el('input', '', 'eingabe'); i.type = 'text'; i.inputMode = 'decimal'; i.setAttribute('aria-label', f.t);
      i.value = daten[f.k] != null ? String(daten[f.k]).replace('.', ',') : '';
      const hinweis = el('p', '', 'leise');
      i.oninput = () => {
        const roh = i.value.trim().replace(',', '.');
        const gut = roh === '' || /^\d+(\.\d*)?$/.test(roh);
        i.classList.toggle('unklar', !gut);
        hinweis.textContent = gut ? '' : 'Bitte nur eine Zahl eingeben. Noch nicht gespeichert.';
        if (gut) setzen(f.k, roh === '' ? null : Number(roh));
      };
      i.onchange = async () => {
        const v = daten[f.k], [von, bis] = f.zahl;
        if (v == null || (v >= von && v <= bis)) return;
        const merk = id;
        if (!await fragen(`${f.t}: ${String(v).replace('.', ',')} ist ungewöhnlich.\n\nStimmt das so?`, 'Ja, so lassen') && id === merk) { i.value = ''; setzen(f.k, null); }
      };
      box.append(i, hinweis);
    } else {
      const i = el(f.text > 1 ? 'textarea' : 'input', '', 'eingabe'); i.setAttribute('aria-label', f.t);
      if (f.text > 1) i.rows = f.text; else i.type = 'text';
      i.value = daten[f.k] || '';
      i.oninput = () => setzen(f.k, i.value.trim() ? i.value : null);
      box.append(i);
    }
    return box;
  }

  async function laden() {
    await kette;
    const datum = $('werteDatum').value || heute();
    $('werteDatum').value = datum;
    id = bereich === 'tag' ? 'tag:' + datum : bereich === 'woche' ? 'woche:' + montag(datum) : 'einmalig';
    const satz = await holen(id);
    daten = structuredClone(satz?.werte || {});
    $('datumZeile').hidden = bereich === 'einmalig';
    $('werteInfo').textContent = bereich === 'tag' ? 'Am besten abends. Alles freiwillig.'
      : bereich === 'woche' ? `Einmal pro Woche. Woche ab ${datumAnzeige(montag(datum))}.` : 'Nur einmal ausfüllen, später jederzeit änderbar.';
    $('werteStatus').textContent = satz ? 'Gespeichert ✓' : 'Noch nichts eingetragen.';
    const felder = $('werteFelder');
    felder.textContent = '';
    BEREICHE[bereich].forEach(f => felder.append(feldBauen(f)));
    document.querySelectorAll('[data-bereich]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bereich === bereich)));
    warnen(); uebersicht();
  }

  async function uebersicht() {
    const ul = $('werteListe');
    const saetze = bereich === 'einmalig' ? [] : (await alleWerte()).filter(s => s.art === bereich).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 14);
    ul.textContent = '';
    for (const s of saetze) {
      const li = el('li', '', 'zeile');
      const auf = el('button', (bereich === 'woche' ? 'Woche ab ' : '') + datumAnzeige(s.datum)), weg = el('button', 'Löschen');
      auf.type = weg.type = 'button';
      auf.onclick = () => { $('werteDatum').value = s.datum; laden(); scrollTo(0, 0); };
      weg.onclick = async () => {
        if (!await fragen(`Werte vom ${datumAnzeige(s.datum)} wirklich löschen?`, 'Ja, löschen')) return;
        await kette; await tx('readwrite', st => st.delete(s.id), 'werte'); laden();
      };
      li.append(auf, weg); ul.append(li);
    }
  }

  function starten() {
    document.querySelectorAll('[data-bereich]').forEach(b => b.onclick = () => { bereich = b.dataset.bereich; $('werteDatum').value = heute(); laden(); });
    $('werteDatum').onchange = laden;
  }
  return { BEREICHE, starten, zeigen: () => { $('werteDatum').value = heute(); laden(); }, neuLaden: laden };
})();
Werte.starten();
