'use strict';
// Ordnet diktierten Text den Feldern zu. Läuft nur auf dem Gerät. Regel: Unklares melden, nie raten.
const Diktat = (() => {
  const EINER = { null: 0, ein: 1, eins: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9 };
  const SONDER = { zehn: 10, elf: 11, 'zwölf': 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
  const ZEHNER = { zwanzig: 20, 'dreißig': 30, dreissig: 30, vierzig: 40, 'fünfzig': 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };

  function unter100(w) {
    if (w in SONDER) return SONDER[w];
    if (w in ZEHNER) return ZEHNER[w];
    if (w in EINER) return EINER[w];
    const m = w.match(/^(.+?)und(.+)$/);
    if (m && m[1] in EINER && m[2] in ZEHNER) return ZEHNER[m[2]] + EINER[m[1]];
    return null;
  }
  function zahlwort(w) {
    const m = w.match(/^(ein|zwei)?hundert(?:und)?(.*)$/);
    if (m) {
      const rest = m[2] ? unter100(m[2]) : 0;
      return rest == null ? null : (m[1] === 'zwei' ? 200 : 100) + rest;
    }
    // "ein" und "eine" allein sind meist Artikel, nicht die Zahl 1
    if (w === 'ein' || w === 'eine' || w === 'null') return null;
    return unter100(w);
  }

  const FAKTOR = {
    kaffee: /^(kaffees?|espresso|espressos|cappuccino)$/,
    nikotin: /^(nikotin|zigaretten?|geraucht|rauchen|vape|gevaped)$/,
    essen: /^(essen|gegessen|frühstück|gefrühstückt|mittagessen|abendessen|mahlzeit)$/,
    bewegung: /^(bewegung|sport|spaziergang|spazieren|gelaufen|gejoggt|joggen|treppen?|treppensteigen|radfahren|fahrrad|training|trainiert)$/,
    aerger: /^(ärger|geärgert|telefonat|telefon|telefongespräch|telefoniert|streit|gestritten|aufregung|aufgeregt)$/
  };
  const FAKTOR_NAME = { kaffee: 'Kaffee', nikotin: 'Nikotin', essen: 'Essen', bewegung: 'Bewegung', aerger: 'Ärger/Telefonat' };
  const NEIN = /^(kein|keine|keinen|keinem|keiner|nicht|nichts|ohne|nie|nein)$/;
  const VAGE = /^(vielleicht|glaube|eventuell|wahrscheinlich|ungefähr|etwa|circa|ca|oder)$/;
  const FUELL = new Set(('und dann danach davor vorher zuvor ich habe hab hatte war bin im in am an auf bei der die das den dem ein eine einen einem ' +
    'noch auch so mit von ist sind es mein meine zu über auf jetzt heute gerade eben kurz messung wert werte blutdruck minuten minute ' +
    'nach ja mal etwas bisschen ganz zum beim aber also der punkt komma').split(' '));

  function zerlegen(text) {
    let t = ' ' + text.toLowerCase() + ' ';
    t = t.replace(/(\d)\s*[\/:]\s*(\d)/g, '$1 zu $2')
      .replace(/(\d)er\b/g, '$1')
      .replace(/\bzu\s*hause\b|\bzuhaus\b/g, 'zuhause')
      .replace(/\bhome\s*office\b/g, 'homeoffice')
      .replace(/(\d)[.,](\d)/g, '$1dezimal$2')
      .replace(/[.,;!?]+/g, ' | ')
      .replace(/[^a-zäöüß0-9| ]+/g, ' ');
    return t.split(/\s+/).filter(Boolean).map(w => {
      const n = /^\d+$/.test(w) ? Number(w) : zahlwort(w);
      return { w, n: n ?? null, benutzt: false };
    });
  }

  function auswerten(text) {
    const tok = zerlegen(text);
    const werte = {}, hinweise = [], unklar = new Set();
    const faktoren = {};
    const nutze = (...i) => i.forEach(x => { if (tok[x]) tok[x].benutzt = true; });
    const wort = i => tok[i]?.w ?? '';
    const zahlBei = i => tok[i]?.n ?? null;
    const melde = (text, ...felder) => { if (!hinweise.includes(text)) hinweise.push(text); felder.forEach(f => unklar.add(f)); };
    // Zahl nach einem Stichwort, Füllwörter wie "ist" oder "von" dürfen dazwischen stehen
    const zahlNach = i => {
      for (let j = i + 1; j <= i + 3 && tok[j]; j++) {
        if (zahlBei(j) != null) return j;
        if (!/^(ist|von|war|liegt|bei|wert|\|)$/.test(wort(j))) break;
      }
      return -1;
    };
    const setze = (feld, wert, name) => {
      if (werte[feld] != null && werte[feld] !== wert) { melde(`${name}: zwei verschiedene Angaben (${werte[feld]} und ${wert}).`, feld); delete werte[feld]; werte['x' + feld] = true; }
      else if (!werte['x' + feld]) werte[feld] = wert;
    };

    // "72 bis 75" oder "88 oder 89": nicht übernehmen
    const doppelt = [];
    tok.forEach((t, i) => {
      if (/^(bis|oder)$/.test(t.w) && zahlBei(i - 1) != null && zahlBei(i + 1) != null) doppelt.push(i);
    });
    const spanne = i => doppelt.includes(i + 1);

    // Blutdruck und Puls in der gesprochenen Reihenfolge
    let messung = 0, paarIn = {}, zuViele = false;
    const naechste = () => messung === 0 ? 1 : paarIn[messung] ? messung + 1 : messung;
    for (let i = 0; i < tok.length; i++) {
      if (tok[i].benutzt) continue;
      const w = wort(i);
      if (/^(erste|ersten|zweite|zweiten|zweiter|dritte|dritten)$/.test(w) && /^(messung|wert|mal)$/.test(wort(i + 1))) {
        messung = w.startsWith('erst') ? 1 : w.startsWith('zweit') ? 2 : 3; nutze(i, i + 1); continue;
      }
      if (/^(zu|über|auf)$/.test(wort(i + 1)) && zahlBei(i) >= 40 && zahlBei(i + 2) >= 30) {
        messung = naechste();
        if (spanne(i + 2) && messung <= 2) { melde('Unterer Wert nicht eindeutig.', 'd' + messung); setze('s' + messung, zahlBei(i), 'Oberer Wert'); paarIn[messung] = true; nutze(i, i + 1, i + 2, i + 3, i + 4); i += 4; continue; }
        if (messung > 2) { zuViele = true; nutze(i, i + 1, i + 2); continue; }
        setze('s' + messung, zahlBei(i), 'Oberer Wert'); setze('d' + messung, zahlBei(i + 2), 'Unterer Wert');
        paarIn[messung] = true; nutze(i, i + 1, i + 2); i += 2; continue;
      }
      const art = /^(oben|oberer|obere|systole|systolisch)$/.test(w) ? 's' : /^(unten|unterer|untere|diastole|diastolisch)$/.test(w) ? 'd' : /^(puls|pulse)$/.test(w) ? 'p' : null;
      if (!art) continue;
      let j = zahlNach(i);
      // auch "72 Puls"
      if (j < 0 && art === 'p' && zahlBei(i - 1) != null && !tok[i - 1].benutzt) j = i - 1;
      if (j < 0) { melde(`„${w}“ ohne Zahl.`, art + Math.max(messung, 1)); nutze(i); continue; }
      if (spanne(j)) { melde(`${zahlBei(j)} ${wort(j + 1)} ${zahlBei(j + 2)}: nicht eindeutig.`, art + Math.max(messung, 1)); nutze(i, j, j + 1, j + 2); continue; }
      let n = messung || 1;
      if (art !== 'p' && paarIn[n] && werte[art + n] != null) n++;
      if (n > 2) { zuViele = true; nutze(i, j); continue; }
      messung = n;
      setze(art + n, zahlBei(j), art === 's' ? 'Oberer Wert' : art === 'd' ? 'Unterer Wert' : 'Puls');
      if (art !== 'p' && werte['s' + n] != null && werte['d' + n] != null) paarIn[n] = true;
      nutze(i, j);
    }
    if (zuViele) melde('Mehr als zwei Messungen gehört. Nur zwei sind möglich.', 's1', 'd1', 's2', 'd2');
    for (const n of [1, 2]) {
      const da = ['s', 'd', 'p'].filter(a => werte[a + n] != null);
      const pflicht = n === 1 ? ['s', 'd', 'p'] : ['s', 'd'];
      if (da.length) pflicht.filter(a => werte[a + n] == null && !unklar.has(a + n)).forEach(a =>
        melde(`${n}. Messung: ${a === 's' ? 'Oberer Wert' : a === 'd' ? 'Unterer Wert' : 'Puls'} fehlt.`, a + n));
    }

    // Stress
    tok.forEach((t, i) => {
      if (!/^(stress|stresslevel|gestresst)$/.test(t.w)) return;
      nutze(i);
      let j = zahlNach(i);
      if (j < 0 && zahlBei(i - 1) != null && !tok[i - 1].benutzt) j = i - 1;
      if (j < 0) return melde('Stress genannt, aber keine Zahl von 1 bis 5.', 'stress');
      nutze(j);
      const n = zahlBei(j);
      if (n < 1 || n > 5) return melde(`Stress ${n} liegt nicht zwischen 1 und 5.`, 'stress');
      if (/^(bis|oder)$/.test(wort(j + 1)) && zahlBei(j + 2) != null) { nutze(j + 1, j + 2); return melde('Stress nicht eindeutig.', 'stress'); }
      setze('stress', n, 'Stress');
    });

    // Ruhe
    const verneint = i => {
      for (let j = i - 1; j >= i - 3 && tok[j]; j--) {
        if (wort(j) === '|' || wort(j) === 'und' || Object.values(FAKTOR).some(r => r.test(wort(j)))) break;
        if (NEIN.test(wort(j)) && wort(j) !== 'nein') { nutze(j); return true; }
      }
      if (wort(i + 1) === 'nein' || (wort(i + 1) === 'nicht' && (!tok[i + 2] || wort(i + 2) === '|'))) { nutze(i + 1); return true; }
      return false;
    };
    const vage = i => {
      for (let j = i - 1; j >= i - 3 && tok[j] && wort(j) !== '|'; j--) if (VAGE.test(wort(j))) { nutze(j); return true; }
      if (VAGE.test(wort(i + 1))) { nutze(i + 1); return true; }
      return false;
    };
    // "vor 2 Stunden" liegt außerhalb der 30 Minuten
    const langeHer = i => {
      let a = i, b = i;
      while (a > 0 && wort(a - 1) !== '|' && wort(a - 1) !== 'und') a--;
      while (b < tok.length - 1 && wort(b + 1) !== '|' && wort(b + 1) !== 'und') b++;
      for (let j = a; j <= b; j++) {
        if (/^(stunde|stunden|gestern)$/.test(wort(j))) return true;
        if (/^minuten?$/.test(wort(j)) && zahlBei(j - 1) > 30) return true;
      }
      return false;
    };

    tok.forEach((t, i) => {
      if (/^(ruhe|ausgeruht|geruht|ruhepause)$/.test(t.w)) {
        nutze(i);
        if (zahlBei(i - 2) != null && /^minuten?$/.test(wort(i - 1))) {
          nutze(i - 2, i - 1);
          if (zahlBei(i - 2) < 5) return setze('ruhe', 'nein', 'Ruhe');
        }
        if (vage(i)) return melde('Ruhe nicht eindeutig.', 'ruhe');
        setze('ruhe', verneint(i) ? 'nein' : 'ja', 'Ruhe');
      }
    });

    const alsNein = new Set();
    for (const [k, muster] of Object.entries(FAKTOR)) {
      tok.forEach((t, i) => {
        if (!muster.test(t.w)) return;
        nutze(i);
        const nein = verneint(i);
        if (nein) alsNein.add(i);
        if (tok.some(x => x.w === 'weder')) return melde(`${FAKTOR_NAME[k]} nicht eindeutig.`, k);
        if (vage(i)) return melde(`${FAKTOR_NAME[k]} nicht eindeutig.`, k);
        if (langeHer(i)) return melde(`${FAKTOR_NAME[k]}: Liegt das in den 30 Minuten davor? Bitte selbst antippen.`, k);
        const neu = nein ? 'nein' : 'ja';
        if (faktoren[k] && faktoren[k] !== neu) { melde(`${FAKTOR_NAME[k]}: Ja und Nein gehört.`, k); faktoren[k] = 'x'; }
        else faktoren[k] = neu;
      });
    }
    // "ohne Kaffee und Zigaretten": gilt das Nein auch für das Zweite? Lieber nachfragen
    tok.forEach((t, i) => {
      if (!/^(und|noch|oder)$/.test(t.w) || !alsNein.has(i - 1) || alsNein.has(i + 1)) return;
      for (const [k, muster] of Object.entries(FAKTOR)) if (muster.test(wort(i + 1))) { delete faktoren[k]; melde(`${FAKTOR_NAME[k]} nicht eindeutig.`, k); }
    });
    for (const [k, v] of Object.entries(faktoren)) if (v !== 'x') werte[k] = v;

    // Ort und Tageszeit
    const ORTE = { zuhause: /^(zuhause|daheim|homeoffice)$/, buero: /^(büro|arbeit|praxis)$/, unterwegs: /^(unterwegs|auto|zug|bahn|hotel)$/ };
    const ZEITEN = { frueh: /^(früh|morgens|morgen|vormittags)$/, mittags: /^(mittag|mittags|nachmittags)$/, abends: /^(abend|abends|nachts)$/ };
    for (const [feld, liste, name] of [['ort', ORTE, 'Ort'], ['tageszeit', ZEITEN, 'Tageszeit']]) {
      tok.forEach((t, i) => {
        const treffer = Object.entries(liste).find(([, r]) => r.test(t.w));
        if (!treffer || t.benutzt) return;
        nutze(i);
        if (feld === 'ort' && verneint(i)) return melde('Ort nicht eindeutig.', 'ort');
        setze(feld, treffer[0], name);
      });
    }
    if (tok.some(t => /^(gestern|vorgestern|uhr)$/.test(t.w))) {
      tok.forEach(t => { if (/^(gestern|vorgestern|uhr)$/.test(t.w)) t.benutzt = true; });
      melde('Datum oder Uhrzeit genannt. Bitte oben selbst einstellen.', 'zeit');
    }

    // Was übrig bleibt, wird gezeigt statt geraten
    const rest = [];
    let teil = [];
    const ende = () => { if (teil.some(t => !FUELL.has(t.w))) rest.push(teil.map(t => t.w.replace('dezimal', ',')).join(' ')); teil = []; };
    tok.forEach(t => { if (t.benutzt || t.w === '|') ende(); else teil.push(t); });
    ende();
    if (rest.length) melde('Nicht zugeordnet: „' + rest.join('“, „') + '“');

    for (const k of Object.keys(werte)) if (k.startsWith('x') || unklar.has(k)) { if (!/^[sdp][12]$/.test(k)) delete werte[k]; }
    return { werte, hinweise, unklar: [...unklar] };
  }
  return { auswerten };
})();
if (typeof module !== 'undefined') module.exports = Diktat;
