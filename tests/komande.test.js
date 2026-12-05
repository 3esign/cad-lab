'use strict';
/**
 * cad-lab / tests / komande.test.js
 * Komande studija (studio/komande.js) bez pregledaca: isti tok kao samoproba studio/proba.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');

/** Studio bez stranice: stanje + spoljne kuke koje samo belezi. */
function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [], sacuvano: 0, zum: [] };
  const M = K.motor(S, {
    zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }),
    poruka: (t) => trag.poruke.push(t),
    sacuvaj: () => { trag.sacuvano++; },
    zum: (v) => trag.zum.push(v),
    tolerancija: () => 2,
  });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, trag, kucaj };
}
const naY = (S, y) => S.ent.filter((e) => Math.abs(e.p1.y - y) < 1e-9 && Math.abs(e.p2.y - y) < 1e-9);
const raspon = (e) => [Math.min(e.p1.x, e.p2.x), Math.max(e.p1.x, e.p2.x)];

test('komande: RECTANG, OFFSET, TRIM i UNDO kao u samoprobi', () => {
  const { S, M, kucaj } = studio();
  kucaj('REC', '0,0', '@40,20');
  assert.equal(S.ent.length, 4);
  assert.equal(S.kom, null, 'RECTANG se zavrsava posle drugog ugla');
  kucaj('O', '5');
  M.tacka({ x: 20, y: 0 }); M.tacka({ x: 20, y: 10 }); kucaj('');
  assert.equal(naY(S, 5).length, 1);
  assert.deepEqual(raspon(naY(S, 5)[0]), [0, 40]);
  kucaj('L', '10,-5', '@0,30', '');
  kucaj('TR'); M.tacka({ x: 7, y: 5 }); kucaj('');
  assert.deepEqual(raspon(naY(S, 5)[0]), [10, 40]);
  kucaj('U');
  assert.equal(S.ent.length, 6);
  assert.deepEqual(raspon(naY(S, 5)[0]), [0, 40]);
});

test('komande: TRIM izmedju dva preseka ostavlja dva dela sa novim oznakama', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '0,0', '@100,0', '', 'L', '30,-10', '@0,20', '', 'L', '70,-10', '@0,20', '');
  kucaj('TR'); M.tacka({ x: 50, y: 0 }); kucaj('');
  const delovi = naY(S, 0).map(raspon).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(delovi, [[0, 30], [70, 100]]);
  assert.equal(new Set(S.ent.map((e) => e.id)).size, S.ent.length, 'oznake se ne ponavljaju');
});

test('komande: LINE sa Zatvori, polarni unos i Enter koji ponavlja komandu', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '@0,10', 'C');
  assert.equal(S.ent.length, 3);
  assert.equal(S.kom, null);
  assert.deepEqual(S.ent[2].p2, { x: 0, y: 0 });
  kucaj('', '0,0', '@10<90', '');   // Enter = ponovi LINE
  const pol = S.ent[S.ent.length - 1];
  assert.ok(Math.abs(pol.p2.x) < 1e-9 && Math.abs(pol.p2.y - 10) < 1e-9);
  assert.deepEqual(M.upit(), ['Komanda', []]);
});

test('komande: MOVE izbor, baza i druga tacka; gumena linija prati kursor', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  kucaj('M'); M.tacka({ x: 5, y: 0.5 }); kucaj('');
  assert.equal(M.upit()[0], 'Bazna tačka');
  M.tacka({ x: 0, y: 0 });
  assert.deepEqual(M.oslonac(), { x: 0, y: 0 });
  assert.deepEqual(M.pregled({ x: 3, y: 4 }), [[{ x: 3, y: 4 }, { x: 13, y: 4 }]]);
  kucaj('@5,5');
  assert.deepEqual([S.ent[0].p1, S.ent[0].p2], [{ x: 5, y: 5 }, { x: 15, y: 5 }]);
  assert.equal(S.ent[0].id, 'S1', 'MOVE zadrzava oznaku');
  assert.equal(S.kom, null);
});

test('komande: ERASE, ZOOM i poruke za pogresan unos', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  kucaj('E'); M.tacka({ x: 50, y: 50 });   // klik u prazno: prvi ugao prozora, kao u AutoCAD-u
  assert.equal(M.upit()[0], 'Suprotan ugao prozora');
  M.tacka({ x: 60, y: 60 });
  assert.match(trag.poruke.at(-1), /Prozor: nijedan objekat/);
  assert.equal(S.ent.length, 1);
  M.tacka({ x: 5, y: 0 }); kucaj('');
  assert.equal(S.ent.length, 0);
  kucaj('Z', 'V');
  assert.deepEqual(trag.zum, ['V']);
  assert.equal(S.kom, null);
  kucaj('O', '-3');
  assert.match(trag.poruke.at(-1), /pozitivan broj/);
  kucaj('', 'xyz');   // Enter zavrsava OFFSET, pa xyz nije komanda
  assert.match(trag.poruke.at(-1), /Nepoznata komanda: xyz/);
});

