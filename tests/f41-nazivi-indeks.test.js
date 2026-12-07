'use strict';
// F41 (07.12.2026, Semirova ispravka posle prvog casa):
//  - pogledi se pred studentom zovu Prednji izgled / Osnova / Bocni izgled (kljucevi nacrt/tlocrt/bokocrt ostaju)
//  - isti zadatak i isti crtez za "91/26" i "91/2026" (kljuc studenta je broj/godina, kao kanonIndeksa na serveru)
//  - predaja pre F41 sa zapisom "91/2026" ostaje proverljiva po merama koje je student tada dobio
//  - obavestenje za indeks (ulaz + Studio) i uputstvo za koriscenje (dugme Uputstvo + ulaz)
// Ponasanje u pregledacu proverava samoproba (studio/proba.js, korak F41): node tools/e2e-studio.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const P = require('../katalog/projekcije');
const PK = require('../predaja/cadpack');
const SL = require('../predaja/slanje');
const SVG = require('../katalog/svg');
const { VEZBE } = require('../katalog/vezbe');
const { PITANJA } = require('../katalog/upitnik');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
// rec, ne deo reci: "nacrtaš" i "nacrtan" nisu naziv pogleda (\b ne poznaje š/ć/č)
const STARI = /(?<!\p{L})(nacrt|tlocrt|bokocrt)(a|u|om|i|e)?(?!\p{L})/iu;

test('f41 indeks: zapis ne menja kljuc studenta; godina i broj ga menjaju', () => {
  for (const z of ['91/26', '91/2026', '091/26', ' 91 / 2026 ', '91-26', '91.26', '91/26g', '91/2026RI']) assert.equal(P.kljucIndeksa(z), '91/26', z);
  assert.notEqual(P.kljucIndeksa('91/25'), P.kljucIndeksa('91/26'), 'druga godina je drugi student');
  assert.notEqual(P.kljucIndeksa('92/26'), P.kljucIndeksa('91/26'));
  // godina se ne pogadja: oblik bez godine i oblik sa godinom napred ostaju doslovni
  assert.equal(P.kljucIndeksa('91'), '91');
  assert.equal(P.kljucIndeksa('2024/0123'), '2024/0123');
  assert.equal(P.kljucIndeksa(' Primer '), 'primer');
  assert.equal(P.kljucIndeksaDoslovno(' 91 / 2026 '), '91/2026');
});

test('f41 indeks: isti zadatak za 91/26 i 91/2026 u svim vezbama; kratki zapis daje iste mere kao pre F41', () => {
  let razlicitihPre = 0;
  for (const v of VEZBE) {
    const kratko = P.parametriZa(v, '91/26');
    for (const z of ['91/2026', '091/26', '91/26 g']) assert.deepEqual(P.parametriZa(v, z), kratko, v.id + ' ' + z);
    // student koji je vec pisao "91/26" ne dobija nov zadatak
    assert.deepEqual(kratko, P.parametriZa(v, '91/26', { doslovno: true }), v.id);
    if (JSON.stringify(P.parametriZa(v, '91/2026', { doslovno: true })) !== JSON.stringify(kratko)) razlicitihPre++;
  }
  assert.ok(razlicitihPre > 0, 'pre F41 je puna godina davala drugi zadatak (inace ovaj test nista ne dokazuje)');
  // mere V03 za 91/26 izmerene pre izmene (07.12.2026)
  assert.deepEqual(P.parametriZa(VEZBE.find((x) => x.id === 'V03'), '91/2026'), { a: 45, b: 15, c: 30, d: 10, e: 10 });
});

test('f41 slanje: istiStudent ne zavisi od zapisa, a kljuc za server ostaje zapis', () => {
  assert.equal(SL.istiStudent('91/2026', '91/26'), true);
  assert.equal(SL.istiStudent('091/26', '91/26g'), true);
  assert.equal(SL.istiStudent('91/25', '91/26'), false);
  assert.equal(SL.istiStudent('91', '91/26'), false);
  assert.equal(SL.kljucIndeksa('91/2026'), '91/2026', 'server pri slanju poredi zapis iz paketa sa zapisom iz prijave');
  const app = procitaj('studio/app.js');
  assert.match(app, /SL\.istiStudent\(pr\.indeks, S\.indeks\)\) \{\s*S\.indeks = pr\.indeks; inIndeks\.value = pr\.indeks;/);
});

