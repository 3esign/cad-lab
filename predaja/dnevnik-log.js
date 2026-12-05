'use strict';
/* cad-lab / predaja / dnevnik-log.js — F31: .log dnevnik rada (LOGFILEON=1) uz .dwg predaju.
 *
 * Kad je u AutoCAD-u sale ukljucen LOGFILEON, AutoCAD pored .dwg fajla pise i tekstualni .log
 * (iste putanje, isto ime) u kom belezi svaku komandu koju je korisnik uneo. Taj .log je dokaz
 * rada: iz njega se vidi koliko je komandi uneto, koje komande i da li je crtez zaista crtan
 * (LINE/CIRCLE/ARC/...), a ne samo ubacen gotov blok.
 *
 * Ovaj modul ga cita kad postoji pored predatog .dwg i kaci statistiku na rezultat provere
 * (tools/cadpack-proveri.js). Dnevnik je dokaz, ne ocena: ako .log nedostaje, paket ostaje
 * ispravan — jedino kad poreklo kaze LOGFILEON=1, a .log fali, stize upozorenje (neko je
 * obrisao dokaz rada).
 */
const fs = require('fs'), path = require('path');

/** Putanja .log fajla za dati .dwg: ista fascikla, isto ime, ekstenzija .log. */
function logPutanjaZa(dwgPutanja) {
  return String(dwgPutanja).replace(/\.dwg$/i, '') + '.log';
}

/** Komande crtanja/modeliranja — ako je bar jedna u .log, crtez je zaista crtan. */
const KOMANDE_CRTANJA = /^(LINE|CIRCLE|ARC|ELLIPSE|PLINE|LWPOLYLINE|POLYGON|RECTANG|SPLINE|XLINE|RAY|POINT|3DFACE|SOLID|HATCH|OFFSET|TRIM|EXTEND|FILLET|CHAMFER|COPY|MOVE|ROTATE|SCALE|MIRROR|INSERT|BLOCK|EXPLODE)$/i;

/**
 * Parsira tekst AutoCAD .log fajla (LOGFILEON). Vraca statistiku:
 * { redovi, komande, jedinstvene, top: [[ime, broj]...] (do 8, opadajuce), imaCrtanje, prvaKomanda, poslednjaKomanda }.
 * Komande se citaju iz redova " Command: IME" (vodeci razmak dozvoljen); ime se normalizuje
 * (skinuti "_" prefiks, velika slova, bez argumenata).
 */
function parsajLog(tekst) {
  const redovi = String(tekst || '').split(/\r?\n/);
  const brojac = new Map();
  let prva = null, poslednja = null;
  for (const red of redovi) {
    const m = red.match(/^\s*Command:\s*([A-Za-z_.'][\w.'"]*)/);
    if (!m) continue;
    let ime = m[1].replace(/^[_'"]+/, '').replace(/^\./, '').toUpperCase();
    if (!ime) continue;
    brojac.set(ime, (brojac.get(ime) || 0) + 1);
    if (!prva) prva = ime;
    poslednja = ime;
  }
  const top = [...brojac.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8);
  return {
    redovi: redovi.length,
    komande: [...brojac.values()].reduce((s, n) => s + n, 0),
    jedinstvene: brojac.size,
    top,
    imaCrtanje: top.some(([ime]) => KOMANDE_CRTANJA.test(ime)),
    prvaKomanda: prva,
    poslednjaKomanda: poslednja,
  };
}

/**
 * Kaci .log dnevnik na rezultat provere .dwg (ne baca nikad).
 * - .log postoji pored .dwg -> rezultat.logDnevnik = { putanja, bajtova, ...parsajLog }
 * - .log nedostaje, a poreklo kaze LOGFILEON=1 -> upozorenje "obrisan dokaz rada" + logDnevnik null
 * - .log nedostaje i LOGFILEON nije 1 -> samo logDnevnik null, bez upozorenja
 * @returns novi objekat rezultata (ulazni ostaje nepromenjen)
 */
function dodajLogDnevnik(rezultat, dwgPutanja) {
  const r = Object.assign({}, rezultat);
  const lp = logPutanjaZa(dwgPutanja);
  if (!fs.existsSync(lp)) {
    r.logDnevnik = null;
    const lo = r.poreklo && r.poreklo.logfileon;
    if (String(lo) === '1') {
      r.upozorenja = [...(r.upozorenja || []), 'LOGFILEON=1 u .dwg, ali .log dnevnik rada nedostaje pored fajla (' + path.basename(lp) + ') — moguce obrisan dokaz rada'];
    }
    return r;
  }
  const stat = fs.statSync(lp);
  let parsirano = null;
  try { parsirano = parsajLog(fs.readFileSync(lp, 'utf8')); } catch (e) { parsirano = { redovi: 0, komande: 0, jedinstvene: 0, top: [], imaCrtanje: false, prvaKomanda: null, poslednjaKomanda: null, greska: e.message }; }
  r.logDnevnik = { putanja: lp, bajtova: stat.size, ...parsirano };
  return r;
}

/** Kratak opis za tabelu: "37 komandi (LINE×12, CIRCLE×6) · crtao/la" ili "nema .log". */
function opisLogDnevnika(ld) {
  if (!ld) return 'nema .log';
  const top = ld.top && ld.top.length ? ' (' + ld.top.slice(0, 3).map(([i, n]) => i + '×' + n).join(', ') + ')' : '';
  return ld.komande + ' komandi' + top + (ld.imaCrtanje ? ' · crtao/la' : ' · bez komandi crtanja');
}

module.exports = { logPutanjaZa, parsajLog, dodajLogDnevnik, opisLogDnevnika, KOMANDE_CRTANJA };
