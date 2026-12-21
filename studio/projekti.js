'use strict';
/**
 * cad-lab / studio / projekti.js — K2: lossless cuvanje (.cadlab.json), vise crteza u pregledacu i uvoz .dxf / .cadpack (bez DOM-a).
 *
 * Cuva ceo crtez bez razlaganja polilinija, srafura, slojeva, LTSCALE, stila kota i beleski povratne informacije.
 * Uvoz .dxf cita zaglavlje ($INSUNITS, $LTSCALE), slojeve iz TABLES, razvija imenovane blokove (ACAD.razvijBlok),
 * cuva ravne polilinije kao LWPOLYLINE, polilinije sa lukovima (bulge) razlaze u LINE/ARC i sastavlja srafure (OTV).
 */

const DXF = require('../core/dxf');
const DOC = require('../core/doc');
const SR = require('../core/srafura');
const KOTA = require('../core/kota');
const PK = require('../predaja/cadpack');
const SLJ = require('./slojevi');
const OTV = require('./otvori-paket');
const ACAD = require('../predaja/acad');
const MJ = require('./mobi-jezgro');

const FORMAT = 'cadlab/crtez/v1';
const KLJUC_SPISKA = 'cadlab.projekti.v1';
const PREFIKS = 'cadlab.projekat.';
const NAJVECI_FAJL = 8 * 1024 * 1024;

const broj = (v) => typeof v === 'number' && Number.isFinite(v);
const tacka = (p) => !!(p && broj(p.x) && broj(p.y));
const kopija = (o) => JSON.parse(JSON.stringify(o));
const normJedinica = (j) => (j === 'mm' ? 'mm' : 'cm');

/** Normalizuje tip entiteta u oblik koji CadLab studio crta i cuva bez gubitka polilinija i srafura. */
function ocistiEntitet(e) {
  if (!e || typeof e !== 'object' || typeof e.type !== 'string') return null;
  const k = kopija(e);
  if (k.type === 'LINE') { if (!tacka(k.p1) || !tacka(k.p2)) return null; }
  else if (k.type === 'XLINE' || k.type === 'RAY') { if (!tacka(k.p1) || !tacka(k.p2) || Math.hypot(k.p2.x - k.p1.x, k.p2.y - k.p1.y) < 1e-9) return null; }
  else if (k.type === 'CIRCLE') { if (!tacka(k.center) || !broj(k.r) || !(k.r > 0)) return null; }
  else if (k.type === 'ARC') { if (!tacka(k.center) || !broj(k.r) || !(k.r > 0) || !broj(k.startAngle) || !broj(k.endAngle)) return null; }
  else if (k.type === 'LWPOLYLINE') {
    if (!Array.isArray(k.vertices) || k.vertices.length < 2) return null;
    k.vertices = k.vertices.filter(tacka).map((t) => ({ x: t.x, y: t.y }));
    if (k.vertices.length < 2) return null;
    k.closed = !!k.closed;
  } else if (k.type === 'HATCH') {
    if (!Array.isArray(k.petlje) || !k.petlje.length) return null;
    k.petlje = k.petlje.map((pe) => (Array.isArray(pe) ? pe.filter(tacka).map((t) => ({ x: t.x, y: t.y })) : [])).filter((pe) => pe.length >= 3);
    if (!k.petlje.length) return null;
    if (!SR.UZORCI[k.obrazac]) k.obrazac = 'SOLID';
    if (!broj(k.skala) || !(k.skala > 0)) k.skala = 1;
    if (!broj(k.ugao)) k.ugao = 0;
  } else if (k.type === 'TEXT') {
    if (!tacka(k.p1) || typeof k.text !== 'string' || !k.text.trim()) return null;
    if (!broj(k.height) || !(k.height > 0)) k.height = 2.5;
    if (!broj(k.rotation)) k.rotation = 0;
  } else if (k.type === 'DIMENSION') {
    if (!tacka(k.p1) || !PK.jeKota(k)) return null;
  } else {
    return null;
  }
  k.pogled = k.pogled === 'tlocrt' || k.pogled === 'bokocrt' ? k.pogled : 'nacrt';
  if (!k.layer) k.layer = k.type === 'DIMENSION' ? 'KOTE' : k.type === 'TEXT' ? 'TEKST' : k.type === 'HATCH' ? 'SRAFURA' : 'VIDLJIVE';
  return k;
}

