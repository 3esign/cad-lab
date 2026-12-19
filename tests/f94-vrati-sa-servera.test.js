'use strict';
// F94 (nalog 18.12.2026, „da koleginica pristupi crtezu kroz cadlab da ne saljem ja“): student vraca SVOJ poslat crtez
// sa servera u Studio, bez fajla od profesora. Server (Urbani zurnal) daje GET /api/cad/paket/<broj> samo za predaje
// prijavljenog studenta (token Studija = QR tima + indeks); Studio ga otvara istim putem kao „Otvori .cadpack“ (F93).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const SL = require('../predaja/slanje');
const OP = require('../studio/otvori-paket');
const PK = require('../predaja/cadpack');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** Lazni fetch: pamti zahteve, vraca odgovor po putanji. */
function lazniFetch(odgovori) {
  const zahtevi = [];
  const f = async (url, o = {}) => {
    zahtevi.push({ url, o });
    const put = new URL(url).pathname;
    const od = odgovori[put] || { status: 404, telo: JSON.stringify({ ok: false, kod_greske: 'NEMA_PAKETA', poruka: 'Taj paket nije među tvojim predajama.' }) };
    return { ok: od.status >= 200 && od.status < 300, status: od.status, text: async () => od.telo, json: async () => JSON.parse(od.telo) };
  };
  f.zahtevi = zahtevi;
  return f;
}

test('F94 paket(): sopstveni paket stize kao tekst sa tokenom; tudji broj je greska NEMA_PAKETA, istekla prijava NEVAZECA_PRIJAVA', async () => {
  const telo = PK.sastaviBezOcene({ indeks: '22/26', vezba: 'V21', ime: 'Proba', ent: [{ id: 'S1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 500, y: 0 }, layer: 'VIDLJIVE' }], dnevnik: '', kreirano: '2026-12-14T21:25:00.000Z' }).tekst;
  const f = lazniFetch({ '/api/cad/paket/269': { status: 200, telo } });
  const t = await SL.paket(f, 'https://server.test', 'TOKEN123', 269);
  assert.equal(t, telo);
  assert.equal(f.zahtevi[0].url, 'https://server.test/api/cad/paket/269');
  assert.equal(f.zahtevi[0].o.headers.Authorization, 'Bearer TOKEN123');
  // ono sto stigne sa servera Studio otvara kao crtez (isti put kao F93)
  const r = OP.crtezIzPaketa(t);
  assert.ok(!r.greska, r.greska);
  assert.equal(r.vezba, 'V21');
  assert.equal(r.indeks, '22/26');
  assert.equal(r.ent.length, 1);

  await assert.rejects(SL.paket(f, 'https://server.test', 'TOKEN123', 1), (e) => e.kod === 'NEMA_PAKETA' && /tvojim predajama/.test(e.message));
  const istekla = lazniFetch({ '/api/cad/paket/5': { status: 401, telo: JSON.stringify({ ok: false, kod_greske: 'NEVAZECA_PRIJAVA', poruka: 'Prijava Studija nije važeća.' }) } });
  await assert.rejects(SL.paket(istekla, 'https://server.test', 'X', 5), (e) => e.kod === 'NEVAZECA_PRIJAVA');
});

test('F94 paketiZaVracanje / opisPredaje: Zadatak 2 nudi samo Zadatak 1, najnoviji prvi; opis sa vremenom i rokom', () => {
  const predaje = [
    { broj: 269, vezba: 'V21', vreme: '2026-12-14T20:25:00.000Z', kasno: false },
    { broj: 315, vezba: 'V21', vreme: '2026-12-14T21:49:00.000Z', kasno: false },
    { broj: 400, vezba: 'V22', vreme: '2026-12-18T10:00:00.000Z', kasno: null },
    { broj: 297, vezba: 'V21', vreme: '2026-12-14T21:08:00.000Z', kasno: true },
  ];
  assert.deepEqual(SL.paketiZaVracanje(predaje, 'V21').map((p) => p.broj), [315, 297, 269]);
  assert.deepEqual(SL.paketiZaVracanje(predaje, '').map((p) => p.broj), [400, 315, 297, 269]);
  assert.deepEqual(SL.paketiZaVracanje(null, 'V21'), []);
  const o = SL.opisPredaje(predaje[3]);
  assert.match(o, /^V21 · br\. 297 · \d{2}\.12\. u \d{2}:\d{2} · posle roka$/);
  assert.doesNotMatch(SL.opisPredaje(predaje[0]), /posle roka/);
});

test('F94 Studio: dugme u Predaji i u Zadatku 2, spisak sa servera ide kroz otvoriPaket, prijava ako je nema', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /id="saServera"[^>]*>Moji radovi sa servera</);
  assert.match(html, /id="podlogaServer"[^>]*hidden[^>]*>Vrati sa servera · From server</);
  assert.match(html, /<dialog id="serverDlg"/);
  // dugme u Zadatku 2 se vidi tacno kad i „Vrati iz .cadpack“: kad crteza Zadatka 1 nema u pregledacu
  assert.match(app, /\$\('podlogaServer'\)\.hidden = \$\('podlogaPaket'\)\.hidden;/);
  // Zadatak 2 trazi predaje vezbe podloge (V21), Predaja sve
  assert.match(app, /\$\('podlogaServer'\)\.addEventListener\('click', \(\) => otvoriServerDlg\(\(S\.v && S\.v\.podloga\) \|\| ''\)\)/);
  assert.match(app, /\$\('saServera'\)\.addEventListener\('click', \(\) => otvoriServerDlg\(''\)\)/);
  // preuzet paket ide istim putem kao fajl (potvrda pre zamene, rezerva, dnevnik)
  assert.match(app, /SL\.paket\(fetchStudija, await adresaPredaje\(\), p\.token, pr\.broj\)/);
  assert.match(app, /otvoriPaket\(tekst, `\$\{pr\.vezba\}-predaja-\$\{pr\.broj\}\.cadpack`\)/);
  // bez prijave: poruka sa linkom na ulaz
  assert.match(app, /Prvo se prijavi QR kodom svog tima/);
});
