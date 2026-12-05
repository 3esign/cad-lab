'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const C = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const ref = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

test('sha256: cist JS = Node crypto (prazno, abc, granice bloka, UTF-8, veliko)', () => {
  assert.equal(C.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(C.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const n of [55, 56, 63, 64, 65, 119, 120, 1000]) assert.equal(C.sha256('x'.repeat(n)), ref('x'.repeat(n)), 'n=' + n);
  const s = 'Nacrt, tlocrt, bokocrt — ćčžšđ ĆČŽŠĐ ∅ 😀';
  assert.equal(C.sha256(s), ref(s));
  const veliko = 'L 0,0 @30,0\n'.repeat(20000);
  assert.equal(C.sha256(veliko), ref(veliko));
});

// savrseno resenje vezbe kao entiteti studija (pomereno, kao da je crtano u metodi E)
function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of T.pogledi[p][tip]) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
    // krugovi (vezbe nivoa 5, V13-V16) i lukovi zaobljenja (V16)
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (T.pogledi[p].lukovi && T.pogledi[p].lukovi[tip]) || []) {
      if ('a' in l) { ent.push({ id: 'E' + ent.length, type: 'ARC', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, startAngle: l.a, endAngle: l.b, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p }); continue; }
      ent.push({ id: 'E' + ent.length, type: 'CIRCLE', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
    // ose valjaka i rupa (sloj OSE)
    for (const s of T.pogledi[p].ose || []) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: 'OSE', pogled: p });
    }
  }
  return ent;
}
const dnevnik = (indeks, vezba) => [
  { t: '2026-12-01T10:00:00.000Z', sid: 'a1', indeks, vezba, ev: 'vezba' },
  { t: '2026-12-01T10:03:00.000Z', sid: 'a1', indeks, vezba, ev: 'unos', tekst: 'L' },
  { t: '2026-12-01T10:05:00.000Z', sid: 'a1', indeks, vezba, ev: 'linija' },
  { t: '2026-12-01T10:20:00.000Z', sid: 'a1', indeks, vezba, ev: 'proveri', poeni: 100 },
].map((x) => JSON.stringify(x)).join('\n') + '\n';

test('sastavi -> proveri: ispravan paket, ponovo izracunata ocena 100, statistika dnevnika', () => {
  for (const v of VEZBE) {
    const { ime, tekst, paket } = C.sastavi({ indeks: '2024/0123', vezba: v.id, ent: resenje(v.id, '2024/0123'), dnevnik: dnevnik('2024/0123', v.id), kreirano: '2026-12-01T10:21:00.000Z' });
    assert.equal(ime, `cadlab-2024_0123-${v.id}.cadpack`);
    assert.deepEqual(paket.manifest.delovi.map((d) => d.ime), ['crtez.json', 'crtez.dxf', 'dnevnik.jsonl']);
    const r = C.proveri(tekst);
    assert.ok(r.ispravan, v.id + ' ' + r.greske.join('; '));
    assert.equal(r.ocena.poeni, 100, v.id);
    assert.equal(r.dnevnik.redova, 4); assert.equal(r.dnevnik.trajanje_min, 20); assert.equal(r.dnevnik.najbolji, 100);
  }
});

test('proveri otkriva izmene: deo, manifest, upisana ocena, tudji indeks, los JSON', () => {
  const ent = resenje('V03', '2024/0123');
  const { tekst } = C.sastavi({ indeks: '2024/0123', vezba: 'V03', ent: ent.slice(0, -2), dnevnik: dnevnik('2024/0123', 'V03') });
  const ok = C.proveri(tekst);
  assert.ok(ok.ispravan); assert.ok(ok.ocena.poeni < 100);

  // 1) student zameni crtez.json savrsenim resenjem posle predaje -> SHA-256 pada
  const a = JSON.parse(tekst);
  a.delovi['crtez.json'] = JSON.stringify({ format: 'cadlab-crtez/1', jedinice: 'mm', entiteti: ent });
  assert.ok(C.proveri(a).greske.some((g) => /SHA-256 se ne slaze: crtez.json/.test(g)));

  // 2) prepravi hes dela u manifestu -> manifest_sha256 pada
  const b = JSON.parse(JSON.stringify(a));
  b.manifest.delovi[0].sha256 = C.sha256(b.delovi['crtez.json']);
  b.manifest.delovi[0].bajtova = C.utf8(b.delovi['crtez.json']).length;
  const rb = C.proveri(b);
  assert.ok(rb.greske.some((g) => /manifest_sha256/.test(g)));

  // 3) cak i kad prepise sve heseve, ponovna ocena hvata nesklad sa upisanom ocenom i DXF-om
  b.manifest_sha256 = C.sha256(C.kanonski(b.manifest));
  const rc = C.proveri(b);
  assert.ok(rc.greske.some((g) => /upisana ocena/.test(g)), rc.greske.join('; '));
  assert.ok(rc.greske.some((g) => /DXF ima/.test(g)), rc.greske.join('; '));

  // 4) crtez za drugi indeks: parametri ne odgovaraju
  const d = JSON.parse(tekst); d.manifest.indeks = '2024/9999'; d.manifest_sha256 = C.sha256(C.kanonski(d.manifest));
  assert.ok(C.proveri(d).greske.some((g) => /parametri ne odgovaraju/.test(g)));

  // 5) smece
  assert.equal(C.proveri('{nije json').ispravan, false);
  assert.equal(C.proveri('{"format":"x"}').ispravan, false);
});

test('DXF iz paketa nosi slojeve VIDLJIVE/NEVIDLJIVE i sve linije', () => {
  const ent = resenje('V05', 'ab-12');
  const { paket } = C.sastavi({ indeks: 'ab-12', vezba: 'V05', ent, dnevnik: '' });
  const dxf = paket.delovi['crtez.dxf'];
  assert.ok(/\nVIDLJIVE\r?\n/.test(dxf) && /\nNEVIDLJIVE\r?\n/.test(dxf));
  // F20: zaglavlje (blok sa linijama) je u sekciji BLOCKS — broje se samo entiteti crteza (ENTITIES)
  assert.equal(DXF.parseDxf(dxf).filter((e) => e.type === 'LINE').length, ent.length);
  const r = C.proveri(paket);
  assert.ok(r.ispravan); assert.ok(r.upozorenja.includes('dnevnik je prazan'));
});
