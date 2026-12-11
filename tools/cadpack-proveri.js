#!/usr/bin/env node
'use strict';
// Profesorski pregled predaja.
//   node tools/cadpack-proveri.js <fajl.cadpack | fajl.dxf | fajl.dwg | folder> [--html pregled.html] [--csv ocene.csv] [--json]
//                                 [--indeks 2024/0123] [--vezba V01]   (za .dxf/.dwg bez teksta "INDEKS ..." i "V01" u crtezu)
//                                 [--dwg-radni folder]              (gde .dwg->DXF konverzija pise privremeno; podrazumevano artifacts/dwg)
//                                 [--prilozi folder]                (F70: PDF/DWG/DXF iz predaja bez ocene (V21) se izvlace u folder)
// .dxf iz pravog AutoCAD-a (predaja/acad.js): polilinije se razlazu, pogledi se nalaze po rasporedu metode E,
// ocenjivac je isti; DXF nema dnevnik ni otisak, pa se proverava samo crtez.
// .dwg (F24, predaja/dwg.js): konvertuje se u DXF preko AutoCAD accoreconsole (_.OPEN + _.DXFOUT 2018), pa isti
// proveriDxf; bez instaliranog AutoCAD-a na telu prijavljuje se greska "DWG uvoz nije uspeo".
// F29: za svaki .dwg se uz ocenu cita i poreklo (FINGERPRINTGUID/LOGFILEON/TDCREATE iz .dwt sablona sale,
// predaja/dwg.js proveriPorekloDwg/dodajPoreklo) — poreklo ide u tabelu/CSV/HTML/JSON kao dokaz, a ne kao ocena;
// kad citanje ne uspe (npr. nema AutoCAD-a na telu), stize samo upozorenje i paket ostaje ispravan. --bez-porekla preskace.
// F31: uz .dwg se cita i .log dnevnik rada (LOGFILEON, predaja/dnevnik-log.js dodajLogDnevnik) kad postoji pored
// fajla — Statistika komandi ide u tabelu/CSV/HTML/JSON kao dokaz rada; kad poreklo kaze LO=1, a .log fali,
// stize upozorenje (obrisan dokaz). --bez-log preskace. Za folder predaja se racunaju i sumnjivi parovi
// (medjusobna slicnost crteza, predaja/slicnost.js sumnjiviParovi, prag --prag-slicnosti, podrazumevano 0.95;
// --bez-slicnosti preskace) — parovi iznad praga se izdvajaju u izvestaj, ocena paketa ostaje netaknuta.
// F32: svaki sumnjivi par dobija modus (kategoriju) nedoličnog ponašanja po Zenodo 17631405 (SEFI 2025,
// predaja/mode-nedolije.js modusPara: kopija-istog-dela / tudje-delo-uz-izmenu), a paket sa LOGFILEON=1
// bez .log dobija modusPaketa (mogući contract cheating, modus 4) — tabela/CSV/HTML/JSON; modus je
// dokaz za profesora, ne ocena; granice heuristike (modusi 1/3b/3c/5) stampa granicaModusa().
// Za svaki paket: SHA-256 svakog dela i manifesta, DXF<->JSON, parametri indeksa, PONOVO izracunata ocena,
// statistika dnevnika. Izlaz: tabela u terminalu, opciono CSV (Excel, ;) i HTML sa slicicom crteza.
// Izlazni kod: 0 = svi paketi ispravni, 1 = bar jedan ima gresku, 2 = pogresna upotreba.
const fs = require('fs'), path = require('path');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const DWG = require('../predaja/dwg');
const L = require('../predaja/dnevnik-log');
const SL = require('../predaja/slicnost');
const MN = require('../predaja/mode-nedolije');
const P = require('../katalog/projekcije');
// F43: izvestaj profesora pise iste nazive pogleda kao Studio (Prednji izgled / Osnova / Bočni izgled).
// Kljucevi nacrt/tlocrt/bokocrt ostaju u crtezima, paketima i u --json izlazu (masinski zapis).
const POGLEDI = ['nacrt', 'tlocrt', 'bokocrt'];
const nazivPogleda = (p) => P.NAZIVI_POGLEDA[p] || p;
/** Poruke ocenjivaca DXF/DWG predaja nose kljuceve pogleda; u izvestaju idu nazivi. */
const saNazivima = (poruka) => String(poruka)
  .replace('(nacrt, tlocrt, bokocrt)', '(' + POGLEDI.map(nazivPogleda).join(', ') + ')')
  .replace('(tlocrt ispod nacrta, bokocrt desno od nacrta)', '(Osnova ispod Prednjeg izgleda, Bočni izgled desno od Prednjeg izgleda)');

