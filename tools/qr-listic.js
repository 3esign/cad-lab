'use strict';
/* node tools/qr-listic.js --url <adresa studija> (--indeksi 2024/0001,2024/0002 | --spisak spisak.txt)
 *                         [--vezba V05] [--naslov "..."] [--izlaz listici.html] [--nivo M]
 *
 * Pravi jednu HTML stranicu za stampu (A4, dva listica po strani). Svaki listic nosi:
 * indeks, vezbu, QR i ispisan link do studija (?indeks=&vezba=) i zadatak sa parametrima bas tog indeksa.
 * Spisak: jedan red = "indeks" ili "indeks;vezba" (dozvoljen i zarez/tab); prazni redovi i # komentari se preskacu.
 * --url je adresa studio/index.html koju telefon moze da otvori (GitHub Pages ili LAN adresa ucionice).
 * Bez zavisnosti; QR iz predaja/qr.js.
 */
const fs = require('fs'), path = require('path');
const QR = require('../predaja/qr');
const P = require('../katalog/projekcije');
const SVG = require('../katalog/svg');
const { VEZBE } = require('../katalog/vezbe');

function argumenti(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    a[k.slice(2)] = v;
  }
  return a;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function procitajSpisak(tekst, vezbaPodraz) {
  const out = [];
  for (const red of String(tekst).split(/\r?\n/)) {
    const r = red.replace(/#.*/, '').trim();
    if (!r) continue;
    const [indeks, vezba] = r.split(/[;,\t]/).map((x) => x.trim());
    out.push({ indeks, vezba: vezba || vezbaPodraz });
  }
  return out;
}

function link(baza, indeks, vezba) {
  const enc = (x) => encodeURIComponent(x).replace(/%2F/gi, '/'); // "/" je dozvoljen u upitu i citljiviji na papiru
  const sep = baza.includes('?') ? '&' : '?';
  return `${baza}${sep}indeks=${enc(indeks)}&vezba=${enc(vezba)}`;
}

function listic(st, baza, opts) {
  const v = VEZBE.find((x) => x.id === st.vezba);
  if (!v) throw new Error(`nepoznata vezba "${st.vezba}" za indeks ${st.indeks} (postoje ${VEZBE.map((x) => x.id).join(', ')})`);
  const url = link(baza, st.indeks, v.id);
  const q = QR.napravi(url, { nivo: opts.nivo || 'M' });
  const telo = P.teloZa(v, P.parametriZa(v, st.indeks));
  return {
    url, qr: q,
    html: `<section class="listic">
  <header><span class="kurs">${esc(opts.naslov)}</span><span class="vez">${esc(v.id)} · ${esc(v.naziv)} · nivo ${v.nivo}</span></header>
  <div class="telo">
    <div class="levo">
      <div class="indeks">Indeks <b>${esc(st.indeks)}</b></div>
      <div class="qr">${QR.uSvg(q, { modul: 4, naslov: 'QR: otvori studio za indeks ' + st.indeks })}</div>
      <div class="link">${esc(url)}</div>
    </div>
    <div class="desno">
      <div class="zad">${SVG.listZadatka(v, telo, { indeks: st.indeks })}</div>
      <ol>
        <li>Skeniraj QR kamerom telefona ili otvori link na laptopu. Indeks i vežba su već upisani.</li>
        <li>Nacrtaj tri pogleda u metodi E: osnova ispod prednjeg izgleda, bočni izgled desno. Pre crtanja izaberi pogled dugmetom. ${esc(v.cilj)}</li>
        <li>Komande: ${esc(v.komande.join(', '))}. Dugme <b>Proveri</b> pokazuje ocenu dok crtaš.</li>
        <li><b>Predaja → Pošalji profesoru</b> šalje crtež sa dnevnikom profesoru (prvi put: <b>Prijava</b> QR kodom tima). <b>Preuzmi .cadpack</b> je rezerva za mejl.</li>
      </ol>
    </div>
  </div>
</section>`,
  };
}

function stranica(studenti, baza, opts = {}) {
  opts = { naslov: 'Osnove računarstva · CAD vežbe', ...opts };
  const listici = studenti.map((s) => listic(s, baza, opts));
  const html = `<!doctype html>
<html lang="sr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.naslov)} · listići (${listici.length})</title>
<style>
@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 11pt/1.35 system-ui, "Segoe UI", sans-serif; color: #111; background: #eef1f4; }
.listic { background: #fff; width: 190mm; height: 135mm; margin: 6mm auto; padding: 6mm 7mm; border: 0.3mm dashed #9aa6b2;
  display: flex; flex-direction: column; break-inside: avoid; page-break-inside: avoid; }
.listic:nth-of-type(2n) { break-after: page; page-break-after: always; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 0.4mm solid #2a6fb0; padding-bottom: 2mm; margin-bottom: 3mm; }
.kurs { font-weight: 600; color: #2a6fb0; }
.vez { font-weight: 600; }
.telo { display: flex; gap: 6mm; flex: 1; min-height: 0; }
.levo { width: 52mm; display: flex; flex-direction: column; align-items: center; }
.indeks { font-size: 13pt; margin-bottom: 2mm; }
.indeks b { font-size: 16pt; letter-spacing: .03em; }
.qr svg { width: 50mm; height: 50mm; display: block; }
.link { font: 7.5pt/1.25 ui-monospace, Consolas, monospace; word-break: break-all; color: #333; margin-top: 2mm; text-align: center; }
.desno { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.zad { flex: 1; min-height: 0; display: flex; align-items: flex-start; }
.zad svg { width: 100%; height: 100%; max-height: 82mm; }
ol { margin: 2mm 0 0; padding-left: 5mm; font-size: 9pt; }
@media print { body { background: #fff; } .listic { margin: 0 auto 7mm; } }
@media screen and (max-width: 800px) { .listic { width: auto; height: auto; margin: 3mm; } .telo { flex-direction: column; } .levo { width: auto; } }
</style></head><body>
${listici.map((l) => l.html).join('\n')}
</body></html>`;
  return { html, listici };
}

function glavni(argv) {
  const a = argumenti(argv);
  if (!a.url || a.url === true) {
    console.error('Treba --url <adresa studio/index.html> koju telefon moze da otvori (npr. GitHub Pages ili http://<LAN-IP>:port/studio/index.html).');
    return 2;
  }
  const vezba = typeof a.vezba === 'string' ? a.vezba.toUpperCase() : 'V01';
  let studenti = [];
  if (typeof a.indeksi === 'string') studenti = a.indeksi.split(',').map((x) => x.trim()).filter(Boolean).map((indeks) => ({ indeks, vezba }));
  if (typeof a.spisak === 'string') studenti = studenti.concat(procitajSpisak(fs.readFileSync(a.spisak, 'utf8'), vezba));
  if (!studenti.length) { console.error('Nema studenata: --indeksi a,b,c ili --spisak fajl.txt'); return 2; }
  const opts = { nivo: typeof a.nivo === 'string' ? a.nivo.toUpperCase() : 'M' };
  if (typeof a.naslov === 'string') opts.naslov = a.naslov;
  const { html, listici } = stranica(studenti, a.url, opts);
  const izlaz = path.resolve(typeof a.izlaz === 'string' ? a.izlaz : 'listici.html');
  fs.writeFileSync(izlaz, html);
  for (const l of listici) console.log(`QR v${l.qr.verzija}-${l.qr.nivo} maska ${l.qr.maska}  ${l.url}`);
  console.log(`${listici.length} listica, ${Math.ceil(listici.length / 2)} A4 strana -> ${izlaz}`);
  return 0;
}

if (require.main === module) process.exitCode = glavni(process.argv.slice(2));
module.exports = { stranica, listic, link, procitajSpisak };
