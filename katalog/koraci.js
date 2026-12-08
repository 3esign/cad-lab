'use strict';
/**
 * cad-lab / katalog / koraci.js
 * Koraci vezbe za panel Zadatak: sta se radi, kako se radi, kako je isto u AutoCAD-u, i kvacica kad je taj deo nacrtan.
 * Kvacice dolaze iz iste ocene kao dugme Proveri (grader.oceni): korak ne moze biti gotov a da ocena kaze drugacije.
 *
 * Vezbe tri projekcije: koraci se izvode iz ocekivanih pogleda (mere okvira, broj ivica po sloju, krugovi, ose).
 * Ravne vezbe (V00, V20): koraci su u podacima vezbe (katalog/vezbe-ravne.js, polje `koraci`); svaki kaze koji deo
 * ocekivanog crteza donosi (`deo`), a `unos` je tacno ono sto se kuca u komandnu liniju (isti niz izvodi test).
 *
 * Tekst koraka je obican tekst; `ovako` oznacava ono sto se kuca (stranica to prikazuje kao kod).
 */

const G = require('./grader');
const P = require('./projekcije');

const POGLEDI = ['nacrt', 'tlocrt', 'bokocrt'];
const SLOJEVI = { vidljive: 'Vidljive', nevidljive: 'Nevidljive', ose: 'Ose' };

/** 1 linija, 2 linije, 5 linija. */
function mnozina(n, [jedan, dva, pet]) {
  const d = n % 10, s = n % 100;
  return d === 1 && s !== 11 ? jedan : d >= 2 && d <= 4 && (s < 12 || s > 14) ? dva : pet;
}
const linija = (n) => `${n} ${mnozina(n, ['linija', 'linije', 'linija'])}`;
/** Akuzativ: nacrtaj 1 liniju, 2 linije, 5 linija. */
const liniju = (n) => `${n} ${mnozina(n, ['liniju', 'linije', 'linija'])}`;
const krugova = (n) => `${n} ${mnozina(n, ['krug', 'kruga', 'krugova'])}`;
const lukova = (n) => `${n} ${mnozina(n, ['luk', 'luka', 'lukova'])}`;
const broj = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : String(+v.toFixed(1)));

/** Niz unosa u komandnu liniju kao tekst koraka: ['L', '0,0', ''] -> "`L` ↵ `0,0` ↵ ↵". */
const tekstUnosa = (unos) => unos.map((u) => (u === '' ? '↵' : '`' + u + '` ↵')).join(' ');

/** Da li je spoljna kontura pogleda pun pravougaonik okvira (tada se pocinje komandom RECTANG). */
function konturaJePravougaonik(e) {
  const m = G.merePogleda({ vidljive: e.vidljive, nevidljive: [], lukovi: { vidljive: [], nevidljive: [] } });
  if (!m || !e.vidljive.length) return false;
  let x0 = Infinity, y0 = Infinity;
  for (const s of e.vidljive) { x0 = Math.min(x0, s.x1, s.x2); y0 = Math.min(y0, s.y1, s.y2); }
  const x1 = x0 + m.sirina, y1 = y0 + m.visina;
  const okvir = [{ x1: x0, y1: y0, x2: x1, y2: y0 }, { x1, y1: y0, x2: x1, y2: y1 }, { x1, y1, x2: x0, y2: y1 }, { x1: x0, y1, x2: x0, y2: y0 }];
  return G.nepokriveno(G.normalizuj(okvir), G.normalizuj(e.vidljive)).L < G.TOL;
}

const GDE = {
  nacrt: '',
  tlocrt: ' Crta se ispod prednjeg izgleda, levom ivicom ispod njegove leve ivice.',
  bokocrt: ' Crta se desno od prednjeg izgleda, na istoj visini.',
};

