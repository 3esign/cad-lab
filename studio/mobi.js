/* cad-lab Mobi CAD (F59) — slobodno crtanje prstom nad jezgrom studija, sa beleskama za povratnu informaciju.
   Logika bez DOM-a je u studio/mobi-jezgro.js (testovi u tests/f59-mobi.test.js). */
(function () {
  'use strict';
  const R = window.cadlab.require;
  const D = R('core/doc.js'), SN = R('core/snaps.js'), K = R('core/commands.js'), DXF = R('core/dxf.js'), M = R('studio/mobi-jezgro.js');
  const $ = (id) => document.getElementById(id);
  const platno = $('platno'), ctx = platno.getContext('2d');
  const VERZIJA = ((document.currentScript && document.currentScript.src.match(/[?&]v=([\w.-]+)/)) || [])[1] || 'lokalno';
  const POCETAK = Date.now();

  /* ------------------------------------------------------------ stanje */
  let ucitano;
  try { ucitano = M.ucitajStanje(localStorage.getItem(M.KLJUC)); } catch (_) { ucitano = M.ucitajStanje(null); }
  const doc = D.makeDoc();
  for (const e of ucitano.entities) D.addEntity(doc, e);
  let beleske = ucitano.beleske, utisak = ucitano.utisak, dnevnik = ucitano.dnevnik;
  const prek = ucitano.prekidaci;
  let pogled = ucitano.pogled;          // { cx, cy, s }: svetska tacka u sredini platna, piksela po jedinici
  let alat = 'linija', tacke = [], kursor = null;
  let prepis = null;                    // F61 jednokratni override za sledecu tacku: 'MID', 'END'... ili 'NON'
  const izabrani = new Set(), istorija = [], napred = [];
  let W = 0, H = 0, dpr = 1;

  const zapis = (a, x) => { dnevnik.push({ t: Math.round((Date.now() - POCETAK) / 100) / 10, a, ...x }); if (dnevnik.length > M.DNEVNIK_MAX) dnevnik.splice(0, dnevnik.length - M.DNEVNIK_MAX); };
  zapis('otvoren', { v: VERZIJA, objekata: doc.entities.length, beleski: beleske.length });

  let cuvanje = 0;
  function sacuvaj() {
    clearTimeout(cuvanje);
    cuvanje = setTimeout(() => {
      try { localStorage.setItem(M.KLJUC, JSON.stringify({ entities: doc.entities, beleske, utisak, dnevnik, prekidaci: prek, pogled })); }
      catch (_) { tost('Pregledač ne čuva crtež (skladište puno ili isključeno). Preuzmi .dxf i feedback.'); }
    }, 250);
  }

  function zapamti() { istorija.push(JSON.stringify(doc.entities)); if (istorija.length > M.ISTORIJA_MAX) istorija.shift(); napred.length = 0; }
  function vrati() {
    if (!istorija.length) return tost('Nema šta da se vrati.');
    napred.push(JSON.stringify(doc.entities)); doc.entities = JSON.parse(istorija.pop());
    ocistiIzbor(); tacke = []; zapis('vrati'); posle();
  }
  function ponovi() {
    if (!napred.length) return tost('Nema šta da se ponovi.');
    istorija.push(JSON.stringify(doc.entities)); doc.entities = JSON.parse(napred.pop());
    ocistiIzbor(); tacke = []; zapis('ponovi'); posle();
  }
  function ocistiIzbor() { for (const id of [...izabrani]) if (!D.findEntity(doc, id)) izabrani.delete(id); }
  function dodaj(ents) { for (const e of ents) D.addEntity(doc, e); }

  /* ------------------------------------------------------------ pogled */
  const uEkran = (p) => ({ x: (p.x - pogled.cx) * pogled.s + W / 2, y: H / 2 - (p.y - pogled.cy) * pogled.s });
  const uSvet = (q) => ({ x: (q.x - W / 2) / pogled.s + pogled.cx, y: (H / 2 - q.y) / pogled.s + pogled.cy });
  const S_MIN = 1e-3, S_MAX = 1e3;
  function pocetniPogled() { const s = 3; pogled = { s, cx: (W / 2 - 40) / s, cy: (H / 2 - 40) / s }; }
  function ceoCrtez() {
    const sve = [...doc.entities, ...beleske.filter((b) => b.p).map((b) => ({ type: 'POINT', p1: b.p }))];
    const o = M.obuhvat(sve);
    if (!o) { pocetniPogled(); return; }
    const w = o.x1 - o.x0, h = o.y1 - o.y0, m = 48;
    let s = Math.min((W - 2 * m) / Math.max(w, 1e-9), (H - 2 * m) / Math.max(h, 1e-9));
    if (!(w > 1e-9 || h > 1e-9)) s = pogled ? pogled.s : 3;
    pogled = { s: Math.min(S_MAX, Math.max(S_MIN, s)), cx: (o.x0 + o.x1) / 2, cy: (o.y0 + o.y1) / 2 };
  }
  function zum(k, q) {
    const w = uSvet(q), s = Math.min(S_MAX, Math.max(S_MIN, pogled.s * k));
    pogled = { s, cx: w.x - (q.x - W / 2) / s, cy: w.y + (q.y - H / 2) / s };
  }

  function velicina() {
    const r = platno.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1; W = r.width; H = r.height;
    platno.width = Math.round(W * dpr); platno.height = Math.round(H * dpr);
    if (!pogled) { if (doc.entities.length) ceoCrtez(); else pocetniPogled(); }
    if (tacke.length) { dinMesto(); uVidno(); }   // F63: tastatura je smanjila platno - oblik koji se crta ostaje vidljiv
    crtaj();
  }
  function vidljivDeo() {
    const v = window.visualViewport, st = document.documentElement.style;
    st.setProperty('--vvh', (v ? v.height : innerHeight) + 'px');
    st.setProperty('--vvt', (v ? v.offsetTop : 0) + 'px');
    st.setProperty('--dole', document.querySelector('.dole').getBoundingClientRect().height + 'px');
  }

  /* ------------------------------------------------------------ nisan i snap */
  const SNAP_NAZIV = { ...M.OSNAP_MODOVI, GRID: 'mreža' };
  function nisani(q, dodir) {
    const w = uSvet(q);
    const zadnja = tacke[tacke.length - 1];
    let sn = null;
    // OSNAP (F3): stalni modovi; jednokratni override ih zamenjuje za jednu tacku (NON = jednom bez objektnih tacaka)
    const modovi = prepis ? (prepis === 'NON' ? [] : [prepis]) : prek.osnap ? prek.modovi : [];
    if (modovi.length) sn = SN.findSnap(doc.entities, { p: w, tol: ((dodir ? 22 : 12) * (prepis ? 1.5 : 1)) / pogled.s, enabled: modovi, from: zadnja });
    // SNAP (F9, grid snap): bez objektne tacke u dometu tacka pada na cvor koraka; ne zavisi od toga da li se mreza vidi
    if (!sn && prek.snap && (!prepis || prepis === 'NON') && alat !== 'beleska') sn = { kind: 'GRID', point: M.naMrezu(w, prek.korak) };
    let p = sn ? sn.point : w;
    if (prek.orto && zadnja && (!sn || sn.kind === 'GRID') && alat !== 'beleska') { p = M.orto(zadnja, sn ? sn.point : w); if (sn) sn = null; }
    kursor = { q, baza: p, snap0: sn, dodir, w: p, snap: sn };
    primeni();
  }
  /** F63: pregled koji ostaje posle podizanja prsta - kursor stoji na tacki p dok se oblik ne zavrsi. */
  function drzi(p) { kursor = { q: uEkran(p), baza: p, snap0: null, dodir: false, drzi: true, w: p, snap: null }; primeni(); }
  /**
   * Konacna tacka kursora iz baze (prst/mis posle snapa i orta) i upisanih mera: F63 polja dinamickog unosa
   * (duzina, ugao, poluprecnik...) imaju prednost; bez njih vazi stari broj u donjem polju (duzina u smeru prsta).
   */
  function primeni() {
    if (!kursor) return;
    Object.assign(kursor, { w: kursor.baza, snap: kursor.snap0, fiksno: false, gotovo: false, luk: null, greska: null, treba: null });
    const z = tacke[tacke.length - 1];
    if (!z) return;
    const polja = M.poljaDin(alat, tacke.length), v = dinVrednosti();
    if (polja.some((f) => v[f.k] !== null)) {
      const los = polja.find((f) => Number.isNaN(v[f.k]));
      if (los) { kursor.greska = dinNaziv(los) + ': upiši broj'; return; }
      const r = M.primeniDin(alat, z, kursor.baza, v);
      if (r.greska) kursor.greska = r.greska;
      else if (r.treba) kursor.treba = r.treba;
      else Object.assign(kursor, { w: r.p, luk: r.luk || null, fiksno: true, gotovo: !!r.gotovo, snap: null });
      return;
    }
    const n = brojUPolju();
    if (n && (DUZINSKI.includes(alat) || (alat === 'krug' && tacke.length === 1))) {
      const q2 = M.uSmeru(z, kursor.baza, n);
      if (q2) Object.assign(kursor, { w: q2, snap: null, fiksno: true });
    }
  }
  /** Alati kod kojih upisan broj znaci duzinu u smeru prsta (kao direktan unos duzine u AutoCAD-u). */
  const DUZINSKI = ['linija', 'mera', 'pomeri', 'kopiraj'];
  /** Pozitivan broj upisan u polje (ili null): tada prst pokazuje samo smer, a duzina je upisana. */
  function brojUPolju() { const r = M.procitajUnos($('unos').value, null); return r.tip === 'broj' && r.n > 0 ? r.n : null; }

  /* ------------------------------------------------------------ F63 dinamicki unos uz tacku */
  const dinEl = $('din');
  let dinZnak = '', dinPrecnik = false;
  const TREBA = {
    smer: 'Dužina je upisana: prstom pokaži smer (ili upiši i ugao).',
    duzina: 'Ugao je upisan: prstom pokaži dužinu (ili je upiši).',
    kraj: 'Prstom pokaži kraj luka (ili upiši i drugu meru).',
    tacka: 'Prstom pokaži suprotni ugao (ili upiši i drugu meru).',
  };
  const dinPolja = () => M.poljaDin(alat, tacke.length);
  const dinUlazi = () => [...dinEl.querySelectorAll('input[data-k]')];
  const dinNaziv = (f) => (f.drugi && dinPrecnik ? f.drugi : f.naziv);
  /** Upisane vrednosti polja { duz, ugao, r, precnik... }: broj, null (prazno) ili NaN (nije broj). */
  function dinVrednosti() {
    const v = { precnik: dinPrecnik };
    if (dinZnak !== alat + ':' + tacke.length) return v;
    for (const u of dinUlazi()) v[u.dataset.k] = M.brojDin(u.value);
    return v;
  }
  /** Upisane mere za dnevnik (null kad nista nije upisano). */
  function dinZapis() {
    const v = dinVrednosti(), o = {};
    for (const f of dinPolja()) if (Number.isFinite(v[f.k])) o[f.k] = v[f.k];
    if (!Object.keys(o).length) return null;
    if (dinPrecnik && 'r' in o && alat === 'krug') o.precnik = true;
    return o;
  }
  function dinIsprazni() { for (const u of dinUlazi()) { u.value = ''; u.classList.remove('upisano'); } }
  const dinVidljiv = () => !dinEl.hidden;
  /** Polja za trenutni alat i korak; gradi se samo kad se alat ili broj tacaka promeni (fokus i tastatura ostaju). */
  function dinGradi() {
    const polja = dinPolja(), znak = alat + ':' + tacke.length;
    if (znak === dinZnak) return;
    const imaoFokus = dinEl.contains(document.activeElement);
    dinZnak = znak; dinPrecnik = false; dinEl.textContent = '';
    if (!polja.length) { if (imaoFokus) document.activeElement.blur(); dinEl.hidden = true; return; }
    const red = document.createElement('div'); red.className = 'din-red';
    polja.forEach((f, i) => {
      const l = document.createElement('label'); l.className = 'din-polje';
      const n = document.createElement('span'); n.textContent = f.naziv; n.dataset.naziv = f.k;
      const u = document.createElement('input');
      Object.assign(u, { type: 'text', inputMode: 'decimal', autocomplete: 'off', spellcheck: false });
      u.dataset.k = f.k; u.setAttribute('enterkeyhint', i < polja.length - 1 ? 'next' : 'done'); u.setAttribute('aria-label', f.naziv);
      l.append(n, u); red.appendChild(l);
      if (f.drugi) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'd din-prek'; b.id = 'dinRD'; b.textContent = 'R/⌀';
        b.title = 'Poluprečnik ili prečnik'; b.setAttribute('aria-pressed', 'false');
        b.addEventListener('pointerdown', (e) => e.preventDefault());   // tastatura ostaje otvorena
        b.addEventListener('click', () => {
          dinPrecnik = !dinPrecnik; b.setAttribute('aria-pressed', String(dinPrecnik)); n.textContent = dinNaziv(f);
          zapis('din-precnik', { precnik: dinPrecnik }); primeni(); crtaj();
        });
        red.appendChild(b);
      }
    });
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'd naglasak din-ok'; ok.id = 'dinOk'; ok.textContent = '✓'; ok.title = 'Potvrdi upisano (Enter)';
    ok.addEventListener('pointerdown', (e) => e.preventDefault());
    ok.addEventListener('click', () => dinPotvrdi(null));
    red.appendChild(ok);
    const por = document.createElement('div'); por.className = 'din-poruka'; por.id = 'dinPoruka';
    dinEl.append(red, por);
    dinEl.hidden = false;
    for (const u of dinUlazi()) {
      u.addEventListener('input', () => { u.classList.toggle('upisano', !!u.value.trim()); if (!kursor && tacke.length) drzi(tacke[tacke.length - 1]); primeni(); crtaj(); });
      u.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); dinPotvrdi(u); } });
    }
  }
  /**
   * Enter ili ✓: kad upisane mere odredjuju tacku - upisuje je; kad fali mera, a prst jos nije dao smer - prelazi na
   * sledece prazno polje (kao Tab u AutoCAD-u); prazna polja i Enter zavrsavaju komandu (kao Enter u AutoCAD-u).
   */
  function dinPotvrdi(izPolja) {
    if (!tacke.length) return;
    if (!kursor) drzi(tacke[tacke.length - 1]); else primeni();
    const z = tacke[tacke.length - 1];
    if (!dinZapis()) { if (izPolja) izPolja.blur(); gotovo(); return; }
    if (kursor.greska) { upit(kursor.greska, true); return; }
    const pomeren = kursor.baza && (kursor.baza.x !== z.x || kursor.baza.y !== z.y);
    if (!kursor.gotovo && !pomeren) {
      const prazno = dinUlazi().find((u) => !u.value.trim());
      if (prazno) { prazno.focus(); upit(TREBA[kursor.treba] || 'Upiši i drugu meru ili pokaži prstom.'); return; }
    }
    if (kursor.treba) { upit(TREBA[kursor.treba], true); return; }
    potvrdi(kursor.w, 'din', kursor.luk);
    dinPosle(izPolja);
  }
  /** Posle upisa iz polja: ako alat trazi jos jednu tacku (linija se nastavlja), kursor ostaje u prvom polju. */
  function dinPosle(izPolja) {
    if (tacke.length) drzi(tacke[tacke.length - 1]);
    dinGradi();
    const prvo = dinUlazi()[0];
    if (izPolja && prvo) prvo.focus();
    crtaj();
  }
  /** Zive vrednosti u praznim poljima (placeholder), kao brojevi uz gumenu liniju u AutoCAD-u. */
  function dinZive() {
    const z = tacke[tacke.length - 1], w = kursor && kursor.w;
    for (const u of dinUlazi()) {
      let t = '';
      if (z && w) {
        const m = M.merenje(z, w);
        switch (u.dataset.k) {
          case 'duz': t = M.fmt(m.d); break;
          case 'ugao': t = alat === 'luk' ? (kursor.luk ? M.fmt(((kursor.luk.endAngle - kursor.luk.startAngle) * 180 / Math.PI + 360) % 360) : '') : M.fmt(m.u); break;
          case 'r': t = alat === 'luk' ? (kursor.luk ? M.fmt(kursor.luk.r) : '') : M.fmt(dinPrecnik ? 2 * m.d : m.d); break;
          case 'sir': t = M.fmt(Math.abs(w.x - z.x)); break;
          case 'vis': t = M.fmt(Math.abs(w.y - z.y)); break;
          default: break;
        }
      }
      u.placeholder = t;
    }
    const por = $('dinPoruka');
    if (por) { const t = kursor ? kursor.greska || TREBA[kursor.treba] || '' : ''; por.textContent = t; por.hidden = !t; }
  }
  /**
   * Polja su traka pri dnu platna (iznad tastature kad se kuca), ne uz samu tacku: uz tacku su stajala tacno tamo
   * gde prst nastavlja oblik, pa je dodir pogadjao polje umesto platna (nalaz sonde F63). Tacke i pregled se drze iznad trake (uVidno).
   */
  function dinMesto() {
    dinGradi();
    if (!dinEl.hidden) dinZive();
  }
  dinEl.addEventListener('focusin', () => { document.body.classList.add('kucanje'); zapis('din-fokus', { alat }); setTimeout(() => { vidljivDeo(); uVidno(); crtaj(); }, 60); });
  dinEl.addEventListener('focusout', () => setTimeout(() => { if (!dinEl.contains(document.activeElement)) { document.body.classList.remove('kucanje'); vidljivDeo(); crtaj(); } }, 0));

  /**
   * F63: kad se platno smanji (tastatura telefona), tacke i pregled oblika ostaju vidljivi: pogled se pomeri
   * (i po potrebi umanji) tako da stanu iznad polja dinamickog unosa. Nikad ne uvecava.
   */
  function uVidno() {
    if (!tacke.length || !W || !H) return;
    const ents = [...tacke, ...(kursor ? [kursor.w] : [])].map((p) => ({ type: 'POINT', p1: p })).concat(pregledObjekti());
    const o = M.obuhvat(ents);
    if (!o) return;
    const dh = dinEl.hidden ? 0 : dinEl.offsetHeight + 6;
    const m = 30, x0 = m, x1 = W - m, y0 = m, y1 = H - m - dh;
    if (y1 - y0 < 30 || x1 - x0 < 30) return;
    let a = uEkran({ x: o.x0, y: o.y1 }), b = uEkran({ x: o.x1, y: o.y0 });
    if (a.x >= x0 && b.x <= x1 && a.y >= y0 && b.y <= y1) return;
    const s = Math.max(S_MIN, Math.min(pogled.s, (x1 - x0) / Math.max(o.x1 - o.x0, 1e-9), (y1 - y0) / Math.max(o.y1 - o.y0, 1e-9)));
    if (s !== pogled.s) zum(s / pogled.s, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    a = uEkran({ x: o.x0, y: o.y1 }); b = uEkran({ x: o.x1, y: o.y0 });
    // najmanji pomak koji uvodi obuhvat u slobodan deo platna (bez skoka na sredinu)
    const dx = a.x < x0 ? x0 - a.x : b.x > x1 ? x1 - b.x : 0, dy = a.y < y0 ? y0 - a.y : b.y > y1 ? y1 - b.y : 0;
    pogled = { s: pogled.s, cx: pogled.cx - dx / pogled.s, cy: pogled.cy + dy / pogled.s };
    if (kursor) kursor.q = uEkran(kursor.baza);
    zapis('u-vidno', { s: +M.fmt(pogled.s) });
  }

  /* ------------------------------------------------------------ alati */
  const UPITI = {
    izbor: () => `Izbor (${izabrani.size}): tapni objekat ili prevuci okvir. Dva prsta pomeraju crtež.`,
    linija: () => (tacke.length ? 'Linija: prst ili Dužina/Ugao · Gotovo završava' : 'Linija: prva tačka'),
    pravougaonik: () => (tacke.length ? 'Pravougaonik: suprotni ugao ili Širina/Visina' : 'Pravougaonik: prvi ugao'),
    krug: () => (tacke.length ? 'Krug: tačka na krugu ili Poluprečnik' : 'Krug: centar'),
    luk: () => ['Luk: početak', 'Luk: tačka na luku, ili Poluprečnik/Ugao luka pa kraj', 'Luk: kraj'][tacke.length],
    pomeri: () => (!izabrani.size ? 'Pomeri: prvo izaberi objekte (Izbor)' : tacke.length ? 'Pomeri: nova tačka ili @dx,dy' : `Pomeri ${izabrani.size}: bazna tačka`),
    kopiraj: () => (!izabrani.size ? 'Kopiraj: prvo izaberi objekte (Izbor)' : tacke.length ? 'Kopiraj: nova tačka ili @dx,dy' : `Kopiraj ${izabrani.size}: bazna tačka`),
    mera: () => (tacke.length ? 'Mera: druga tačka' : 'Mera: prva tačka'),
    beleska: () => 'Beleška: tapni mesto na crtežu',
  };
  let poruka = null;
  function upit(tekst, greska) { poruka = tekst ? { tekst, greska } : null; osveziUpit(); }
  function osveziUpit() {
    const u = $('upit');
    const jed = prepis ? (prepis === 'NON' ? 'Jednom bez objektnih tačaka · ' : `Jednom: ${M.OSNAP_MODOVI[prepis]} (${prepis}) · `) : '';
    u.textContent = poruka ? poruka.tekst : jed + UPITI[alat]();
    u.classList.toggle('greska', !!(poruka && poruka.greska));
  }

  function postaviAlat(a) {
    alat = a; tacke = []; poruka = null; dinIsprazni();
    for (const b of document.querySelectorAll('.alat[data-alat]')) b.setAttribute('aria-pressed', String(b.dataset.alat === a));
    zapis('alat', { alat: a });
    if ((a === 'pomeri' || a === 'kopiraj') && !izabrani.size) upit(`${a === 'pomeri' ? 'Pomeri' : 'Kopiraj'}: prvo izaberi objekte alatom Izbor, pa se vrati ovde.`, true);
    posle();
  }

  function potvrdi(p, izvor, gotovLuk) {
    poruka = null;
    const din = dinZapis();
    zapis('tacka', { alat, x: +M.fmt(p.x), y: +M.fmt(p.y), snap: kursor && kursor.snap ? kursor.snap.kind : '', izvor: izvor || 'prst', ...(prepis ? { jednom: prepis } : {}), ...(din ? { din } : {}) });
    if (prepis) { prepis = null; osveziPrek(); }
    dinIsprazni();
    if (gotovLuk && alat === 'luk') { zapamti(); dodaj([gotovLuk]); tacke = []; posle(); return; }
    switch (alat) {
      case 'linija': {
        if (tacke.length) { const n = M.napravi('linija', [tacke[0], p]); if (n.length) { zapamti(); dodaj(n); } }
        tacke = [p]; break;
      }
      case 'pravougaonik': case 'krug': case 'luk': {
        tacke.push(p);
        const treba = alat === 'luk' ? 3 : 2;
        if (tacke.length === treba) {
          const n = M.napravi(alat, tacke);
          if (n.length) { zapamti(); dodaj(n); } else upit('Tačke ne određuju objekat (iste tačke ili na jednoj pravoj). Probaj ponovo.', true);
          tacke = [];
        }
        break;
      }
      case 'mera': {
        tacke.push(p);
        if (tacke.length === 2) {
          const m = M.merenje(tacke[0], tacke[1]), dx = tacke[1].x - tacke[0].x, dy = tacke[1].y - tacke[0].y;
          upit(`Mera: ${M.fmt(m.d)} · ugao ${M.fmt(m.u)}° · Δx ${M.fmt(dx)} · Δy ${M.fmt(dy)}`);
          zapis('mera', { d: +M.fmt(m.d) }); tacke = [];
        }
        break;
      }
      case 'pomeri': case 'kopiraj': {
        if (!izabrani.size) { upit('Prvo izaberi objekte alatom Izbor.', true); break; }
        tacke.push(p);
        if (tacke.length === 2) {
          const dx = tacke[1].x - tacke[0].x, dy = tacke[1].y - tacke[0].y;
          const sel = doc.entities.filter((e) => izabrani.has(e.id));
          const novi = K.moveEntities(sel, dx, dy);
          zapamti();
          if (alat === 'pomeri') { for (const n of novi) { const i = doc.entities.findIndex((e) => e.id === n.id); if (i >= 0) doc.entities[i] = n; } }
          else dodaj(novi.map((n) => { const c = JSON.parse(JSON.stringify(n)); delete c.id; return c; }));
          tacke = [];
        }
        break;
      }
      case 'beleska': otvoriBelesku(null, p); break;
      default: break;
    }
    posle();
  }

  function izaberiNa(q) {
    const w = uSvet(q), hit = M.pogodak(doc.entities, w, 18 / pogled.s);
    if (hit) { if (izabrani.has(hit.e.id)) izabrani.delete(hit.e.id); else izabrani.add(hit.e.id); zapis('izbor', { id: hit.e.id, tip: hit.e.type, ima: izabrani.has(hit.e.id) }); }
    else if (izabrani.size) { izabrani.clear(); zapis('izbor', { prazno: true }); }
    posle();
  }

  /** F62: okvir od a do b (ekran): nadesno Window, nalevo Crossing; dodaje u izbor (ukloni: Shift misem skida). */
  function izaberiOkvirom(a, b, ukloni) {
    const r = M.okvirIzbora(doc.entities, uSvet(a), uSvet(b));
    for (const id of r.ids) { if (ukloni) izabrani.delete(id); else izabrani.add(id); }
    zapis('okvir', { presecanje: r.presecanje, n: r.ids.length, ukloni: !!ukloni, ukupno: izabrani.size });
    if (!r.ids.length) tost(r.presecanje ? 'Crossing: okvir ne dodiruje nijedan objekat.' : 'Window: nijedan objekat nije ceo u okviru. Prevuci nalevo za Crossing.');
    posle();
  }

  function obrisi() {
    if (!izabrani.size) { upit('Obriši: prvo izaberi objekte alatom Izbor.', true); return; }
    zapamti();
    const n = izabrani.size;
    doc.entities = doc.entities.filter((e) => !izabrani.has(e.id));
    izabrani.clear(); zapis('obrisi', { n }); tost(`Obrisano: ${n}. Vrati (↶) ih vraća.`);
    posle();
  }

  function gotovo() { tacke = []; poruka = null; prepis = null; dinIsprazni(); osveziPrek(); zapis('gotovo'); posle(); }
  function otkazi() { if (prepis) prepis = null; else if (tacke.length) { tacke = []; dinIsprazni(); } else izabrani.clear(); poruka = null; osveziPrek(); zapis('otkazi'); posle(); }
  /** Jednokratni override (kao Shift+desni klik ili upisano mid u komandnoj liniji AutoCAD-a): vazi samo za sledecu tacku. */
  function jednom(mod) {
    prepis = mod; poruka = null; zapis('jednom', { mod });
    osveziPrek(); renisani(); osveziUpit(); crtaj();
  }

  function posle() {
    if (kursor && kursor.drzi && !tacke.length) kursor = null;
    if (kursor) primeni();
    if (tacke.length && !gest) { dinGradi(); uVidno(); }   // F63: tacka i oznaka ne ostaju ispod trake polja ili ivice
    osveziUpit(); crtaj(); sacuvaj();
  }

  /* ------------------------------------------------------------ unos iz polja */
  $('unosForma').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const u = $('unos'), t = u.value;
    if (!t.trim()) { if (tacke.length) gotovo(); return; }
    const ps = M.prepisSnapa(t);
    if (ps) { u.value = ''; zapis('unos', { tekst: t.slice(0, 40), alat }); jednom(ps); return; }
    const zadnja = tacke[tacke.length - 1];
    const r = M.procitajUnos(t, zadnja);
    zapis('unos', { tekst: t.slice(0, 40), alat });
    if (r.greska) { upit('Unos: ' + r.greska, true); return; }
    if (r.tip === 'tacka') { u.value = ''; potvrdi(r.p, 'unos'); return; }
    // samo broj
    if (alat === 'krug' && tacke.length === 1) { if (r.n <= 0) return upit('Poluprečnik mora biti veći od 0.', true); u.value = ''; potvrdi({ x: tacke[0].x + r.n, y: tacke[0].y }, 'unos'); return; }
    if (zadnja && DUZINSKI.includes(alat)) {
      const p = kursor && !kursor.dodir ? kursor.w : null;   // mis: kursor vec stoji na duzini u svom smeru
      if (p && (p.x !== zadnja.x || p.y !== zadnja.y)) { u.value = ''; potvrdi(p, 'unos'); return; }
      return upit(`Dužina ${M.fmt(r.n)} je upisana: sad prstom pokaži smer i podigni prst (ili upiši ${M.fmt(r.n)}<ugao).`);
    }
    upit(tacke.length ? 'Ovde unesi tačku: x,y ili @dx,dy' : 'Prvo postavi tačku prstom ili upiši x,y', true);
  });
  $('unos').addEventListener('input', () => { if (kursor) { primeni(); crtaj(); } });
  $('gotovo').addEventListener('click', gotovo);
  $('otkazi').addEventListener('click', otkazi);

  /* ------------------------------------------------------------ dodir, mis, tockic */
  const prsti = new Map();
  let gest = null;
  const tackaDog = (e) => { const r = platno.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pinchPodaci = () => { const [a, b] = [...prsti.values()]; return { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) }; };

  platno.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { platno.setPointerCapture(e.pointerId); } catch (_) {}
    const q = tackaDog(e);
    if (e.isPrimary && e.pointerType !== 'mouse') { prsti.clear(); gest = null; }   // nov dodir: zaostao prst (izgubljen pointerup) ne sme da napravi „dva prsta“
    prsti.set(e.pointerId, q);
    if (document.activeElement === $('unos') && e.pointerType !== 'mouse') $('unos').blur();
    if (e.pointerType === 'mouse') {
      if (e.button === 1 || e.button === 2) { gest = { tip: 'pan', zadnja: q }; return; }
      if (alat === 'izbor') { gest = { tip: 'izbor', start: q, sada: q, pomeren: false, ukloni: e.shiftKey }; return; }
      gest = { tip: 'nisan', mis: true }; nisani(q, false); crtaj(); return;
    }
    if (prsti.size === 2) { const pp = pinchPodaci(); gest = { tip: 'pinch', d0: pp.d, s0: pogled.s, w0: uSvet(pp.c) }; if (tacke.length) drzi(tacke[tacke.length - 1]); else kursor = null; crtaj(); return; }
    if (prsti.size > 2) return;
    if (alat === 'izbor') { gest = { tip: 'izbor', start: q, sada: q, pomeren: false }; return; }
    gest = { tip: 'nisan', dodir: true }; nisani(q, true); crtaj();
  });
  platno.addEventListener('pointermove', (e) => {
    const q = tackaDog(e);
    if (prsti.has(e.pointerId)) prsti.set(e.pointerId, q);
    if (!gest) { if (e.pointerType === 'mouse' && alat !== 'izbor') { nisani(q, false); crtaj(); } return; }
    if (gest.tip === 'nisan') { nisani(q, !!gest.dodir); crtaj(); return; }
    if (gest.tip === 'izbor') {   // F62: prevlacenje u Izboru crta okvir (pomeranje crteza: dva prsta ili srednji/desni taster)
      if (!gest.pomeren && Math.hypot(q.x - gest.start.x, q.y - gest.start.y) < 8) return;
      gest.pomeren = true; gest.sada = q; crtaj(); return;
    }
    if (gest.tip === 'pan') {
      pogled.cx -= (q.x - gest.zadnja.x) / pogled.s; pogled.cy += (q.y - gest.zadnja.y) / pogled.s;
      gest.zadnja = q; crtaj(); return;
    }
    if (gest.tip === 'pinch' && prsti.size >= 2) {
      const pp = pinchPodaci(), s = Math.min(S_MAX, Math.max(S_MIN, gest.s0 * pp.d / Math.max(gest.d0, 1)));
      pogled = { s, cx: gest.w0.x - (pp.c.x - W / 2) / s, cy: gest.w0.y + (pp.c.y - H / 2) / s };
      crtaj();
    }
  });
  function kraj(e, otkazano) {
    prsti.delete(e.pointerId);
    if (!gest) return;
    if (gest.tip === 'pinch') { if (!prsti.size) { gest = null; sacuvaj(); } else gest = { tip: 'mrtvo' }; return; }
    if (gest.tip === 'mrtvo') { if (!prsti.size) gest = null; return; }
    const g = gest; gest = null;
    if (otkazano) { if (g.dodir || g.tip === 'izbor') { if (g.dodir && tacke.length) drzi(tacke[tacke.length - 1]); else kursor = null; crtaj(); } return; }
    if (g.tip === 'nisan' && kursor) {
      if (kursor.greska || kursor.treba) {   // F63: upisane mere jos ne odredjuju tacku - tacka se ne upisuje, pregled ostaje gde je prst
        upit(kursor.greska || TREBA[kursor.treba], true);
        if (g.dodir) drzi(kursor.baza);
        crtaj(); return;
      }
      const p = kursor.w, fiks = kursor.fiksno, luk = kursor.luk, imaDin = !!dinZapis();
      if (fiks && !imaDin) $('unos').value = '';
      potvrdi(p, imaDin ? 'prst+din' : fiks ? 'prst+duzina' : 'prst', luk);
      if (g.dodir) { if (tacke.length) drzi(tacke[tacke.length - 1]); else kursor = null; crtaj(); }
    }
    else if (g.tip === 'izbor' && !g.pomeren) izaberiNa(g.start);
    else if (g.tip === 'izbor') izaberiOkvirom(g.start, tackaDog(e), g.ukloni);
    else sacuvaj();
  }
  platno.addEventListener('pointerup', (e) => kraj(e, false));
  platno.addEventListener('pointercancel', (e) => kraj(e, true));
  platno.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !gest) { if (tacke.length && kursor) kursor.drzi = true; else kursor = null; crtaj(); } });
  platno.addEventListener('contextmenu', (e) => e.preventDefault());
  platno.addEventListener('wheel', (e) => { e.preventDefault(); zum(Math.exp(-e.deltaY * 0.0015), tackaDog(e)); if (kursor) nisani(tackaDog(e), false); crtaj(); sacuvaj(); }, { passive: false });

  /* ------------------------------------------------------------ crtanje */
  let zakazano = false;
  function crtaj() { if (zakazano) return; zakazano = true; requestAnimationFrame(() => { zakazano = false; iscrtaj(); }); }

  function putanja(e) {
    const s = pogled.s;
    ctx.beginPath();
    switch (e.type) {
      case 'LINE': { const a = uEkran(e.p1), b = uEkran(e.p2); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); break; }
      case 'CIRCLE': { const c = uEkran(e.center); ctx.arc(c.x, c.y, e.r * s, 0, Math.PI * 2); break; }
      case 'ARC': { const c = uEkran(e.center); ctx.arc(c.x, c.y, e.r * s, -e.startAngle, -e.endAngle, true); break; }
      case 'LWPOLYLINE': { e.vertices.forEach((v, i) => { const a = uEkran(v); if (i) ctx.lineTo(a.x, a.y); else ctx.moveTo(a.x, a.y); }); if (e.closed) ctx.closePath(); break; }
      default: break;
    }
  }

  function mreza() {
    const s = pogled.s, k = M.korakCrtanja(prek.korak, s), a = uSvet({ x: 0, y: H }), b = uSvet({ x: W, y: 0 });
    const veliki = k * 5;
    for (const [od, do_, osa] of [[a.x, b.x, 'x'], [a.y, b.y, 'y']]) {
      for (let v = Math.floor(od / k) * k; v <= do_; v += k) {
        const glavna = Math.abs(v / veliki - Math.round(v / veliki)) < 1e-6, nula = Math.abs(v) < k / 1000;
        ctx.strokeStyle = nula ? 'rgba(79,179,255,.35)' : glavna ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.045)';
        ctx.beginPath();
        if (osa === 'x') { const x = Math.round(uEkran({ x: v, y: 0 }).x) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
        else { const y = Math.round(uEkran({ x: 0, y: v }).y) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
        ctx.stroke();
      }
    }
  }

  function znakSnapa(sn) {
    const p = uEkran(sn.point), r = 7;
    ctx.save(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.beginPath();
    switch (sn.kind) {
      case 'END': ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r); break;
      case 'MID': ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y + r); ctx.lineTo(p.x - r, p.y + r); ctx.closePath(); break;
      case 'CEN': ctx.arc(p.x, p.y, r, 0, Math.PI * 2); break;
      case 'QUAD': ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y); ctx.closePath(); break;
      case 'INT': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y + r); ctx.moveTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r); break;
      case 'PER': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x - r, p.y + r); ctx.lineTo(p.x + r, p.y + r); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x, p.y + r); break;
      case 'TAN': ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y - r); break;
      case 'NEA': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r); ctx.lineTo(p.x + r, p.y + r); ctx.closePath(); break;
      default: ctx.strokeStyle = 'rgba(255,209,102,.6)'; ctx.lineWidth = 1.5; ctx.rect(p.x - 3, p.y - 3, 6, 6);
    }
    ctx.stroke(); ctx.restore();
  }

  /** Objekti pregleda (gumena linija, krug, pravougaonik, luk...) od poslednje tacke do kursora. */
  function pregledObjekti() {
    if (!kursor || !tacke.length) return [];
    const k = kursor.w, z = tacke[tacke.length - 1];
    let ents = [];
    if (alat === 'luk' && kursor.luk) ents = [kursor.luk];
    else if (alat === 'linija' || alat === 'mera' || (alat === 'luk' && tacke.length === 1)) ents = [{ type: 'LINE', p1: z, p2: k }];
    else if (alat === 'luk' && tacke.length === 2) ents = M.napravi('luk', [...tacke, k]);
    else if (alat === 'pravougaonik' || alat === 'krug') ents = M.napravi(alat, [...tacke, k]);
    else if (alat === 'pomeri' || alat === 'kopiraj') { ents = K.moveEntities(doc.entities.filter((e) => izabrani.has(e.id)), k.x - z.x, k.y - z.y); ents.push({ type: 'LINE', p1: z, p2: k }); }
    if (alat === 'krug' && tacke.length === 1) ents.push({ type: 'LINE', p1: z, p2: k });
    return ents;
  }
  /** Uloga zadate tacke u alatu, za oznaku uz nju. */
  const ULOGA = { linija: ['Od'], mera: ['Od'], krug: ['Centar'], pravougaonik: ['Ugao 1'], luk: ['Početak', 'Tačka 2'], pomeri: ['Baza'], kopiraj: ['Baza'] };
  function pregled() {
    if (!tacke.length) return;
    if (kursor) {
      ctx.save(); ctx.strokeStyle = kursor.greska || kursor.treba ? '#ff6b6b' : '#4fb3ff'; ctx.lineWidth = kursor.fiksno ? 2 : 1.5; ctx.setLineDash([6, 4]);
      for (const e of pregledObjekti()) { putanja(e); ctx.stroke(); }
      ctx.restore();
    }
    // F63: zadate tacke se jasno vide - krug i tacka; poslednja dobija krstic preko celog platna i oznaku sa koordinatama
    ctx.save();
    tacke.forEach((t, i) => {
      const p = uEkran(t), zadnja = i === tacke.length - 1;
      if (zadnja) {
        ctx.strokeStyle = 'rgba(79,179,255,.38)'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(0, Math.round(p.y) + 0.5); ctx.lineTo(W, Math.round(p.y) + 0.5); ctx.moveTo(Math.round(p.x) + 0.5, 0); ctx.lineTo(Math.round(p.x) + 0.5, H); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, zadnja ? 11 : 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#4fb3ff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
      if (zadnja) {
        const t2 = `${(ULOGA[alat] || [])[i] || 'Tačka'} · x ${M.fmt(t.x)}  y ${M.fmt(t.y)}`;
        ctx.font = '600 13px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        const tw = ctx.measureText(t2).width + 12;
        let tx = p.x + 16, ty = p.y - 24;
        if (tx + tw > W - 4) tx = p.x - 16 - tw;
        if (ty < 14) ty = p.y + 26;
        tx = Math.max(4, tx);
        ctx.fillStyle = 'rgba(20, 24, 31, .9)'; ctx.fillRect(tx, ty - 11, tw, 22);
        ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 1; ctx.strokeRect(tx + 0.5, ty - 10.5, tw - 1, 21);
        ctx.fillStyle = '#e6e9ee'; ctx.fillText(t2, tx + 6, ty + 0.5);
      }
    });
    ctx.restore();
  }

  function igle() {
    ctx.save(); ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const b of beleske) {
      if (!b.p) continue;
      const p = uEkran(b.p);
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#14181f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 7, p.y - 14); ctx.arc(p.x, p.y - 20, 10, Math.PI * 0.72, Math.PI * 2.28); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a1505'; ctx.fillText(String(b.n), p.x, p.y - 20);
    }
    ctx.restore();
  }

  function nisanKrst() {
    if (!kursor) return;
    const p = uEkran(kursor.w), r = kursor.dodir ? 28 : 18;
    ctx.save(); ctx.strokeStyle = 'rgba(230,233,238,.85)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x + r, p.y); ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x, p.y + r); ctx.stroke();
    ctx.strokeRect(p.x - 4, p.y - 4, 8, 8);
    ctx.restore();
    if (kursor.snap) znakSnapa(kursor.snap);
  }

  /** Lupa iznad prsta: prst pokriva tacku, pa se uvecan deo oko kursora crta iznad (ili sa strane kad nema mesta). */
  function lupa() {
    if (!kursor || !kursor.dodir) return;
    const p = uEkran(kursor.w), R = 58, Z = 2.5;
    let c = { x: p.x, y: p.y - 110 };
    if (c.y - R < 4) c = { x: p.x + (p.x < W / 2 ? 110 : -110), y: Math.max(R + 4, p.y) };
    c.x = Math.min(W - R - 4, Math.max(R + 4, c.x));
    const src = R / Z;
    ctx.save();
    ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = '#14181f'; ctx.fill(); ctx.clip();
    ctx.drawImage(platno, (p.x - src) * dpr, (p.y - src) * dpr, 2 * src * dpr, 2 * src * dpr, c.x - R, c.y - R, 2 * R, 2 * R);
    ctx.restore();
    ctx.save(); ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(c.x - 8, c.y); ctx.lineTo(c.x + 8, c.y); ctx.moveTo(c.x, c.y - 8); ctx.lineTo(c.x, c.y + 8); ctx.stroke();
    ctx.restore();
    return c;
  }

  function ocitavanje(lupaC) {
    const el = $('ocitavanje');
    if (!kursor) { el.hidden = true; $('koord').textContent = ''; return; }
    if (dinVidljiv() && !(gest && gest.tip === 'nisan')) { el.hidden = true; $('koord').textContent = `x ${M.fmt(kursor.w.x)}  y ${M.fmt(kursor.w.y)}`; return; }   // mere su u poljima uz tacku
    const w = kursor.w, z = tacke[tacke.length - 1];
    $('koord').textContent = `x ${M.fmt(w.x)}  y ${M.fmt(w.y)}`;
    const delovi = [];
    if (z && alat !== 'beleska') { const m = M.merenje(z, w); delovi.push((alat === 'krug' ? `r ${M.fmt(m.d)}` : `${M.fmt(m.d)} · ${M.fmt(m.u)}°`) + (kursor.fiksno ? ' (upisano)' : '')); }
    if (kursor.snap && kursor.snap.kind !== 'GRID') delovi.push(SNAP_NAZIV[kursor.snap.kind] || kursor.snap.kind);
    if (!delovi.length) { el.hidden = true; return; }
    el.textContent = delovi.join(' · '); el.hidden = false;
    const p = uEkran(w), ref = lupaC ? { x: lupaC.x, y: lupaC.y - 58 - 16 } : { x: p.x + 16, y: p.y - 30 };
    const r = el.getBoundingClientRect();
    el.style.left = Math.min(W - r.width - 4, Math.max(4, lupaC ? ref.x - r.width / 2 : ref.x)) + 'px';
    el.style.top = Math.max(4, ref.y < 4 && lupaC ? lupaC.y + 58 + 6 : ref.y) + 'px';
  }

  function iscrtaj() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#14181f'; ctx.fillRect(0, 0, W, H);
    if (prek.mreza) { ctx.lineWidth = 1; mreza(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const e of doc.entities) {
      const iz = izabrani.has(e.id);
      ctx.strokeStyle = iz ? '#4fb3ff' : '#e6e9ee'; ctx.lineWidth = iz ? 2.6 : 1.5;
      ctx.setLineDash(iz ? [8, 4] : []);
      putanja(e); ctx.stroke();
    }
    ctx.setLineDash([]);
    okvirCrtaj();
    pregled();
    igle();
    nisanKrst();
    const c = lupa();
    dinMesto();
    ocitavanje(c);
  }

  /** F62: okvir izbora dok se prevlaci: plav pun nadesno (Window, samo celi), zelen isprekidan nalevo (Crossing, i preseceni). */
  function okvirCrtaj() {
    if (!gest || gest.tip !== 'izbor' || !gest.pomeren) return;
    const a = gest.start, b = gest.sada, r = M.okvirIzbora(doc.entities, uSvet(a), uSvet(b)), pres = r.presecanje;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), sw = Math.abs(b.x - a.x), sh = Math.abs(b.y - a.y);
    const boja = pres ? '#50c878' : '#4fb3ff';
    if (r.ids.length) {   // objekti koje bi okvir izabrao isticu se odmah
      const skup = new Set(r.ids);
      ctx.strokeStyle = boja; ctx.lineWidth = 3.2; ctx.globalAlpha = 0.75;
      for (const e of doc.entities) if (skup.has(e.id)) { putanja(e); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = pres ? 'rgba(80, 200, 120, .14)' : 'rgba(79, 179, 255, .14)'; ctx.fillRect(x, y, sw, sh);
    ctx.strokeStyle = boja; ctx.lineWidth = 1.2; ctx.setLineDash(pres ? [6, 4] : []); ctx.strokeRect(x, y, sw, sh); ctx.setLineDash([]);
    const t = (pres ? 'Crossing · i presečeni' : 'Window · samo celi') + ' · ' + r.ids.length + (gest.ukloni ? ' · skida' : '');
    ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(t).width + 12, tx = Math.max(2, Math.min(W - tw - 2, x));
    const ty = y - 16 < 12 ? Math.min(H - 12, y + sh + 16) : y - 16;   // iznad okvira; ako nema mesta, ispod
    ctx.fillStyle = 'rgba(20, 24, 31, .92)'; ctx.fillRect(tx, ty - 11, tw, 22);
    ctx.strokeStyle = boja; ctx.lineWidth = 1; ctx.strokeRect(tx + 0.5, ty - 10.5, tw - 1, 21);
    ctx.fillStyle = boja; ctx.fillText(t, tx + 6, ty + 0.5);
  }

  /* ------------------------------------------------------------ beleske (feedback) */
  let belUredi = null, belTacka = null;
  function otvoriBelesku(b, p) {
    belUredi = b; belTacka = b ? b.p : p;
    const hit = belTacka ? M.pogodak(doc.entities, belTacka, 24 / pogled.s) : null;
    $('belNaslov').textContent = b ? `Beleška ${b.n}` : `Nova beleška ${beleske.length + 1}`;
    $('belKontekst').textContent = b ? (b.objekat ? 'Uz: ' + b.objekat : 'Na crtežu, bez objekta ispod') :
      (hit ? 'Uz: ' + M.opisObjekta(hit.e) : `Mesto ${M.fmt(p.x)}, ${M.fmt(p.y)} (bez objekta ispod)`);
    $('belTekst').value = b ? b.tekst : '';
    $('belObrisi').hidden = !b;
    $('belDlg')._hit = hit;
    $('belDlg').showModal();
    setTimeout(() => $('belTekst').focus(), 50);
  }
  $('belForma').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = $('belTekst').value.trim();
    if (!t) { $('belTekst').focus(); return; }
    if (belUredi) { belUredi.tekst = t; belUredi.izmenjeno = new Date().toISOString(); zapis('beleska-izmena', { n: belUredi.n }); }
    else {
      const hit = $('belDlg')._hit;
      const pre = [...dnevnik].reverse().find((x) => x.a === 'alat' && x.alat !== 'beleska');
      const n = beleske.reduce((m, b) => Math.max(m, b.n), 0) + 1;
      beleske.push({ n, tekst: t, p: belTacka, alat: pre ? pre.alat : '', objekat: hit ? M.opisObjekta(hit.e) : '', vreme: new Date().toISOString() });
      zapis('beleska', { n });
      tost(`Beleška ${n} sačuvana. Pošalji ih iz „Feedback“.`);
    }
    $('belDlg').close(); osveziFb(); posle();
  });
  $('belOtkazi').addEventListener('click', () => $('belDlg').close());
  $('belObrisi').addEventListener('click', () => {
    if (!belUredi) return;
    beleske = beleske.filter((b) => b !== belUredi); zapis('beleska-brisanje', { n: belUredi.n });
    $('belDlg').close(); osveziFb(); renderFbLista(); posle();
  });

  function osveziFb() { $('fbBroj').textContent = String(beleske.length); }
  function renderFbLista() {
    const ol = $('fbLista'); ol.textContent = '';
    if (!beleske.length) { const li = document.createElement('li'); li.className = 'prazno'; li.textContent = 'Još nema beleški. Izaberi alat Beleška i tapni mesto na crtežu.'; ol.appendChild(li); }
    for (const b of beleske) {
      const li = document.createElement('li');
      const n = document.createElement('span'); n.className = 'n'; n.textContent = b.n;
      const t = document.createElement('span'); t.className = 't'; t.textContent = b.tekst;
      const m = document.createElement('span'); m.className = 'm'; m.textContent = [b.alat && 'alat: ' + b.alat, b.objekat].filter(Boolean).join(' · ');
      t.appendChild(m);
      t.addEventListener('click', () => { $('fbDlg').close(); otvoriBelesku(b); });
      const g = document.createElement('button'); g.className = 'd ikona'; g.type = 'button'; g.textContent = '📍'; g.title = 'Pokaži na crtežu';
      g.addEventListener('click', () => { if (b.p) { pogled.cx = b.p.x; pogled.cy = b.p.y; } $('fbDlg').close(); crtaj(); });
      li.append(n, t, g); ol.appendChild(li);
    }
  }
  const uredjaj = () => ({ ekran: `${innerWidth}×${innerHeight} @${+(window.devicePixelRatio || 1).toFixed(2)}x`, dodir: navigator.maxTouchPoints > 0, pregledac: navigator.userAgent.slice(0, 180) });
  const napraviPaket = () => M.paket({ verzija: VERZIJA, utisak: $('fbUtisak').value.trim(), beleske, entities: doc.entities, prekidaci: prek, dnevnik }, uredjaj());
  const pecat = () => new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  function preuzmi(ime, tekst, tip) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([tekst], { type: tip })); a.download = ime;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const fbPoruka = (t) => { $('fbPoruka').textContent = t; };

  $('fbOtvori').addEventListener('click', () => { $('fbUtisak').value = utisak; fbPoruka(''); renderFbLista(); $('fbDlg').showModal(); });
  $('fbUtisak').addEventListener('input', () => { utisak = $('fbUtisak').value; sacuvaj(); });
  $('fbZatvori').addEventListener('click', () => $('fbDlg').close());
  $('fbPosalji').addEventListener('click', async () => {
    const pk = napraviPaket(), txt = M.tekstPaketa(pk), json = JSON.stringify(pk);
    zapis('slanje', { beleski: beleske.length });
    try {
      const fajl = typeof File === 'function' ? new File([json], `mobi-feedback-${pecat()}.json`, { type: 'application/json' }) : null;
      if (fajl && navigator.canShare && navigator.canShare({ files: [fajl] })) { await navigator.share({ title: 'Mobi CAD feedback', text: txt, files: [fajl] }); fbPoruka('Poslato. Beleške ostaju ovde dok ih ne obrišeš.'); return; }
      if (navigator.share) { await navigator.share({ title: 'Mobi CAD feedback', text: txt + '\n\n' + json }); fbPoruka('Poslato. Beleške ostaju ovde dok ih ne obrišeš.'); return; }
    } catch (e) { if (e && e.name === 'AbortError') { fbPoruka('Slanje otkazano.'); return; } }
    if (await kopiraj(txt + '\n\n' + json)) fbPoruka('Ovaj pregledač ne nudi deljenje. Tekst sa crtežom je kopiran: nalepi ga Svemiru u razgovor.');
    else { preuzmi(`mobi-feedback-${pecat()}.json`, json, 'application/json'); fbPoruka('Preuzet je .json fajl: pošalji ga Svemiru.'); }
  });
  async function kopiraj(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (_) {}
    try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (_) { return false; }
  }
  $('fbKopiraj').addEventListener('click', async () => {
    const pk = napraviPaket();
    fbPoruka((await kopiraj(M.tekstPaketa(pk) + '\n\n' + JSON.stringify(pk))) ? 'Kopirano: nalepi Svemiru u razgovor.' : 'Kopiranje nije uspelo; uzmi „Preuzmi .json“.');
  });
  $('fbJson').addEventListener('click', () => { preuzmi(`mobi-feedback-${pecat()}.json`, JSON.stringify(napraviPaket(), null, 1), 'application/json'); fbPoruka('Preuzeto.'); });
  $('fbIsprazni').addEventListener('click', () => {
    if (!beleske.length) return;
    if (!confirm(`Obrisati svih ${beleske.length} beleški? Ovo se ne vraća.`)) return;
    beleske = []; utisak = ''; $('fbUtisak').value = ''; zapis('beleske-ispraznjene'); osveziFb(); renderFbLista(); posle();
  });

  /* ------------------------------------------------------------ meni */
  $('meniOtvori').addEventListener('click', () => { $('pomoc').hidden = true; $('meniDlg').showModal(); });
  $('mZatvori').addEventListener('click', () => $('meniDlg').close());
  $('mPomoc').addEventListener('click', () => { $('pomoc').hidden = !$('pomoc').hidden; });
  $('mDxf').addEventListener('click', () => {
    if (!doc.entities.length) { tost('Crtež je prazan.'); return; }
    preuzmi(`mobi-cad-${pecat()}.dxf`, DXF.entitiesToDxf(doc), 'application/dxf'); zapis('dxf', { n: doc.entities.length }); $('meniDlg').close();
  });
  $('mNovo').addEventListener('click', () => {
    if (doc.entities.length && !confirm('Obrisati ceo crtež? Vrati (↶) može da ga vrati dok ne zatvoriš stranu. Beleške ostaju.')) return;
    zapamti(); doc.entities = []; izabrani.clear(); tacke = []; zapis('novo'); $('meniDlg').close(); posle();
  });

  /* ------------------------------------------------------------ dugmad i tastatura */
  for (const b of document.querySelectorAll('.alat[data-alat]')) b.addEventListener('click', () => postaviAlat(b.dataset.alat));
  document.querySelector('[data-akcija="obrisi"]').addEventListener('click', obrisi);
  $('vrati').addEventListener('click', vrati);
  $('ponovi').addEventListener('click', ponovi);
  $('ceo').addEventListener('click', () => { ceoCrtez(); zapis('ceo'); crtaj(); sacuvaj(); });
  /* F61: OSNAP (F3), ORTO (F8), SNAP (F9, grid snap) i MREZA (F7, samo prikaz) su odvojeni, kao u AutoCAD-u */
  const PREK = { pOsnap: 'osnap', pOrto: 'orto', pSnap: 'snap', pMreza: 'mreza' };
  function renisani() { if (!kursor) return; if (kursor.drzi) primeni(); else nisani(kursor.q, kursor.dodir); }
  function osveziPrek() {
    for (const [id, k] of Object.entries(PREK)) $(id).setAttribute('aria-pressed', String(prek[k]));
    $('pSnap').textContent = 'Snap ' + prek.korak;
    $('pOsnap').textContent = prepis ? (prepis === 'NON' ? 'Bez' : prepis) + ' ·1' : 'Osnap';
    $('pOsnap').classList.toggle('jednom', !!prepis);
    for (const b of document.querySelectorAll('[data-korak]')) b.setAttribute('aria-pressed', String(+b.dataset.korak === prek.korak));
    for (const b of document.querySelectorAll('[data-mod]')) b.setAttribute('aria-pressed', String(prek.modovi.includes(b.dataset.mod)));
    for (const b of document.querySelectorAll('[data-jednom]')) b.setAttribute('aria-pressed', String(prepis === b.dataset.jednom));
  }
  for (const b of document.querySelectorAll('[data-korak]')) b.addEventListener('click', () => {
    prek.korak = +b.dataset.korak; zapis('korak', { korak: prek.korak });
    osveziPrek(); renisani(); crtaj(); sacuvaj(); tost('Snap i mreža: korak ' + prek.korak + (prek.snap ? '' : ' (Snap je isključen)'));
  });
  for (const b of document.querySelectorAll('[data-mod]')) b.addEventListener('click', () => {
    const m = b.dataset.mod, i = prek.modovi.indexOf(m);
    if (i >= 0) prek.modovi.splice(i, 1); else prek.modovi = Object.keys(M.OSNAP_MODOVI).filter((k) => k === m || prek.modovi.includes(k));
    if (i < 0) prek.osnap = true;
    zapis('osnap', { modovi: prek.modovi.join(',') }); osveziPrek(); renisani(); crtaj(); sacuvaj();
  });
  for (const [id, sve] of [['modSve', true], ['modNista', false]]) $(id).addEventListener('click', () => {
    prek.modovi = sve ? Object.keys(M.OSNAP_MODOVI) : []; if (sve) prek.osnap = true;
    zapis('osnap', { modovi: prek.modovi.join(',') }); osveziPrek(); renisani(); crtaj(); sacuvaj();
  });
  for (const b of document.querySelectorAll('[data-jednom]')) b.addEventListener('click', () => { $('snapDlg').close(); jednom(b.dataset.jednom); });
  $('snapOtvori').addEventListener('click', () => { osveziPrek(); $('snapDlg').showModal(); });
  $('snapZatvori').addEventListener('click', () => $('snapDlg').close());
  for (const [id, k] of Object.entries(PREK)) $(id).addEventListener('click', () => {
    if (k === 'osnap' && prepis) { prepis = null; zapis('jednom', { mod: '' }); osveziPrek(); renisani(); osveziUpit(); crtaj(); return; }
    prek[k] = !prek[k]; zapis('prekidac', { [k]: prek[k] }); osveziPrek(); renisani(); crtaj(); sacuvaj();
    if (k === 'osnap' && prek[k] && !prek.modovi.length) tost('Osnap je uključen, ali nijedna objektna tačka nije izabrana (▾).');
  });

  const PRECICE = { l: 'linija', r: 'pravougaonik', c: 'krug', a: 'luk', m: 'pomeri', k: 'kopiraj', i: 'izbor', d: 'mera', b: 'beleska' };
  window.addEventListener('keydown', (e) => {
    const u = e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    if (document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && !u) {
      if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); (e.shiftKey ? ponovi : vrati)(); }
      else if (e.key === 'y' || e.key === 'Y') { e.preventDefault(); ponovi(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); if (u) e.target.blur(); otkazi(); return; }
    if (u) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); gotovo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); obrisi(); return; }
    if (e.key === 'F8') { e.preventDefault(); $('pOrto').click(); return; }
    if (e.key === 'F7') { e.preventDefault(); $('pMreza').click(); return; }
    if (e.key === 'F9') { e.preventDefault(); $('pSnap').click(); return; }
    if (e.key === 'F3') { e.preventDefault(); $('pOsnap').click(); return; }
    if (/^[0-9.\-]$/.test(e.key) && dinVidljiv() && !$('unos').value) {   // F63: kao u AutoCAD-u, kucanje ide u dinamicki unos
      e.preventDefault(); const f = dinUlazi()[0]; f.value += e.key; f.focus(); f.dispatchEvent(new Event('input')); return;
    }
    if (/^[0-9@.\-]$/.test(e.key)) { e.preventDefault(); const f = $('unos'); f.value += e.key; f.focus(); return; }
    const a = PRECICE[e.key.toLowerCase()];
    if (a && !e.altKey) { e.preventDefault(); postaviAlat(a); }
  });

  let tostT = 0;
  function tost(t) { const el = $('tost'); el.textContent = t; el.hidden = false; clearTimeout(tostT); tostT = setTimeout(() => { el.hidden = true; }, 2600); }

  /* ------------------------------------------------------------ start */
  vidljivDeo();
  if (window.visualViewport) { visualViewport.addEventListener('resize', vidljivDeo); visualViewport.addEventListener('scroll', vidljivDeo); }
  new ResizeObserver(() => { vidljivDeo(); velicina(); }).observe(platno);
  velicina();
  osveziPrek(); osveziFb(); postaviAlat('linija');
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(cuvanje); try { localStorage.setItem(M.KLJUC, JSON.stringify({ entities: doc.entities, beleske, utisak, dnevnik, prekidaci: prek, pogled })); } catch (_) {} } });

  /** Za sondu i pregled u konzoli: stanje bez menjanja. */
  window.mobiCad = {
    stanje: () => ({ alat, tacke: tacke.slice(), entities: JSON.parse(JSON.stringify(doc.entities)), izabrani: [...izabrani], beleske: JSON.parse(JSON.stringify(beleske)), prekidaci: { ...prek }, pogled: { ...pogled }, kursor: kursor && { w: kursor.w, baza: kursor.baza, snap: kursor.snap && kursor.snap.kind, drzi: !!kursor.drzi, fiksno: !!kursor.fiksno, gotovo: !!kursor.gotovo, luk: kursor.luk || null, greska: kursor.greska || '', treba: kursor.treba || '' },
      din: { vidljiv: dinVidljiv(), polja: dinUlazi().map((u) => ({ k: u.dataset.k, v: u.value, ph: u.placeholder })), precnik: dinPrecnik, poruka: ($('dinPoruka') || {}).textContent || '' },
      platno: { W, H }, upit: $('upit').textContent, istorija: istorija.length }),
    uEkran: (p) => { const q = uEkran(p), r = platno.getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top }; },
    paket: napraviPaket,
    verzija: VERZIJA,
  };
})();
