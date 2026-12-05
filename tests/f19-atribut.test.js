'use strict';
// F19: indeks studenta iz atributa bloka zaglavlja. V01 sa okvirom lista i blokom ZAGLAVLJE (ATTDEF IME/INDEKS/VEZBA,
// -BLOCK, -INSERT sa ATTREQ 1) pravim komandama AutoCAD 2025 (accoreconsole, tests/acad2025/f19.lsp + f19_run.sh).
// Izmereno pre F19 (svih 14 DXF): atribut INDEKS se nije citao -> "nema indeksa"; "sukob" (atribut 2024/0123 +
// slobodan tekst "INDEKS 2024/9999") = 0 poena jer indeks odredjuje mere vezbe; "attdef" dobio vezbu V00 iz
// podrazumevane vrednosti ATTDEF; upozorenja "ne ocenjuje se: 1 INSERT, 3 ATTRIB, 1 SEQEND".
// Posle: attrib/nevidljiv/sukob/list = 2024/0123 i 100; prazno/podraz/attdef = greska sa savetom (EATTEDIT, BLOCK).
// Usput: mod Invisible iz -ATTDEF ostaje ukljucen (AFLAGS), pa je u "nevidljiv" i VEZBA nevidljiva (fl=1).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const oceni = (ime, op = {}) => A.proveriDxf(tekst(ime), { ime, ...op });

test('citac: ATTRIB pripada INSERT-u (tag, vrednost, zastavice), SEQEND nije objekat, ATTDEF u bloku nosi tag i upit', () => {
  for (const ime of ['v01_attr_attrib_2018.dxf', 'v01_attr_attrib_R12.dxf', 'v01_attr_nevidljiv_R12.dxf']) {
    const d = DXF.parseDxfDoc(tekst(ime));
    assert.ok(!d.entities.some((e) => e.type === 'ATTRIB' || e.type === 'SEQEND'), ime);
    const z = d.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
    assert.deepStrictEqual(z.atributi.map((a) => [a.oznaka, a.text]), [['IME', 'Proba Student'], ['INDEKS', '2024/0123'], ['VEZBA', 'V01']], ime);
    const fl = /nevidljiv/.test(ime) ? 1 : 0;
    assert.strictEqual(z.atributi[1].zastavice, fl, ime + ': nevidljiv atribut ima zastavicu 1');
    const def = d.blokovi.ZAGLAVLJE.entities.filter((e) => e.type === 'ATTDEF');
    assert.deepStrictEqual(def.map((e) => [e.oznaka, e.upit]), [['IME', 'Ime i prezime'], ['INDEKS', 'Broj indeksa'], ['VEZBA', 'Vezba']], ime);
  }
});

test('V01 iz AutoCAD-a: indeks iz atributa INDEKS (vidljiv, nevidljiv, na listu) = 100, zaglavlje nije crtez', () => {
  for (const ime of ['v01_attr_attrib_2018.dxf', 'v01_attr_attrib_R12.dxf', 'v01_attr_nevidljiv_R12.dxf', 'v01_attr_list_2018.dxf', 'v01_attr_list_R12.dxf']) {
    const a = oceni(ime);
    assert.deepStrictEqual([a.indeks, a.vezba, a.greske], ['2024/0123', 'V01', []], ime);
    assert.strictEqual(a.ocena.poeni, 100, ime);
    assert.ok(!a.upozorenja.some((u) => /ATTRIB|SEQEND|ZAGLAVLJE: 1 umetanja/.test(u)), ime + ': bez suma o atributima');
    if (/list/.test(ime)) assert.ok(a.upozorenja.includes('zaglavlje ZAGLAVLJE je na listu (papirni prostor): indeks 2024/0123 uzet iz atributa INDEKS'), ime);
    else assert.ok(a.upozorenja.includes('blok ZAGLAVLJE je zaglavlje sa atributima (IME, INDEKS, VEZBA): izvor indeksa i vezbe, ne ocenjuje se kao crtez'), ime);
  }
});