/** Dodeli uzastopne ID-eve i poravnaj nextId da Undo/Red/novi entiteti nemaju sudare. */
function dodeliIdove(ent) {
  let maxId = 0;
  const out = [];
  for (const raw of ent || []) {
    const e = ocistiEntitet(raw);
    if (!e) continue;
    e.id = Number.isInteger(e.id) && e.id > 0 && !out.some((x) => x.id === e.id) ? e.id : ++maxId;
    if (e.id > maxId) maxId = e.id;
    out.push(e);
  }
  return { ent: out, nextId: maxId + 1 };
}

function ocistiBeleske(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.filter((b) => b && typeof b.tekst === 'string' && tacka(b)).map((b, i) => ({
    id: b.id || 'b' + (i + 1), x: b.x, y: b.y, tekst: b.tekst.slice(0, 500),
    ...(b.kontekst ? { kontekst: String(b.kontekst).slice(0, 200) } : {}),
    ...(b.vreme ? { vreme: String(b.vreme) } : {}),
  }));
}

/** Lossless JSON serijalizacija za .cadlab.json fajl i za skladiste u pregledacu. */
function serijalizuj(podaci, saFormatom = true) {
  const { ent, nextId } = dodeliIdove(podaci && podaci.ent);
  const sl = SLJ.procitaj(podaci && podaci.slojevi);
  const imaSlojeva = Object.keys(sl.korisnicki).length || Object.keys(sl.stanje).length || Object.keys(sl.osnovni).length;
  const beleske = ocistiBeleske(podaci && podaci.beleske);
  const utisak = typeof (podaci && podaci.utisak) === 'string' ? podaci.utisak.slice(0, 500) : '';
  const o = {
    ...(saFormatom ? { format: FORMAT } : {}),
    naziv: String((podaci && podaci.naziv) || 'Slobodan crtež').trim().slice(0, 60) || 'Slobodan crtež',
    jedinica: normJedinica(podaci && podaci.jedinica),
    ent,
    nextId: Math.max(nextId, (podaci && podaci.nextId) || 1),
    ...(podaci && podaci.ime ? { ime: String(podaci.ime).slice(0, 60) } : {}),
    ...(imaSlojeva ? { slojevi: sl } : {}),
    ...(podaci && broj(podaci.ltscale) && podaci.ltscale > 0 ? { ltscale: podaci.ltscale } : {}),
    ...(podaci && podaci.dimstil && Object.keys(KOTA.ociscenStil(podaci.dimstil)).length ? { dimstil: KOTA.ociscenStil(podaci.dimstil) } : {}),
    ...(beleske.length ? { beleske } : {}),
    ...(utisak ? { utisak } : {}),
    sacuvano: new Date().toISOString(),
  };
  return JSON.stringify(o, null, saFormatom ? 2 : 0);
}

