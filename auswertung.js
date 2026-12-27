'use strict';
// Auswertung: nur Rechnen und Anzeigen auf dem Gerät. Zeigt Zusammenhänge, nie Ursachen.
const Auswertung = (() => {
  const ZIEL = { sys: 135, dia: 85 };
  const MINDEST = 5;   // so viele Messungen braucht jede Seite eines Vergleichs

  const schnitt = a => a.length ? { n: a.length, sys: a.reduce((s, x) => s + x.sys, 0) / a.length, dia: a.reduce((s, x) => s + x.dia, 0) / a.length } : { n: 0 };
  const tagPlus = (d, n) => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${z2(t.getMonth()+1)}-${z2(t.getDate())}`; };

  // Eine Zeile je Eintrag: Mittelwert der ein oder zwei Messungen
  function punkte(eintraege) {
    return eintraege.map(e => {
      const m = e.messungen;
      return { e, datum: e.zeit.slice(0, 10), zeit: e.zeit,
        sys: m.reduce((s, x) => s + x.sys, 0) / m.length, dia: m.reduce((s, x) => s + x.dia, 0) / m.length };
    });
  }

  // Jeder Vergleich liefert je Messung true (mit), false (ohne) oder null (unbekannt)
  function vergleiche(tage) {
    const heute = (p, k) => tage.get(p.datum)?.[k];
    const vortag = (p, k) => tage.get(tagPlus(p.datum, -1))?.[k];
    const spaeter = (p, k) => p.e.tageszeit === 'frueh' ? undefined : heute(p, k);   // früh liegt vor dem Tagesgeschehen
    const jaNein = v => v === 'ja' ? true : v === 'nein' ? false : null;
    const stufen = (v, mit, ohne) => v == null ? null : mit(v) ? true : ohne(v) ? false : null;
    const enthaelt = (liste, was) => liste ? liste.includes(was) : null;
    return [
      { gruppe: 'In den 30 Minuten davor', zeilen: [
        ...FAKTOREN.map(([k, name]) => ({ name, mit: 'mit', ohne: 'ohne', f: p => jaNein(p.e.faktoren?.[k]) })),
        { name: '5 Minuten Ruhe', mit: 'ohne Ruhe', ohne: 'mit Ruhe', f: p => p.e.ruhe === 'nein' ? true : p.e.ruhe === 'ja' ? false : null }
      ] },
      { gruppe: 'Bei der Messung', zeilen: [
        { name: 'Stress', mit: 'Stress 4–5', ohne: 'Stress 1–2', f: p => stufen(p.e.stress, v => v >= 4, v => v <= 2) },
        { name: 'Büro', mit: 'im Büro', ohne: 'zu Hause', f: p => p.e.ort === 'buero' ? true : p.e.ort === 'zuhause' ? false : null },
        { name: 'Unterwegs', mit: 'unterwegs', ohne: 'zu Hause', f: p => p.e.ort === 'unterwegs' ? true : p.e.ort === 'zuhause' ? false : null }
      ] },
      { gruppe: 'Tageswerte', zeilen: [
        { name: 'Wenig Schlaf', mit: 'unter 6 Std.', ohne: '6 Std. und mehr', f: p => stufen(heute(p, 'schlafStunden'), v => v < 6, v => v >= 6) },
        { name: 'Schlafqualität', mit: 'schlecht (1–2)', ohne: 'gut (4–5)', f: p => stufen(heute(p, 'schlafQualitaet'), v => v <= 2, v => v >= 4) },
        { name: 'Salz am Vortag', mit: 'viel', ohne: 'wenig oder normal', f: p => stufen(vortag(p, 'salz'), v => v === 'viel', () => true) },
        { name: 'Alkohol am Vortag', mit: 'mit', ohne: 'ohne', f: p => stufen(vortag(p, 'alkohol'), v => v !== '0', () => true) },
        { name: 'Koffein am Tag', mit: '3 Tassen und mehr', ohne: '0–2', f: p => stufen(spaeter(p, 'koffein'), v => v === '3' || v === '4+', () => true) },
        { name: 'Bewegung am Tag', mit: '30 Min. und mehr', ohne: 'keine', f: p => stufen(spaeter(p, 'bewegung'), v => v === 'viel', v => v === 'keine') },
        { name: 'Arbeitsbelastung', mit: 'hoch (4–5)', ohne: 'niedrig (1–2)', f: p => stufen(spaeter(p, 'belastung'), v => v >= 4, v => v <= 2) },
        { name: 'Lange Arbeit', mit: 'über 9 Std.', ohne: 'bis 9 Std.', f: p => stufen(spaeter(p, 'arbeitsstunden'), v => v > 9, () => true) },
        { name: 'Schmerzmittel', mit: 'mit', ohne: 'ohne', f: p => enthaelt(spaeter(p, 'medikamente'), 'Schmerzmittel') },
        { name: 'Nasenspray', mit: 'mit', ohne: 'ohne', f: p => enthaelt(spaeter(p, 'medikamente'), 'Nasenspray') }
      ] }
    ];
  }

  function rechnen(eintraege, werte) {
    const tage = new Map(werte.filter(w => w.art === 'tag').map(w => [w.datum, w.werte]));
    const p = punkte(eintraege);
    const wochentag = d => (new Date(d + 'T12:00').getDay() + 6) % 7;
    return {
      punkte: p,
      gesamt: schnitt(p),
      ueberZiel: p.filter(x => Math.round(x.sys) >= ZIEL.sys || Math.round(x.dia) >= ZIEL.dia).length,
      tageszeit: [['frueh','früh'],['mittags','mittags'],['abends','abends']].map(([k, name]) => ({ name, ...schnitt(p.filter(x => x.e.tageszeit === k)) })),
      wochentag: ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'].map((name, i) => ({ name, ...schnitt(p.filter(x => wochentag(x.datum) === i)) })),
      faktoren: vergleiche(tage).map(g => ({ gruppe: g.gruppe, zeilen: g.zeilen.map(z => {
        const mit = schnitt(p.filter(x => z.f(x) === true)), ohne = schnitt(p.filter(x => z.f(x) === false));
        return { name: z.name, mitText: z.mit, ohneText: z.ohne, mit, ohne, genug: mit.n >= MINDEST && ohne.n >= MINDEST };
      }) }))
    };
  }

  /* ---------- Anzeige ---------- */
  let zeitraum = 30;
  const wert = s => `${Math.round(s.sys)} / ${Math.round(s.dia)}`;
  const vz = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);

  function tabelle(titel, zeilen) {
    const k = el('div', '', 'karte');
    k.append(el('h2', titel));
    for (const z of zeilen) {
      const r = el('div', '', 'vzeile');
      r.append(el('span', z.name), el('strong', z.n ? wert(z) : '–'), el('span', z.n ? `${z.n} Mess.${z.n < MINDEST ? ', wenig' : ''}` : '', 'leise'));
      k.append(r);
    }
    return k;
  }

  function faktorKarte(g) {
    const k = el('div', '', 'karte');
    k.append(el('h2', g.gruppe));
    const mitDaten = g.zeilen.filter(z => z.mit.n + z.ohne.n > 0);
    for (const z of mitDaten) {
      const r = el('div', '', 'faktorblock');
      r.append(el('strong', z.name));
      for (const [text, s] of [[z.mitText, z.mit], [z.ohneText, z.ohne]]) r.append(el('div', `${text}: ${s.n ? wert(s) : '–'} (${s.n} Mess.)`));
      r.append(el('div', z.genug
        ? `Unterschied: ${vz(Math.round(z.mit.sys) - Math.round(z.ohne.sys))} / ${vz(Math.round(z.mit.dia) - Math.round(z.ohne.dia))}`
        : 'noch nicht aussagekräftig', z.genug ? 'unterschied' : 'leise'));
      k.append(r);
    }
    const leer = g.zeilen.filter(z => !mitDaten.includes(z));
    if (leer.length) k.append(el('p', 'Noch keine Angaben: ' + leer.map(z => z.name).join(', '), 'leise'));
    return k;
  }

  const NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  }

  // Verlauf: ein Punkt je Tag (Tagesmittel), Zielwerte gestrichelt
  function diagramm(p) {
    const k = el('div', '', 'karte');
    k.append(el('h2', 'Verlauf (Tagesmittel)'));
    const proTag = new Map();
    p.forEach(x => proTag.set(x.datum, [...(proTag.get(x.datum) || []), x]));
    const d = [...proTag].sort().map(([datum, a]) => ({ datum, t: Date.parse(datum + 'T12:00'), ...schnitt(a) }));
    const legende = el('div', '', 'legende');
    legende.append(el('span', 'oberer Wert', 'l-sys'), el('span', 'unterer Wert', 'l-dia'), el('span', 'Ziel 135 / 85', 'l-ziel'));
    k.append(legende);

    const B = 340, H = 220, L = 30, R = 8, O = 8, U = 22;
    const alleW = d.flatMap(x => [x.sys, x.dia]).concat(ZIEL.sys, ZIEL.dia);
    const min = Math.floor((Math.min(...alleW) - 5) / 20) * 20, max = Math.ceil((Math.max(...alleW) + 5) / 20) * 20;
    const t0 = d[0].t, t1 = d[d.length - 1].t;
    const x = t => t1 === t0 ? (L + B - R) / 2 : L + 6 + (t - t0) / (t1 - t0) * (B - R - L - 12);
    const y = v => O + (max - v) / (max - min) * (H - O - U);
    const s = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': 'Verlauf des Blutdrucks' });
    for (let v = min; v <= max; v += 20) {
      s.append(svg('line', { x1: L, x2: B - R, y1: y(v), y2: y(v), class: 'gitter' }), svg('text', { x: L - 4, y: y(v) + 4, 'text-anchor': 'end' }, v));
    }
    for (const v of [ZIEL.sys, ZIEL.dia]) s.append(svg('line', { x1: L, x2: B - R, y1: y(v), y2: y(v), class: 'ziel' }));
    const kurz = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    s.append(svg('text', { x: x(t0), y: H - 5, 'text-anchor': t1 === t0 ? 'middle' : 'start' }, kurz(t0)));
    if (t1 !== t0) s.append(svg('text', { x: x(t1), y: H - 5, 'text-anchor': 'end' }, kurz(t1)));
    for (const art of ['sys', 'dia']) {
      if (d.length > 1) s.append(svg('polyline', { points: d.map(q => `${x(q.t)},${y(q[art])}`).join(' '), class: 'linie ' + art }));
      d.forEach(q => s.append(svg('circle', { cx: x(q.t), cy: y(q[art]), r: d.length > 45 ? 2.5 : 4, class: 'punkt ' + art })));
    }
    const marke = svg('line', { y1: O, y2: H - U, class: 'marke', visibility: 'hidden' });
    s.append(marke);
    const info = el('p', 'Tippe ins Diagramm für die Werte eines Tages.', 'leise');
    const zeigen = ev => {
      const r = s.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * B;
      const q = d.reduce((a, b) => Math.abs(x(b.t) - px) < Math.abs(x(a.t) - px) ? b : a);
      marke.setAttribute('x1', x(q.t)); marke.setAttribute('x2', x(q.t)); marke.setAttribute('visibility', 'visible');
      info.textContent = `${new Date(q.t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}: ${wert(q)} (${q.n} Mess.)`;
    };
    s.addEventListener('pointerdown', zeigen);
    s.addEventListener('pointermove', zeigen);
    k.append(s, info);
    return k;
  }

  async function zeigen() {
    const [eintraege, werte] = [await alle(), await tx('readonly', s => s.getAll(), 'werte')];
    const ab = zeitraum ? tagPlus(jetzt().slice(0, 10), 1 - zeitraum) : '';
    const r = rechnen(eintraege.filter(e => e.zeit.slice(0, 10) >= ab), werte);
    document.querySelectorAll('[data-zeitraum]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.zeitraum) === zeitraum)));
    const ziel = $('auswertung');
    ziel.textContent = '';
    if (!r.gesamt.n) return ziel.append(el('div', 'In diesem Zeitraum gibt es noch keine Messungen.', 'karte'));
    const kopf = el('div', '', 'karte');
    kopf.append(el('p', `Durchschnitt aus ${r.gesamt.n} Messzeitpunkten`, 'leise'), el('div', wert(r.gesamt), 'gross'),
      el('p', `${r.ueberZiel} von ${r.gesamt.n} erreichen oder überschreiten 135 oder 85.`));
    ziel.append(kopf, diagramm(r.punkte), tabelle('Nach Tageszeit', r.tageszeit), tabelle('Nach Wochentag', r.wochentag));
    const hinweis = el('div', '', 'karte info');
    hinweis.append(el('p', `Vergleiche zeigen nur, was gleichzeitig auftrat. Sie beweisen keine Ursache. Unter ${MINDEST} Messungen je Seite gilt: noch nicht aussagekräftig.`),
      el('p', 'Schlaf zählt für denselben Tag, Salz und Alkohol für den Folgetag. Die übrigen Tageswerte zählen nur für Messungen mittags und abends.', 'leise'));
    ziel.append(hinweis, ...r.faktoren.map(faktorKarte));
  }

  document.querySelectorAll('[data-zeitraum]').forEach(b => b.onclick = () => { zeitraum = Number(b.dataset.zeitraum); zeigen(); });
  return { zeigen, rechnen };
})();