test('atribut ima prednost nad slobodnim tekstom: sukob 2024/0123 vs 2024/9999 = 100 uz upozorenje (pre F19: 0)', () => {
  const a = oceni('v01_attr_sukob_R12.dxf');
  assert.strictEqual(a.indeks, '2024/0123');
  assert.strictEqual(a.ocena.poeni, 100);
  assert.ok(a.upozorenja.includes('indeks u atributu INDEKS bloka ZAGLAVLJE (2024/0123) i u tekstu crteza (2024/9999) se razlikuju: vazi atribut'));
});

test('neupisan indeks: prazan atribut, podrazumevani 0000/0000 i ATTDEF van bloka -> greska sa savetom', () => {
  const p = oceni('v01_attr_prazno_R12.dxf');
  assert.strictEqual(p.indeks, null);
  assert.deepStrictEqual(p.greske, ['nema indeksa: atribut INDEKS u bloku ZAGLAVLJE je prazan: dvoklik na zaglavlje (EATTEDIT) i upisi svoj indeks']);
  const q = oceni('v01_attr_podraz_R12.dxf');
  assert.strictEqual(q.indeks, null);
  assert.deepStrictEqual(q.greske, ['nema indeksa: atribut INDEKS u bloku ZAGLAVLJE ima vrednost "0000/0000", a ne broj indeksa: dvoklik na zaglavlje (EATTEDIT) i upisi svoj indeks']);
  const d = oceni('v01_attr_attdef_R12.dxf');
  assert.strictEqual(d.indeks, null);
  assert.ok(/^nema indeksa: INDEKS je samo definicija atributa \(ATTDEF\) van bloka/.test(d.greske[0]), d.greske[0]);
  // podrazumevana vrednost ATTDEF (V00) nije vezba: vezba ostaje iz imena fajla
  assert.strictEqual(d.vezba, 'V01');
  assert.strictEqual(A.proveriDxf(tekst('v01_attr_attdef_R12.dxf'), {}).vezba, null);
  // --indeks profesora vazi i bez saveta
  const o = oceni('v01_attr_prazno_R12.dxf', { indeks: '2024/0123' });
  assert.deepStrictEqual([o.indeks, o.greske, o.ocena.poeni], ['2024/0123', [], 100]);
});

test('citac: ATTRIB bez INSERT-a ostaje objekat; atribut sa ekstruzijom (0,0,-1) ogleda tacku; tag VEZBA "7" -> V07', () => {
  const dxf = (parovi) => parovi.map(([k, v]) => `${k}\n${v}`).join('\n') + '\n0\nEOF\n';
  const d = DXF.parseDxfDoc(dxf([[0, 'SECTION'], [2, 'ENTITIES'], [0, 'ATTRIB'], [8, '0'], [1, 'x'], [2, 'T'], [0, 'INSERT'], [8, 'Z'], [2, 'ZAG'],
    [10, 0], [20, 0], [66, 1], [0, 'ATTRIB'], [8, 'Z'], [10, 5], [20, 1], [1, '7'], [2, 'VEZBA'], [70, 0], [210, 0], [220, 0], [230, -1],
    [0, 'ATTRIB'], [8, 'Z'], [1, 'INDEKS 2023/0042'], [2, 'BR_INDEKSA'], [0, 'SEQEND'], [8, 'Z'], [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [11, 1], [21, 0], [0, 'ENDSEC']]));
  assert.deepStrictEqual(d.entities.map((e) => e.type), ['ATTRIB', 'INSERT', 'LINE']);
  const z = d.entities[1];
  assert.deepStrictEqual(z.atributi[0].p1, { x: -5, y: 1 });
  const a = A.proveriDxf(dxf([[0, 'SECTION'], [2, 'ENTITIES'], [0, 'INSERT'], [8, 'Z'], [2, 'ZAG'], [10, 0], [20, 0], [66, 1],
    [0, 'ATTRIB'], [1, '7'], [2, 'VEZBA'], [0, 'ATTRIB'], [1, 'INDEKS 2023/0042'], [2, 'BR_INDEKSA'], [0, 'SEQEND'], [0, 'ENDSEC']]), {});
  assert.deepStrictEqual([a.indeks, a.vezba], ['2023/0042', 'V07']);
});