/** Cita .cadlab.json, .cadpack ili cadlab.mobi.v1 / feedback JSON bez bacanja izuzetka. */
function procitajJson(tekst, imeFajla = '') {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'Fajl je prazan.' };
  if (tekst.length > NAJVECI_FAJL) return { ok: false, greska: 'Fajl je prevelik za otvaranje u pregledaču.' };
  let d;
  try { d = JSON.parse(tekst); } catch (_) { return { ok: false, greska: 'Fajl nije ispravan JSON.' }; }
  if (!d || typeof d !== 'object') return { ok: false, greska: 'Neispravan sadržaj fajla.' };

  // .cadpack paket
  if (d.format === PK.FORMAT) {
    const r = OTV.crtezIzPaketa(tekst);
    if (r.greska) return { ok: false, greska: r.greska };
    const { ent, nextId } = dodeliIdove(r.ent);
    const naziv = imeFajla ? imeFajla.replace(/\.(cadpack|json)$/i, '') : `${r.vezba || 'Paket'}`;
    return {
      ok: true,
      podaci: {
        naziv: naziv.slice(0, 60) || 'Crtež iz paketa',
        jedinica: r.vezba === 'SLOBODNO-CM' || r.vezba === 'V20' || r.vezba === 'V21' || r.vezba === 'V22' ? 'cm' : 'mm',
        ent, nextId, ime: r.ime || '', slojevi: SLJ.prazno(), ltscale: null, dimstil: null, beleske: [], utisak: '',
      },
      upozorenja: r.broj.preskoceno ? [`Preskočeno nepoznatih objekata: ${r.broj.preskoceno}`] : [],
    };
  }

  // cadlab/crtez/v1 (.cadlab.json) ili sirov zapis stanja
  if (d.format === FORMAT || Array.isArray(d.ent)) {
    const { ent, nextId } = dodeliIdove(d.ent);
    return {
      ok: true,
      podaci: {
        naziv: String(d.naziv || (imeFajla ? imeFajla.replace(/\.cadlab\.json$/i, '').replace(/\.json$/i, '') : 'Uvezen crtež')).slice(0, 60),
        jedinica: normJedinica(d.jedinica),
        ent, nextId, ime: typeof d.ime === 'string' ? d.ime.slice(0, 60) : '',
        slojevi: SLJ.procitaj(d.slojevi),
        ltscale: broj(d.ltscale) && d.ltscale > 0 ? d.ltscale : null,
        dimstil: d.dimstil ? KOTA.ociscenStil(d.dimstil) : null,
        beleske: ocistiBeleske(d.beleske),
        utisak: typeof d.utisak === 'string' ? d.utisak.slice(0, 500) : '',
      },
      upozorenja: [],
    };
  }

  // stari Mobi CAD JSON (cadlab.mobi.v1 ili cadlab-mobi-feedback/v1)
  const mobiEnt = Array.isArray(d.entities) ? d.entities : (d.crtez && Array.isArray(d.crtez.entities) ? d.crtez.entities : null);
  if (mobiEnt) {
    const { ent, nextId } = dodeliIdove(mobiEnt);
    return {
      ok: true,
      podaci: {
        naziv: (imeFajla ? imeFajla.replace(/\.json$/i, '') : 'Mobi CAD crtež').slice(0, 60),
        jedinica: 'mm', ent, nextId, ime: '', slojevi: SLJ.prazno(), ltscale: null, dimstil: null,
        beleske: ocistiBeleske(d.beleske), utisak: typeof d.utisak === 'string' ? d.utisak.slice(0, 500) : '',
      },
      upozorenja: [],
    };
  }
  return { ok: false, greska: 'Nepoznat JSON format (očekuje se .cadlab.json ili .cadpack).' };
}

const mapTipLinije = (tip) => {
  const s = String(tip || '').toUpperCase();
  if (s.includes('CENTER')) return 'CENTER';
  if (s.includes('HIDDEN')) return 'HIDDEN';
  if (s.includes('DASH')) return 'DASHED';
  return 'CONTINUOUS';
};
const najblizaDebljina = (lw) => {
  if (!(lw > 0)) return 25;
  return SLJ.DEBLJINE.reduce((best, x) => (Math.abs(x - lw) < Math.abs(best - lw) ? x : best), SLJ.DEBLJINE[0]);
};

/**
 * Lossless DXF uvoz za cist CAD: cita $INSUNITS ($LTSCALE), slojeve, blokove, polilinije (ravne kao LWPOLYLINE,
 * sa bulge kao LINE/ARC), SOLID/LINE srafure (OTV.srafureIzSolida / srafureIzLinija), TEXT i DIMENSION.
 */