/** Koraci jednog pogleda vezbe tri projekcije. */
function koraciPogleda(ime, e, q, jed) {
  const naziv = P.NAZIVI_POGLEDA[ime], out = [];
  const mere = G.merePogleda(e), v = G.brojKomada(e, 'vidljive'), n = G.brojKomada(e, 'nevidljive'), o = G.brojKomada(e, 'ose');
  const nacrtano = !!q && !q.prazan;
  const gotov = (tip) => (q ? nacrtano && q[tip].nedostaje.length === 0 : null);
  if (v.linija || v.krugova || v.lukova) {
    const okvir = mere ? `${broj(mere.sirina)} × ${broj(mere.visina)} ${jed}` : '';
    let kako = `Dugme pogleda „${naziv}“ i sloj „Vidljive“.${GDE[ime]} `;
    if (v.linija && konturaJePravougaonik(e)) {
      kako += `Spoljna kontura je pravougaonik ${okvir}: \`REC\` ↵, klik za prvi ugao, pa \`@${broj(mere.sirina)},${broj(mere.visina)}\` ↵.`;
      if (v.linija > 4) kako += ` Unutra još ${linija(v.linija - 4)}: \`L\` ↵ od temena do temena, mere su na zadatku.`;
    } else if (v.linija) {
      kako += `Pogled staje u okvir ${okvir}, a kontura nije pun pravougaonik: \`L\` ↵, pa ivicu po ivicu (\`@${broj(mere.sirina)},0\` je ${broj(mere.sirina)} udesno, \`@0,${broj(mere.visina)}\` naviše), \`C\` ↵ zatvara. Ukupno ${linija(v.linija)}.`;
    } else kako += `Pogled staje u okvir ${okvir} i nema pravih ivica.`;
    if (v.krugova) kako += ` ${v.linija ? 'Zatim ' : ''}${krugova(v.krugova)}: \`C\` ↵, centar, pa poluprečnik (ili \`D\` ↵ i prečnik).`;
    if (v.lukova) kako += ` ${lukova(v.lukova)}: \`A\` ↵, tri tačke ili opcija Centar.`;
    out.push({ id: `${ime}-vidljive`, naslov: `${naziv}: vidljive ivice`, kako: kako.trim(),
      autocad: ime === 'nacrt' ? 'Komande i unos su isti. Dugmeta pogleda nema: sva tri pogleda su na istom crtežu, u istom rasporedu.' : '', gotovo: gotov('vidljive') });
  }
  if (n.linija || n.krugova || n.lukova) {
    const sta = [n.linija ? liniju(n.linija) : '', n.krugova ? krugova(n.krugova) : '', n.lukova ? lukova(n.lukova) : ''].filter(Boolean).join(' i ');
    out.push({ id: `${ime}-nevidljive`, naslov: `${naziv}: nevidljive ivice`,
      kako: `Izaberi sloj „Nevidljive“ i nacrtaj ${sta}: to su ivice koje su na zadatku isprekidane. Posle vrati sloj „Vidljive“.`,
      autocad: 'Sloj biraš u listi slojeva (Home → Layers). Sloj za nevidljive ivice ima tip linije HIDDEN; slojeve pravi komanda `LA` ↵.', gotovo: gotov('nevidljive') });
  }
  if (o.linija) {
    out.push({ id: `${ime}-ose`, naslov: `${naziv}: ose`,
      kako: `${linija(o.linija)} na sloju „Ose“: dugme Centar (\`CM\`) pa klik na krug, ili Osa (\`CL\`) pa dve paralelne ivice. Osa prelazi konturu 2–5 mm.`,
      autocad: 'Iste komande: CENTERMARK i CENTERLINE. Ručno: sloj sa tipom linije CENTER.', gotovo: gotov('ose') });
  }
  return out;
}

/* F53: vezba izbora (V18). Brisanje se prati po dogadjajima dnevnika poteza (studio/komande.js):
 * 'prozor' (okvir, sa oznakama koje je izabrao), 'izbor' (izbor bez komande), 'komanda', 'brisanje'.
 * Brisanje je "jednim okvirom" kad je pre njega bila tacno jedna radnja izbora, i to okvir koji je izabrao bas obrisane objekte. */