/** Paket kakav je Studio pravio pre F41 za zapis "91/2026": mere po zapisu, manifest ponovo potpisan. */
function paketPreF41(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const stari = P.parametriZa(v, indeks, { doslovno: true });
  const T = P.triProjekcije(P.teloZa(v, stari));
  const ent = [];
  for (const [pogled, q] of Object.entries(T.pogledi)) {
    const o = T.raspored[pogled];
    for (const [sloj, lista] of [['VIDLJIVE', q.vidljive], ['NEVIDLJIVE', q.nevidljive]]) {
      for (const s of lista) ent.push({ id: ent.length + 1, type: 'LINE', layer: sloj, pogled, p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y } });
    }
  }
  const p = JSON.parse(PK.sastavi({ indeks, vezba: vezbaId, ime: '', ent, dnevnik: '', kreirano: '2026-12-07T12:00:00.000Z', sesija: 'test' }).tekst);
  p.manifest.parametri = stari;
  p.manifest.ocena_studija = { ...p.manifest.ocena_studija, poeni: 100, tacno: true };
  p.manifest_sha256 = PK.sha256(PK.kanonski(p.manifest));
  return { p, stari };
}

test('f41 predaja pre izmene (zapis 91/2026): ocenjuje se po merama koje je student tada dobio, uz upozorenje', () => {
  const v = VEZBE.find((x) => x.id === 'V03');
  const { p, stari } = paketPreF41('V03', '91/2026');
  assert.notDeepEqual(stari, P.parametriZa(v, '91/2026'), 'stare i nove mere se razlikuju');
  const izv = PK.proveri(JSON.stringify(p));
  const oParam = izv.greske.filter((g) => /parametri ne odgovaraju/.test(g));
  assert.deepEqual(oParam, [], 'stari paket nije „crtano za drugi indeks“');
  assert.deepEqual(izv.greske, [], 'stari paket je ispravan');
  assert.ok(izv.upozorenja.some((u) => /zadatak po zapisu indeksa/.test(u)), 'upozorenje kaze da je zadatak po starom pravilu');
  assert.equal(izv.ocena.poeni, 100, 'resenje starog zadatka i dalje nosi 100');
});

test('f41 predaja: tudje mere su i dalje greska (ni novo ni staro seme ih ne daje)', () => {
  const { p } = paketPreF41('V03', '91/2026');
  p.manifest.parametri = { ...p.manifest.parametri, a: p.manifest.parametri.a + 5 };
  p.manifest_sha256 = PK.sha256(PK.kanonski(p.manifest));
  const izv = PK.proveri(JSON.stringify(p));
  assert.ok(izv.greske.some((g) => /parametri ne odgovaraju/.test(g)));
});

test('f41 nazivi: Prednji izgled / Osnova / Bocni izgled na svim mestima koja student vidi', () => {
  assert.deepEqual({ ...P.NAZIVI_POGLEDA }, { nacrt: 'Prednji izgled', tlocrt: 'Osnova', bokocrt: 'Bočni izgled' });
  const html = procitaj('studio/index.html');
  for (const [k, n] of Object.entries(P.NAZIVI_POGLEDA)) assert.match(html, new RegExp(`data-pogled="${k}"[^>]*>${n}</button>`));
  // vidljiv tekst strane (bez oznaka i atributa data-pogled) nema stare nazive
  const vidljivo = (s) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/data-pogled="\w+"/g, '').replace(/<[^>]+>/g, ' ');
  for (const f of ['studio/index.html', 'studio/ulaz.html']) assert.doesNotMatch(vidljivo(procitaj(f)), STARI, f);
  const app = procitaj('studio/app.js');
  assert.ok(app.includes("red('nacrt', P.NAZIVI_POGLEDA.nacrt) + red('tlocrt', P.NAZIVI_POGLEDA.tlocrt) + red('bokocrt', P.NAZIVI_POGLEDA.bokocrt)"), 'kartica ocene');
  assert.ok(app.includes('osnova ide ispod prednjeg izgleda, bočni izgled desno'), 'poruka pri otvaranju vezbe');
  assert.ok(app.includes("— nije nacrtan${ime === 'tlocrt' ? 'a' : ''}"), 'Osnova — nije nacrtana (rod)');
  for (const v of VEZBE) {
    assert.doesNotMatch(v.cilj, STARI, v.id + ' cilj');
    const svg = SVG.listZadatka(v, P.teloZa(v, P.parametriZa(v, '91/26')), { indeks: '91/26' });
    assert.doesNotMatch(svg.replace(/<[^>]+>/g, ' '), STARI, v.id + ' list zadatka');
    assert.match(svg, /osnova ispod prednjeg izgleda, bočni izgled \(pogled s leva\) desno/);
  }
  for (const q of PITANJA) assert.doesNotMatch(q.tekst + ' ' + q.opcije.join(' '), STARI, q.id);
  assert.doesNotMatch(procitaj('tools/qr-listic.js').split('\n').filter((l) => /<li>/.test(l)).join('\n'), STARI, 'QR listic');
});