const arg = process.argv.slice(2);
const opt = (ime) => { const i = arg.indexOf(ime); return i >= 0 ? arg.splice(i, 2)[1] : null; };
const priloziIzlaz = opt('--prilozi');
const htmlIzlaz = opt('--html'), csvIzlaz = opt('--csv'), dxfIndeks = opt('--indeks'), dxfVezba = opt('--vezba'), dwgRadni = opt('--dwg-radni');
const pragSlicnosti = (() => { const v = parseFloat(opt('--prag-slicnosti')); return Number.isFinite(v) ? v : 0.95; })();
const kaoJson = arg.includes('--json'); if (kaoJson) arg.splice(arg.indexOf('--json'), 1);
const bezPorekla = arg.includes('--bez-porekla'); if (bezPorekla) arg.splice(arg.indexOf('--bez-porekla'), 1);
const bezLog = arg.includes('--bez-log'); if (bezLog) arg.splice(arg.indexOf('--bez-log'), 1);
const bezSlicnosti = arg.includes('--bez-slicnosti'); if (bezSlicnosti) arg.splice(arg.indexOf('--bez-slicnosti'), 1);
// --rekurzivno: i podfolderi (predaje sa servera Urbanog zurnala stizu kao cad-predaje/<tim>/<indeks>/*.cadpack)
const rekurzivno = arg.includes('--rekurzivno'); if (rekurzivno) arg.splice(arg.indexOf('--rekurzivno'), 1);
if (!arg.length) { console.error('upotreba: node tools/cadpack-proveri.js <fajl.cadpack|fajl.dxf|fajl.dwg|folder> [--html f.html] [--csv f.csv] [--json] [--indeks I] [--vezba V01] [--dwg-radni folder] [--bez-porekla] [--bez-log] [--prag-slicnosti 0.95] [--bez-slicnosti] [--rekurzivno]'); process.exit(2); }

const fajlovi = [];
function skupi(dir) {
  for (const f of fs.readdirSync(dir).sort()) {
    const pf = path.join(dir, f);
    if (/\.(cadpack|dxf|dwg)$/i.test(f) && fs.statSync(pf).isFile()) fajlovi.push(pf);
    else if (rekurzivno && !f.startsWith('.') && fs.statSync(pf).isDirectory()) skupi(pf);
  }
}
for (const a of arg) {
  const p = path.resolve(a);
  if (!fs.existsSync(p)) { console.error('nema: ' + p); process.exit(2); }
  if (fs.statSync(p).isDirectory()) skupi(p);
  else fajlovi.push(p);
}

const rezultati = fajlovi.map((f) => {
  if (/\.dwg$/i.test(f)) {
    let r = { fajl: path.basename(f), ...DWG.proveriDwg(f, { indeks: dxfIndeks, vezba: dxfVezba, radniFolder: dwgRadni || undefined }) };
    if (!bezPorekla) r = DWG.dodajPoreklo(r, f, { radniFolder: dwgRadni || undefined });
    if (!bezLog) r = L.dodajLogDnevnik(r, f);
    return r;
  }
  const tekst = fs.readFileSync(f, 'utf8');
  if (/\.dxf$/i.test(f)) return { fajl: path.basename(f), ...A.proveriDxf(tekst, { ime: path.basename(f), indeks: dxfIndeks, vezba: dxfVezba }) };
  const r = C.proveri(tekst);
  // F70: prilog iz sopstvenog CAD-a (V21) se izvlaci samo na zahtev (--prilozi), van foldera predaja na serveru
  if (r.prilog) {
    const b = r.bajtoviPriloga; delete r.bajtoviPriloga;
    if (priloziIzlaz && b && r.ispravan) {
      fs.mkdirSync(priloziIzlaz, { recursive: true });
      const ime = `${String(r.indeks || 'bez-indeksa').replace(/[^\w-]+/g, '_')}-${r.vezba}-${path.basename(f, '.cadpack')}-${String(r.prilog.ime).replace(/[^\w.-]+/g, '_')}`;
      r.prilogIzvucen = path.join(priloziIzlaz, ime);
      fs.writeFileSync(r.prilogIzvucen, b);
    }
  }
  let ent = [];
  try { ent = JSON.parse(JSON.parse(tekst).delovi['crtez.json']).entiteti || []; } catch (_) { /* vec prijavljeno u r.greske */ }
  return { fajl: path.basename(f), ...r, ent };
});

