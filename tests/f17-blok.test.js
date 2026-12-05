'use strict';
// F17: V16 sa rupama kao korisnickim blokom RUPA (BLOCK + INSERT) pravim komandama AutoCAD 2025 (accoreconsole,
// tests/acad2025/f17.lsp + f17_run.sh), indeks 2024/0123: V16 a90 b60 h20 R10 Ø6.
// Blok: krug na sloju 0 + ose +-6 na sloju OSE (RUPA) ili jedinicni krug r0,5 + ose +-1 (RUPA1, razmera 6).
// Izmereno (pre F17 svih 12 DXF = crtez 86, kote 67: INSERT RUPA se nije ocenjivao, a Ø kota na krugu u bloku
// je ispadala "nevezana"):
//  - razmera 1, jedinicni x6, ugao 90 -> 100 tacno, kote 100 (2018 i R12);
//  - ugao 45 (ose ukoso) i ose bloka na sloju 0 (postaju VIDLJIVE) -> 84 + savet "blok, savet:";
//  - razmera X6 Y4 (krug -> elipsa) se ne razvija: 86 + "se ne ocenjuje jer razmera X 6 i Y 4 pretvara krug u elipsu".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const oceni = (ime) => A.proveriDxf(tekst(ime), { vezba: 'V16' });
const saveti = (a) => a.upozorenja.filter((u) => u.startsWith('blok, savet:'));

test('V16 iz AutoCAD-a: korisnicki blok RUPA (razmera 1, jedinicni x6, ugao 90) = 100 tacno, kote 100, bez saveta', () => {
  for (const ime of ['v16b_blok_2018.dxf', 'v16b_blok_R12.dxf', 'v16b_jedinicni_R12.dxf', 'v16b_rot90_R12.dxf']) {
    const d = DXF.parseDxfDoc(tekst(ime));
    assert.strictEqual(d.entities.filter((e) => e.type === 'CIRCLE').length, 0, ime + ': krugovi su samo u bloku');
    const a = oceni(ime);
    assert.strictEqual(a.indeks, '2024/0123', ime);
    assert.strictEqual(a.ocena.poeni, 100, ime);
    assert.strictEqual(a.ocena.tacno, true, ime);
    assert.strictEqual(a.kote.poeni, 100, ime + ': Ø kota na krugu iz bloka je vezana');
    assert.ok(a.upozorenja.some((u) => /^blok RUPA1?: 4 umetanja razvijeno u linije i ocenjeno$/.test(u)), ime);
    assert.deepStrictEqual(saveti(a), [], ime);
  }
});

test('V16 iz AutoCAD-a: blok umetnut pod 45° i ose bloka na sloju 0 = 84 sa savetom koji imenuje uzrok', () => {
  const r45 = oceni('v16b_rot45_R12.dxf');
  assert.strictEqual(r45.ocena.poeni, 84);
  assert.strictEqual(r45.ocena.tacno, false);
  assert.deepStrictEqual(saveti(r45), ['blok, savet: RUPA umetnut pod uglom 45°, pa ose rupe idu ukoso (45°); ose idu uz ivice: ugao umetanja 0 ili 90']);
  const s0 = oceni('v16b_sloj0_R12.dxf');
  assert.strictEqual(s0.ocena.poeni, 84);
  assert.strictEqual(s0.ocena.tacno, false);
  assert.deepStrictEqual(saveti(s0), ['blok, savet: RUPA ose rupe su u bloku na sloju 0 pa uzimaju sloj umetanja VIDLJIVE kao i krug; u bloku (BEDIT) stavi ose na sloj OSE']);
});

test('V16 iz AutoCAD-a: blok sa krugom umetnut sa razmerom X6 Y4 se ne razvija (elipsa) i upozorenje to kaze', () => {
  const a = oceni('v16b_xy_R12.dxf');
  assert.strictEqual(a.ocena.poeni, 86);
  assert.ok(a.upozorenja.includes('blok RUPA1: 4 umetanja se ne ocenjuje jer razmera X 6 i Y 4 pretvara krug u elipsu'), JSON.stringify(a.upozorenja));
  assert.ok(a.upozorenja.some((u) => /ne ocenjuje se: 4 INSERT/.test(u)));
});

test('blokZaRazvoj: korisnicki i *U da; strelice kote, *D/*X, sistemski i ACAD_ ne', () => {
  for (const ime of ['RUPA', 'rupa_6', 'Moja Osa']) assert.strictEqual(A.blokZaRazvoj(ime), 'imenovani', ime);
  assert.strictEqual(A.blokZaRazvoj('*U12'), 'anonimni');
  for (const ime of ['*D3', '*X1', '*T2', '*Model_Space', '_Oblique', '_Dot', 'ArchTick', 'ACAD_TABLE', '', undefined]) assert.strictEqual(A.blokZaRazvoj(ime), null, String(ime));
});

test('razvijBlok: ugnezden blok (PAR = 2 x RUPA) se razvija kroz oba preslikavanja; blok sa TEXT ostaje INSERT', () => {
  const linija = (x1, y1, x2, y2, layer) => ({ type: 'LINE', layer, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
  const blokovi = {
    RUPA: { baza: { x: 0, y: 0 }, entities: [{ type: 'CIRCLE', layer: '0', center: { x: 0, y: 0 }, r: 3 }, linija(-6, 0, 6, 0, 'OSE'), linija(0, -6, 0, 6, 'OSE')] },
    PAR: { baza: { x: 0, y: 0 }, entities: [{ type: 'INSERT', layer: '0', blok: 'RUPA', p1: { x: 0, y: 0 } }, { type: 'INSERT', layer: '0', blok: 'RUPA', p1: { x: 70, y: 0 }, startAngle: Math.PI / 2 }] },
    ZAGLAVLJE: { baza: { x: 0, y: 0 }, entities: [linija(0, 0, 10, 0, '0'), { type: 'TEXT', layer: '0', p1: { x: 1, y: 1 }, text: 'Ime' }] },
  };
  const r = A.razvijBlok({ type: 'INSERT', layer: 'VIDLJIVE', blok: 'PAR', p1: { x: 50, y: 40 } }, blokovi);
  const kr = r.filter((e) => e.type === 'CIRCLE');
  assert.deepStrictEqual(kr.map((c) => [c.center.x, c.center.y, c.r, c.layer]), [[50, 40, 3, 'VIDLJIVE'], [120, 40, 3, 'VIDLJIVE']]);
  assert.ok(r.filter((e) => e.type === 'LINE').every((l) => l.layer === 'OSE'));
  const razlog = {};
  assert.strictEqual(A.razvijBlok({ type: 'INSERT', layer: '0', blok: 'ZAGLAVLJE', p1: { x: 0, y: 0 } }, blokovi, razlog), null);
  assert.deepStrictEqual(razlog, { ime: 'ZAGLAVLJE', zasto: 'blok sadrzi TEXT' });
});