test('f41 upitnik: Q7 i Q8 imaju isti tacan odgovor kao pre (menjan je samo naziv pogleda)', () => {
  const q7 = PITANJA.find((q) => q.id === 'Q7'), q8 = PITANJA.find((q) => q.id === 'Q8');
  assert.equal(q7.tacan, 0); assert.equal(q7.opcije[0], 'Ispod prednjeg izgleda'); assert.equal(q7.opcije.length, 4);
  assert.equal(q8.tacan, 0); assert.match(q8.opcije[0], /^Krug precnika 10 mm$/);
});

test('f41 obavestenja: indeks na ulazu i u Studiju, uputstvo za koriscenje na oba mesta', () => {
  const ulaz = procitaj('studio/ulaz.html'), html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  const deo = (s, id) => { const i = s.indexOf(`id="${id}"`); assert.ok(i > 0, 'postoji #' + id); return s.slice(i, i + 3200); };
  const oi = deo(ulaz, 'obavestenjeIndeks');
  assert.match(oi, /125\/2026<\/code> i <code>0125\/26<\/code> se vode kao <code>125\/26<\/code>/);
  assert.match(oi, /Bez godine/); assert.match(oi, /Tuđi indeks znači tuđe mere/);
  for (const [s, id] of [[ulaz, 'kakoSeRadi'], [html, 'kakoDlg']]) {
    const t = deo(s, id);
    assert.match(t, /Pre crtanja izaberi pogled/); assert.match(t, /Prednji izgled<\/b>, <b>Osnova<\/b> ili <b>Bočni izgled/);
    assert.match(t, /crveno je ono što nedostaje, narandžasto je višak/); assert.match(t, /Pošalji profesoru/); assert.match(t, /Primljeno/);
  }
  assert.match(deo(html, 'kakoDlg'), /<h3>Broj indeksa<\/h3>[\s\S]*broj\/godina[\s\S]*Bez godine/);
  assert.match(html, /<button id="btnKako" class="dugme"[^>]*>Uputstvo<\/button>/);
  assert.ok(app.includes("$('btnKako').onclick = () => $('kakoDlg').showModal();") && app.includes("$('zatvoriKako').onclick = () => $('kakoDlg').close();"));
  // Studio sam javlja kad zapis nema godinu ili se svodi na kraci
  assert.match(app, /function obavestiOIndeksu\(\) \{[\s\S]*nema godinu upisa[\s\S]*se vodi kao/);
  assert.match(app, /bočni izgled desno\.`\);\s*obavestiOIndeksu\(\);/);
});

test('f41 crtez u pregledacu: kljuc je broj/godina, a crtez sacuvan pod zapisom indeksa se seli', () => {
  const app = procitaj('studio/app.js');
  assert.ok(app.includes('for (const zapis of [P.kljucIndeksaDoslovno(S.indeks), S.indeks.trim().toLowerCase()]) {'));
  assert.ok(app.includes('const star = `cadlab.${k}.${zapis}.${S.vezba}`;'));
  // bundle nosi iste izvore
  const b = procitaj('studio/cadlab.bundle.js');
  assert.ok(b.includes('function kljucIndeksaDoslovno(indeks)') && b.includes('NAZIVI_POGLEDA') && b.includes('function istiStudent(a, b)'));
});