// F31: sumnjivi parovi (slicnost crteza) za ceo skup predaja; svaki rezultat dobija slicnostSa listu
const parovi = bezSlicnosti ? [] : SL.sumnjiviParovi(rezultati.map((r) => ({ fajl: r.fajl, ent: r.ent || [] })), pragSlicnosti);
// F32: modus (kategorija) nedoličnog ponašanja po Zenodo 17631405 — uz par (modusPara) i uz paket (modusPaketa)
for (const p of parovi) p.modus = MN.modusPara(p);
for (const r of rezultati) {
  r.slicnostSa = parovi.filter((p) => p.a === r.fajl || p.b === r.fajl).map((p) => ({ fajl: p.a === r.fajl ? p.b : p.a, slicnost: p.slicnost, modus: p.modus.modus, zenodo: p.modus.zenodo }));
  r.modusPaketa = MN.modusPaketa(r, { bezLog });
}

if (kaoJson) { console.log(JSON.stringify(rezultati.map(({ ent, ...r }) => r), null, 1)); }
else {
  console.table(rezultati.map((r) => ({
    fajl: r.fajl, indeks: r.indeks, vezba: r.vezba, poeni: r.ocena ? r.ocena.poeni : r.bez_ocene ? 'bez ocene' : '-',
    // poeni = pokrivenost - kazna za visak: 0 poena uz pokrivenost 23 % i 900 mm viska nije isto sto i prazan crtez
    'pokr %': r.ocena && r.ocena.pokrivenost != null ? Math.round(r.ocena.pokrivenost * 100) : '-',
    'visak mm': r.ocena && r.ocena.visak != null ? Math.round(r.ocena.visak) : '-',
    kote: r.kote ? r.kote.poeni : '-',
    'pogledi P·O·B': r.ocena ? POGLEDI.map((p) => (r.ocena.pogledi[p] ? '✓' : '✗')).join('') : '-',
    min: r.dnevnik ? r.dnevnik.trajanje_min : '-', provera: r.dnevnik ? r.dnevnik.provera : '-',
    poreklo: r.poreklo ? DWG.opisPorekla(r.poreklo) : '-',
    log: r.logDnevnik ? L.opisLogDnevnika(r.logDnevnik) : '-',
    sumnjiv: r.slicnostSa.length ? r.slicnostSa.map((s) => s.fajl + ' ' + s.slicnost).join(', ') : '-',
    modus: r.modusPaketa ? r.modusPaketa.modus : (r.slicnostSa.length ? r.slicnostSa[0].modus : '-'),
    status: r.ispravan ? (r.upozorenja.length ? 'ok*' : 'ok') : 'GRESKA',
  })));
  console.log('pogledi P·O·B = ' + POGLEDI.map(nazivPogleda).join(' · '));
  for (const r of rezultati) for (const g of [...r.greske.map((x) => 'GRESKA ' + saNazivima(x)), ...r.upozorenja.map((x) => 'upozorenje ' + saNazivima(x))]) console.log(`${r.fajl}: ${g}`);
  for (const r of rezultati.filter((x) => x.bez_ocene)) {
    if (r.prilog) console.log(`${r.fajl}: prilog ${r.prilog.ime} (${r.prilog.bajtova} B, SHA-256 ${r.prilog.sha256.slice(0, 12)}…)` + (r.prilogIzvucen ? ` → ${r.prilogIzvucen}` : ' — izvuci ga sa --prilozi <folder>'));
    else if (r.sadrzaj) console.log(`${r.fajl}: crtež iz Studija, ${r.sadrzaj.linija} linija, šrafura ${r.sadrzaj.srafura}` + (r.sadrzaj.srafura ? ` (površine m²: ${r.sadrzaj.srafure_m2.join(', ')}; spoljne konture m²: ${r.sadrzaj.spoljne_konture_m2.join(', ')})` : ''));
  }
  if (bezSlicnosti) console.log('Sumnjivi parovi: preskoceno (--bez-slicnosti)');
  else if (parovi.length) {
    console.log(`Sumnjivi parovi (sličnost ≥ ${pragSlicnosti}) — na pregledu profesora, ocena ostaje ista:`);
    console.table(parovi.map((p) => ({ a: p.a, b: p.b, slicnost: p.slicnost, zajednicko_entiteta: p.zajednicko, modus: p.modus.modus, zenodo: p.modus.zenodo })));
    console.log('Modus po Zenodo 17631405 — granica: ' + MN.granicaModusa());
  } else console.log(`Sumnjivi parovi: nema (prag ${pragSlicnosti}, ${rezultati.length} predaja)`);
}