const novoPracenje = () => ({ akcije: 0, okvir: null, izProzora: false, brisanja: [] });
const istiSkup = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** Upisuje dogadjaj u stanje pracenja st (menja ga) i vraca ga. Ostali dogadjaji se ne gledaju. */
function pratiBrisanja(st, ev, d) {
  const p = d || {};
  if (ev === 'prozor') {
    st.okvir = { ids: (p.ids || []).slice(), presecanje: !!p.presecanje }; st.akcije += 1; st.izProzora = true;
  } else if (ev === 'izbor') {
    const izOkvira = st.izProzora, ids = p.ids || [];
    st.izProzora = false;
    if (!p.skinuto && p.ukupno === ids.length) { st.akcije = 1; if (!izOkvira) st.okvir = null; }   // izbor je poceo iz pocetka
    else if (!izOkvira) st.akcije += 1;
  } else if (ev === 'komanda') {
    if (!p.izabrano) { st.akcije = 0; st.okvir = null; st.izProzora = false; }
  } else if (ev === 'brisanje') {
    const ids = p.ids || (p.id ? [p.id] : []);
    const jednim = st.akcije === 1 && !!st.okvir && istiSkup(st.okvir.ids, ids);
    st.brisanja.push({ ids, okvir: jednim ? (st.okvir.presecanje ? 'crossing' : 'window') : null });
    if (st.brisanja.length > 60) st.brisanja.splice(0, st.brisanja.length - 60);
    st.akcije = 0; st.okvir = null; st.izProzora = false;
  }
  return st;
}
const NAZIV_SMERA = { window: 'Window', crossing: 'Crossing' };
const VRATI = '↶ (`U` ↵) vraća';
/**
 * Stanje koraka vezbe izbora: { gotovo, upozorenje, smer? }. ok: { visak, ostaje }; prisutni: Set oznaka objekata na crtezu;
 * pracenje: stanje iz pratiBrisanja. Gotov je kad viska vise nema na crtezu, sve sto ostaje jeste, a poslednje brisanje
 * koje je dotaklo visak bilo je jedan okvir koji je izabrao tacno visak.
 */
function stanjeOkvira(ok, prisutni, pracenje) {
  const obrisano = ok.visak.filter((id) => !prisutni.has(id)).length;
  const fali = ok.ostaje.filter((id) => !prisutni.has(id)).length;
  const poslednje = [...((pracenje && pracenje.brisanja) || [])].reverse().find((b) => b.ids.some((id) => ok.visak.includes(id)));
  const jednim = !!poslednje && !!poslednje.okvir && istiSkup(poslednje.ids, ok.visak);
  if (obrisano === ok.visak.length && !fali && jednim) return { gotovo: true, upozorenje: '', smer: poslednje.okvir };
  let upozorenje = '';
  if (fali) upozorenje = `Obrisano je i ono što treba da ostane: okvir je bio u pogrešnom smeru ili prevelik. ${VRATI}, pa probaj drugi smer.`;
  else if (obrisano === ok.visak.length) upozorenje = `Višak je obrisan, ali ne jednim okvirom. ${VRATI} (ili dugme Vrati početni crtež), pa probaj jednim okvirom.`;
  else if (obrisano) upozorenje = `Obrisano je ${obrisano} od ${ok.visak.length}. Zadatak traži jedan okvir za sve: ${VRATI}, pa probaj ponovo.`;
  return { gotovo: false, upozorenje };
}