function uveziDxf(tekst, imeFajla = '') {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'DXF fajl je prazan.' };
  if (tekst.length > NAJVECI_FAJL) return { ok: false, greska: 'DXF fajl je prevelik za otvaranje u pregledaču.' };
  let doc;
  try { doc = DXF.parseDxfDoc(tekst); } catch (e) { return { ok: false, greska: 'DXF nije čitljiv: ' + ((e && e.message) || 'greška') }; }
  if (!doc || !Array.isArray(doc.entities)) return { ok: false, greska: 'DXF nema sekciju ENTITIES.' };

  const upozorenja = [...(doc.upozorenja || [])];
  let faktor = 1;
  let jedinica = 'cm';
  if (doc.insunits === 4) jedinica = 'mm';
  else if (doc.insunits === 5) jedinica = 'cm';
  else if (doc.insunits === 6) {
    jedinica = 'cm'; faktor = 100;
    upozorenja.push('DXF je bio u metrima ($INSUNITS 6): mere su prevedene u cm (×100).');
  }

  const normSlojIme = (ime) => {
    const k = SLJ.kljucImena(ime);
    return !k || k === '0' ? 'VIDLJIVE' : k;
  };
  const sl = SLJ.prazno();
  for (const l of Object.values(doc.layers || {})) {
    const k = SLJ.kljucImena(l.name);
    if (!k || k === '0' || k === 'DEFPOINTS') continue;
    const c = Math.abs(l.color || 7);
    const props = {
      name: k,
      color: SLJ.BOJE[c] ? c : 7,
      linetype: mapTipLinije(l.linetype),
      lineweight: l.lineweight > 0 ? najblizaDebljina(l.lineweight) : (SLJ.OSNOVNI[k] ? SLJ.OSNOVNI[k].lineweight : 25),
    };
    if (SLJ.OSNOVNI[k]) {
      const osn = SLJ.OSNOVNI[k], iz = {};
      if (props.color !== osn.color) iz.color = props.color;
      if (props.linetype !== osn.linetype) iz.linetype = props.linetype;
      if (props.lineweight !== osn.lineweight) iz.lineweight = props.lineweight;
      if (Object.keys(iz).length) sl.osnovni[k] = iz;
    } else if (SLJ.ispravnoIme(k)) {
      sl.korisnicki[k] = props;
    }
    if (l.iskljucen || l.zamrznut) sl.stanje[k] = { on: !l.iskljucen, lock: !!l.zamrznut };
  }

  const skaliraj = (p) => (p && broj(p.x) && broj(p.y) ? { x: p.x * faktor, y: p.y * faktor } : p);
  const skalirajEntitet = (raw) => {
    const e = kopija(raw);
    e.layer = normSlojIme(e.layer);
    if (faktor === 1) return e;
    if (e.p1) e.p1 = skaliraj(e.p1);
    if (e.p2) e.p2 = skaliraj(e.p2);
    if (e.p3) e.p3 = skaliraj(e.p3);
    if (e.p4) e.p4 = skaliraj(e.p4);
    if (e.center) e.center = skaliraj(e.center);
    if (broj(e.r)) e.r *= faktor;
    if (broj(e.height)) e.height *= faktor;
    if (Array.isArray(e.vertices)) e.vertices = e.vertices.map((t) => ({ ...t, x: t.x * faktor, y: t.y * faktor }));
    if (e.kota) {
      if (e.kota.d13) e.kota.d13 = skaliraj(e.kota.d13);
      if (e.kota.d14) e.kota.d14 = skaliraj(e.kota.d14);
      if (e.kota.d15) e.kota.d15 = skaliraj(e.kota.d15);
    }
    return e;
  };

  const sirovi = [];
  for (const e of doc.entities) {
    if (e.type === 'INSERT') {
      if (String(e.blok || '').toUpperCase() === 'ZAGLAVLJE') continue;
      const razlog = {};
      const razv = ACAD.razvijBlok(e, doc.blokovi, razlog);
      if (razv) for (const r of razv) sirovi.push(skalirajEntitet(r));
      else if (razlog.ime) upozorenja.push(`Blok ${razlog.ime} nije razvijen (${razlog.zasto}).`);
    } else {
      sirovi.push(skalirajEntitet(e));
    }
  }

  const out = [], solidi = [], uzorak = [];
  let preskoceno = 0;
  for (const e of sirovi) {
    if (e.type === 'LWPOLYLINE') {
      const imaBulge = Array.isArray(e.vertices) && e.vertices.some((v) => v && v.bulge);
      if (imaBulge) {
        const seg = ACAD.razloziPoliliniju(e);
        for (const s of seg) out.push(s);
      } else {
        out.push({ type: 'LWPOLYLINE', vertices: e.vertices.map((t) => ({ x: t.x, y: t.y })), closed: !!e.closed, layer: e.layer });
      }
      continue;
    }
    if (e.type === 'SOLID' && tacka(e.p1) && tacka(e.p2) && tacka(e.p3) && tacka(e.p4)) {
      solidi.push(e);
      continue;
    }
    if (e.type === 'LINE' && e.layer === 'SRAFURA' && tacka(e.p1) && tacka(e.p2)) {
      uzorak.push(e);
      continue;
    }
    const c = ocistiEntitet(e);
    if (c) out.push(c);
    else preskoceno++;
  }
  if (solidi.length) {
    const s = OTV.srafureIzSolida(solidi);
    for (const h of s.hatch) out.push(h);
  }
  if (uzorak.length) {
    const u = OTV.srafureIzLinija(uzorak, out);
    for (const h of [...u.hatch, ...u.trake]) out.push(h);
    for (const l of u.ostale) out.push({ type: 'LINE', p1: l.p1, p2: l.p2, layer: l.layer });
  }

  for (const e of out) {
    if (!SLJ.OSNOVNI[e.layer] && !sl.korisnicki[e.layer] && SLJ.ispravnoIme(e.layer)) {
      sl.korisnicki[e.layer] = { name: e.layer, color: 7, linetype: 'CONTINUOUS', lineweight: 25 };
    }
  }
  if (preskoceno) upozorenja.push(`Preskočeno nepodržanih entiteta: ${preskoceno}`);
  const { ent, nextId } = dodeliIdove(out);
  const naziv = (imeFajla ? imeFajla.replace(/\.dxf$/i, '') : 'Uvezeni DXF').trim().slice(0, 60) || 'Uvezeni DXF';
  return {
    ok: true,
    podaci: {
      naziv, jedinica, ent, nextId, ime: '', slojevi: sl,
      ltscale: broj(doc.ltscale) && doc.ltscale > 0 ? doc.ltscale * faktor : null,
      dimstil: null, beleske: [], utisak: '',
    },
    upozorenja,
  };
}