// ------------------------------------------------------------ CSV (Excel: ; i BOM)
if (csvIzlaz) {
  const zag = ['fajl', 'indeks', 'vezba', 'poeni', 'kote', 'tacno', 'prednji_izgled', 'osnova', 'bocni_izgled', 'linija', 'trajanje_min', 'provera', 'undo', 'sesija', 'ispravan', 'greske', 'upozorenja', 'poreklo_tdcreate', 'poreklo_datum', 'poreklo_fingerprint', 'poreklo_logfileon', 'poreklo_greske', 'log_komande', 'log_jedinstvene', 'log_top', 'log_ima_crtanje', 'sumnjiv_sa', 'modus_parova', 'modus_paketa', 'pokrivenost', 'visak_mm', 'prazni_pogledi'];
  const q = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const redovi = rezultati.map((r) => [r.fajl, r.indeks, r.vezba, r.ocena && r.ocena.poeni, r.kote && r.kote.poeni, r.ocena && r.ocena.tacno,
    ...POGLEDI.map((p) => r.ocena && r.ocena.pogledi[p]), r.ocena && r.ocena.linija,
    r.dnevnik && r.dnevnik.trajanje_min, r.dnevnik && r.dnevnik.provera, r.dnevnik && r.dnevnik.undo, r.dnevnik && r.dnevnik.sesija,
    r.ispravan, r.greske.map(saNazivima).join(' | '), r.upozorenja.map(saNazivima).join(' | '),
    r.poreklo && r.poreklo.tdcreate, r.poreklo && DWG.tdcreateDatum(r.poreklo.tdcreate), r.poreklo && r.poreklo.fingerprint, r.poreklo && r.poreklo.logfileon, r.poreklo && r.poreklo.greske.join(' | '),
    r.logDnevnik && r.logDnevnik.komande, r.logDnevnik && r.logDnevnik.jedinstvene, r.logDnevnik && r.logDnevnik.top.map(([i, n]) => i + 'x' + n).join(','), r.logDnevnik && r.logDnevnik.imaCrtanje,
    (r.slicnostSa || []).map((s) => s.fajl + ' ' + s.slicnost).join(' | '),
    (r.slicnostSa || []).map((s) => s.fajl + '·' + s.slicnost + '·' + (s.modus || '-')).join(' | '),
    r.modusPaketa ? MN.opisModusa(r.modusPaketa) : '',
    // nove kolone idu na kraj, da postojece tabele ostanu citljive
    r.ocena && r.ocena.pokrivenost, r.ocena && r.ocena.visak, r.ocena && r.ocena.razlika ? r.ocena.razlika.prazni.map(nazivPogleda).join(', ') : ''].map(q).join(';'));
  fs.writeFileSync(csvIzlaz, '﻿' + [zag.join(';'), ...redovi].join('\r\n') + '\r\n');
  console.log('CSV:', path.resolve(csvIzlaz));
}