test('komande: ORTHO vazi od oslonca linije, ne od prvog ugla pravougaonika', () => {
  const { M, kucaj } = studio();
  kucaj('L', '0,0');
  assert.deepEqual(M.orthoOd(), { x: 0, y: 0 });
  kucaj('', 'REC', '0,0');
  assert.equal(M.orthoOd(), null);
  assert.equal(M.pregled({ x: 4, y: 3 }).length, 4);
});

test('komande: dnevnik belezi komande, unos i linije', () => {
  const { trag, kucaj } = studio();
  kucaj('L', '0,0', '@5,0', '');
  const ev = trag.dnevnik.map((d) => d.ev);
  for (const e of ['unos', 'komanda', 'tacka', 'linija']) assert.ok(ev.includes(e), e);
});

test('komande: svako dugme alata u studiju je komanda iz tabele', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'studio', 'index.html'), 'utf8');
  const dugmad = [...html.matchAll(/data-k="([A-Z]+)"/g)].map((m) => m[1]).filter((k) => k !== 'ENTER' && k !== 'ESC');
  assert.ok(dugmad.length >= 7);
  for (const k of dugmad) assert.ok(K.KOMANDE[k], k);
});

/* ---------------------------------------------------- COPY, MIRROR, ARRAY */
/** Linije kao sortirani niz "x1,y1|x2,y2" (krajevi u rastucem redu), za poredjenje bez obzira na smer. */
const oblik = (S) => S.ent.map((e) => [e.p1, e.p2].map((p) => `${+p.x.toFixed(6)},${+p.y.toFixed(6)}`).sort().join('|')).sort();
const jedinstveneOznake = (S) => new Set(S.ent.map((e) => e.id)).size === S.ent.length;
const krajevi = (S) => S.ent.map((e) => [Math.round(e.p2.x), Math.round(e.p2.y)].join()).sort();

test('komande: COPY pravi kopiju za svaku sledecu tacku, dok se ne pritisne Enter', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  kucaj('CO'); M.tacka({ x: 5, y: 0 });
  assert.equal(M.upit()[0], 'Izaberi objekte ili ugao prozora (↵ kad završiš)');
  kucaj('', '0,0');
  assert.deepEqual(M.pregled({ x: 0, y: 7 }), [[{ x: 0, y: 7 }, { x: 10, y: 7 }]], 'gumena linija pokazuje kopiju');
  kucaj('@0,20', '@0,40');
  assert.equal(S.kom.ime, 'COPY', 'posle kopije komanda ceka sledecu tacku');
  kucaj('');
  assert.equal(S.kom, null);
  assert.deepEqual(oblik(S), ['0,0|10,0', '0,20|10,20', '0,40|10,40']);
  assert.equal(S.ent[0].id, 'S1', 'original zadrzava oznaku');
  assert.ok(jedinstveneOznake(S));
  assert.ok(S.ent.every((e) => e.layer === 'VIDLJIVE' && e.pogled === 'nacrt'), 'kopija nasledjuje sloj i pogled');
  assert.equal(trag.dnevnik.filter((d) => d.ev === 'kopija').length, 2);
  kucaj('U');
  assert.equal(S.ent.length, 2, 'UNDO vraca jednu kopiju');
  kucaj('CP', '');
  assert.equal(S.kom, null, 'Enter bez izbora zavrsava COPY');
});