/** Otvara .cadlab.json, .cadpack, mobi .json ili .dxf po imenu/sadrzaju fajla. */
function otvoriFajl(imeFajla, tekst) {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'Fajl je prazan.' };
  const s = tekst.trimStart();
  if (/\.dxf$/i.test(imeFajla || '') || (!s.startsWith('{') && /\bSECTION\b[\s\S]*\bENTITIES\b/.test(tekst.slice(0, 8192)))) {
    return uveziDxf(tekst, imeFajla);
  }
  return procitajJson(tekst, imeFajla);
}

// ------------------------------------------------------------ vise projekata u pregledacu
const citajJsonSkladista = (st, k) => { try { return JSON.parse(st.getItem(k) || 'null'); } catch (_) { return null; } };
const upisiSkladiste = (st, k, v) => { try { st.setItem(k, v); return true; } catch (_) { return false; } };
const genId = () => 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

function podatakZaStavku(id, naziv, jedinica, ent) {
  return { id, naziv, jedinica: normJedinica(jedinica), brObjekata: Array.isArray(ent) ? ent.length : 0, izmenjen: new Date().toISOString() };
}

function migrirajStare(st) {
  const vec = citajJsonSkladista(st, KLJUC_SPISKA);
  if (vec && Array.isArray(vec.spisak) && vec.spisak.length) return vec;
  const reg = { aktivan: null, spisak: [] };
  const dodaj = (naziv, jed, raw) => {
    const id = genId();
    const pod = { naziv, jedinica: jed, ent: raw.ent || [], nextId: raw.nextId || 1, ime: raw.ime || '', slojevi: raw.slojevi, ltscale: raw.ltscale, dimstil: raw.dimstil, beleske: raw.beleske || [], utisak: raw.utisak || '' };
    if (!upisiSkladiste(st, PREFIKS + id, serijalizuj(pod, false))) return null;
    reg.spisak.push(podatakZaStavku(id, naziv, jed, pod.ent));
    if (!reg.aktivan) reg.aktivan = id;
    return id;
  };
  const cm = citajJsonSkladista(st, 'cadlab.crtez.primer.SLOBODNO-CM');
  if (cm && Array.isArray(cm.ent) && cm.ent.length) dodaj('Slobodan crtež (cm)', 'cm', cm);
  const mm = citajJsonSkladista(st, 'cadlab.crtez.primer.SLOBODNO');
  if (mm && Array.isArray(mm.ent) && mm.ent.length) dodaj('Slobodan crtež (mm)', 'mm', mm);
  const mobi = MJ.ucitajStanje(st.getItem(MJ.KLJUC));
  if (mobi.entities.length || mobi.beleske.length) {
    const ent = mobi.entities.map((e) => ({ ...e, layer: 'VIDLJIVE', pogled: 'nacrt' }));
    dodaj('Mobi CAD crtež', 'mm', { ent, beleske: mobi.beleske, utisak: mobi.utisak });
  }
  if (!reg.spisak.length) {
    const podrazumJed = normJedinica(st.getItem('cadlab.cad.jedinica'));
    dodaj('Crtež 1', podrazumJed, { ent: [] });
  }
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return reg;
}