// ------------------------------------------------------------ HTML pregled
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const N = (v) => (Number.isFinite(+v) ? +v : NaN);
const PI2 = 2 * Math.PI;
/** Ugaoni raspon komada luka iz ocenjivaca (stepeni, CCW; "do" sme biti manji od "od" kad prelazi 0). */
const rasponKomada = (k) => { const s = ((N(k.do) - N(k.od)) % 360 + 360) % 360; return s < 1e-9 ? 360 : s; };
/** Duzina komada razlike u mm (duz ili luk). */
const duzinaKomada = (k) => ('cx' in k ? N(k.r) * rasponKomada(k) * Math.PI / 180 : Math.hypot(N(k.x2) - N(k.x1), N(k.y2) - N(k.y1)));
/** SVG luk CCW od u1 za sw radijana; y je okrenut, pa CCW luk u SVG-u ide sweep-flag 0. Pun krug -> <circle>. */
function svgLuk(cx, cy, R, u1, sw, atr) {
  if (sw >= PI2 - 1e-9) return `<circle cx="${cx}" cy="${-cy}" r="${R}"${atr}`;
  const t = (u) => `${+(cx + R * Math.cos(u)).toFixed(4)} ${+(-(cy + R * Math.sin(u))).toFixed(4)}`;
  return `<path d="M ${t(u1)} A ${R} ${R} 0 ${sw > Math.PI ? 1 : 0} 0 ${t(u1 + sw)}"${atr}`;
}
/**
 * Slicica crteza: LINE, CIRCLE i ARC (krug i luk u okviru celim krugom). Brojevi se citaju kao brojevi (crtez je od studenta).
 * Preko crteza ide razlika ocene (ocena.razlika.komadi, vec u koordinatama crteza): nedostaje crveno (class nd),
 * visak narandzasto (class vk); svaki komad ima <title> sa pogledom, tipom linije i duzinom.
 */