test('komande: MIRROR preko ose, sa i bez brisanja izvora', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '@0,5', '');
  kucaj('MI'); M.tacka({ x: 5, y: 0 }); M.tacka({ x: 10, y: 2 }); kucaj('');
  assert.equal(M.upit()[0], 'Prva tačka ose ogledanja');
  kucaj('20,0');
  assert.deepEqual(M.oslonac(), { x: 20, y: 0 });
  assert.equal(M.pregled({ x: 20, y: 9 }).length, 3, 'osa + dve preslikane linije');
  kucaj('@0,10');
  assert.deepEqual(M.upit(), ['Obrisati izvorne objekte? <Ne>', [['Da', 'D'], ['Ne', 'N']]]);
  M.tacka({ x: 1, y: 1 });
  assert.match(trag.poruke.at(-1), /Da ili Ne/);
  kucaj('');   // Enter = Ne
  assert.equal(S.kom, null);
  assert.deepEqual(oblik(S), ['0,0|10,0', '10,0|10,5', '30,0|30,5', '30,0|40,0']);
  assert.ok(jedinstveneOznake(S));
  const ev = trag.dnevnik.find((d) => d.ev === 'ogledalo');
  assert.equal(ev.obrisano, false); assert.equal(ev.ids.length, 2);

  kucaj('MI'); M.tacka({ x: 5, y: 0 }); kucaj('', '0,-1', '@10,0');   // horizontalna osa y = -1
  kucaj('x');
  assert.match(trag.poruke.at(-1), /Da ili Ne/);
  kucaj('DA');
  assert.equal(S.kom, null);
  assert.deepEqual(oblik(S), ['0,-2|10,-2', '10,0|10,5', '30,0|30,5', '30,0|40,0'], 'izvor obrisan, slika ostaje');
  kucaj('U');
  assert.deepEqual(oblik(S), ['0,0|10,0', '10,0|10,5', '30,0|30,5', '30,0|40,0'], 'UNDO vraca izvor i brise sliku');
});

test('komande: MIRROR odbija osu bez duzine', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  kucaj('MI'); M.tacka({ x: 5, y: 0 }); kucaj('', '3,3', '3,3');
  assert.match(trag.poruke.at(-1), /razlikovati/);
  assert.equal(M.upit()[0], 'Druga tačka ose ogledanja');
  kucaj('@0,1', 'N');
  assert.deepEqual(oblik(S), ['-4,0|6,0', '0,0|10,0']);
});

test('komande: ARRAY pravougaoni (kolone, redovi, razmaci; negativan razmak)', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  kucaj('AR'); M.tacka({ x: 5, y: 0 }); kucaj('');
  assert.deepEqual(M.upit(), ['Tip niza <Pravougaoni>', [['Pravougaoni', 'R'], ['Polarni', 'PO']]]);
  kucaj('R');
  assert.equal(M.upit()[0], 'Broj kolona <4>');
  kucaj('3', '2');
  assert.equal(M.upit()[0], 'Razmak kolona');
  kucaj('15', '-8');
  assert.equal(S.kom, null);
  assert.deepEqual(oblik(S), ['0,-8|10,-8', '0,0|10,0', '15,-8|25,-8', '15,0|25,0', '30,-8|40,-8', '30,0|40,0']);
  assert.ok(jedinstveneOznake(S));
  const ev = trag.dnevnik.find((d) => d.ev === 'niz');
  assert.deepEqual([ev.tip, ev.kol, ev.red, ev.dk, ev.dr, ev.ids.length], ['R', 3, 2, 15, -8, 5]);
  kucaj('U');
  assert.equal(S.ent.length, 1, 'ceo niz je jedan korak UNDO');
});

test('komande: ARRAY podrazumevano 4 x 3; jedna kolona preskace razmak kolona; pogresan unos ne zavrsava komandu', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@0,5', '');
  kucaj('AR'); M.tacka({ x: 0, y: 2 }); kucaj('', '', '', '');   // izbor, tip R, kolone 4, redovi 3
  assert.equal(M.upit()[0], 'Razmak kolona');
  kucaj('');
  assert.match(trag.poruke.at(-1), /nema podrazumevane/);
  kucaj('0');
  assert.match(trag.poruke.at(-1), /ne sme biti 0/);
  M.tacka({ x: 1, y: 1 });
  assert.match(trag.poruke.at(-1), /upiši broj/);
  assert.equal(S.kom.ime, 'ARRAY');
  kucaj('10', '6');
  assert.equal(S.ent.length, 12);
  assert.equal(S.kom, null);

  const b = studio();
  b.kucaj('L', '0,0', '@0,5', '');
  b.kucaj('AR'); b.M.tacka({ x: 0, y: 2 }); b.kucaj('', 'xx');
  assert.match(b.trag.poruke.at(-1), /Tip niza/);
  b.kucaj('R', '2.5');
  assert.match(b.trag.poruke.at(-1), /ceo broj/);
  b.kucaj('1', '1');
  assert.match(b.trag.poruke.at(-1), /bar 2 elementa/);
  b.kucaj('500');
  assert.match(b.trag.poruke.at(-1), /najviše 400/);
  b.kucaj('');   // redovi = 3 (podrazumevano)
  assert.equal(b.M.upit()[0], 'Razmak redova', 'jedna kolona: razmak kolona se ne pita');
  b.kucaj('7');
  assert.deepEqual(oblik(b.S), ['0,0|0,5', '0,12|0,7', '0,14|0,19']);
});