const spisak = (st) => migrirajStare(st);

function ucitajProjekat(st, id) {
  const reg = migrirajStare(st);
  const cilj = reg.spisak.find((x) => x.id === id) || reg.spisak[0];
  const raw = citajJsonSkladista(st, PREFIKS + cilj.id);
  const { ent, nextId } = dodeliIdove(raw && raw.ent);
  return {
    id: cilj.id,
    naziv: (raw && raw.naziv) || cilj.naziv,
    jedinica: normJedinica((raw && raw.jedinica) || cilj.jedinica),
    ent, nextId,
    ime: (raw && raw.ime) || '',
    slojevi: SLJ.procitaj(raw && raw.slojevi),
    ltscale: raw && broj(raw.ltscale) && raw.ltscale > 0 ? raw.ltscale : null,
    dimstil: raw && raw.dimstil ? KOTA.ociscenStil(raw.dimstil) : null,
    beleske: ocistiBeleske(raw && raw.beleske),
    utisak: typeof (raw && raw.utisak) === 'string' ? raw.utisak : '',
  };
}

function sacuvajProjekat(st, id, podaci) {
  const reg = migrirajStare(st);
  const i = reg.spisak.findIndex((x) => x.id === id);
  const naziv = String((podaci && podaci.naziv) || (i >= 0 ? reg.spisak[i].naziv : 'Crtež')).trim().slice(0, 60) || 'Crtež';
  const jed = normJedinica((podaci && podaci.jedinica) || (i >= 0 ? reg.spisak[i].jedinica : 'cm'));
  const json = serijalizuj({ ...podaci, naziv, jedinica: jed }, false);
  if (!upisiSkladiste(st, PREFIKS + id, json)) return false;
  const stavka = podatakZaStavku(id, naziv, jed, podaci && podaci.ent);
  if (i >= 0) reg.spisak[i] = stavka; else reg.spisak.unshift(stavka);
  reg.aktivan = id;
  return upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
}

function postaviAktivni(st, id) {
  const reg = migrirajStare(st);
  if (!reg.spisak.some((x) => x.id === id)) return null;
  reg.aktivan = id;
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return ucitajProjekat(st, id);
}

function noviProjekat(st, podaci = {}) {
  const reg = migrirajStare(st);
  const id = genId();
  const naziv = String(podaci.naziv || `Crtež ${reg.spisak.length + 1}`).trim().slice(0, 60) || 'Crtež';
  const jed = normJedinica(podaci.jedinica || 'cm');
  const p = { ...podaci, id, naziv, jedinica: jed, ent: podaci.ent || [] };
  reg.spisak.unshift(podatakZaStavku(id, naziv, jed, p.ent));
  reg.aktivan = id;
  upisiSkladiste(st, PREFIKS + id, serijalizuj(p, false));
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return ucitajProjekat(st, id);
}

function duplirajProjekat(st, id) {
  const src = ucitajProjekat(st, id);
  return noviProjekat(st, { ...src, naziv: `${src.naziv} (kopija)`.slice(0, 60) });
}

function preimenujProjekat(st, id, naziv) {
  const reg = migrirajStare(st);
  const s = reg.spisak.find((x) => x.id === id);
  if (!s) return null;
  const ime = String(naziv || '').trim().slice(0, 60) || s.naziv;
  const p = ucitajProjekat(st, id);
  p.naziv = ime;
  sacuvajProjekat(st, id, p);
  return ime;
}

function obrisiProjekat(st, id) {
  const reg = migrirajStare(st);
  if (reg.spisak.length <= 1) return { ok: false, razlog: 'poslednji' };
  const n = reg.spisak.filter((x) => x.id !== id);
  if (n.length === reg.spisak.length) return { ok: false, razlog: 'nema' };
  reg.spisak = n;
  if (reg.aktivan === id) reg.aktivan = n[0].id;
  try { st.removeItem(PREFIKS + id); } catch (_) {}
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return { ok: true, aktivan: reg.aktivan };
}

module.exports = {
  FORMAT, KLJUC_SPISKA, PREFIKS, NAJVECI_FAJL,
  serijalizuj, procitajJson, uveziDxf, otvoriFajl,
  spisak, ucitajProjekat, sacuvajProjekat, postaviAktivni,
  noviProjekat, duplirajProjekat, preimenujProjekat, obrisiProjekat,
};
