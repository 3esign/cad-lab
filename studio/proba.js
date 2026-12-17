/* cad-lab studio — samoproba (ucitava se samo uz ?proba=1).
 * Kuca resenje vezbe kroz komandnu liniju kao student (LINE + apsolutne koordinate),
 * zatim proverava RECTANG/OFFSET/TRIM/UNDO i upisuje rezultat u #proba-rezultat. */
(function () {
  'use strict';
  const A = window.cadlabStudio, S = A.S;
  const rez = { koraci: [] };
  const ok = (ime, uslov, detalj) => rez.koraci.push({ ime, ok: !!uslov, detalj });
  const izaberi = (grupa, vr) => document.querySelector(`[data-${grupa}="${vr}"]`).click();
  try {
    S.ent = []; S.undo = [];
    // 1) resenje kroz komandnu liniju, svaki pogled na svom mestu lista (metoda E)
    for (const pogled of ['nacrt', 'tlocrt', 'bokocrt']) {
      izaberi('pogled', pogled);
      const o = S.raspored[pogled];
      for (const tip of ['vidljive', 'nevidljive']) {
        izaberi('sloj', tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE');
        for (const s of S.ocekivano[pogled][tip]) {
          A.predaj('L'); A.predaj(`${s.x1 + o.x},${s.y1 + o.y}`); A.predaj(`@${s.x2 - s.x1},${s.y2 - s.y1}`); A.predaj('');
        }
        // krugovi (vezbe nivoa 5): CIRCLE centar + poluprecnik
        for (const l of (S.ocekivano[pogled].lukovi && S.ocekivano[pogled].lukovi[tip]) || []) {
          if (!('a' in l)) { A.predaj('C'); A.predaj(`${l.cx + o.x},${l.cy + o.y}`); A.predaj(String(l.r)); continue; }
          // luk zaobljenja (V16): ARC Centar, pocetak, kraj (CCW)
          const t = (u) => `${l.cx + o.x + l.r * Math.cos(u)},${l.cy + o.y + l.r * Math.sin(u)}`;
          A.predaj('A'); A.predaj('C'); A.predaj(`${l.cx + o.x},${l.cy + o.y}`); A.predaj(t(l.a)); A.predaj(t(l.b));
        }
      }
      // ose valjaka i rupa: sloj OSE (dugme Ose)
      if ((S.ocekivano[pogled].ose || []).length) izaberi('sloj', 'OSE');
      for (const s of S.ocekivano[pogled].ose || []) { A.predaj('L'); A.predaj(`${s.x1 + o.x},${s.y1 + o.y}`); A.predaj(`@${s.x2 - s.x1},${s.y2 - s.y1}`); A.predaj(''); }
    }
    const r = A.oceni();
    ok('resenje kucano kroz komandnu liniju = 100', r.poeni === 100 && r.tacno, { poeni: r.poeni, linija: S.ent.length });
    // 1b) vezba sa krugom: bez jednog kruga ocena pada; vezba bez kruga: u resenju nema krugova
    const trazeKrug = ['nacrt', 'tlocrt', 'bokocrt'].some((p) => S.ocekivano[p].lukovi && S.ocekivano[p].lukovi.vidljive.length + S.ocekivano[p].lukovi.nevidljive.length > 0);
    const kr = S.ent.filter((e) => e.type === 'CIRCLE');
    let rk = null;
    if (trazeKrug && kr.length) { const ceo = S.ent; S.ent = ceo.filter((e) => e !== kr[0]); rk = A.oceni(); S.ent = ceo; }
    ok('nedostaje krug -> ocena pada (vezba bez kruga: nema krugova)', trazeKrug ? !!rk && rk.poeni < 100 && !rk.tacno : kr.length === 0, { krugova: kr.length, poeni: rk && rk.poeni });
    // 1c) vezba sa osom: bez jedne ose ili osa na sloju Vidljive -> ocena pada; vezba bez ose: na sloju OSE nema nicega
    const trazeOsu = ['nacrt', 'tlocrt', 'bokocrt'].some((p) => (S.ocekivano[p].ose || []).length > 0);
    const ose = S.ent.filter((e) => e.layer === 'OSE');
    let ro = null, rs = null;
    if (trazeOsu && ose.length) { const ceo = S.ent; S.ent = ceo.filter((e) => e !== ose[0]); ro = A.oceni(); S.ent = ceo.map((e) => (e === ose[0] ? { ...e, layer: 'VIDLJIVE' } : e)); rs = A.oceni(); S.ent = ceo; }
    ok('nedostaje osa ili je na sloju Vidljive -> ocena pada (vezba bez ose: nema osa)', trazeOsu ? !!ro && ro.poeni < 100 && !ro.tacno && rs.poeni < 100 && !rs.tacno : ose.length === 0, { osa: ose.length, bez: ro && ro.poeni, vidljiva: rs && rs.poeni });
    // 1e) ose iz komandi (F14): ose se brisu i postavljaju dugmadima Centar (CENTERMARK na krug) i Osa (CENTERLINE na
    //     dve paralelne ivice simetricne oko ose); prepust 3,5 mm je u dozvoljenih 2-5, pa je ocena opet 100
    if (trazeOsu) {
      const pre = S.ent; S.ent = pre.filter((e) => e.layer !== 'OSE');
      const bl = (a, b) => Math.abs(a - b) < 1e-6;
      let cm = 0, cl = 0;
      for (const pogled of ['nacrt', 'tlocrt', 'bokocrt']) {
        const o = S.raspored[pogled], ose = S.ocekivano[pogled].ose || [];
        if (pogled === 'tlocrt') {
          for (const a of ose.filter((s) => bl(s.y1, s.y2))) {   // jedan krst po vodoravnoj osi
            const cx = (a.x1 + a.x2) / 2 + o.x, cy = a.y1 + o.y, r = Math.abs(a.x2 - a.x1) / 2 - 2;
            const k = S.ent.find((e) => e.pogled === pogled && (e.type === 'CIRCLE' || e.type === 'ARC') && bl(e.center.x, cx) && bl(e.center.y, cy) && bl(e.r, r));
            if (!k) continue;
            const u = k.type === 'ARC' ? (k.startAngle + ((k.endAngle - k.startAngle + 360) % 360) / 2) * Math.PI / 180 : Math.PI / 4;
            document.querySelector('[data-k="CENTERMARK"]').click(); A.predaj(`${cx + r * Math.cos(u)},${cy + r * Math.sin(u)}`); A.predaj(''); cm++;
          }
          continue;
        }
        for (const a of ose) {
          const x0 = a.x1 + o.x, y0 = Math.min(a.y1, a.y2) + o.y + 2, y1 = Math.max(a.y1, a.y2) + o.y - 2;
          const usp = S.ent.filter((e) => e.pogled === pogled && e.type === 'LINE' && bl(e.p1.x, e.p2.x));
          let par = null;
          for (const l of usp) {
            const d = x0 - l.p1.x, m = d > 1e-6 && usp.find((q) => bl(q.p1.x - x0, d));
            if (!m) continue;
            const ys = [l.p1.y, l.p2.y, m.p1.y, m.p2.y];
            if (bl(Math.min(...ys), y0) && bl(Math.max(...ys), y1) && (!par || d > x0 - par[0].p1.x)) par = [l, m];
          }
          if (!par) continue;
          document.querySelector('[data-k="CENTERLINE"]').click();
          for (const e of par) A.predaj(`${e.p1.x},${(e.p1.y + e.p2.y) / 2}`);
          cl++;
        }
      }
      const nove = S.ent.filter((e) => e.layer === 'OSE'), rc = A.oceni();
      ok('ose dugmadima Centar (CM) i Osa (CL), sloj OSE, prepust 3,5 mm -> ocena 100', rc.poeni === 100 && rc.tacno && cm > 0 && cl > 0 && nove.every((e) => e.type === 'LINE'),
        { cm, cl, osa: nove.length, poeni: rc.poeni, tacno: rc.tacno });
      S.ent = pre;
    }
    // 1d) kote (DLI): sirina i visina nacrta izmedju krajnjih temena konture, crtane kao kod studenta; vezane, mera tacna
    const rn = S.raspored.nacrt, tem = S.ocekivano.nacrt.vidljive.flatMap((s) => [{ x: s.x1 + rn.x, y: s.y1 + rn.y }, { x: s.x2 + rn.x, y: s.y2 + rn.y }]);
    const kraj = (f, g) => tem.reduce((a, b) => (f(b) < f(a) || (f(b) === f(a) && g(b) < g(a)) ? b : a));
    const lv = kraj((p) => p.x, (p) => -p.y), dv = kraj((p) => -p.x, (p) => -p.y), dl = kraj((p) => p.y, (p) => -p.x), gr = kraj((p) => -p.y, (p) => -p.x);
    const preKota = S.ent.length;
    A.predaj('DLI'); A.predaj(`${lv.x},${lv.y}`); A.predaj(`${dv.x},${dv.y}`); A.predaj(`${(lv.x + dv.x) / 2},${Math.max(lv.y, dv.y) + 10}`);
    A.predaj('DLI'); A.predaj(`${dl.x},${dl.y}`); A.predaj(`${gr.x},${gr.y}`); A.predaj(`${Math.max(dl.x, gr.x) + 10},${(dl.y + gr.y) / 2}`);
    const koteProbe = S.ent.slice(preKota); A.koteProbe = koteProbe;   // i na snimak ekrana
    window.dispatchEvent(new Event('resize'));   // crtanje kote na platnu (strelice, tekst) bez izuzetka
    const ok1 = A.oceniKote();
    ok('DLI: dve kote vezane za konturu, mere = sirina i visina nacrta, sloj KOTE', koteProbe.length === 2 && koteProbe.every((e) => e.type === 'DIMENSION' && e.layer === 'KOTE')
      && !!ok1 && ok1.kota === 2 && !ok1.greske.some((g) => /nije vezana|prepisan/.test(g)) && A.oceni().poeni === 100,
      { kota: koteProbe.length, greske: ok1 && ok1.greske, sirina: S.ocekivano.nacrt.sirina, visina: S.ocekivano.nacrt.visina });
    S.ent = S.ent.slice(0, preKota);
    // 2) jedna linija manje -> manje od 100 i tacno=false
    const kopija = S.ent.slice(); S.ent.pop();
    const r2 = A.oceni();
    ok('nedostaje linija -> ocena pada', r2.poeni < 100 && !r2.tacno, { poeni: r2.poeni });
    S.ent = kopija;
    // 2b) suvisan krug u nacrtu resenja -> ocena pada za obim kruga; UNDO vraca 100
    S.ent = kopija.slice();   // krug ide u kopiju, resenje ostaje cisto za predaju
    izaberi('pogled', 'nacrt'); izaberi('sloj', 'VIDLJIVE');
    const on = S.raspored.nacrt;
    A.predaj('C'); A.predaj(`${on.x + 5},${on.y + 5}`); A.predaj('2');
    const r3 = A.oceni();
    A.predaj('U');
    const r4 = A.oceni();
    ok('suvisan krug -> ocena pada, UNDO -> 100', r3.poeni < 100 && !r3.tacno && Math.abs(r3.visak - 4 * Math.PI) < 0.01 && r4.poeni === 100 && S.ent.filter((e) => e.type === 'CIRCLE').length === kr.length, { poeni: r3.poeni, visak: r3.visak, posle: r4.poeni });
    S.ent = kopija;
    // 3) RECTANG + OFFSET + TRIM + UNDO na praznom crtezu
    S.ent = []; S.undo = []; izaberi('sloj', 'VIDLJIVE'); izaberi('pogled', 'nacrt');
    A.predaj('REC'); A.predaj('0,0'); A.predaj('@40,20');
    ok('RECTANG daje 4 linije', S.ent.length === 4, { n: S.ent.length });
    A.predaj('O'); A.predaj('5');
    A.tacka({ x: 20, y: 0 }, 'proba');      // donja ivica
    A.tacka({ x: 20, y: 10 }, 'proba');     // strana: gore
    A.predaj('');
    const nova = S.ent.find((e) => Math.abs(e.p1.y - 5) < 1e-9 && Math.abs(e.p2.y - 5) < 1e-9);
    ok('OFFSET 5 ka unutra daje liniju na y=5', !!nova && S.ent.length === 5, { n: S.ent.length });
    A.predaj('L'); A.predaj('10,-5'); A.predaj('@0,30'); A.predaj('');   // vertikala sece offset liniju u (10,5)
    A.predaj('TR'); A.tacka({ x: 7, y: 5 }, 'proba'); A.predaj('');     // odseci levi deo offset linije
    const ods = S.ent.find((e) => Math.abs(e.p1.y - 5) < 1e-9 && Math.abs(e.p2.y - 5) < 1e-9);
    ok('TRIM odseca deo do preseka (10,5)', ods && Math.min(ods.p1.x, ods.p2.x) === 10 && Math.max(ods.p1.x, ods.p2.x) === 40, ods);
    A.predaj('U');
    const vr = S.ent.find((e) => Math.abs(e.p1.y - 5) < 1e-9 && Math.abs(e.p2.y - 5) < 1e-9);
    ok('UNDO vraca celu offset liniju', S.ent.length === 6 && vr && Math.min(vr.p1.x, vr.p2.x) === 0, { n: S.ent.length });
    A.predaj('L'); A.predaj('0,0'); A.predaj('@10<90'); A.predaj('');
    const pol = S.ent[S.ent.length - 1];
    ok('polarni unos @10<90', Math.abs(pol.p2.x) < 1e-9 && Math.abs(pol.p2.y - 10) < 1e-9, pol.p2);
    // COPY, MIRROR i ARRAY kroz komandnu liniju i klik na objekat
    S.ent = []; S.undo = [];
    A.predaj('L'); A.predaj('0,0'); A.predaj('@10,0'); A.predaj('');
    A.predaj('CO'); A.tacka({ x: 5, y: 0 }, 'proba'); A.predaj(''); A.predaj('0,0'); A.predaj('@0,20'); A.predaj('');
    A.predaj('MI'); A.tacka({ x: 5, y: 20 }, 'proba'); A.predaj(''); A.predaj('30,0'); A.predaj('@0,10'); A.predaj('');
    A.predaj('AR'); A.tacka({ x: 5, y: 0 }, 'proba'); A.predaj(''); A.predaj('R'); A.predaj('3'); A.predaj('1'); A.predaj('15');
    const mca = S.ent.map((e) => `${Math.min(e.p1.x, e.p2.x)}-${Math.max(e.p1.x, e.p2.x)}@${e.p1.y}`).sort().join(' ');
    ok('COPY, MIRROR i ARRAY daju linije na tacnim mestima', mca === '0-10@0 0-10@20 15-25@0 30-40@0 50-60@20' && !S.kom, { mca });
    // XLINE + TRIM (prava -> zraci -> ivica) i izbor prozorom (sleva nadesno ceo objekat, zdesna nalevo presecanje)
    S.ent = []; S.undo = [];
    A.predaj('L'); A.predaj('0,0'); A.predaj('@40,0'); A.predaj(''); A.predaj('L'); A.predaj('0,30'); A.predaj('@40,0'); A.predaj('');
    A.predaj('XL'); A.predaj('V'); A.predaj('15,10'); A.predaj('');
    A.predaj('TR'); A.tacka({ x: 15, y: 40 }, 'proba'); A.tacka({ x: 15, y: -10 }, 'proba'); A.predaj('');
    const tipovi = S.ent.map((e) => e.type).sort().join();
    const ivica = S.ent.find((e) => e.type === 'LINE' && e.p1.x === 15 && e.p2.x === 15);
    A.predaj('M'); A.tacka({ x: -20, y: -20 }, 'proba'); A.tacka({ x: 45, y: 5 }, 'proba');
    const prozorom = S.kom.izbor.length;
    A.tacka({ x: 25, y: 50 }, 'proba'); A.tacka({ x: 10, y: 25 }, 'proba');
    const presecanjem = S.kom.izbor.length;
    A.predaj('');
    ok('XLINE + dva TRIM-a daju ivicu 0..30; prozor bira 1, presecanje jos 2', tipovi === 'LINE,LINE,LINE' && ivica && Math.min(ivica.p1.y, ivica.p2.y) === 0 && Math.max(ivica.p1.y, ivica.p2.y) === 30
      && prozorom === 1 && presecanjem === 3, { tipovi, prozorom, presecanjem });
    A.predaj('');
    // CIRCLE i ARC: krug, precnik linijom, TRIM kruga u polukrug, luk kroz tri tacke, OFFSET luka spolja
    S.ent = []; S.undo = [];
    A.predaj('C'); A.predaj('50,50'); A.predaj('20');
    A.predaj('L'); A.predaj('20,50'); A.predaj('@60,0'); A.predaj('');
    A.predaj('TR'); A.tacka({ x: 50, y: 30 }, 'proba'); A.predaj('');
    A.predaj('A'); A.predaj('0,0'); A.predaj('10,10'); A.predaj('20,0');
    A.predaj('O'); A.predaj('5'); A.tacka({ x: 50, y: 70 }, 'proba'); A.tacka({ x: 50, y: 80 }, 'proba'); A.predaj('');
    const lk = S.ent.filter((e) => e.type === 'ARC').map((e) => `${e.center.x},${e.center.y} r${e.r} ${(e.startAngle * 180 / Math.PI).toFixed(0)}-${(e.endAngle * 180 / Math.PI).toFixed(0)}`).join(' | ');
    ok('CIRCLE + TRIM daju polukrug, ARC kroz tri tacke, OFFSET luka spolja', lk === '50,50 r20 0-180 | 10,0 r10 0-180 | 50,50 r25 0-180' && !S.ent.some((e) => e.type === 'CIRCLE') && !S.kom, { lk });
    // FILLET i CHAMFER: ugao pravougaonika zaobljen (R 5), drugi zakosen (D 3), razmaknute linije spojene FILLET-om 0
    S.ent = []; S.undo = [];
    A.predaj('REC'); A.predaj('0,0'); A.predaj('@40,20');
    A.predaj('F'); A.predaj('R'); A.predaj('5'); A.tacka({ x: 20, y: 0 }, 'proba'); A.tacka({ x: 40, y: 10 }, 'proba');
    A.predaj('CHA'); A.predaj('D'); A.predaj('3'); A.predaj(''); A.tacka({ x: 20, y: 20 }, 'proba'); A.tacka({ x: 0, y: 10 }, 'proba');
    A.predaj('L'); A.predaj('60,0'); A.predaj('@20,0'); A.predaj(''); A.predaj('L'); A.predaj('90,5'); A.predaj('@0,15'); A.predaj('');
    A.predaj('F'); A.predaj('R'); A.predaj('0'); A.tacka({ x: 70, y: 0 }, 'proba'); A.tacka({ x: 90, y: 12 }, 'proba');
    const fc = S.ent.map((e) => (e.type === 'ARC' ? `luk ${e.center.x},${e.center.y} r${e.r}` : `${e.p1.x},${e.p1.y}-${e.p2.x},${e.p2.y}`)).sort().join(' | ');
    const fcOcek = ['0,0-35,0', '40,5-40,20', '40,20-3,20', '0,17-0,0', 'luk 35,5 r5', '3,20-0,17', '60,0-90,0', '90,0-90,20'].sort().join(' | ');
    ok('FILLET R 5, CHAMFER D 3 i FILLET 0 (spaja razmaknute linije) kroz komandnu liniju i klik', fc === fcOcek && !S.kom, { fc });
    // 4) .cadpack sastavljen u pregledacu (resenje vraceno) prolazi proveru istim modulom
    S.ent = kopija.concat(koteProbe);
    // F21: zaglavlje na platnu — isti okvir sa poljima kao blok ZAGLAVLJE u crtez.dxf (jedan izvor: zaglavljeGeometrija)
    const zg = A.zaglavlje();
    const zxs = [], zys = [];
    for (const e of S.ent) {
      if (e.center && typeof e.r === 'number') { zxs.push(e.center.x - e.r); zys.push(e.center.y - e.r); }
      for (const kk of ['p1', 'p2']) if (e[kk]) { zxs.push(e[kk].x); zys.push(e[kk].y); }
      for (const v of e.vertices || []) { zxs.push(v.x); zys.push(v.y); }
      if (e.kota) for (const kk of ['d13', 'd14', 'd15']) if (e.kota[kk]) { zxs.push(e.kota[kk].x); zys.push(e.kota[kk].y); }
    }
    ok('zaglavlje na platnu: polja IME/INDEKS/VEZBA, okvir ispod najnize tacke crteza, levo poravnato',
      zg.polja.map((p) => p.oznaka).join() === 'IME,INDEKS,VEZBA' && zg.polja[1].vrednost === S.indeks.trim() && zg.polja[2].vrednost === S.vezba
        && Math.abs(zg.baza.x - Math.min(...zxs)) < 1e-9 && Math.abs(zg.baza.y - (Math.min(...zys) - 15 - zg.visina)) < 1e-9,
      { baza: zg.baza, polja: zg.polja.map((p) => `${p.oznaka}=${p.vrednost}`) });
    A.okvirCrtanja();   // zaglavlje se crta na platnu bez izuzetka
    const pk = A.paket();
    const pr = window.cadlab.require('predaja/cadpack.js').proveri(pk.tekst);
    ok('.cadpack: SHA-256 i ponovna ocena = 100', pr.ispravan && pr.ocena.poeni === 100 && pk.paket.manifest.delovi.length === 3, { greske: pr.greske, poeni: pr.ocena && pr.ocena.poeni });
    const cj = JSON.parse(pk.paket.delovi['crtez.json']);
    ok('F21 .cadpack: crtez.json nosi zaglavlje, crtez.dxf blok ZAGLAVLJE (isti INDEKS/VEZBA), zaglavlje nije crtez — proveri i dalje 100',
      !!cj.zaglavlje && cj.zaglavlje.polja.map((p) => p.oznaka).join() === 'IME,INDEKS,VEZBA' && cj.zaglavlje.polja[1].vrednost === S.indeks.trim()
        && !cj.entiteti.some((e) => e.type === 'INSERT' || e.type === 'ATTRIB') && !!pr.zaglavlje && pr.zaglavlje.blok === 'ZAGLAVLJE'
        && pr.zaglavlje.polja.INDEKS === S.indeks.trim() && pr.zaglavlje.polja.VEZBA === S.vezba && pr.ispravan && pr.ocena.poeni === 100,
      { zaglavlje: pr.zaglavlje, greske: pr.greske });
    ok('.cadpack nosi 2 kote; proveri ih ponovo ocenjuje kao studio', !!pr.kote && pr.kote.kota === 2 && pk.paket.manifest.ocena_studija.kote.poeni === pr.kote.poeni, { kote: pr.kote && pr.kote.poeni });
    // F23: klik na polje IME zaglavlja na platnu otvara inline upis; Enter upisuje ime u stanje crteza,
    // a .cadpack ga nosi i u crtez.json (zaglavlje.polja IME) i u ATTRIB IME u crtez.dxf (kao EATTEDIT u AutoCAD-u)
    const imeF23 = `Student ${S.vezba} F23`;
    const rIme = A.poljeNaEkranu('IME');
    let klikOk = false;
    if (rIme) {
      const pl = document.getElementById('platno'), b = pl.getBoundingClientRect();
      const cx = b.left + rIme.x + rIme.sirina / 2, cy = b.top + rIme.y + rIme.visina / 2;
      pl.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, button: 0, pointerType: 'mouse', bubbles: true }));
      pl.dispatchEvent(new PointerEvent('pointerup', { clientX: cx, clientY: cy, button: 0, pointerType: 'mouse', bubbles: true }));
      const ed = document.getElementById('imeUredjivac');
      klikOk = !!ed;
      if (ed) { ed.value = imeF23; ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
    }
    ok('F23 klik na IME polje zaglavlja otvara inline upis; Enter upisuje ime i zatvara upis',
      klikOk && !document.getElementById('imeUredjivac') && S.ime === imeF23, { klikOk, ime: S.ime });
    const sacuvan = JSON.parse(localStorage.getItem(A.kljuc('crtez')) || '{}');
    ok('F23 ime se cuva u stanju crteza (sacuvani crtez + cadlab.ime)', sacuvan.ime === imeF23 && localStorage.getItem('cadlab.ime') === imeF23, { sacuvanIme: sacuvan.ime });
    ok('F23 zaglavlje na platnu sada crta i vrednost IME', A.zaglavlje().polja[0].vrednost === imeF23, { polja: A.zaglavlje().polja.map((p) => `${p.oznaka}=${p.vrednost}`) });
    A.okvirCrtanja();
    const pk2 = A.paket();
    const pr2 = window.cadlab.require('predaja/cadpack.js').proveri(pk2.tekst);
    const cj2 = JSON.parse(pk2.paket.delovi['crtez.json']);
    ok('F23 .cadpack: crtez.json zaglavlje IME i ATTRIB IME u crtez.dxf nose ime; hesovi delova drze; proveri = ispravan 100',
      cj2.zaglavlje.polja[0].vrednost === imeF23 && !!pr2.zaglavlje && pr2.zaglavlje.polja.IME === imeF23
        && pr2.zaglavlje.polja.INDEKS === S.indeks.trim() && pr2.ispravan && pr2.ocena.poeni === 100 && pk2.paket.manifest.delovi.length === 3,
      { zaglavlje: pr2.zaglavlje, greske: pr2.greske, poeni: pr2.ocena && pr2.ocena.poeni });
    rez.cadpack = pk2.tekst;
    const dn = localStorage.getItem(A.kljuc('dnevnik')) || '';
    const redovi = dn.trim().split('\n').filter(Boolean).map((x) => JSON.parse(x));
    ok('dnevnik poteza belezi linije i unos', redovi.some((x) => x.ev === 'linija') && redovi.some((x) => x.ev === 'unos'), { redova: redovi.length });
    // 5) Na telefon: QR trenutnog linka (indeks + vezba); e2e ga dekodira nezavisnim dekoderom
    document.getElementById('naTelefon').click();
    const qsvg = document.querySelector('#telefonQr svg');
    ok('Na telefon: QR nacrtan i polje vidljivo', !!qsvg && !document.getElementById('telefonPolje').hidden);
    rez.telefonQr = qsvg ? qsvg.outerHTML : '';
    rez.telefonUrl = location.origin + location.pathname + '?indeks=' + encodeURIComponent(S.indeks.trim()).replace(/%2F/gi, '/') + '&vezba=' + S.vezba;
  } catch (e) { rez.greska = String(e && e.stack || e); }
  // 6) mis nad platnom: gumena linija (LINE, RECTANG, MOVE) i snap se crtaju bez greske.
  //    Okvir se crta sinhrono (A.okvirCrtanja), jer headless pregledac ne izvrsava requestAnimationFrame.
  try {
    const resenje = S.ent, undo = S.undo;
    S.ent = resenje.slice(); S.undo = [];
    const platno = document.getElementById('platno'), b = platno.getBoundingClientRect();
    const mis = (dx, dy) => { platno.dispatchEvent(new PointerEvent('pointermove', { clientX: b.left + b.width / 2 + dx, clientY: b.top + b.height / 2 + dy, pointerType: 'mouse', bubbles: true })); A.okvirCrtanja(); };
    const e0 = S.ent[0], duzi = [];
    A.predaj('L'); A.predaj(`${e0.p1.x},${e0.p1.y}`); mis(30, -20); duzi.push(A.pregled(S.kursor).length);
    A.predaj(''); A.predaj('REC'); A.predaj('0,0'); mis(40, 10); duzi.push(A.pregled(S.kursor).length);
    A.predaj('M'); A.tacka({ x: (e0.p1.x + e0.p2.x) / 2, y: (e0.p1.y + e0.p2.y) / 2 }, 'proba'); A.predaj('');
    A.tacka(e0.p1, 'proba'); mis(25, 25); duzi.push(A.pregled(S.kursor).length);
    A.predaj('');
    const sredina = { x: (e0.p1.x + e0.p2.x) / 2, y: (e0.p1.y + e0.p2.y) / 2 }, n0 = S.ent.length;
    A.predaj('CO'); A.tacka(sredina, 'proba'); A.predaj(''); A.tacka(e0.p1, 'proba'); mis(-25, 15); duzi.push(A.pregled(S.kursor).length); A.predaj('');
    A.predaj('MI'); A.tacka(sredina, 'proba'); A.predaj(''); A.tacka(e0.p1, 'proba'); mis(20, -30); duzi.push(A.pregled(S.kursor).length); A.predaj('');
    A.predaj('XL'); A.predaj('H'); mis(10, 10); duzi.push(A.pregled(S.kursor).length); A.predaj('');
    // gumeni krug (poluprecnik + bar 64 tetive) i luk kroz dve tacke i kursor
    A.predaj('C'); A.predaj('0,0'); mis(30, 0); const nk = A.pregled(S.kursor).length; duzi.push(nk > 64 ? 'krug' : nk); A.predaj('');
    A.predaj('A'); A.predaj('0,0'); A.predaj('10,10'); mis(-35, 25); const nl = A.pregled(S.kursor).length; duzi.push(nl > 10 ? 'luk' : nl); A.predaj('');
    // prozor izbora: ugao u praznom delu pogleda, pa kursor levo (presecanje) i desno (prozor)
    const q0 = { x: S.view.vx - 5000 / S.view.s, y: S.view.vy };   // daleko levo, u praznom
    A.predaj('M'); A.tacka(q0, 'proba'); mis(-40, 30); A.okvirCrtanja();
    const pr = A.prozor(S.kursor), pr2 = A.prozor({ x: q0.x - 1, y: q0.y });
    A.predaj('');   // Enter dok prozor ceka: nista izabrano, MOVE se zavrsava
    const prozori = [pr && pr.presecanje, pr2 && pr2.presecanje].join();
    ok('mis: gumena linija LINE/RECTANG/MOVE/COPY/MIRROR/XLINE/CIRCLE/ARC, prozor izbora i snap se crtaju', S.imaKursor && duzi.join() === '1,4,1,1,2,1,krug,luk' && prozori === 'false,true' && S.ent.length === n0 && !S.kom, { duzi, prozori });
    S.ent = resenje; S.undo = undo;
    // F34: nedelja 0 — PSVT:R upitnik (katalog/upitnik.js): ocena skora, poziv ispod praga, cuvanje u stanje studenta
    const UPp = window.cadlab.require('katalog/upitnik.js');
    const PSVTp = window.cadlab.require('katalog/psvt.js');
    const psvtPrethodno = localStorage.getItem(A.psvtKljuc());
    const sviTacni = UPp.PITANJA.map((q) => q.tacan);
    const r1 = A.psvtOceni(sviTacni);
    const pola = UPp.PITANJA.map((q, i) => (i % 2 === 0 ? q.tacan : (q.tacan + 1) % q.opcije.length));
    const r2 = A.psvtOceni(pola);
    const st = A.psvtStanje();
    ok('F34 nedelja 0: upitnik racuna skor i poziv (prag 70%), rezultat se cuva u stanje studenta',
      r1.ocena.skor === 1 && r1.poziv === false && r2.ocena.skor === 0.5 && r2.poziv === PSVTp.pozivURadionicu(0.5)
      && !!st && st.ocena.skor === r2.ocena.skor && JSON.stringify(st.odgovori) === JSON.stringify(pola)
      && !!A.nedelja0ZaPaket() && A.nedelja0ZaPaket().poziv === r2.poziv,
      { skor1: r1.ocena.skor, skor2: r2.ocena.skor, poziv2: r2.poziv, sacuvano: !!st });
    if (psvtPrethodno == null) localStorage.removeItem(A.psvtKljuc()); else localStorage.setItem(A.psvtKljuc(), psvtPrethodno);
    // F37 (cas 07.12.2026): platno prati svoju visinu, OFFSET nudi rastojanja dugmadima, dijalog predaje ima potvrdu i sklopljen dnevnik
    const el = (id) => document.getElementById(id);
    const pl = el('platno'), istEl = el('istorija'), dprP = window.devicePixelRatio || 1;
    const odnos = () => +(pl.clientHeight / (pl.height / dprP)).toFixed(3);
    const visPre = pl.clientHeight;
    istEl.style.height = '96px'; istEl.style.maxHeight = 'none';   // donji panel poraste, platno se smanji (kao kad stignu poruke i dugmad upita)
    A.okvirCrtanja();
    const visPosle = pl.clientHeight, odnosPosle = odnos();
    istEl.style.height = ''; istEl.style.maxHeight = ''; A.okvirCrtanja();
    ok('F37 platno: slika prati visinu platna kad donji panel poraste i kad se vrati (odnos 1, bez rastezanja)',
      visPosle < visPre && odnosPosle === 1 && odnos() === 1, { visPre, visPosle, odnosPosle, odnosKraj: odnos() });
    const resenje37 = S.ent, undo37 = S.undo;
    S.ent = []; S.undo = []; izaberi('sloj', 'VIDLJIVE'); izaberi('pogled', 'nacrt');
    A.predaj('REC'); A.predaj('0,0'); A.predaj('@40,20');
    A.pokreni('OFFSET');
    const dug1 = [...document.querySelectorAll('#opcije button')].map((b) => b.textContent);
    A.tacka({ x: 20, y: 0 }, 'proba');   // dodir platna pre rastojanja: nista se ne menja
    const cekaRastojanje = S.kom && S.kom.dist == null && S.ent.length === 4;
    [...document.querySelectorAll('#opcije button')].find((b) => b.textContent === '10').click();
    const izabrano = S.kom && S.kom.dist;
    A.tacka({ x: 20, y: 0 }, 'proba'); A.tacka({ x: 20, y: 10 }, 'proba'); A.predaj('');
    const naDeset = S.ent.some((e) => Math.abs(e.p1.y - 10) < 1e-9 && Math.abs(e.p2.y - 10) < 1e-9);
    A.pokreni('OFFSET');
    const prvo = document.querySelector('#opcije button');
    const natpis = prvo.textContent; prvo.click();
    const ponovljeno = S.kom && S.kom.dist; A.predaj('');
    ok('F37 OFFSET: rastojanje se bira dugmetom (bez kucanja), a „↵ 10“ ponavlja poslednje',
      dug1.length >= 5 && dug1.includes('10') && cekaRastojanje && izabrano === 10 && naDeset && natpis === '↵ 10' && ponovljeno === 10 && !S.kom,
      { dug1, izabrano, naDeset, natpis, ponovljeno });
    S.ent = resenje37; S.undo = undo37;
    el('btnDnevnik').click();
    const dl = el('dnevnikDlg'), det = el('dnevnikDet'), pv = el('potvrdaPrijema');
    const sklopljen = dl.open && !det.open && el('dnevnikTekst').textContent === '' && /^Dnevnik poteza \(\d+\)$/.test(el('dnevnikNaslov').textContent);
    const bezPotvrde = pv.hidden;   // nista nije poslato: nema potvrde
    A.prikaziPotvrdu({ broj: 7, vezba: S.vezba, indeks: S.indeks, vreme: '2026-12-07T13:42:00.000Z', sha256: 'abcdef0123456789' });
    const tekstPotvrde = pv.textContent;
    const ispredDugmadi = !!(pv.compareDocumentPosition(el('posaljiProfesoru')) & Node.DOCUMENT_POSITION_FOLLOWING)
      && !!(el('zatvoriDnevnik').compareDocumentPosition(det) & Node.DOCUMENT_POSITION_FOLLOWING);
    const vidljiva = !pv.hidden;
    pv.hidden = true; dl.close();
    ok('F37 predaja: dnevnik je sklopljen, potvrda „✓ Primljeno“ sa brojem predaje stoji iznad dugmadi, a dnevnik ispod njih',
      sklopljen && bezPotvrde && vidljiva && /✓ Primljeno/.test(tekstPotvrde) && /predaja br\. 7/.test(tekstPotvrde) && ispredDugmadi,
      { sklopljen, bezPotvrde, vidljiva, tekstPotvrde, ispredDugmadi });
    // F38: vizuelni prikaz razlike i mera u "Proveri", potpisCrteza sa Nedeljom 0 i zastita zumOkvir pri H=0
    const ent38 = S.ent.slice(), view38 = { ...S.view };
    const idxLin = S.ent.findIndex((e) => e.type === 'LINE' && e.pogled === 'nacrt' && e.layer === 'VIDLJIVE');
    if (idxLin >= 0) S.ent.splice(idxLin, 1);
    S.ent.push({ id: 'F38V', type: 'LINE', layer: 'VIDLJIVE', pogled: 'nacrt', p1: { x: 2, y: 2 }, p2: { x: 9, y: 7 } });
    el('btnProveri').click();
    A.okvirCrtanja();
    const raz38 = A.razlika(), ocEl = el('ocena'), cipEl = el('sakrijOznake');
    const imaNd = !!(raz38 && raz38.komadi.some((k) => k.vrsta === 'nedostaje'));
    const imaVk = !!(raz38 && raz38.komadi.some((k) => k.vrsta === 'visak'));
    const imaMere = /tvoj \d/.test(ocEl.textContent) && /očekivano \d/.test(ocEl.textContent);
    const imaLeg = !!ocEl.querySelector('[data-sakrij-oznake]') && cipEl.hidden;
    ocEl.click();   // zatvara karticu, oznake ostaju i cip se pokazuje
    const cipVidljiv = ocEl.hidden && !cipEl.hidden && !!A.razlika();
    cipEl.click();  // brise oznake i sakriva cip
    const cipUgasio = !A.razlika() && cipEl.hidden;
    S.ent = ent38;
    el('btnProveri').click();
    const tacnoBezOznaka = !A.razlika() && cipEl.hidden;
    ocEl.hidden = true;
    ok('F38 provera: razlika na platnu (nedostaje + višak), mere pogleda, zatvaranje ostavlja čip, Sakrij gasi oznake',
      imaNd && imaVk && imaMere && imaLeg && cipVidljiv && cipUgasio && tacnoBezOznaka,
      { imaNd, imaVk, imaMere, imaLeg, cipVidljiv, cipUgasio, tacnoBezOznaka });
    // F39: oznake vaze samo za provereni crtez. Pravi tok studenta: visak -> Proveri -> U (crtez opet vredi 100).
    //      Zatvorena kartica: oznake i cip nestaju uz poruku. Otvorena kartica: ostaje, ali kaze da je crtez menjan.
    const visak39 = () => { A.predaj('L'); A.predaj('2,2'); A.predaj('9,7'); A.predaj(''); };
    const n39 = S.ent.length;
    visak39();
    el('btnProveri').click(); ocEl.click();
    const pre39 = S.ent.length === n39 + 1 && !!A.razlika() && !cipEl.hidden && ocEl.hidden;
    A.ponisti();
    const posleU = S.ent.length === n39 && !A.razlika() && cipEl.hidden && A.oceni().poeni === 100;
    const porukaU = /oznake provere su uklonjene/.test(el('istorija').textContent);
    visak39();
    el('btnProveri').click();
    const otvorena = !ocEl.hidden && !!A.razlika() && !!ocEl.querySelector('.ocena-legenda') && !ocEl.querySelector('.ocena-zastarela');
    A.ponisti();
    const zastarela = !ocEl.hidden && !A.razlika() && cipEl.hidden && !!ocEl.querySelector('.ocena-zastarela')
      && !ocEl.querySelector('.ocena-legenda') && !!ocEl.querySelector('.poeni.stara');
    visak39();   // druga izmena ne dodaje drugo obavestenje
    const jednoObavestenje = ocEl.querySelectorAll('.ocena-zastarela').length === 1;
    A.ponisti();
    el('btnProveri').click();
    const sveza = S.ent.length === n39 && !ocEl.querySelector('.ocena-zastarela') && !ocEl.querySelector('.poeni.stara') && !A.razlika() && /100 \/ 100/.test(ocEl.textContent);
    ocEl.hidden = true;
    ok('F39 zastarele oznake: izmena crteža (komanda, U) briše oznake i čip; otvorena kartica kaže da je crtež menjan; nova provera je čista',
      pre39 && posleU && porukaU && otvorena && zastarela && jednoObavestenje && sveza,
      { pre39, posleU, porukaU, otvorena, zastarela, jednoObavestenje, sveza });
    // F40: (1) potvrda sa starim otiskom (bez nedelje 0; studio 07.12.2026 od 16:24 do 19:54) vazi za nemenjan crtez,
    //          a stvarna izmena crteza se i dalje vidi;
    //      (2) kad kartica ocene prekrije vise od petine platna, crtez sa oznakama staje u slobodan deo platna,
    //          inace se pogled ne dira;
    //      (3) objasnjenje u kartici je <details> i njegovo otvaranje ne zatvara karticu.
    const SLp = window.cadlab.require('predaja/slanje.js');
    const potvrdePre40 = localStorage.getItem(SLp.KLJUC_POTVRDA);
    localStorage.setItem(SLp.KLJUC_POTVRDA, JSON.stringify([{ broj: 9, vezba: S.vezba, indeks: S.indeks, vreme: '2026-12-07T16:00:00.000Z', sha256: 'abcdef0123456789', potpis: A.potpisCrtezaStari() }]));
    A.prikaziPotvrdu();
    const stariVazi = !pv.hidden && /✓ Primljeno/.test(pv.textContent) && A.potpisCrtezaStari() !== A.potpisCrteza();
    visak39();
    A.prikaziPotvrdu();
    const izmenaSeVidi = /Crtež je menjan/.test(pv.textContent);
    A.ponisti();
    if (potvrdePre40 == null) localStorage.removeItem(SLp.KLJUC_POTVRDA); else localStorage.setItem(SLp.KLJUC_POTVRDA, potvrdePre40);
    pv.hidden = true;
    visak39();
    Object.assign(S.view, { s: 1, vx: 500, vy: 500 });   // crtez je daleko van ekrana
    const pogledPre40 = JSON.stringify(S.view);
    el('btnProveri').click(); A.okvirCrtanja();
    const pw40 = pl.clientWidth, ph40 = pl.clientHeight;
    const prekriva = ocEl.offsetWidth * ocEl.offsetHeight >= 0.2 * pw40 * ph40, preko = ocEl.offsetWidth >= 0.7 * pw40;
    const E40 = (p) => ({ x: pw40 / 2 + (p.x - S.view.vx) * S.view.s, y: ph40 / 2 - (p.y - S.view.vy) * S.view.s });
    const slobodno = (q) => q.x >= 0 && q.y >= 0 && q.x <= pw40 && q.y <= ph40 && (preko ? q.y >= ocEl.offsetTop + ocEl.offsetHeight : q.x <= ocEl.offsetLeft);
    const kom40 = (A.razlika() || { komadi: [] }).komadi;
    const sveVidljivo = kom40.length > 0 && kom40.every((k) => 'cx' in k || (slobodno(E40({ x: k.x1, y: k.y1 })) && slobodno(E40({ x: k.x2, y: k.y2 }))));
    const uklapanje = prekriva ? sveVidljivo : JSON.stringify(S.view) === pogledPre40;
    const nap40 = ocEl.querySelector('details.ocena-napomena');
    const imaNapomenu = !!nap40 && /poredi/.test(nap40.textContent);
    if (nap40) nap40.querySelector('summary').click();
    const ostajeOtvorena = !ocEl.hidden;
    A.ponisti(); ocEl.hidden = true;
    Object.assign(S.view, view38);
    ok('F40: stari otisak predaje važi za nemenjan crtež; kartica ocene ne krije oznake (crtež staje u slobodan deo platna); objašnjenje ne zatvara karticu',
      stariVazi && izmenaSeVidi && uklapanje && imaNapomenu && ostajeOtvorena,
      { stariVazi, izmenaSeVidi, prekriva, preko, sveVidljivo, uklapanje, imaNapomenu, ostajeOtvorena, platno: [pw40, ph40], kartica: [ocEl.offsetWidth, ocEl.offsetHeight] });
    const psvtPre38 = localStorage.getItem(A.psvtKljuc());
    localStorage.removeItem(A.psvtKljuc());
    const potpisBez = A.potpisCrteza();
    A.psvtOceni(UPp.PITANJA.map((q) => q.tacan));
    const potpisSa = A.potpisCrteza();
    if (psvtPre38 == null) localStorage.removeItem(A.psvtKljuc()); else localStorage.setItem(A.psvtKljuc(), psvtPre38);
    pl.style.height = '0px';
    const visNula = pl.clientHeight;
    A.zumOkvir(0, 0, 50, 50);
    const sPriNuli = S.view.s;
    pl.style.height = '';
    A.okvirCrtanja();
    const sPosle = S.view.s;
    Object.assign(S.view, view38); A.okvirCrtanja();
    ok('F38 sitnice: potpisCrteza prati Nedelju 0; zumOkvir ne postavlja s=0 kad je platno nulte visine',
      potpisBez !== potpisSa && visNula === 0 && sPriNuli > 0 && isFinite(sPriNuli) && sPosle > 0 && isFinite(sPosle),
      { potpisBez, potpisSa, visNula, sPriNuli, sPosle });
    // F41: nazivi pogleda, uputstvo i isti zadatak za 91/26 i 91/2026
    const P41 = window.cadlab.require('katalog/projekcije.js');
    const dugmad41 = [...document.querySelectorAll('[data-pogled]')].map((b) => b.textContent.trim()).join('|');
    const dlg41 = document.getElementById('kakoDlg');
    document.getElementById('btnKako').click();
    const otvoren41 = dlg41.open, tekst41 = dlg41.textContent;
    document.getElementById('zatvoriKako').click();
    const v41 = S.v && !S.v.ravna ? S.v : null;
    const isti41 = !v41 || JSON.stringify(P41.parametriZa(v41, '91/2026')) === JSON.stringify(P41.parametriZa(v41, '91/26'));
    ok('F41: dugmad pogleda Prednji izgled / Osnova / Bočni izgled; Uputstvo se otvara i zatvara; isti zadatak za 91/26 i 91/2026',
      dugmad41 === 'Prednji izgled|Osnova|Bočni izgled' && otvoren41 && !dlg41.open && /Pre crtanja izaberi pogled/.test(tekst41) && /broj\/godina/.test(tekst41) && isti41 && P41.kljucIndeksa('091/2026') === '91/26',
      { dugmad41, otvoren41, zatvoren: !dlg41.open, isti41 });
    // F42: predaja koja ceka slanje (nema veze ili server ne radi) vidi se u dijalogu i na dugmetu Predaja;
    //      poruka je na srpskom; kad red nije prazan a prijava je istekla, student se poziva na ponovnu prijavu
    const red42 = localStorage.getItem(SLp.KLJUC_REDA), prijava42 = localStorage.getItem(SLp.KLJUC_PRIJAVE);
    const ck42 = el('cekaSlanje'), bd42 = el('btnDnevnik');
    localStorage.setItem(SLp.KLJUC_PRIJAVE, JSON.stringify({ tim: 'T00', indeks: S.indeks, token: 'proba-f42', u_timu: true }));
    localStorage.setItem(SLp.KLJUC_REDA, JSON.stringify({ [SLp.kljucIndeksa(S.indeks) + '|' + S.vezba]: { tekst: '{}', vezba: S.vezba, vreme: '2026-12-07T20:05:00.000Z', potpis: A.potpisCrteza() } }));
    A.osveziRed();
    const vidi42 = !ck42.hidden && /Čeka slanje/.test(ck42.textContent) && ck42.textContent.includes(S.vezba) && bd42.classList.contains('ceka') && A.stavkeReda().length === 1 && !/menjao/.test(ck42.textContent);
    visak39(); A.osveziRed();
    const menjan42 = /Crtež si posle toga menjao/.test(ck42.textContent);
    A.ponisti();
    localStorage.removeItem(SLp.KLJUC_PRIJAVE); A.osveziRed();
    const bezPrijave42 = !ck42.hidden && /prijava je istekla/.test(ck42.textContent) && A.stavkeReda().length === 0;
    localStorage.removeItem(SLp.KLJUC_REDA); A.osveziRed();
    const prazno42 = ck42.hidden && !bd42.classList.contains('ceka');
    if (red42 != null) localStorage.setItem(SLp.KLJUC_REDA, red42);
    if (prijava42 != null) localStorage.setItem(SLp.KLJUC_PRIJAVE, prijava42);
    A.osveziRed();
    const poruke42 = [SLp.porukaCekanja(false), SLp.porukaCekanja(true), SLp.porukaCekanja(false, false)];
    const srpski42 = /^Nema interneta. Crtež je sačuvan/.test(poruke42[0]) && /^Server profesora trenutno nije dostupan. Crtež je sačuvan/.test(poruke42[1]) && /nije mogao da se sačuva/.test(poruke42[2]) && poruke42.every((t) => !/fetch|failed|error/i.test(t));
    ok('F42: predaja koja čeka slanje se vidi u dijalogu i na dugmetu Predaja (i kad je crtež posle menjan ili prijava istekla); poruka je na srpskom',
      vidi42 && menjan42 && bezPrijave42 && prazno42 && srpski42 && SLp.privremena({ kod: 'MREZA' }) && !SLp.privremena({ kod: 'DRUGI_INDEKS', status: 409 }),
      { vidi42, menjan42, bezPrijave42, prazno42, srpski42, tekst: ck42.textContent });
    // F43: rucno slanje sa isteklom prijavom: poruka kaze da crtez ceka i da se salje sam posle prijave (modul slanja u paketu studija)
    const p43 = [SLp.porukaIsteklePrijave(), SLp.porukaIsteklePrijave(false)];
    ok('F43: istekla prijava pri ručnom slanju — crtež čeka u redu i šalje se sam posle ponovne prijave (poruka)',
      /^Prijava je istekla. Crtež je sačuvan na ovom uređaju i čeka slanje: prijavi se ponovo i predaja se šalje sama/.test(p43[0]) && /nije mogao da se sačuva/.test(p43[1]) && !/šalje sama/.test(p43[1]),
      { p43 });
    // F44: red se vodi po studentu (paket pod "91/26" pripada i prijavi "91/2026"); dijalog Uputstvo vodi na celu stranicu uputstva
    const red44 = { '91/26|V01': { tekst: '{}', vezba: 'V01', vreme: '2026-12-07T21:00:00.000Z' }, '91/25|V01': { tekst: '{}', vezba: 'V01' } };
    const st44 = SLp.stavkeStudenta(red44, '91/2026').map((x) => x.kljuc).join(), link44 = el('celoUputstvo');
    ok('F44: paket u redu pripada studentu bez obzira na zapis indeksa; dugme „Celo uputstvo“ vodi na uputstvo.html',
      st44 === '91/26|V01' && SLp.kljuceviStudenta(red44, '091/26', 'V01').join() === '91/26|V01' && SLp.stavkeStudenta(red44, '91').length === 0 && !!link44 && link44.getAttribute('href') === 'uputstvo.html' && link44.textContent === 'Celo uputstvo',
      { st44, link: link44 && link44.getAttribute('href') });
    // ---------------------------------------------------------------- F85-F88 (ideja 16.12.2026)
    const R8 = window.cadlab.require, KOTA8 = R8('core/kota.js'), SLJ8 = R8('studio/slojevi.js'), DR8 = R8('studio/dril.js');
    const html8 = document.body.innerHTML, unos8 = el('unos'), platno8 = el('platno');
    ok('F85: crtež zadatka je iznad „O vežbi“, a „O vežbi“ je sklopljeno',
      html8.indexOf('id="zadatakSvg"') < html8.indexOf('id="oVezbi"') && !el('oVezbi').open, { otvoreno: el('oVezbi').open });
    const kljucaj = (cilj, key, o) => cilj.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...(o || {}) }));
    S.ent = []; S.undo = []; S.redo = []; A.pokreni('LINE'); A.predaj('0,0'); A.predaj('@40,0'); A.predaj('');
    unos8.value = ''; unos8.focus(); kljucaj(unos8, 'z', { ctrlKey: true });
    const posleZ = S.ent.length; kljucaj(unos8, 'y', { ctrlKey: true });
    const posleY = S.ent.length; kljucaj(document.body, 'z', { ctrlKey: true, shiftKey: false });
    ok('F85: Ctrl+Z radi i kad je fokus u komandnoj liniji; Ctrl+Y (REDO) vraća', posleZ === 0 && posleY === 1 && S.ent.length === 0, { posleZ, posleY, kraj: S.ent.length });
    const desni = () => {
      const r = platno8.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      for (const tip of ['pointerdown', 'pointerup']) platno8.dispatchEvent(new PointerEvent(tip, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 2, buttons: tip === 'pointerdown' ? 2 : 0, clientX: x, clientY: y }));
    };
    A.pokreni('CIRCLE'); desni(); const posleCancel = S.kom; desni(); const ponovljena = S.kom && S.kom.ime; A.predaj('');
    ok('F85: desni klik u komandi je Cancel, bez komande ponavlja poslednji alat', posleCancel === null && ponovljena === 'CIRCLE', { posleCancel: posleCancel && posleCancel.ime, ponovljena });
    S.ent = []; A.predaj('DAL'); A.predaj('0,0'); A.predaj('30,40'); A.predaj('-10,10');
    const dal8 = S.ent.find((e) => e.type === 'DIMENSION');
    A.predaj('D'); A.predaj('O'); A.predaj('2'); A.predaj('');
    const st8 = S.ent.find((e) => e.type === 'DIMENSION');
    ok('F86: DIMALIGNED meri stvarnu dužinu kose ivice (30, 40 -> 50); DIMSTYLE odmak menja i nacrtanu kotu',
      !!dal8 && dal8.kota.vrsta === 1 && KOTA8.tekstKote(dal8) === '50' && st8.kota.stil && st8.kota.stil.odmak === 2 && S.dimstil && S.dimstil.odmak === 2,
      { tekst: dal8 && KOTA8.tekstKote(dal8), stil: st8 && st8.kota.stil });
    A.predaj('D'); A.predaj('ISO'); A.predaj('');
    S.ent = []; S.undo = [];
    A.predaj('PL'); A.predaj('0,0'); A.predaj('@60,0'); A.predaj('@0,30'); A.predaj('@-60,0'); A.predaj('C');
    const pl8 = S.ent[0];
    A.predaj('L'); A.predaj('20,-10'); A.predaj('20,40'); A.predaj('');
    A.predaj('TR'); A.tacka({ x: 10, y: 0 }, 'proba'); A.predaj('');
    const tr8 = S.ent.find((e) => e.type === 'LWPOLYLINE');
    A.izborKlik({ x: 40, y: 30 }); A.predaj('X');
    const linija8 = S.ent.filter((e) => e.type === 'LINE').length;
    ok('F87: PLINE (zatvorena), TRIM odseca poliliniju preko temena, EXPLODE je razlaže na linije',
      pl8 && pl8.type === 'LWPOLYLINE' && pl8.closed && pl8.vertices.length === 4 && tr8 && !tr8.closed && !S.ent.some((e) => e.type === 'LWPOLYLINE') && linija8 === 4,
      { tr: tr8 && tr8.vertices, linija: linija8, tipovi: S.ent.map((e) => e.type) });
    A.slojevi.otvori(); el('noviSlojIme').value = 'zid probe'; el('noviSlojTip').value = 'HIDDEN'; el('noviSloj').click();
    const tekuci8 = S.sloj; el('slojeviDlg').close();
    S.ent = []; A.predaj('L'); A.predaj('0,0'); A.predaj('@25,0'); A.predaj('');
    // preuzimanje se ne pokrece (headless pregledac bi cekao na fajl): samo tekst DXF-a iz istog puta
    const klik8 = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
    let dxf8 = '';
    try { dxf8 = A.preuzmiDxf().tekst; } finally { HTMLAnchorElement.prototype.click = klik8; }
    const pr8 = A.predato();
    ok('F87: Layer Manager: nov sloj HIDDEN je tekući; za ocenu je nevidljiva ivica; DXF nosi sloj sa HIDDEN',
      tekuci8 === 'ZID PROBE' && S.ent[0].layer === 'ZID PROBE' && pr8[S.pogled].nevidljive.length === 1 && /\nZID PROBE\n70\n0\n62\n5\n6\nHIDDEN\n/.test(dxf8),
      { tekuci8, nev: pr8[S.pogled].nevidljive.length });
    SLJ8.izmeni(S, 'ZID PROBE', { lock: true }); A.predaj('E'); A.tacka({ x: 12, y: 0 }, 'proba'); A.predaj('');
    ok('F87: zaključan sloj (Lock) se ne bira i ne briše', S.ent.length === 1, { n: S.ent.length });
    SLJ8.izmeni(S, 'ZID PROBE', { lock: false }); S.ent = []; A.klikSloja('VIDLJIVE'); SLJ8.obrisi(S, 'ZID PROBE', S.ent); A.slojevi.osvezi();
    const gore8 = document.body.classList.contains('traka-gore') && el('alati').nextElementSibling === document.querySelector('.radno');
    const sirina8 = matchMedia('(min-width: 761px) and (min-height: 501px)').matches;
    ok('F88: na računaru je traka alata gore (ispod zaglavlja), komandna linija i statusna traka dole', sirina8 ? gore8 : !gore8, { sirina8, gore8 });
    const rez8 = A.alati.rezim(), dugme8 = (k) => document.querySelector(`#alati .alat[data-k="${k}"]`);
    const u8 = A.alati.ucenje(), nivo8 = S.v && S.v.nivo;
    const skriven8 = u8 ? [...document.querySelectorAll('#alati .alat[data-k]')].filter((b) => b.hidden).map((b) => b.dataset.k) : [];
    (sirina8 ? el('trakaAlati') : el('btnAlati')).click(); const svi8 = A.alati.rezim() === 'svi' && [...document.querySelectorAll('#alati .alat[data-k]')].every((b) => !b.hidden);
    (sirina8 ? el('trakaAlati') : el('btnAlati')).click();
    ok('F88: Alati: učenje krije komande kasnijih nedelja (nivo 1: bez CIRCLE, sa PLINE označenom kao nova); Alati: svi pokazuje sve',
      rez8 === 'ucenje' && svi8 && A.alati.rezim() === 'ucenje' && (!u8 || nivo8 !== 1 || (dugme8('CIRCLE').hidden && !dugme8('PLINE').hidden && dugme8('PLINE').classList.contains('novo'))),
      { nivo8, skriven8 });
    const q8 = DR8.krug(null, 3, () => 0.5);
    (sirina8 ? el('trakaDril') : el('btnDril')).click();
    const d8 = A.dril.stanje(), prvo8 = d8 && d8.pitanja[0];
    el('drilUnos').value = prvo8 ? prvo8.zapis.split(' ')[0] : ''; el('drilForma').requestSubmit();
    const dobro8 = el('drilOdgovor').classList.contains('ok');
    el('drilDlg').close();
    ok('F88: trening komandi postavlja pitanje (radnja) i prima alijas kao tačan odgovor', q8.length === 3 && !!prvo8 && !!prvo8.radnja && dobro8,
      { prvo: prvo8 && prvo8.zapis, odgovor: el('drilOdgovor').textContent });
    S.ent = []; S.undo = []; S.redo = [];
  } catch (e) { rez.greska = String(e && e.stack || e); }
  rez.prolazi = !rez.greska && rez.koraci.every((k) => k.ok);
  const pre = document.createElement('pre'); pre.id = 'proba-rezultat'; pre.textContent = JSON.stringify(rez); pre.hidden = true;
  document.body.appendChild(pre);
  // vrati resenje na platno za snimak ekrana
  if (/snimak/.test(location.search)) { S.ent = []; for (const p of ['nacrt', 'tlocrt', 'bokocrt']) { const o = S.raspored[p]; for (const t of ['vidljive', 'nevidljive']) { for (const s of S.ocekivano[p][t]) S.ent.push({ id: 'X' + S.ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: t === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p }); for (const l of (S.ocekivano[p].lukovi && S.ocekivano[p].lukovi[t]) || []) S.ent.push({ id: 'X' + S.ent.length, type: 'CIRCLE', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: t === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p }); } for (const s of S.ocekivano[p].ose || []) S.ent.push({ id: 'X' + S.ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: 'OSE', pogled: p }); } S.ent.push(...(A.koteProbe || [])); document.getElementById('btnProveri').click(); }
})();