test('komande: ARRAY polarni — pun krug i deo kruga kao u AutoCAD-u', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '10,0', '@10,0', '');
  kucaj('AR'); M.tacka({ x: 15, y: 0 }); kucaj('', 'PO');
  assert.equal(M.upit()[0], 'Centar niza');
  kucaj('0,0', '4', '');   // 4 elementa, Enter = 360°
  assert.equal(S.kom, null);
  assert.deepEqual(krajevi(S), ['-20,0', '0,-20', '0,20', '20,0']);

  const b = studio();
  b.kucaj('L', '10,0', '@10,0', '');
  b.kucaj('AR'); b.M.tacka({ x: 15, y: 0 }); b.kucaj('', 'PO', '0,0', '3', '180');   // 0°, 90°, 180°
  assert.deepEqual(krajevi(b.S), ['-20,0', '0,20', '20,0']);
  assert.ok(jedinstveneOznake(b.S));
});

test('komande: alijasi CO, CP, MI i AR; dugmad Kopiraj, Ogledalo i Niz postoje', () => {
  for (const [a, k] of [['co', 'COPY'], ['_cp', 'COPY'], ['MI', 'MIRROR'], ['mirror', 'MIRROR'], ['ar', 'ARRAY'], ['.array', 'ARRAY']]) assert.equal(K.komanda(a), k, a);
  const html = fs.readFileSync(path.join(__dirname, '..', 'studio', 'index.html'), 'utf8');
  for (const k of ['COPY', 'MIRROR', 'ARRAY']) assert.ok(html.includes(`data-k="${k}"`), k);
});

test('vezba V04 resena polovinom i MIRROR-om dobija 100', () => {
  const { VEZBE } = require('../katalog/vezbe');
  const P = require('../katalog/projekcije'), G = require('../katalog/grader');
  const PK = require('../predaja/cadpack');
  const v = VEZBE.find((x) => x.id === 'V04');
  assert.ok(v.komande.includes('MIRROR'));
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
  const { S, M, trag, kucaj } = studio();
  const pomak = { nacrt: { x: 0, y: 0 }, tlocrt: { x: 0, y: -100 }, bokocrt: { x: 150, y: 0 } };
  let ogledanja = 0;
  for (const pogled of ['nacrt', 'tlocrt', 'bokocrt']) {
    S.pogled = pogled;
    const o = pomak[pogled], q = T.pogledi[pogled];
    const xs = [...q.vidljive, ...q.nevidljive].flatMap((s) => [s.x1, s.x2]);
    const osa = (Math.min(...xs) + Math.max(...xs)) / 2;
    const ogledaj = pogled !== 'bokocrt';   // nacrt i tlocrt su simetricni po x; bokocrt se crta ceo
    for (const tip of ['vidljive', 'nevidljive']) {
      S.sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      const pre = S.ent.length;
      for (const s of q[tip]) {
        let [x1, x2] = [s.x1, s.x2];
        if (ogledaj) {
          if (Math.min(x1, x2) > osa + 1e-9) continue;          // desna polovina dolazi iz MIRROR-a
          x1 = Math.min(x1, osa); x2 = Math.min(x2, osa);
        }
        kucaj('L', `${x1 + o.x},${s.y1 + o.y}`, `${x2 + o.x},${s.y2 + o.y}`, '');
      }
      const polovina = S.ent.slice(pre);
      if (!ogledaj || !polovina.length) continue;
      // student bira svaku liniju polovine klikom na njenu sredinu
      kucaj('MI');
      for (const e of polovina) M.tacka({ x: (e.p1.x + e.p2.x) / 2, y: (e.p1.y + e.p2.y) / 2 });
      assert.equal(S.kom.izbor.length, polovina.length, `${pogled}/${tip}: svaka linija polovine je izabrana`);
      kucaj('', `${osa + o.x},${o.y}`, '@0,10', 'N');
      ogledanja++;
    }
  }
  assert.ok(ogledanja >= 2);
  assert.equal(trag.dnevnik.filter((d) => d.ev === 'ogledalo').length, ogledanja);
  const r = G.oceni(T.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.equal(r.poeni, 100, JSON.stringify(r.pogledi));
  assert.ok(r.tacno);
});
