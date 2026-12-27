'use strict';
// Arztbericht (eigene PDF-Datei) und Tabellen-Export. Alles entsteht auf dem Gerät.
const Export = (() => {
  let eintraege = [], werte = [];
  let tageImBericht = 30;

  const deDatum = d => d.split('-').reverse().join('.');
  const rund = n => Math.round(n);
  const komma = n => String(n).replace('.', ',');
  const mittel = a => a.length ? { n: a.length, sys: a.reduce((s, x) => s + x.sys, 0) / a.length, dia: a.reduce((s, x) => s + x.dia, 0) / a.length } : null;
  const bp = m => m ? `${rund(m.sys)}/${rund(m.dia)}` : '-';

  /* ---------- kleine PDF-Erzeugung, eine A4-Seite ---------- */
  const SONDER = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151 };
  const pdfText = t => [...String(t).replace(/[\r\n\t]+/g, ' ')].map(c => {
    const n = SONDER[c] ?? c.charCodeAt(0);
    const z = c.length === 1 && n >= 32 && n < 256 ? String.fromCharCode(n) : '?';
    return '()\\'.includes(z) ? '\\' + z : z;
  }).join('');

  function seite() {
    const b = [];
    return {
      text: (x, y, t, gr = 10, fett = false) => b.push(`BT /${fett ? 'F2' : 'F1'} ${gr} Tf ${x.toFixed(1)} ${(842 - y).toFixed(1)} Td (${pdfText(t)}) Tj ET`),
      linie: (x1, y1, x2, y2, farbe = '0.7 0.7 0.7', dicke = 0.5, strich = '') =>
        b.push(`q ${farbe} RG ${dicke} w [${strich}] 0 d ${x1.toFixed(1)} ${(842 - y1).toFixed(1)} m ${x2.toFixed(1)} ${(842 - y2).toFixed(1)} l S Q`),
      punkt: (x, y, farbe) => b.push(`q ${farbe} rg ${(x - 1.6).toFixed(1)} ${(842 - y - 1.6).toFixed(1)} 3.2 3.2 re f Q`),
      datei() {
        const inhalt = b.join('\n');
        const obj = [
          '<< /Type /Catalog /Pages 2 0 R >>',
          '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
          '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
          '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
          `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`
        ];
        let s = '%PDF-1.4\n';
        const stellen = obj.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
        const xref = s.length;
        s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + stellen.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') +
          `trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
        return Uint8Array.from(s, c => c.charCodeAt(0));
      }
    };
  }

  function umbrechen(t, breite, zeilen) {
    const aus = [''];
    for (let w of String(t).replace(/\s+/g, ' ').trim().split(' ')) {
      while (w.length > breite) { aus.push(w.slice(0, breite)); w = w.slice(breite); }
      const i = aus.length - 1;
      if (aus[i] && (aus[i] + ' ' + w).length > breite) aus.push(w); else aus[i] = aus[i] ? aus[i] + ' ' + w : w;
    }
    const da = aus.filter(Boolean);
    if (da.length > zeilen) return [...da.slice(0, zeilen - 1), da[zeilen - 1].slice(0, breite - 12) + ' … (gekürzt)'];
    return da;
  }

  function bericht(alleEintraege, alleWerte, dauer, heute) {
    const d = new Date(heute + 'T12:00'); d.setDate(d.getDate() - (dauer - 1));
    const ab = `${d.getFullYear()}-${z2(d.getMonth()+1)}-${z2(d.getDate())}`;
    const imZeitraum = x => x >= ab && x <= heute;
    const liste = alleEintraege.filter(e => imZeitraum(e.zeit.slice(0, 10))).map(e => ({ datum: e.zeit.slice(0, 10), tz: e.tageszeit,
      sys: e.messungen.reduce((s, m) => s + m.sys, 0) / e.messungen.length, dia: e.messungen.reduce((s, m) => s + m.dia, 0) / e.messungen.length, m: e.messungen }));
    const s = seite();
    let y = 48;
    s.text(40, y, 'Blutdruck-Bericht (Selbstmessung)', 17, true); y += 16;
    s.text(40, y, `Zeitraum ${deDatum(ab)} bis ${deDatum(heute)} (${dauer} Tage), erstellt am ${deDatum(heute)}`, 9); y += 16;
    s.text(40, y, 'Name: ______________________________     Geburtsdatum: ________________', 10); y += 18;

    const ein = alleWerte.find(w => w.id === 'einmalig')?.werte || {};
    const wochen = alleWerte.filter(w => w.art === 'woche' && w.datum <= heute).sort((a, b) => b.datum.localeCompare(a.datum));
    const gewicht = wochen.find(w => w.werte.gewicht != null)?.werte.gewicht, bauch = wochen.find(w => w.werte.bauch != null)?.werte.bauch;
    const kopf = [
      ein.geburtsjahr ? `Alter: ca. ${Number(heute.slice(0, 4)) - ein.geburtsjahr} Jahre` : null,
      ein.groesse ? `Größe: ${komma(ein.groesse)} cm` : null,
      gewicht ? `Gewicht: ${komma(gewicht)} kg` : null,
      bauch ? `Bauchumfang: ${komma(bauch)} cm` : null,
      ein.schnarchen ? `Schnarchen: ${ein.schnarchen}` : null,
      ein.atemaussetzer ? `Atemaussetzer: ${ein.atemaussetzer}` : null
    ].filter(Boolean).join('   ·   ');
    if (kopf) { s.text(40, y, kopf, 9); y += 13; }
    for (const [name, t] of [['Vorerkrankungen', ein.vorerkrankungen], ['Familie', ein.familie], ['Dauermedikamente', ein.dauermedikamente]]) {
      if (!t) continue;
      for (const z of umbrechen(`${name}: ${t}`, 110, 2)) { s.text(40, y, z, 9); y += 12; }
    }

    y += 8;
    const g = mittel(liste);
    if (!g) { s.text(40, y, 'Keine Messungen in diesem Zeitraum.', 11); return s.datei(); }
    const pulse = liste.flatMap(x => x.m).map(m => m.puls).filter(v => v != null);
    const puls = pulse.length ? `, Puls ${rund(pulse.reduce((a, v) => a + v, 0) / pulse.length)}` : '';
    s.text(40, y, `Durchschnitt: ${bp(g)} mmHg${puls} aus ${g.n} Messzeitpunkten`, 12, true); y += 15;
    s.text(40, y, ['frueh', 'mittags', 'abends'].map(k => { const m = mittel(liste.filter(x => x.tz === k)); return `${TZ_NAME[k]}: ${bp(m)}${m ? ` (${m.n})` : ''}`; }).join('     '), 10); y += 13;
    const einzel = liste.flatMap(x => x.m);
    const hoechste = einzel.reduce((a, m) => m.sys > a.sys ? m : a);
    s.text(40, y, `Im Ziel (unter 135/85): ${liste.filter(x => rund(x.sys) < 135 && rund(x.dia) < 85).length} von ${g.n}.  Höchste Messung: ${hoechste.sys}/${hoechste.dia}.  Einzelmessungen ab 180 oder 110: ${einzel.filter(m => m.sys >= 180 || m.dia >= 110).length}`, 9); y += 12;

    const tage = alleWerte.filter(w => w.art === 'tag' && imZeitraum(w.datum));
    const zaehlen = feld => {
      const n = {};
      tage.forEach(t => (t.werte[feld] || []).filter(v => v !== 'keine').forEach(v => n[v] = (n[v] || 0) + 1));
      return Object.entries(n).map(([k, v]) => `${k} (${v} ${v === 1 ? 'Tag' : 'Tage'})`).join(', ');
    };
    const frei = feld => [...new Set(tage.map(t => t.werte[feld]).filter(Boolean))].join('; ');
    for (const [name, t] of [['Medikamente laut Tageswerten', [zaehlen('medikamente'), frei('medikamenteText')].filter(Boolean).join('; ')],
                             ['Beschwerden', [zaehlen('beschwerden'), frei('beschwerdenText')].filter(Boolean).join('; ')]]) {
      if (t) for (const z of umbrechen(`${name}: ${t}`, 110, 2)) { s.text(40, y, z, 9); y += 12; }
    }

    // Verlauf der Tagesmittel
    y += 6;
    const nachTag = new Map();
    liste.forEach(x => nachTag.set(x.datum, [...(nachTag.get(x.datum) || []), x]));
    const verlauf = [...nachTag].sort().map(([datum, a]) => ({ datum, t: Date.parse(datum + 'T12:00'), ...mittel(a) }));
    const L = 62, R = 555, hoehe = 120, alleW = verlauf.flatMap(v => [v.sys, v.dia]).concat(135, 85);
    const min = Math.floor((Math.min(...alleW) - 5) / 20) * 20, max = Math.ceil((Math.max(...alleW) + 5) / 20) * 20;
    const t0 = Date.parse(ab + 'T12:00'), t1 = Date.parse(heute + 'T12:00');
    const px = t => L + (t - t0) / (t1 - t0) * (R - L), py = v => y + 10 + (max - v) / (max - min) * hoehe;
    s.text(40, y, 'Verlauf der Tagesmittel: oben blau, unten orange, gestrichelt Ziel 135/85', 9, true);
    for (let v = min; v <= max; v += 20) { s.linie(L, py(v), R, py(v), '0.85 0.85 0.85'); s.text(40, py(v) + 3, v, 8); }
    for (const v of [135, 85]) s.linie(L, py(v), R, py(v), '0.3 0.3 0.3', 0.7, '4 3');
    for (const [k, farbe] of [['sys', '0.145 0.49 0.878'], ['dia', '0.957 0.447 0.188']]) {
      verlauf.forEach((v, i) => { s.punkt(px(v.t), py(v[k]), farbe); if (i) s.linie(px(verlauf[i-1].t), py(verlauf[i-1][k]), px(v.t), py(v[k]), farbe, 1); });
    }
    y += hoehe + 30;

    // Tabelle: neueste Tage zuerst, zwei Spalten
    const proSpalte = Math.max(0, Math.floor((790 - y - 14) / 10.5));
    const zeilen = [...verlauf].reverse();
    const spalten = zeilen.length > proSpalte * 2 ? 3 : 2;
    const [breite, versatz] = spalten === 3 ? [175, [0, 36, 80, 124]] : [265, [0, 60, 115, 175]];
    const sichtbar = zeilen.slice(0, proSpalte * spalten);
    [0, 1, 2].slice(0, spalten).forEach(sp => {
      const teil = sichtbar.slice(sp * proSpalte, (sp + 1) * proSpalte);
      if (!teil.length) return;
      const x0 = 40 + sp * breite;
      ['Datum', 'früh', 'mittags', 'abends'].forEach((t, i) => s.text(x0 + versatz[i], y, t, 9, true));
      s.linie(x0, y + 3, x0 + breite - 14, y + 3);
      teil.forEach((v, i) => {
        const zy = y + 14 + i * 10.5;
        s.text(x0, zy, deDatum(v.datum).slice(0, 6), 8.5);
        ['frueh', 'mittags', 'abends'].forEach((k, j) => s.text(x0 + versatz[j + 1], zy, bp(mittel(nachTag.get(v.datum).filter(e => e.tz === k))), 8.5));
      });
    });
    if (zeilen.length > sichtbar.length) s.text(40, 802, `${zeilen.length - sichtbar.length} ältere Messtage stehen nicht in der Tabelle (siehe Tabellen-Export).`, 8);
    s.text(40, 818, 'Werte in mmHg, Mittel aus bis zu zwei Messungen. Selbst erfasste Daten, keine Diagnose.', 8);
    return s.datei();
  }

  /* ---------- CSV für Excel/Numbers (Semikolon, Dezimalkomma) ---------- */
  function zelle(v) {
    if (v == null) return '';
    let t = Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? komma(v) : String(v);
    if (/^[=+\-@\t]/.test(t)) t = "'" + t;   // Text darf nie als Formel gelten
    return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  const csv = zeilen => '\uFEFF' + zeilen.map(z => z.map(zelle).join(';')).join('\r\n') + '\r\n';

  function tabellen(alleEintraege, alleWerte) {
    const aus = {};
    if (alleEintraege.length) aus.messungen = csv([
      ['Datum', 'Uhrzeit', 'Tageszeit', 'Oben 1', 'Unten 1', 'Puls 1', 'Oben 2', 'Unten 2', 'Puls 2', 'Stress', ...FAKTOREN.map(f => f[1]), 'Ort', '5 Min. Ruhe'],
      ...[...alleEintraege].sort((a, b) => a.zeit.localeCompare(b.zeit)).map(e => {
        const m = n => e.messungen.find((x, i) => (x.nr || i + 1) === n) || {};
        return [deDatum(e.zeit.slice(0, 10)), e.zeit.slice(11, 16), TZ_NAME[e.tageszeit], m(1).sys, m(1).dia, m(1).puls, m(2).sys, m(2).dia, m(2).puls,
          e.stress, ...FAKTOREN.map(f => e.faktoren?.[f[0]]), ORT_NAME[e.ort], e.ruhe];
      })]);
    const art = (name, felder) => {
      const saetze = alleWerte.filter(w => w.art === name).sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
      if (!saetze.length) return null;
      return csv([[...(name === 'einmalig' ? [] : [name === 'woche' ? 'Woche ab' : 'Datum']), ...felder.map(f => f.t)],
        ...saetze.map(w => [...(name === 'einmalig' ? [] : [deDatum(w.datum)]), ...felder.map(f => w.werte[f.k])])]);
    };
    for (const [name, datei] of [['tag', 'tageswerte'], ['woche', 'wochenwerte'], ['einmalig', 'angaben']]) {
      const t = art(name, Werte.BEREICHE[name]);
      if (t) aus[datei] = t;
    }
    return aus;
  }

  /* ---------- Teilen ---------- */
  function teilen(dateien) {
    // Direkt beim Antippen aufrufen, sonst öffnet das iPhone das Teilen-Menü nicht
    const laden = () => dateien.forEach(f => {
      const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
    if (navigator.canShare?.({ files: dateien })) navigator.share({ files: dateien }).catch(e => { if (e.name !== 'AbortError') laden(); });
    else laden();
  }

  let bereit = false;
  async function vorbereiten() {
    bereit = false;
    eintraege = await alle();
    werte = await tx('readonly', s => s.getAll(), 'werte');
    bereit = true;
    $('exportMeldung').textContent = '';
  }

  document.querySelectorAll('[data-bericht]').forEach(b => b.onclick = () => {
    tageImBericht = Number(b.dataset.bericht);
    document.querySelectorAll('[data-bericht]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  });
  $('berichtKnopf').onclick = () => {
    if (!bereit) return;
    const heute = jetzt().slice(0, 10);
    teilen([new File([bericht(eintraege, werte, tageImBericht, heute)], `blutdruck-bericht-${heute}.pdf`, { type: 'application/pdf' })]);
  };
  $('csvKnopf').onclick = () => {
    if (!bereit) return;
    const t = tabellen(eintraege, werte), heute = jetzt().slice(0, 10);
    if (!Object.keys(t).length) return $('exportMeldung').textContent = 'Noch nichts zum Exportieren.';
    teilen(Object.entries(t).map(([n, inhalt]) => new File([inhalt], `blutdruck-${n}-${heute}.csv`, { type: 'text/csv' })));
  };
  return { vorbereiten, bericht, tabellen };
})();
