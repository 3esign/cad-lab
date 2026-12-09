'use strict';
/**
 * cad-lab / tools / o-vezbi-strane.js — F57: „Šta učiš“ i „Zašto je to važno“ na stranama sa koracima vežbe
 * (studio/uputstva/Vezba_*.html), iz istog izvora kao panel Zadatak (katalog/objasnjenja.js).
 * Deo „Kako se radi“ se ovde ne ponavlja: sama strana su koraci.
 *
 *   node tools/o-vezbi-strane.js            upisuje okvir između oznaka <!-- F57:o-vezbi --> ... <!-- /F57:o-vezbi -->
 *   node tools/o-vezbi-strane.js --provera  samo proverava da je okvir na strani isti kao izvor (izlaz 1 ako nije)
 */
const fs = require('fs');
const path = require('path');
const { objasnjenjeVezbe } = require('../katalog/objasnjenja');
const { RAVNE } = require('../katalog/vezbe-ravne');

const KOREN = path.join(__dirname, '..');
const POCETAK = '<!-- F57:o-vezbi -->', KRAJ = '<!-- /F57:o-vezbi -->';
const bezHtml = (t) => String(t).replace(/[<>&]/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[z]);
const tekst = (t) => bezHtml(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

/** Strane sa koracima: ravne vežbe koje imaju `uputstvo`. */
const strane = () => RAVNE.filter((v) => v.uputstvo).map((v) => ({ id: v.id, fajl: path.join(KOREN, 'studio', v.uputstvo) }));

function okvir(id) {
  const o = objasnjenjeVezbe(id);
  if (!o) throw new Error(`${id}: nema objašnjenja u katalog/objasnjenja.js`);
  return `${POCETAK}\n  <div class="kutija o-vezbi">\n    <p><strong>Šta učiš:</strong> ${tekst(o.uci)}</p>\n    <p><strong>Zašto je to važno:</strong> ${tekst(o.zasto)}</p>\n  </div>\n  ${KRAJ}`;
}

/** Sadržaj strane sa upisanim okvirom (prvi put ide odmah posle <p class="svrha">). */
function saOkvirom(html, id) {
  const novi = okvir(id), i = html.indexOf(POCETAK), j = html.indexOf(KRAJ);
  if (i >= 0 && j > i) return html.slice(0, i) + novi + html.slice(j + KRAJ.length);
  const m = /<p class="svrha">[\s\S]*?<\/p>\n/.exec(html);
  if (!m) throw new Error(`${id}: strana nema <p class="svrha">`);
  const k = m.index + m[0].length;
  return html.slice(0, k) + '  ' + novi + '\n' + html.slice(k);
}

function main() {
  const provera = process.argv.includes('--provera');
  let razlika = 0;
  for (const s of strane()) {
    const html = fs.readFileSync(s.fajl, 'utf8'), novo = saOkvirom(html, s.id);
    if (novo === html) { console.log(`${s.id}: isto kao izvor`); continue; }
    razlika++;
    if (provera) console.log(`${s.id}: okvir na strani nije isti kao katalog/objasnjenja.js`);
    else { fs.writeFileSync(s.fajl, novo); console.log(`${s.id}: upisano u ${path.relative(KOREN, s.fajl)}`); }
  }
  if (provera && razlika) process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { strane, okvir, saOkvirom, POCETAK, KRAJ };