/** Korak ravne vezbe iz podataka vezbe. st: { prisutni, pracenje } za korake vezbe izbora (k.okvir). */
function korakRavne(k, i, e, q, st) {
  let gotovo = null, upozorenje = '';
  if (k.okvir && q && st && st.prisutni) ({ gotovo, upozorenje } = stanjeOkvira(k.okvir, st.prisutni, st.pracenje));
  if (k.deo) {
    gotovo = q ? G.deoNacrtan(e, q, k.deo) : null;
    if (gotovo && k.bezViskaU) {
      const [ax, ay, bx, by] = k.bezViskaU, t = 0.5;
      const u = (x, y) => x >= ax - t && x <= bx + t && y >= ay - t && y <= by + t;
      gotovo = !q.vidljive.suvisno.some((s) => !('cx' in s) && u(s.x1, s.y1) && u(s.x2, s.y2));
    }
  }
  const kako = [k.unos ? tekstUnosa(k.unos) : '', k.kako || ''].filter(Boolean).join(' ');
  return { id: `k${i + 1}`, naslov: k.naslov, kako, posle: k.posle || '', autocad: k.autocad || '', gotovo, vezbanje: !!k.vezbanje, ...(upozorenje ? { upozorenje } : {}) };
}

/**
 * Koraci vezbe sa stanjem.
 * v: vezba; ocekivano: pogledi (kao za grader.oceni); rez: rezultat grader.oceni za sadasnji crtez (ili null: bez kvacica);
 * stanje: { jedinica?: 'mm', poslato?: boolean (ovaj crtez je kod profesora), ent?: objekti crteza, pracenje?: stanje iz
 *   pratiBrisanja; ent i pracenje daju kvacicu "jednim okvirom" u vezbi izbora V18 }.
 * Vraca [{ id, naslov, kako, posle?, autocad, gotovo: true | false | null, vezbanje?, upozorenje? }]; gotovo = null: korak nema proveru.
 */
function koraciVezbe(v, ocekivano, rez, stanje) {
  const st = stanje || {}, jed = st.jedinica || (v && v.jedinica) || 'mm';
  const q = (ime) => (rez && rez.pogledi ? rez.pogledi[ime] : null);
  const out = [];
  const okv = { prisutni: st.ent ? new Set(st.ent.map((x) => x.id)) : null, pracenje: st.pracenje };
  if (v && v.ravna) (v.koraci || []).forEach((k, i) => out.push(korakRavne(k, i, ocekivano.nacrt, q('nacrt'), okv)));
  else for (const ime of POGLEDI) out.push(...koraciPogleda(ime, ocekivano[ime], q(ime), jed));
  const nacrtano = !!rez && POGLEDI.some((ime) => q(ime) && !q(ime).prazan);
  const bezViska = !!rez && POGLEDI.every((ime) => !q(ime) || G.TIPOVI.every((t) => q(ime)[t].suvisno.length === 0));
  out.push({ id: 'visak', naslov: 'Bez viška',
    kako: 'Duple, predugačke i probne linije su višak i skidaju poene. Izaberi ih klikom ili okvirom (nadesno Window, nalevo Crossing), pa `E` ↵ ili taster Delete. Pomoćne prave (`XL`) se ne ocenjuju.',
    autocad: 'Isto: izbor klikom ili okvirom, pa `E` ↵ ili Delete.', gotovo: rez ? nacrtano && bezViska : null });
  out.push({ id: 'proveri', naslov: 'Proveri: 100 / 100',
    kako: 'Dugme Proveri gore. Crveno isprekidano nedostaje, narandžasto je višak, ljubičasto je na pogrešnom sloju. Popravi, pa ponovo Proveri.',
    autocad: 'Dugmeta Proveri nema: meru proveravaš komandom `DI` ↵ (DIST) i klikom na dva temena.', gotovo: rez ? !!rez.tacno : null });
  out.push({ id: 'predaja', naslov: 'Pošalji profesoru',
    kako: 'Predaja → Pošalji profesoru, pa sačekaj „✓ Primljeno“. Možeš slati više puta; važi poslednja predaja.',
    autocad: '', gotovo: st.poslato == null ? null : !!st.poslato });
  return out;
}

module.exports = { koraciVezbe, novoPracenje, pratiBrisanja, stanjeOkvira, NAZIV_SMERA, tekstUnosa, konturaJePravougaonik, mnozina, SLOJEVI };