function slicica(sve, razlika) {
  const ent = (sve || []).filter((e) => e && (e.type === 'LINE' ? e.p1 && e.p2 && [e.p1.x, e.p1.y, e.p2.x, e.p2.y].every((v) => !isNaN(N(v)))
    : (e.type === 'CIRCLE' || e.type === 'ARC') && e.center && [e.center.x, e.center.y, e.r].every((v) => !isNaN(N(v))) && N(e.r) > 0));
  const kom = ((razlika && razlika.komadi) || []).filter((k) => ('cx' in k ? [k.cx, k.cy, k.r, k.od, k.do] : [k.x1, k.y1, k.x2, k.y2]).every((v) => !isNaN(N(v))));
  if (!ent.length && !kom.length) return '<svg class="sl" viewBox="0 0 10 10"></svg>';
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const krug = (x, y, r) => [{ x: N(x) - N(r), y: N(y) - N(r) }, { x: N(x) + N(r), y: N(y) + N(r) }];
  const tacke = (e) => (e.type === 'LINE' ? [e.p1, e.p2] : krug(e.center.x, e.center.y, e.r));
  const tackeK = (k) => ('cx' in k ? krug(k.cx, k.cy, k.r) : [{ x: k.x1, y: k.y1 }, { x: k.x2, y: k.y2 }]);
  for (const p of [...ent.flatMap(tacke), ...kom.flatMap(tackeK)]) { a = Math.min(a, N(p.x)); b = Math.min(b, N(p.y)); c = Math.max(c, N(p.x)); d = Math.max(d, N(p.y)); }
  const m = Math.max(c - a, d - b) * 0.04 + 1;
  const lin = ent.map((e) => {
    const n = e.layer === 'NEVIDLJIVE' ? ' class="n"' : e.layer === 'OSE' ? ' class="o"' : '';
    if (e.type === 'LINE') return `<line x1="${N(e.p1.x)}" y1="${-N(e.p1.y)}" x2="${N(e.p2.x)}" y2="${-N(e.p2.y)}"${n}/>`;
    const cx = N(e.center.x), cy = N(e.center.y), R = N(e.r);
    if (e.type === 'CIRCLE') return `<circle cx="${cx}" cy="${-cy}" r="${R}"${n}/>`;
    const u1 = N(e.startAngle) || 0, u2 = N(e.endAngle) || 0;
    let sw = u2 - u1; while (sw <= 1e-9) sw += PI2;
    return svgLuk(cx, cy, R, u1, sw, n + '/>');
  }).join('');
  // razlika ide posle crteza, da bude preko njega
  const raz = kom.map((k) => {
    const atr = ` class="${k.vrsta === 'nedostaje' ? 'nd' : 'vk'}"><title>${esc(nazivPogleda(k.pogled))} · ${k.tip} · ${k.vrsta === 'nedostaje' ? 'nedostaje' : 'višak'} ${duzinaKomada(k).toFixed(1)} mm</title>`;
    if (!('cx' in k)) return `<line x1="${N(k.x1)}" y1="${-N(k.y1)}" x2="${N(k.x2)}" y2="${-N(k.y2)}"${atr}</line>`;
    const s = svgLuk(N(k.cx), N(k.cy), N(k.r), N(k.od) * Math.PI / 180, rasponKomada(k) * Math.PI / 180, atr);
    return s + (s.startsWith('<circle') ? '</circle>' : '</path>');
  }).join('');
  return `<svg class="sl" viewBox="${a - m} ${-d - m} ${c - a + 2 * m} ${d - b + 2 * m}">${lin}${raz}</svg>`;
}
/** Jedna recenica razlike za karticu: "nedostaje 40.0 mm (Prednji izgled) · visak 4.2 mm (Osnova) · ceo pogled nedostaje: Bočni izgled". */
function opisRazlike(razlika) {
  if (!razlika) return '';
  const zbir = (vrsta) => {
    const po = {};
    for (const k of razlika.komadi.filter((x) => x.vrsta === vrsta)) po[k.pogled] = (po[k.pogled] || 0) + duzinaKomada(k);
    const s = Object.values(po).reduce((t, v) => t + v, 0);
    return s ? `${s.toFixed(1)} mm (${Object.keys(po).map(nazivPogleda).join(', ')})` : '';
  };
  const nd = zbir('nedostaje'), vk = zbir('visak');
  return [nd && `<span class="tnd">nedostaje ${nd}</span>`, vk && `<span class="tvk">višak ${vk}</span>`,
    razlika.prazni.length && `<span class="tnd">ceo pogled nedostaje: ${razlika.prazni.map(nazivPogleda).join(', ')}</span>`].filter(Boolean).join(' · ');
}
if (htmlIzlaz) {
  const kartice = rezultati.map((r) => {
    const o = r.ocena || {}, dn = r.dnevnik || {};
    const pog = POGLEDI.map((p) => `<span class="${o.pogledi && o.pogledi[p] ? 'da' : 'ne'}">${nazivPogleda(p)}</span>`).join(' ');
    const poruke = [...r.greske.map((g) => `<li class="gr">${esc(saNazivima(g))}</li>`), ...r.upozorenja.map((g) => `<li>${esc(saNazivima(g))}</li>`)].join('');
    return `<article class="${r.ispravan ? '' : 'los'}${r.slicnostSa && r.slicnostSa.length ? ' sus' : ''}"><header><b>${esc(r.indeks || r.fajl)}</b> · ${esc(r.vezba)}<span class="p">${o.poeni == null ? '–' : o.poeni}</span></header>
${slicica(r.ent, o.razlika)}<p>${pog}</p>${opisRazlike(o.razlika) ? `<p class="s">${opisRazlike(o.razlika)}</p>` : ''}<p class="s">${r.izvor === 'dwg' ? `${o.linija || 0} linija · ${r.kote ? `kote ${r.kote.poeni} (${r.kote.kota}) · ` : ''}AutoCAD DWG (DXF preko accoreconsole), bez dnevnika rada` : r.izvor === 'dxf' ? `${o.linija || 0} linija · ${r.kote ? `kote ${r.kote.poeni} (${r.kote.kota}) · ` : ''}AutoCAD DXF, bez dnevnika rada` : `${o.linija || 0} linija · ${dn.trajanje_min || 0} min · ${dn.provera || 0} provera · ${dn.undo || 0} poništavanja`}</p>${r.poreklo ? '<p class="s">poreklo .dwg: ' + esc(DWG.opisPorekla(r.poreklo)) + '</p>' : ''}${r.logDnevnik ? '<p class="s">dnevnik .log: ' + esc(L.opisLogDnevnika(r.logDnevnik)) + '</p>' : ''}${r.slicnostSa && r.slicnostSa.length ? '<p class="s" style="color:#9a4d00">sumnjiv par: ' + esc(r.slicnostSa.map((s) => s.fajl + ' (' + s.slicnost + (s.modus ? ', ' + s.modus : '') + ')').join(', ')) + '</p>' : ''}${r.modusPaketa ? '<p class="s" style="color:#b3261e">modus: ' + esc(r.modusPaketa.opis) + '</p>' : ''}${poruke ? `<ul>${poruke}</ul>` : ''}</article>`;
  }).join('\n');
  const html = `<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>cad-lab · pregled predaja</title><style>
body{font:15px/1.45 system-ui,sans-serif;margin:0;padding:16px;background:#f4f5f7;color:#1b1f27}
h1{font-size:20px;margin:0 0 4px}.sv{color:#555;margin:0 0 16px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
article{background:#fff;border-radius:10px;padding:12px;box-shadow:0 1px 3px #0002;border-top:4px solid #2a7a3b}
article.los{border-top-color:#b3261e}article.sus{border-top-color:#b36b00}
.parovi{background:#fff7e8;border:1px solid #e8c37a;border-radius:10px;padding:10px 14px;margin:0 0 14px}
.parovi h2{font-size:16px;margin:0 0 6px;color:#9a4d00}.parovi ul{margin:0;padding-left:18px;font-size:14px}
header{display:flex;gap:6px;align-items:baseline}
.p{margin-left:auto;font-size:22px;font-weight:700}.sl{width:100%;height:170px;background:#14181f;border-radius:6px;margin:8px 0}
.sl line,.sl circle,.sl path{stroke:#e8edf3;stroke-width:.6;vector-effect:non-scaling-stroke;fill:none}.sl .n{stroke:#7fb2ff;stroke-dasharray:4 3}.sl .o{stroke:#c39bff;stroke-dasharray:8 2 1.5 2}
.sl .nd,.sl .vk{stroke-width:2.4;stroke-linecap:round;stroke-dasharray:none}.sl .nd{stroke:#ff4d4d}.sl .vk{stroke:#ffa31a}.tnd{color:#b3261e}.tvk{color:#9a4d00}
.leg{font-size:13px;color:#555;margin:0 0 12px}.leg i{display:inline-block;width:18px;height:4px;border-radius:2px;vertical-align:middle;margin:0 4px 0 10px}
.da{color:#2a7a3b}.da::before{content:"✓ "}.ne{color:#b3261e}.ne::before{content:"✗ "}
.s{color:#555;font-size:13px;margin:4px 0}ul{margin:6px 0 0;padding-left:18px;font-size:13px}.gr{color:#b3261e}
</style></head><body><h1>Pregled predaja</h1>
<p class="sv">${rezultati.length} predaja · ${rezultati.filter((r) => r.ispravan).length} ispravnih paketa · ocena je ponovo izračunata iz crteža, ne preuzeta iz paketa.</p>
<p class="leg">Na sličici:<i style="background:#ff4d4d"></i>nedostaje<i style="background:#ffa31a"></i>višak (nacrtano, a ne traži se)<i style="background:#7fb2ff"></i>nevidljive<i style="background:#c39bff"></i>ose</p>
${bezSlicnosti ? '' : parovi.length ? `<section class="parovi"><h2>Sumnjivi parovi — sličnost ≥ ${pragSlicnosti} (na pregledu profesora, ocena ostaje ista)</h2><ul>${parovi.map((p) => `<li><b>${esc(p.a)}</b> ↔ <b>${esc(p.b)}</b> — sličnost ${p.slicnost}, ${p.zajednicko} zajedničkih entiteta · <b>${esc(p.modus.modus)}</b> (${esc(p.modus.zenodo)})</li>`).join('')}</ul><p class="s">${esc(MN.granicaModusa())}</p></section>` : `<section class="parovi"><h2>Sumnjivi parovi: nema</h2><p class="s">nijedan par predaja nije iznad praga sličnosti ${pragSlicnosti}.</p></section>`}
<main>${kartice}</main></body></html>`;
  fs.writeFileSync(htmlIzlaz, html);
  console.log('HTML:', path.resolve(htmlIzlaz));
}
process.exit(rezultati.every((r) => r.ispravan) ? 0 : 1);
