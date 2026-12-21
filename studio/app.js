/* cad-lab studio — platno, komandna linija, OSNAP/ORTHO, dodir sa lupom, dnevnik poteza, auto-provera.
 * Sve racunanje (vezbe, projekcije, grader, snap, trim, offset) i same komande (studio/komande.js)
 * dolaze iz istih modula koje testira Node; ovde je samo stranica: crtanje, dodir, dugmad, skladiste. */
(function () {
  'use strict';
  const R = window.cadlab.require;
  const { VEZBE: PROJEKCIJE } = R('katalog/vezbe.js');
  const RV = R('katalog/vezbe-ravne.js');
  // ravne vezbe (V00, stalne mere) idu prve, pa katalog tri projekcije
  const VEZBE = [...RV.RAVNE, ...PROJEKCIJE];
  // F65: slobodan crtez (mm ili cm, bez zadatka i ocene) je na dnu liste; ne predaje se profesoru
  const SLB = R('katalog/slobodno.js');
  const SVE = [...VEZBE, ...SLB.SLOBODNI, ...SLB.ZADACI];
  const ST = R('studio/stampa.js');
  const P = R('katalog/projekcije.js');
  const G = R('katalog/grader.js');
  const SVG = R('katalog/svg.js');
  const SN = R('core/snaps.js');
  const DOC = R('core/doc.js');
  const SR = R('core/srafura.js');
  const U = R('studio/unos.js');
  const MR = R('studio/mere.js');
  const K = R('studio/komande.js');
  const PK = R('predaja/cadpack.js');
  const QR = R('predaja/qr.js');
  const KOTA = R('core/kota.js');
  const DXF = R('core/dxf.js');
  const PSVT = R('katalog/psvt.js');
  const UP = R('katalog/upitnik.js');
  const SL = R('predaja/slanje.js');
  const KOR = R('katalog/koraci.js');
  const OBJ = R('katalog/objasnjenja.js');
  const J = R('studio/jezik.js');
  const PN = R('studio/panel.js');
  const SLJ = R('studio/slojevi.js');   // F87: slojevi, tipovi linija, LTSCALE
  const POD = R('studio/podloga.js');   // F91: crtez iz Zadatka 1 kao podloga za gledanje i kopiranje u Zadatak 2
  const KUR = R('katalog/kurikulum.js');   // F88: postepeno otkrivanje komandi po vezbama
  const DR = R('studio/dril.js');   // F88: trening kucanja komandi
  const MJ = R('studio/mobi-jezgro.js');   // K1: OSNAP modovi, korak mreze, jednokratni snap
  const PR = R('studio/projekti.js');   // K2: vise projekata, .cadlab.json, DXF uvoz

  const $ = (id) => document.getElementById(id);
  const CIST_CAD = document.body.classList.contains('cist-cad');
  const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); };
  const jeOtvoren = (id) => { const d = $(id); return !!(d && d.open); };
  /** Slojevi kako ih student vidi na dugmadima, i tip linije u oceni (grader) koji im odgovara. */
  const IME_SLOJA = { VIDLJIVE: 'Vidljive', NEVIDLJIVE: 'Nevidljive', OSE: 'Ose' };
  const TIP_SLOJA = { VIDLJIVE: 'vidljive', NEVIDLJIVE: 'nevidljive', OSE: 'ose' };
  const bezHtml = (t) => String(t).replace(/[<>&]/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[z]);
  /** Tekst koraka: `ovako` je ono sto se kuca. */
  const saKodom = (t) => bezHtml(t).replace(/`([^`]+)`/g, '<code>$1</code>');
  const platno = $('platno'), ctx = platno.getContext('2d');
  const SESIJA = Math.random().toString(36).slice(2, 10);
  /** Oznaka objave iz adrese skripte (app.js?v=...), upisuje je tools/build-studio.js; ulazi u dnevnik uz svaku otvorenu vezbu. */
  const VERZIJA = (/[?&]v=([\w.-]+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || 'bez-oznake';

  // ------------------------------------------------------------ stanje
  /** F92: vezba ovog prozora (sessionStorage je po prozoru): dva prozora, Zadatak 1 i Zadatak 2, ne menjaju jedan drugom vezbu pri F5. */
  function vezbaProzora() { try { return sessionStorage.getItem('cadlab.vezba'); } catch (_) { return null; } }
  const KLJUC_CAD_PREK = 'cadlab.cad.prekidaci';
  function citajCadPrekidace() {
    const p = { osnap: true, ortho: false, mreza: true, snap: true, korak: MJ.KORAK_PODRAZUMEVAN, modovi: MJ.OSNAP_PODRAZUMEVANI.slice() };
    try {
      const s = JSON.parse(localStorage.getItem(KLJUC_CAD_PREK) || 'null');
      if (!s || typeof s !== 'object') return p;
      for (const k of ['osnap', 'ortho', 'mreza', 'snap']) if (typeof s[k] === 'boolean') p[k] = s[k];
      if (MJ.KORACI.includes(s.korak)) p.korak = s.korak;
      if (Array.isArray(s.modovi)) p.modovi = Object.keys(MJ.OSNAP_MODOVI).filter((k) => s.modovi.includes(k));
    } catch (_) { /* neispravno skladiste prekidaca */ }
    return p;
  }
  const cadPr = CIST_CAD ? citajCadPrekidace() : null;
  const pocReg = CIST_CAD ? PR.spisak(localStorage) : null;
  const pocAkt = pocReg ? (pocReg.spisak.find((x) => x.id === pocReg.aktivan) || pocReg.spisak[0]) : null;
  const S = {
    indeks: localStorage.getItem('cadlab.indeks') || 'primer',
    ime: localStorage.getItem('cadlab.ime') || '',
    vezba: CIST_CAD ? (pocAkt && pocAkt.jedinica === 'mm' ? 'SLOBODNO' : 'SLOBODNO-CM') : (vezbaProzora() || localStorage.getItem('cadlab.vezba') || 'V01'),   // F92: svaki prozor pamti svoju vezbu
    projId: pocAkt ? pocAkt.id : null,
    projNaziv: pocAkt ? pocAkt.naziv : 'Slobodan crtež',
    ent: [], undo: [], nextId: 1,
    pogled: 'nacrt', sloj: 'VIDLJIVE',
    osnap: cadPr ? cadPr.osnap : true, ortho: cadPr ? cadPr.ortho : true, grid: cadPr ? cadPr.mreza : false, gridSnap: cadPr ? cadPr.snap : false, dyn: true,
    korak: cadPr ? cadPr.korak : MJ.KORAK_PODRAZUMEVAN,
    osnapModovi: cadPr ? cadPr.modovi : MJ.OSNAP_PODRAZUMEVANI.slice(),
    snapJednom: null, drzi: null,
    beleske: [], utisak: '', beleskaMod: false, prikaziFb: !CIST_CAD ? false : localStorage.getItem('cadlab.cad.prikaziFeedback') !== '0',
    dodir: matchMedia('(pointer: coarse)').matches,   // poslednji pokazivac na platnu je prst: tabla mera je usidrena, smer daju strelice
    view: { s: 4, vx: 40, vy: 0 },          // px po mm, centar pogleda u mm
    kursor: { x: 0, y: 0 }, ekran: { x: 0, y: 0 }, snap: null, imaKursor: false,
    kom: null, poslednjaKom: null, lupa: null,
    ocekivano: null, telo: null, v: null,
    proveraRazlika: null,
    jezik: J.jezik(localStorage.getItem(J.KLJUC)),   // F51: SR, SR+EN (podrazumevano) ili EN
  };
  const W = () => platno.clientWidth, H = () => platno.clientHeight;
  /** Jedinica crteza tekuce vezbe (mm; V20 se crta u cm): pise se uz koordinate i mere u oceni. */
  const jedinica = () => (S.v && S.v.jedinica) || 'mm';

  // ------------------------------------------------------------ dnevnik poteza
  // isti kljuc indeksa kao za parametre zadatka: "2024 / 0123" i "2024/0123" su isti student
  const kljuc = (k) => `cadlab.${k}.${P.kljucIndeksa(S.indeks)}.${S.vezba}`;
  /** Crtez i dnevnik sacuvani pod starim kljucem (pre 03.12.2026: razmaci nisu uklanjani) prelaze na nov. */
  function preseliStariKljuc() {
    // F41: kljuc je broj/godina ("91/2026" -> "91/26"); crtez sacuvan pod zapisom indeksa prelazi na nov kljuc
    for (const k of ['crtez', 'dnevnik']) {
      for (const zapis of [P.kljucIndeksaDoslovno(S.indeks), S.indeks.trim().toLowerCase()]) {
        const star = `cadlab.${k}.${zapis}.${S.vezba}`;
        if (star === kljuc(k) || localStorage.getItem(kljuc(k)) != null) continue;
        const v = localStorage.getItem(star);
        if (v != null && upisi(kljuc(k), v)) localStorage.removeItem(star);
      }
    }
  }
  /** Upis u skladiste pregledaca koji ne rusi komandu: pun prostor ili privatni rezim daju poruku, ne izuzetak. */
  let skladisteUpozoreno = false;
  function upozoriSkladiste() {
    if (skladisteUpozoreno) return;
    skladisteUpozoreno = true;
    const u = document.createElement('div'); u.className = 'skladiste-upozorenje'; u.setAttribute('role', 'alert');
    u.textContent = CIST_CAD
      ? 'Skladište pregledača je puno ili isključeno: crtež se više ne čuva automatski. Odmah preuzmi .cadlab.json ili DXF.'
      : 'Skladište pregledača je puno ili isključeno: crtež se više ne čuva. Odmah predaj .cadpack (Predaja), pa oslobodi prostor ili otvori studio u običnom prozoru.';
    (document.querySelector('.platno-okvir') || document.body).appendChild(u);
  }
  function upisi(k, v) {
    try { localStorage.setItem(k, v); return true; }
    catch (_) { upozoriSkladiste(); return false; }
  }
  /** Granica dnevnika po vezbi: preko nje se izbacuju najstariji redovi, a prvi red to izricito kaze (profesor vidi da je skraceno). */
  const DNEVNIK_MAX = 1500000;
  function skratiDnevnik(tekst) {
    if (tekst.length <= DNEVNIK_MAX) return tekst;
    const redovi = tekst.split('\n').filter(Boolean);
    let izbaceno = 0, prethodno = 0;
    if (redovi.length) { try { const p = JSON.parse(redovi[0]); if (p.ev === 'dnevnik-skracen') { prethodno = p.izbaceno || 0; redovi.shift(); } } catch (_) { /* prvi red nije oznaka */ } }
    let duzina = redovi.reduce((s, r) => s + r.length + 1, 0);
    while (redovi.length > 1 && duzina > DNEVNIK_MAX * 0.8) { duzina -= redovi.shift().length + 1; izbaceno++; }
    const oznaka = JSON.stringify({ t: new Date().toISOString(), sid: SESIJA, indeks: S.indeks, vezba: S.vezba, ev: 'dnevnik-skracen', izbaceno: prethodno + izbaceno });
    return oznaka + '\n' + redovi.join('\n') + '\n';
  }
  function zapisi(ev, podaci) {
    if (CIST_CAD) {
      if (!S.dnevnikKad) S.dnevnikKad = [];
      S.dnevnikKad.push({ t: new Date().toISOString(), ev, ...(podaci || {}) });
      if (S.dnevnikKad.length > MJ.DNEVNIK_MAX) S.dnevnikKad.shift();
      return;
    }
    const red = JSON.stringify({ t: new Date().toISOString(), sid: SESIJA, indeks: S.indeks, vezba: S.vezba, ev, ...podaci });
    const k = kljuc('dnevnik');
    upisi(k, skratiDnevnik((localStorage.getItem(k) || '') + red + '\n'));
    // F53: vezba izbora prati da li je visak obrisan jednim okvirom (motor upisuje crtez pre dogadjaja brisanja)
    if (S.v && S.v.pocetak && S.pracenje && PRACENI.has(ev)) {
      KOR.pratiBrisanja(S.pracenje, ev, podaci);
      if (ev === 'brisanje') { sacuvajCrtez(); osveziKorake(); }
    }
  }
  const PRACENI = new Set(['prozor', 'izbor', 'komanda', 'brisanje']);
  function sacuvajCrtez() {
    if (CIST_CAD && S.projId) {
      if (!PR.sacuvajProjekat(localStorage, S.projId, {
        naziv: S.projNaziv, jedinica: jedinica(), ent: S.ent, nextId: S.nextId, ime: S.ime,
        slojevi: S.slojevi, ltscale: S.ltscale, dimstil: S.dimstil, beleske: S.beleske, utisak: S.utisak,
      })) upozoriSkladiste();
      return;
    }
    // F86/F87: slojevi, LTSCALE i stil kota idu uz crtez samo kad postoje (stari zapis ostaje isti)
    // F98: i izmenjeni osnovni slojevi punog CAD-a (S.slojevi.osnovni); crtez bez izmena ostaje isti zapis
    const sl = S.slojevi && (Object.keys(S.slojevi.korisnicki || {}).length || Object.keys(S.slojevi.stanje || {}).length || Object.keys(S.slojevi.osnovni || {}).length) ? { slojevi: S.slojevi } : {};
    upisi(kljuc('crtez'), JSON.stringify({ ent: S.ent, nextId: S.nextId, ime: S.ime, ...(S.v && S.v.pocetak ? { pracenje: S.pracenje } : {}), ...sl,
      ...(S.ltscale ? { ltscale: S.ltscale } : {}), ...(S.dimstil ? { dimstil: S.dimstil } : {}) }));
  }
  function ucitajCrtez() {
    if (CIST_CAD && S.projId) {
      const p = PR.ucitajProjekat(localStorage, S.projId);
      S.projId = p.id; S.projNaziv = p.naziv;
      S.ent = p.ent; S.nextId = p.nextId; S.ime = p.ime || '';
      S.slojevi = p.slojevi; S.ltscale = p.ltscale; S.dimstil = p.dimstil;
      S.beleske = p.beleske || []; S.utisak = p.utisak || '';
      if (!SLJ.OSNOVNI[S.sloj] && !S.slojevi.korisnicki[S.sloj]) izaberi('sloj', 'VIDLJIVE');
      S.undo = []; S.redo = [];
      if (typeof osveziFeedback === 'function') osveziFeedback();
      return;
    }
    let d = null;
    try { d = JSON.parse(localStorage.getItem(kljuc('crtez')) || 'null'); } catch (_) { d = null; }
    S.ent = d && Array.isArray(d.ent) ? d.ent : []; S.nextId = d && d.nextId ? d.nextId : 1; S.ime = (d && d.ime) || localStorage.getItem('cadlab.ime') || '';
    S.slojevi = SLJ.procitaj(d && d.slojevi);   // F87
    S.ltscale = d && Number.isFinite(d.ltscale) && d.ltscale > 0 ? d.ltscale : null;
    S.dimstil = d && d.dimstil && Object.keys(KOTA.ociscenStil(d.dimstil)).length ? KOTA.ociscenStil(d.dimstil) : null;   // F86
    if (!SLJ.OSNOVNI[S.sloj] && !S.slojevi.korisnicki[S.sloj]) izaberi('sloj', 'VIDLJIVE');   // sopstveni sloj drugog crteza
    // F53: vezba izbora pocinje gotovom scenom (prvo otvaranje); posle toga vazi sacuvan crtez
    S.pracenje = (d && d.pracenje) || KOR.novoPracenje();
    if (!d && S.v && S.v.pocetak) S.ent = RV.pocetnaScena(S.v);
    // F78: kota nacrtana pre razmere napomena (crtez u cm) dobija razmeru vezbe, da joj se broj i strelice vide
    const rn = K.razmeraNapomena(S);
    if (rn > 1) for (const e of S.ent) if (e && e.type === 'DIMENSION' && e.kota && e.kota.razmera == null) e.kota.razmera = rn;
    S.undo = []; S.redo = [];
  }
  /**
   * F91: crtez iz prethodnog zadatka (Zadatak 2 -> V21) se samo cita iz skladista (getItem, nikad upis) i drzi u S.podloga
   * kao podloga za gledanje i kopiranje (komanda Z1). Ne ulazi u crtez, stampu, DXF ni paket dok se ne kopira.
   */
  function ucitajPodlogu() {
    S.podloga = null; S.podlogaSlojevi = null; S.podlogaVidi = false;
    const od = S.v && S.v.podloga;
    if (!od) return;
    const r = POD.citaj(localStorage, [P.kljucIndeksa(S.indeks), P.kljucIndeksaDoslovno(S.indeks), S.indeks.trim().toLowerCase()], od);
    S.podloga = r ? r.ent : []; S.podlogaSlojevi = r ? r.slojevi : null;
  }
  /** Red za Zadatak 2 u panelu Zadatak: podloga on/off i kopiranje iz Zadatka 1 (samo vezba koja ima podlogu). */
  function osveziPodlogaRed() {
    const red = $('podlogaRed');
    if (!red) return;
    const ima = !!(S.v && S.v.podloga);
    red.hidden = !ima;
    if (!ima) return;
    $('podlogaPrikazi').setAttribute('aria-pressed', S.podlogaVidi ? 'true' : 'false');
    $('podlogaStanje').textContent = S.podloga && S.podloga.length
      ? `Crtež iz Zadatka 1: ${S.podloga.length} objekata (samo gledanje).`
      : 'Nema crteža iz Zadatka 1 pod ovim indeksom u ovom pregledaču. Otvori Zadatak 1 (V21) pod istim indeksom ili ga vrati: „Vrati sa servera“ (crtež koji si poslao profesoru) ili iz svog .cadpack paketa.';
    $('podlogaPaket').hidden = !!(S.podloga && S.podloga.length);   // F93: crtez Zadatka 1 nestao iz pregledaca
    $('podlogaServer').hidden = $('podlogaPaket').hidden;            // F94: ili ga vrati sa servera (svoja predaja)
  }
  function postaviPodlogu(vidi) {
    if (!(S.v && S.v.podloga)) return;
    ucitajPodlogu(); S.podlogaVidi = !!vidi && S.podloga.length > 0;
    osveziPodlogaRed(); crtaj();
    if (vidi && !S.podloga.length) poruka('Nema tvog crteža iz Zadatka 1 pod ovim indeksom u ovom pregledaču.');
  }
  if (!CIST_CAD) {
    $('podlogaPrikazi').addEventListener('click', () => postaviPodlogu($('podlogaPrikazi').getAttribute('aria-pressed') !== 'true'));
    $('podlogaKopiraj').addEventListener('click', () => { const vidi = S.podlogaVidi; ucitajPodlogu(); S.podlogaVidi = vidi; pokreni('ZADATAK1'); osveziPodlogaRed(); });
  }
  /**
   * F92: Zadatak 1 u drugom prozoru, pored Zadatka 2 (kao dva otvorena crteza u AutoCAD-u). Isti indeks i jezik; prozor ima
   * ime, pa ponovni klik vraca isti prozor umesto novog. Kopira se Ctrl+C tamo i Ctrl+V ovde (ostava je zajednicka).
   */
  function otvoriPodloguUProzoru() {
    const od = S.v && S.v.podloga;
    if (!od) return null;
    const u = new URL(location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('vezba', od); u.searchParams.set('indeks', S.indeks); u.searchParams.set('jezik', S.jezik); u.searchParams.set('kopija', '1');
    const w = window.open(u.toString(), 'cadlab-' + od);
    zapisi('prozor-podloge', { od, otvoren: !!w });
    poruka(w ? `Zadatak 1 (${od}) je otvoren u drugom prozoru. Tamo izaberi osnovu okvirom i pritisni Ctrl+C, pa se vrati ovde i pritisni Ctrl+V.`
      : 'Pregledač nije dozvolio nov prozor. Dozvoli iskačuće prozore za ovu stranicu ili koristi dugme „Iz Zadatka 1“.');
    if (w) try { w.focus(); } catch (_) { /* drugi prozor */ }
    return w;
  }
  if (!CIST_CAD) $('podlogaProzor').addEventListener('click', otvoriPodloguUProzoru);
  /**
   * F93: Otvori .cadpack — crtez iz paketa nazad u Studio, kao OPEN u AutoCAD-u (studio/otvori-paket.js). Za studenta
   * koji je izgubio crtez u pregledacu (drugi racunar, obrisano skladiste): paket preuzet dugmetom „Preuzmi .cadpack“ ili
   * dobijen od profesora. Crtez ide pod indeks i vezbu iz paketa. Paket Zadatka 1 otvoren u Zadatku 2 postaje podloga
   * (Iz Zadatka 1, Ctrl+C / Ctrl+V); paket ovog zadatka zamenjuje crtez (U vraca); paket druge vezbe otvara tu vezbu.
   * Postojeci crtez se zamenjuje tek posle potvrde i cuva se kao rezerva. Dnevnik dobija red „paket-otvoren“ (profesor vidi).
   */
  const OP = R('studio/otvori-paket.js');
  const KLJUC_REZERVE = 'cadlab.rezerva';
  function procitajSacuvan(k) { try { const d = JSON.parse(localStorage.getItem(k) || 'null'); return d && Array.isArray(d.ent) ? d : null; } catch (_) { return null; } }
  function otvoriPaket(tekst, imeFajla) {
    const r = OP.crtezIzPaketa(tekst);
    if (r.greska) { poruka(r.greska); return null; }
    const v = SVE.find((x) => x.id === r.vezba);
    if (!v) { poruka(`Paket je za vežbu ${r.vezba}, a nje nema u ovom Studiju.`); return null; }
    if (!r.indeks) { poruka('U paketu nema broja indeksa.'); return null; }
    const primer = !S.indeks.trim() || S.indeks.trim().toLowerCase() === 'primer';
    const drugiIndeks = !SL.istiStudent(r.indeks, S.indeks);
    if (drugiIndeks && !primer && !confirm(`Paket je za indeks ${r.indeks}, a u Studiju je upisan ${S.indeks.trim()}. Otvoriti crtež pod indeksom ${r.indeks}?`)) return null;
    const ki = P.kljucIndeksa(r.indeks), kCrtez = `cadlab.crtez.${ki}.${v.id}`, kDnevnik = `cadlab.dnevnik.${ki}.${v.id}`;
    const ovde = v.id === S.vezba;   // paket ovog zadatka: zamena crteza u ovom prozoru (U vraca)
    const postojeci = ovde && !drugiIndeks ? { ent: S.ent } : procitajSacuvan(kCrtez);
    if (postojeci && postojeci.ent.length && !confirm(`U ovom pregledaču već postoji tvoj crtež ${v.id} (${postojeci.ent.length} objekata). Zameniti ga crtežom iz paketa (${r.ent.length} objekata)?`)) return null;
    if (postojeci && postojeci.ent.length) upisi(`${KLJUC_REZERVE}.${ki}.${v.id}`, localStorage.getItem(kCrtez) || JSON.stringify(postojeci));
    let n = 0;
    const ent = r.ent.map((e) => ({ ...e, id: 'S' + (++n) }));
    const opis = OP.opis(r);
    const zapis = { fajl: String(imeFajla || '').slice(-120), vezba: v.id, indeks: r.indeks, kreirano: r.kreirano, manifest_sha256: r.manifestSha, ispravan: r.ispravan,
      objekata: ent.length, srafura: r.broj.srafura, ...(r.broj.srafuraTrake ? { srafuraTrake: r.broj.srafuraTrake } : {}), ...(r.broj.preskoceno ? { preskoceno: r.broj.preskoceno } : {}) };
    const bezDnevnika = !(localStorage.getItem(kDnevnik) || '').trim();
    if (bezDnevnika && r.dnevnik) upisi(kDnevnik, skratiDnevnik(r.dnevnik.endsWith('\n') ? r.dnevnik : r.dnevnik + '\n'));   // dokaz rada iz paketa ide dalje
    if (drugiIndeks) { S.indeks = r.indeks; inIndeks.value = r.indeks; }
    const upozorenje = r.ispravan ? '' : ' Pažnja: paket ne prolazi proveru (menjan je posle preuzimanja), pa to piše i u dnevniku.';
    const trake = r.broj.srafuraTrake ? ` Šrafura bez granice u crtežu (zid pomeren posle šrafiranja): ${r.broj.srafuraTrake}. Izgled je isti, ali površina nije izračunata.` : '';
    if (ovde) {
      if (drugiIndeks) ucitajVezbu();
      M.snimak(true);
      S.ent = ent; S.nextId = n + 1; if (r.ime) S.ime = r.ime; S.izbor = [];
      M.posle('paket-otvoren', zapis);
      osveziSlojeve(); ocistiProveru(); zumSve(); osveziPrijavu(); osvezi();
      poruka(`Otvoren paket ${v.id}: ${opis}.${postojeci && postojeci.ent.length ? ' Prethodni crtež vraća U.' : ''}${trake}${upozorenje}`);
      return { r, vezba: v.id };
    }
    const d = { ent, nextId: n + 1, ime: r.ime || (postojeci && postojeci.ime) || '' };
    if (!upisi(kCrtez, JSON.stringify(d))) { poruka('Crtež nije upisan: skladište pregledača je puno.'); return null; }
    const red = JSON.stringify({ t: new Date().toISOString(), sid: SESIJA, indeks: r.indeks, vezba: v.id, ev: 'paket-otvoren', ...zapis });
    upisi(kDnevnik, skratiDnevnik((localStorage.getItem(kDnevnik) || '') + red + '\n'));
    if (S.v && S.v.podloga === v.id) {   // Zadatak 1 u prozoru Zadatka 2: podloga se odmah vidi
      if (drugiIndeks) ucitajVezbu(); else ucitajPodlogu();
      S.podlogaVidi = S.podloga.length > 0; osveziPodlogaRed(); zumSve(); osveziPrijavu(); osvezi();
      zapisi('paket-otvoren', { ...zapis, kao: 'podloga' });
      poruka(`${v.id} je vraćen iz paketa: ${opis}. Sad „Iz Zadatka 1“ ili „Zadatak 1 u novom prozoru“, pa Ctrl+C / Ctrl+V.${trake}${upozorenje}`);
      return { r, vezba: v.id };
    }
    selV.value = v.id; S.vezba = v.id; ucitajVezbu(); osveziPrijavu(); zumSve(); osvezi();
    poruka(`Otvoren paket ${v.id}: ${opis}.${trake}${upozorenje}`);
    return { r, vezba: v.id };
  }
  function izaberiPaket() { const f = $('paketFajl'); if (!f) return; f.value = ''; f.click(); }
  on('paketFajl', 'change', () => {
    const fajl = $('paketFajl').files && $('paketFajl').files[0];
    if (!fajl) return;
    if (fajl.size > OP.NAJVECI_PAKET) { poruka('Fajl je prevelik za .cadpack.'); return; }
    poruka(`Otvaram „${fajl.name}“…`);
    const rd = new FileReader();
    rd.onload = () => { if (jeOtvoren('dnevnikDlg')) dlg.close(); otvoriPaket(String(rd.result || ''), fajl.name); };
    rd.onerror = () => poruka('Fajl nije pročitan.');
    rd.readAsText(fajl);
  });
  on('otvoriPaket', 'click', izaberiPaket);
  on('podlogaPaket', 'click', izaberiPaket);
  /**
   * F92: drugi prozor istog pregledaca je promenio skladiste. Crtez Zadatka 1 (podloga) se odmah ponovo cita, da Z1 i
   * podloga u Zadatku 2 prate izmene iz prozora Zadatka 1. Isti zadatak otvoren u dva prozora: upozorenje, jer poslednji
   * upis pobedjuje (crtez se ne ucitava sam, da se ne izgubi ono sto se crta u ovom prozoru).
   */
  let upozorenDrugiProzor = false;
  window.addEventListener('storage', (ev) => {
    if (!ev.key || !S.v) return;
    const od = S.v.podloga;
    if (od && ev.key.startsWith('cadlab.crtez.') && ev.key.endsWith('.' + od)) {
      const vidi = S.podlogaVidi; ucitajPodlogu(); S.podlogaVidi = vidi && S.podloga.length > 0; osveziPodlogaRed(); crtaj();
      return;
    }
    if (ev.key === kljuc('crtez') && !upozorenDrugiProzor) {
      upozorenDrugiProzor = true;
      zapisi('drugi-prozor', { vezba: S.vezba });
      poruka(`Pažnja: ${S.vezba} je otvoren i u drugom prozoru, pa se crteži prepisuju. Crtaj ${S.vezba} samo u jednom prozoru, a drugi zatvori.`);
    }
  });

  // ------------------------------------------------------------ vezba
  /** F97/F98: pun CAD = slobodan crtez bez predaje i ocene (SLOBODNO, SLOBODNO-CM). */
  const punCad = (v) => !!(v && v.slobodan && !v.predaja);
  const jeCistCad = (v) => CIST_CAD || punCad(v);
  const saveCadPrek = () => {
    if (!CIST_CAD) return;
    upisi(KLJUC_CAD_PREK, JSON.stringify({ osnap: S.osnap, ortho: S.ortho, mreza: S.grid, snap: S.gridSnap, korak: S.korak, modovi: S.osnapModovi }));
  };
  function osveziBtnProjekti() {
    const b = $('btnProjekti');
    if (!b) return;
    const naziv = (S.projNaziv || 'Slobodan crtež').trim();
    b.textContent = `${naziv} · ${jedinica()} ▾`;
  }
  function ucitajVezbu() {
    const v = CIST_CAD
      ? (SLB.SLOBODNI.find((x) => x.id === S.vezba) || SLB.SLOBODNI.find((x) => x.id === 'SLOBODNO-CM') || SLB.SLOBODNI[0])
      : (SVE.find((x) => x.id === S.vezba) || VEZBE[0]);
    S.v = v; S.vezba = v.id; S.drzi = null;
    if (CIST_CAD) upisi('cadlab.cad.jedinica', v.jedinica || 'cm');
    // ravna vezba: jedan crtez (pogled nacrt), bez izbora pogleda i bez parametara indeksa
    const grupaPogleda = document.querySelector('[role="group"][aria-label="Pogled"]');
    if (grupaPogleda) grupaPogleda.hidden = !!v.ravna;
    if (v.ravna && S.pogled !== 'nacrt') izaberi('pogled', 'nacrt');
    const par = v.ravna ? {} : P.parametriZa(v, S.indeks);
    if (v.slobodan) {
      S.telo = null; S.ocekivano = null; S.raspored = null;   // F65: nema zadatka ni ocene
    } else if (v.ravna) {
      const O = RV.ocekivanoRavne(v);
      S.telo = null; S.ocekivano = O.pogledi; S.raspored = O.raspored;
    } else {
      S.telo = P.teloZa(v, par);
      const T = P.triProjekcije(S.telo);
      S.ocekivano = T.pogledi; S.raspored = T.raspored;
    }
    if ($('vezba')) $('vezba').title = `${v.id} · ${v.naziv}`;   // F65: izbor je uzak, pun naziv je u opisu
    if ($('zadatakNaslov')) $('zadatakNaslov').textContent = v.ravna ? `${v.id} · ${v.naziv}` : `${v.id} · ${v.naziv} · nivo ${v.nivo}`;
    if ($('zadatakCilj')) {
      $('zadatakCilj').textContent = `${v.cilj} Komande: ${v.komande.join(', ')}.`;
      if (v.uputstvo) { const a = document.createElement('a'); a.href = v.uputstvo; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' Koraci vežbe →'; $('zadatakCilj').appendChild(a); }
    }
    // F65: slobodan crtez nema crtez zadatka ni korake
    const crtezOkvir = document.querySelector('.crtez-okvir');
    if (crtezOkvir) crtezOkvir.style.display = v.slobodan ? 'none' : '';
    // F97: pun CAD (slobodan crtez bez predaje) nema ocenu: Proveri se skriva, na telefonu je na njegovom mestu Stampa
    const bioPun = document.body.classList.contains('crtez-slobodan'), pun = punCad(v);
    document.body.classList.toggle('crtez-slobodan', pun);
    // F98: pun CAD je samo platno: bocni panel zadatka se zatvara (dugme Zadatak ga otvara), a pri povratku u vezbu
    // na racunaru se ponovo otvara; dugmad slojeva vezbe (Vidljive, Nevidljive, Ose) su skrivena (CSS), sloj se bira listom
    if (!CIST_CAD && pun !== bioPun && (pun || !matchMedia(MALI_EKRAN).matches) && $('zadatak')) {
      $('zadatak').hidden = pun; $('rucicaPanela').hidden = pun; $('btnZadatak').setAttribute('aria-pressed', String(!pun));
      requestAnimationFrame(() => { osveziPlatno(); crtaj(); });
    }
    if ($('zadatakKoraci')) $('zadatakKoraci').hidden = !!v.slobodan;
    if (v.slobodan && $('korakSada')) $('korakSada').hidden = true;
    if ($('zadatakSvg')) $('zadatakSvg').innerHTML = v.slobodan ? '' : v.ravna ? RV.svgRavne(v) : SVG.listZadatka(v, S.telo, { indeks: S.indeks });
    if ($('vratiScenu')) $('vratiScenu').hidden = !v.pocetak;
    if (!CIST_CAD) prikaziObjasnjenje(v);
    if (!CIST_CAD) {
      upisi('cadlab.indeks', S.indeks); upisi('cadlab.vezba', S.vezba);
      try { sessionStorage.setItem('cadlab.vezba', S.vezba); } catch (_) { /* bez sessionStorage: vazi poslednja vezba */ }   // F92
    }
    preseliStariKljuc(); ucitajCrtez(); ucitajPodlogu(); osveziPodlogaRed(); prekiniKom(); ocistiProveru();
    primeniRezim(); osveziSlojeve();   // F88: alati vezbe; F87: slojevi ovog crteza
    osveziKorake(); osveziBtnProjekti();
    zumVezba();
    if (!CIST_CAD) {
      zapisi('vezba', { parametri: par, studio: VERZIJA });
      zapisi('jezik', { vr: S.jezik, otvaranje: true });   // F51: profesor vidi u kom polozaju jezika je vezba radjena
    }
    poruka(jeCistCad(v)
      ? `Slobodan crtež (${v.jedinica || 'cm'}) · dodirni alat dole ili nacrtaj prstom.`
      : v.ravna ? `Vežba ${v.id} (${v.naziv}) za indeks ${S.indeks}. ${v.poruka || 'Mere su u zadatku.'}`
      : `Vežba ${v.id} (${v.naziv}) za indeks ${S.indeks}. Pre crtanja izaberi pogled: osnova ide ispod prednjeg izgleda, bočni izgled desno.`);
    obavestiOIndeksu();
  }

  // ------------------------------------------------------------ transformacije
  const uEkran = (p, V = S.view, ox = W() / 2, oy = H() / 2) => ({ x: ox + (p.x - V.vx) * V.s, y: oy - (p.y - V.vy) * V.s });
  const uSvet = (q) => ({ x: S.view.vx + (q.x - W() / 2) / S.view.s, y: S.view.vy - (q.y - H() / 2) / S.view.s });

  let cekaZum = null;
  /** uvlaka = deo platna (px) koji je prekriven odozgo ili zdesna (kartica ocene): okvir se uklapa u ostatak. */
  function zumOkvir(minx, miny, maxx, maxy, uvlaka) {
    const w = Math.max(maxx - minx, 10), h = Math.max(maxy - miny, 10);
    const pw = W(), ph = H();
    // u polozenom telefonu sa tastaturom platno moze pasti na 0 px: ne postavljaj s = 0, vec odlozi dok se ne otvori
    if (pw < 20 || ph < 20) { cekaZum = [minx, miny, maxx, maxy]; return; }
    cekaZum = null;
    const gore = Math.max(0, Math.min((uvlaka && uvlaka.gore) || 0, ph - 20)), desno = Math.max(0, Math.min((uvlaka && uvlaka.desno) || 0, pw - 20));
    const s = Math.max(0.05, Math.min(200, Math.min((pw - desno) / (w * 1.25), (ph - gore) / (h * 1.25))));
    S.view.s = s;
    // sredina okvira pada u sredinu slobodnog dela platna
    S.view.vx = (minx + maxx) / 2 + desno / (2 * s); S.view.vy = (miny + maxy) / 2 + gore / (2 * s);
    crtaj();
  }
  function zumVezba() {
    const r = S.raspored, o = S.ocekivano;
    if (S.v && S.v.prikaz) return zumOkvir(...S.v.prikaz);
    if (S.v && S.v.ravna) { const uv = 5 * RV.razmeraZaglavlja(S.v.id); return zumOkvir(-uv, -uv, o.nacrt.sirina + uv, o.nacrt.visina + uv); }
    zumOkvir(Math.min(r.nacrt.x, r.tlocrt.x) - 5, r.tlocrt.y - 5, r.bokocrt.x + o.bokocrt.sirina + 5, Math.max(o.nacrt.visina, o.bokocrt.visina) + 5);
  }
  /** F41: obavestenje o zapisu indeksa, jednom po upisanom zapisu (isti zadatak za 91/2026 i 91/26; bez godine je drugi zadatak). */
  let indeksObavesten = '';
  function obavestiOIndeksu() {
    if (jeCistCad(S.v)) return;
    const zapis = P.kljucIndeksaDoslovno(S.indeks), kanon = P.kljucIndeksa(S.indeks);
    if (!zapis || zapis === 'primer' || zapis === indeksObavesten) return;
    indeksObavesten = zapis;
    if (/^\d+$/.test(zapis)) poruka('Indeks ' + S.indeks.trim() + ' nema godinu upisa. Upiši ga kao broj/godina (npr. ' + zapis + '/26): bez godine dobijaš drugi zadatak.');
    else if (kanon !== zapis) poruka('Indeks ' + S.indeks.trim() + ' se vodi kao ' + kanon + ': isti zadatak i isti crtež.');
  }
  /** Zaglavlje na platnu (F21): isto kao blok ZAGLAVLJE u crtez.dxf paketa — polja IME/INDEKS/VEZBA,
   *  okvir ispod najnize tacke crteza (core/dxf.js zaglavljeGeometrija, jedan izvor za platno i DXF). */
  function zaglavljeStudija() {
    const z = PK.zaglavljePaketa(S.indeks.trim() || 'primer', S.vezba, S.ime);
    if (S.v && S.v.razmeraZaglavlja > 1) z.razmera = S.v.razmeraZaglavlja;   // F65: slobodan crtez u cm (V20 ga vec ima)
    return DXF.zaglavljeGeometrija(z, S.ent);
  }
  /** F23: pravougaonik polja zaglavlja na ekranu (px) — za klik i za inline upis preko platna. */
  function poljeNaEkranu(oznaka) {
    const c = DXF.poljeZaglavlja(zaglavljeStudija(), oznaka);
    if (!c) return null;
    const g = uEkran({ x: c.x, y: c.y + c.visina }), d = uEkran({ x: c.x + c.sirina, y: c.y });
    return { oznaka: c.oznaka, x: g.x, y: d.y, sirina: d.x - g.x, visina: g.y - d.y };
  }
  /** F67: polje zaglavlja (IME, INDEKS, VEZBA) pod ekran tackom (px) ili null. */
  function zaglavljeNa(q) {
    if (jeCistCad(S.v)) return null;
    const zg = zaglavljeStudija(), p = uSvet(q);
    for (const f of zg.polja) {
      const c = DXF.poljeZaglavlja(zg, f.oznaka);
      if (c && p.x >= c.x && p.x <= c.x + c.sirina && p.y >= c.y && p.y <= c.y + c.visina) return c;
    }
    return null;
  }
  /** F23: da li ekran koordinata (px) pogadja upisivo polje IME zaglavlja (samo IME se upisuje klikom). */
  function poljeZaglavljaNa(q) {
    if (jeCistCad(S.v)) return null;
    const c = DXF.poljeZaglavlja(zaglavljeStudija(), 'IME');
    if (!c) return null;
    const p = uSvet(q);
    return p.x >= c.x && p.x <= c.x + c.sirina && p.y >= c.y && p.y <= c.y + c.visina ? c : null;
  }
  let imeUredjivac = null;
  // F67: oznaka se brise pre uklanjanja: uklanjanje polja okida blur, a blur ne sme da ga ukloni drugi put (izuzetak u Chrome-u/Edge-u)
  function zatvoriUredjivac() { const el = imeUredjivac; imeUredjivac = null; if (el && el.isConnected) el.remove(); }
  /** F23: klik na polje IME zaglavlja otvara inline upis preko platna (kao EATTEDIT dvoklik u AutoCAD-u). */
  function otvoriUredjivac() {
    if (imeUredjivac) return;
    const r = poljeNaEkranu('IME');
    if (!r) return;
    const inp = document.createElement('input');
    inp.id = 'imeUredjivac'; inp.className = 'ime-uredjivac';
    inp.value = S.ime || ''; inp.placeholder = 'Ime i prezime';
    inp.autocomplete = 'off'; inp.spellcheck = false;
    inp.style.left = r.x + 'px'; inp.style.top = r.y + 'px';
    inp.style.width = Math.max(r.sirina - 2, 48) + 'px'; inp.style.height = Math.max(r.visina - 1, 16) + 'px';
    inp.style.fontSize = Math.max(r.visina * 0.65, 11) + 'px';
    inp.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); const v = inp.value; zatvoriUredjivac(); upisiIme(v); }
      else if (ev.key === 'Escape') { ev.preventDefault(); zatvoriUredjivac(); }
      ev.stopPropagation();
    });
    inp.addEventListener('blur', () => { if (imeUredjivac === inp) { const v = inp.value; zatvoriUredjivac(); upisiIme(v); } });
    inp.addEventListener('dblclick', (ev) => { ev.preventDefault(); otvoriZaglavlje('IME'); });   // F67: dvoklik na zaglavlje (drugi klik pada na polje za upis)
    document.querySelector('.platno-okvir').appendChild(inp);
    imeUredjivac = inp;
    inp.focus(); inp.select();
  }
  /** F23: upis imena u stanje crteza — čuva se u sačuvani crtež i ulazi u .cadpack (crtez.json polje IME + ATTRIB IME u crtez.dxf). */
  function upisiIme(tekst) {
    const t = String(tekst || '').trim().slice(0, 60);
    if (t === S.ime) { crtaj(); return; }
    S.ime = t;
    upisi('cadlab.ime', t);
    sacuvajCrtez();
    zapisi('ime', { ime: t });
    poruka(t ? `Ime upisano u zaglavlje: ${t}.` : 'Ime obrisano iz zaglavlja.');
    crtaj();
  }
  /** F67: indeks iz dijaloga (Uredi zaglavlje, Štampa A4), isto kao polje Indeks u gornjoj traci: od indeksa zavise mere
   *  zadatka, pa se otvara crtez sacuvan pod tim indeksom (crtez pod starim indeksom ostaje sacuvan u pregledacu). */
  function upisiIndeks(tekst) {
    const t = String(tekst || '').trim();
    if (!t || t === S.indeks) return false;
    S.indeks = t; if ($('indeks')) $('indeks').value = t;
    ucitajVezbu(); osveziPrijavu();
    return true;
  }
  // ---- F67: Uredi zaglavlje (kao dvoklik na blok sa atributima u AutoCAD-u: EATTEDIT)
  /** Otvara dijalog sa poljima IME I PREZIME i INDEKS; VEZBA i RAZMERA su samo za citanje. fokus: 'IME' | 'INDEKS'. */
  function otvoriZaglavlje(fokus) {
    const dlg = $('zaglavljeDlg');
    if (imeUredjivac) { const v = imeUredjivac.value; zatvoriUredjivac(); upisiIme(v); }   // otkucano u polju IME se ne gubi
    if (S.kom) prekiniKom();
    $('zagIme').value = S.ime || '';
    $('zagIndeks').value = S.indeks === 'primer' ? '' : S.indeks;
    $('zagVezba').textContent = S.vezba;
    $('zagRazmera').textContent = ST.tekstRazmere(razmeraStampe());
    if (!dlg.open) dlg.showModal();
    const el = fokus === 'INDEKS' ? $('zagIndeks') : $('zagIme');
    el.focus(); el.select();
    zapisi('zaglavlje-dijalog', { fokus: fokus === 'INDEKS' ? 'INDEKS' : 'IME' });
  }
  function sacuvajZaglavlje() {
    const ime = $('zagIme').value, ind = $('zagIndeks').value.trim();
    $('zaglavljeDlg').close();
    upisiIme(ime);
    if (ind && upisiIndeks(ind)) poruka(`Indeks u zaglavlju: ${S.indeks}. Otvoren je zadatak za taj indeks.`);
  }
  function zumSve() {
    const tacke = S.ent.flatMap((e) => DOC.tackeObuhvata(e) || DOC.endpoints(e));   // krug i luk: kvadranti; RAY: pocetak, XLINE: nista
    if (!tacke.length) return zumVezba();
    if (!jeCistCad(S.v)) {
      const zg = zaglavljeStudija();   // F21: zum "sve" obuhvata i zaglavlje ispod crteza
      tacke.push({ x: zg.baza.x, y: zg.baza.y }, { x: zg.baza.x + zg.sirina, y: zg.baza.y + zg.visina });
    }
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of tacke) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
    zumOkvir(a, b, c, d);
  }

  // ------------------------------------------------------------ crtanje
  /** Slika platna (broj piksela) prati njegovu stvarnu velicinu na strani. Platno menja visinu i bez promene
   *  prozora: donji panel poraste (istorija, dugmad upita) ili se otvori tastatura telefona. Kad se to ne isprati,
   *  slika se rasteze (krug postaje elipsa), dodir promasuje i donja traka se ne brise (cas 07.12.2026). */
  let mera = { w: 0, h: 0, dpr: 0 };
  const meraJeStara = () => mera.w !== W() || mera.h !== H() || mera.dpr !== (window.devicePixelRatio || 1);
  function velicina() {
    const dpr = window.devicePixelRatio || 1, w = W(), h = H();
    if (!w || !h) return;   // platno trenutno nije prikazano
    // gornja ivica crteza ostaje na mestu kad platno promeni visinu (crtez ne skace pri svakom upitu)
    if (mera.h && h !== mera.h && S.view.s > 0) S.view.vy -= (h - mera.h) / (2 * S.view.s);
    mera = { w, h, dpr };
    platno.width = Math.round(w * dpr); platno.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (cekaZum && w >= 20 && h >= 20) {
      const [minx, miny, maxx, maxy] = cekaZum; cekaZum = null;
      const zw = Math.max(maxx - minx, 10), zh = Math.max(maxy - miny, 10);
      S.view.s = Math.max(0.05, Math.min(200, Math.min(w / (zw * 1.25), h / (zh * 1.25))));
      S.view.vx = (minx + maxx) / 2; S.view.vy = (miny + maxy) / 2;
    }
  }
  /** Deo sveta (mm) koji se vidi na platnu: odseca beskonacne prave i mrezu. */
  const okvirPogleda = (V, ox, oy, w, h) => ({ minx: V.vx - ox / V.s, maxx: V.vx + (w - ox) / V.s, miny: V.vy - (h - oy) / V.s, maxy: V.vy + oy / V.s });
  /** Kota kao u ISO-25: tanke pomocne i kotna linija, pune strelice, tekst iznad linije (visina 2,5 mm na papiru;
   *  u crtezu u cm kota nosi razmeru 10, pa je tekst 25 jedinica = 2,5 mm na listu 1:100). */
  function crtajKotu(e, V, E, debljina) {
    const c = KOTA.crtez(e);
    if (!c) return;
    ctx.strokeStyle = ctx.fillStyle = '#7fd1c7'; ctx.lineWidth = debljina; ctx.setLineDash([]);
    ctx.beginPath();
    for (const [p, q] of c.duzi) { const a = E(p), b = E(q); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.stroke();
    for (const t of c.strelice) {
      const [a, b, d] = t.map(E);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
    }
    const px = c.tekst.visina * V.s;
    if (px < 4 || !c.tekst.s) return;   // presitno za citanje
    const q = E(c.tekst.p);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(-c.tekst.ugao);
    ctx.font = `${px.toFixed(1)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(c.tekst.s, 0, 0);
    ctx.restore();
  }
  /** F67: tekst (TEXT/DT) kao u AutoCAD-u: Arial, visina = visina velikog slova, levo na osnovnoj liniji, pod uglom;
   *  kad je presitan za citanje, vidi se samo njegov okvir. */
  function crtajTekst(e, V, E, duzi) {
    const em = ((e.height > 0 ? e.height : 2.5) / DOC.ARIAL_VELIKO) * V.s;
    ctx.setLineDash([]);
    if (em < 4) { ctx.strokeStyle = '#6f7d94'; ctx.lineWidth = 1; duzi(DOC.iviceTeksta(e)); return; }
    const q = E(e.p1);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(-(e.rotation || 0));
    ctx.font = `${em.toFixed(1)}px Arial, Helvetica, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e6e9ee'; ctx.fillText(String(e.text || ''), 0, 0);
    ctx.restore();
  }
  /** HATCH: puna popuna (even-odd) ili linije uzorka (ANSI31/ANSI37), tanko i priguseno, bez obrisa (kao u AutoCAD-u). */
  const linijeSrafure = new WeakMap();
  function crtajSrafuru(e, E, duzi, debljina) {
    ctx.setLineDash([]);
    if (e.obrazac === 'SOLID') {
      ctx.fillStyle = 'rgba(159, 176, 204, 0.55)';
      ctx.beginPath();
      for (const pe of e.petlje || []) pe.forEach((z, i) => { const q = E(z); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      ctx.fill('evenodd');
      return;
    }
    if (!linijeSrafure.has(e)) linijeSrafure.set(e, SR.linijeUzorka(e).duzi);
    ctx.strokeStyle = '#8fa3c2'; ctx.lineWidth = 0.8 * debljina;
    duzi(linijeSrafure.get(e));
  }
  function scena(V, ox, oy, w, h, debljina) {
    const E = (p) => uEkran(p, V, ox, oy);
    const okv = okvirPogleda(V, ox, oy, w, h);
    const duzi = (parovi) => { ctx.beginPath(); for (const [p, q] of parovi) { const a = E(p), b = E(q); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } ctx.stroke(); };
    // mreza: u cistom CAD-u prati izabran korak mreze (MJ.korakCrtanja); u skolskim vezbama tacke na 10 mm
    if (S.grid) {
      const korakM = jeCistCad(S.v) ? MJ.korakCrtanja(S.korak, V.s) : (V.s * 10 >= 8 ? 10 : null);
      if (korakM && V.s * korakM >= 6) {
        ctx.fillStyle = '#2f3846';
        for (let x = Math.floor(okv.minx / korakM) * korakM; x <= okv.maxx; x += korakM) {
          for (let y = Math.floor(okv.miny / korakM) * korakM; y <= okv.maxy; y += korakM) {
            const q = E({ x, y }); ctx.fillRect(q.x - 1, q.y - 1, 2, 2);
          }
        }
      }
    }
    // osa koordinatnog pocetka
    const o = E({ x: 0, y: 0 });
    ctx.strokeStyle = '#3b4658'; ctx.lineWidth = 1; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + 30, o.y); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y - 30); ctx.stroke();
    // entiteti; pomocne prave (XLINE, RAY) tanke i prigusene, ne ocenjuju se; kote (DIMENSION) tanke, sa strelicama i tekstom
    // F87: tip linije sloja (HIDDEN, CENTER, DASHED) u merama crteza puta LTSCALE, kao u AutoCAD-u; iskljucen sloj se ne crta
    const lts = SLJ.ltscale(S, K.razmeraNapomena(S));
    if (S.podlogaVidi && S.podloga && S.podloga.length) {   // F91: crtez iz Zadatka 1, samo za gledanje (prigusen, bez hvatanja)
      ctx.save(); ctx.globalAlpha = 0.38; ctx.setLineDash([]);
      for (const e of S.podloga) {
        if (e.type === 'DIMENSION') { crtajKotu(e, V, E, debljina); continue; }
        if (e.type === 'TEXT') { crtajTekst(e, V, E, duzi); continue; }
        if (e.type === 'HATCH') { crtajSrafuru(e, E, duzi, debljina); continue; }
        ctx.strokeStyle = '#d9a5ff'; ctx.lineWidth = 1.4 * debljina;
        duzi(DOC.segmentiUOkviru(e, okv));
      }
      ctx.restore();
    }
    for (const e of S.ent) {
      if (!SLJ.vidljiv(S, e.layer)) continue;
      if (e.type === 'DIMENSION') { crtajKotu(e, V, E, debljina); continue; }
      if (e.type === 'TEXT') { crtajTekst(e, V, E, duzi); continue; }
      if (e.type === 'HATCH') { crtajSrafuru(e, E, duzi, debljina); continue; }
      const sl = SLJ.sloj(S, e.layer), nev = e.layer === 'NEVIDLJIVE', osa = e.layer === 'OSE', pomocna = DOC.beskonacan(e);
      ctx.strokeStyle = pomocna ? '#6f7d94' : sl.izmenjen ? SLJ.BOJE[sl.color][1] : osa ? '#ff6b6b' : nev ? '#ffd166' : !sl.zasticen ? SLJ.BOJE[sl.color][1] : (e.pogled === 'nacrt' ? '#e6e9ee' : e.pogled === 'tlocrt' ? '#9fe3c4' : '#b9c8ff');
      ctx.lineWidth = (pomocna ? 1 : sl.izmenjen ? (sl.lineweight >= 50 ? 1.8 : sl.lineweight >= 35 ? 1.5 : 1.2) : osa ? 1 : nev ? 1.2 : !sl.zasticen ? (sl.lineweight >= 50 ? 1.8 : sl.lineweight >= 35 ? 1.5 : 1.2) : 1.8) * debljina;
      ctx.setLineDash(pomocna ? [] : SLJ.crticePx(sl.linetype, lts, V.s));
      duzi(DOC.segmentiUOkviru(e, okv));
    }
    ctx.setLineDash([]);
    if (!jeCistCad(S.v)) {
      // zaglavlje (F21): okvir sa poljima IME/INDEKS/VEZBA ispod crteza, ista geometrija kao blok ZAGLAVLJE u crtez.dxf
      const zg = zaglavljeStudija();
      const bx = zg.baza.x, by = zg.baza.y, zw = zg.sirina, zh = zg.visina;
      ctx.strokeStyle = '#8b93a3'; ctx.lineWidth = debljina; ctx.setLineDash([]);
      duzi([[{ x: bx, y: by }, { x: bx + zw, y: by }], [{ x: bx + zw, y: by }, { x: bx + zw, y: by + zh }],
        [{ x: bx + zw, y: by + zh }, { x: bx, y: by + zh }], [{ x: bx, y: by + zh }, { x: bx, y: by }]]);
      for (let i = 1; i < zg.polja.length; i++) duzi([[{ x: bx, y: by + zh - i * zg.red }, { x: bx + zw, y: by + zh - i * zg.red }]]);
      const pxZ = zg.visinaTeksta * V.s;
      if (pxZ >= 3.5) {   // presitno za citanje
        ctx.fillStyle = '#8b93a3';
        ctx.font = `${pxZ.toFixed(1)}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        for (const p of zg.polja) {
          const q0 = E({ x: bx, y: by + p.y });
          ctx.fillText(p.natpis, q0.x + zg.uvlaka * V.s, q0.y);
          ctx.fillText(p.vrednost, q0.x + zg.kolona * V.s, q0.y);
        }
      }
    }
    // vizuelni prikaz razlike iz "Proveri": narandzasto = visak, crveno isprekidano = nedostaje,
    // ljubicasto = nacrtano na pravom mestu, a na pogresnom sloju (F50)
    if (S.proveraRazlika && S.proveraRazlika.komadi.length) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const vrsta of ['visak', 'nedostaje', 'sloj']) {
        const lista = S.proveraRazlika.komadi.filter((x) => x.vrsta === vrsta);
        if (!lista.length) continue;
        const nd = vrsta === 'nedostaje', sl = vrsta === 'sloj';
        ctx.strokeStyle = sl ? '#c77dff' : nd ? '#ff4d4d' : '#ff9f1c';
        ctx.lineWidth = (sl ? 3.6 : nd ? 2.6 : 3.2) * debljina;
        ctx.globalAlpha = nd || sl ? 0.95 : 0.88;
        ctx.setLineDash(sl ? [12 * debljina, 5 * debljina] : nd ? [7 * debljina, 4 * debljina] : []);
        for (const item of lista) {
          if ('cx' in item) {
            const c = E({ x: item.cx, y: item.cy }), rPx = item.r * V.s;
            if (!(rPx > 0.5)) continue;
            let ras = item.do - item.od;
            while (ras <= 0) ras += 360;
            ctx.beginPath();
            if (ras >= 359.99) ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2);
            else ctx.arc(c.x, c.y, rPx, -item.od * Math.PI / 180, -item.do * Math.PI / 180, true);
            ctx.stroke();
          } else {
            const a = E({ x: item.x1, y: item.y1 }), b = E({ x: item.x2, y: item.y2 });
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    // gumena linija komande (prati i lepljivi kursor na telefonu posle podizanja prsta)
    const k = S.kom, cur = tackaKursora(), imaTacku = S.imaKursor || !!(jeCistCad(S.v) && k && S.drzi);
    if (k && imaTacku) {
      ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      duzi(M.pregled(cur, okv));
      ctx.setLineDash([]);
    }
    // okvir izbora kao u AutoCAD-u, u komandi i bez nje (F50): plav pun (sleva nadesno, Window: samo celi objekti)
    // ili zelen isprekidan (zdesna nalevo, Crossing: i preseceni); objekti koje bi okvir izabrao isticu se odmah
    const krajOkvira = k ? cur : S.kursor, pr = S.imaKursor ? M.prozor(krajOkvira) : null;
    if (pr) {
      const a = E(pr.a), b = E(pr.b), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), sw = Math.abs(b.x - a.x), sh = Math.abs(b.y - a.y);
      const boja = pr.presecanje ? '#50c878' : '#4fb3ff';
      ctx.fillStyle = pr.presecanje ? 'rgba(80, 200, 120, .14)' : 'rgba(79, 179, 255, .14)';
      ctx.fillRect(x, y, sw, sh);
      ctx.strokeStyle = boja; ctx.lineWidth = 1; ctx.setLineDash(pr.presecanje ? [5, 4] : []);
      ctx.strokeRect(x, y, sw, sh);
      ctx.setLineDash([]);
      const kandidati = M.uProzoruSada(krajOkvira);
      if (kandidati.length) {
        ctx.lineWidth = 3 * debljina; ctx.globalAlpha = .8;
        duzi(S.ent.filter((e) => kandidati.includes(e.id)).flatMap((e) => DOC.segmentiUOkviru(e, okv)));
        ctx.globalAlpha = 1;
      }
      if (debljina === 1 && (sw > 4 || sh > 4)) {   // natpis nacina izbora (ne u lupi)
        const t = (pr.presecanje ? 'Crossing · i presečeni' : 'Window · samo celi') + ' · ' + kandidati.length;
        ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const tw = ctx.measureText(t).width + 12, tx = Math.max(2, Math.min(w - tw - 2, x)), ty = y - 12 < 10 ? Math.min(h - 10, y + sh + 12) : y - 12;
        ctx.fillStyle = 'rgba(20, 24, 31, .92)'; ctx.fillRect(tx, ty - 9, tw, 18);
        ctx.strokeStyle = boja; ctx.lineWidth = 1; ctx.strokeRect(tx + .5, ty - 8.5, tw - 1, 17);
        ctx.fillStyle = boja; ctx.fillText(t, tx + 6, ty + .5);
      }
    }
    // istaknut izbor: u komandi njen izbor, bez komande objekti izabrani unapred (sa hvataljkama, kao u AutoCAD-u)
    const izb = k ? (k.izbor || []) : (S.izbor || []);
    if (izb.length) {
      const izabrani = S.ent.filter((e) => izb.includes(e.id));
      ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 3 * debljina; ctx.globalAlpha = k ? .45 : .6;
      duzi(izabrani.flatMap((e) => DOC.segmentiUOkviru(e, okv)));
      ctx.globalAlpha = 1;
      if (!k) {
        ctx.fillStyle = '#4fb3ff';
        for (const e of izabrani) for (const p of (DOC.tackeObuhvata(e) || [])) { const q = E(p); ctx.fillRect(q.x - 3 * debljina, q.y - 3 * debljina, 6 * debljina, 6 * debljina); }
      }
    }
    // snap marker (svih 8 OSNAP modova: END, MID, CEN, QUAD, INT, PER, TAN, NEA)
    if (S.snap && imaTacku) {
      const q = E(S.snap.point), r = 6, mod = S.snap.kind;
      ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 2;
      ctx.beginPath();
      if (mod === 'END') ctx.rect(q.x - r, q.y - r, 2 * r, 2 * r);
      else if (mod === 'MID') { ctx.moveTo(q.x, q.y - r); ctx.lineTo(q.x + r, q.y + r); ctx.lineTo(q.x - r, q.y + r); ctx.closePath(); }
      else if (mod === 'INT') { ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y + r); ctx.moveTo(q.x + r, q.y - r); ctx.lineTo(q.x - r, q.y + r); }
      else if (mod === 'QUAD') { ctx.moveTo(q.x, q.y - r); ctx.lineTo(q.x + r, q.y); ctx.lineTo(q.x, q.y + r); ctx.lineTo(q.x - r, q.y); ctx.closePath(); }
      else if (mod === 'PER') { ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x - r, q.y + r); ctx.lineTo(q.x + r, q.y + r); ctx.moveTo(q.x - r, q.y); ctx.lineTo(q.x, q.y); ctx.lineTo(q.x, q.y + r); }
      else if (mod === 'TAN') { ctx.arc(q.x, q.y, r - 1, 0, Math.PI * 2); ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y - r); }
      else if (mod === 'NEA') { ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y - r); ctx.lineTo(q.x - r, q.y + r); ctx.lineTo(q.x + r, q.y + r); ctx.closePath(); }
      else { ctx.arc(q.x, q.y, r - 1, 0, Math.PI * 2); }   // CEN
      ctx.stroke();
    }
    // nisan (prati i lepljivi kursor na dodir posle podizanja prsta)
    if (imaTacku) {
      const q = E(cur);
      if (debljina === 1 && jeCistCad(S.v) && S.dodir && k && S.drzi && !S.imaKursor) {
        ctx.strokeStyle = 'rgba(79, 179, 255, .28)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(0, q.y); ctx.lineTo(w, q.y); ctx.moveTo(q.x, 0); ctx.lineTo(q.x, h); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(q.x - 14, q.y); ctx.lineTo(q.x + 14, q.y); ctx.moveTo(q.x, q.y - 14); ctx.lineTo(q.x, q.y + 14); ctx.stroke();
      ctx.strokeRect(q.x - 4, q.y - 4, 8, 8);
    }
    // K3: zute igle beleski (samo na platnu, ne idu u stampu ni u DXF)
    if (CIST_CAD && S.prikaziFb && Array.isArray(S.beleske) && S.beleske.length) {
      const rPin = 9 * debljina;
      ctx.save();
      ctx.font = `700 ${Math.round(10 * debljina)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 0; i < S.beleske.length; i++) {
        const q = E(S.beleske[i]);
        ctx.fillStyle = '#f0b429'; ctx.strokeStyle = '#14181f'; ctx.lineWidth = 1.6 * debljina;
        ctx.beginPath(); ctx.arc(q.x, q.y, rPin, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#14181f';
        ctx.fillText(String(i + 1), q.x, q.y + 0.5 * debljina);
      }
      ctx.restore();
    }
  }
  let zakazano = false;
  function crtaj() {
    if (zakazano) return; zakazano = true;
    requestAnimationFrame(() => { zakazano = false; okvirCrtanja(); });
  }
  function osveziOcitavanje(c) {
    const oc = $('ocitavanje');
    if (!oc) return;
    const prikazi = jeCistCad(S.v) && (S.lupa || (S.kom && S.drzi && S.dodir));
    if (!prikazi) { oc.hidden = true; return; }
    const osl = M.oslonac();
    let tekst = `${c.x.toFixed(1)}, ${c.y.toFixed(1)} ${jedinica()}`;
    if (osl && Math.hypot(c.x - osl.x, c.y - osl.y) > 1e-6) {
      const d = Math.hypot(c.x - osl.x, c.y - osl.y);
      const u = ((Math.atan2(c.y - osl.y, c.x - osl.x) * 180 / Math.PI) % 360 + 360) % 360;
      tekst = `${d.toFixed(1)} ${jedinica()} ∠ ${u.toFixed(0)}°`;
    }
    if (S.snap) tekst += ` · ${S.snap.kind}`;
    else if (S.snapJednom) tekst += ` · ${S.snapJednom} (1×)`;
    oc.textContent = tekst;
    oc.hidden = false;
  }
  /** Jedan okvir platna (sinhrono; samoproba ga zove direktno, jer headless pregledac ne daje okvire). */
  function okvirCrtanja() {
    if (meraJeStara()) velicina();   // druga brava uz ResizeObserver: nijedan okvir se ne crta u rastegnutu sliku
    ctx.fillStyle = '#14181f'; ctx.fillRect(0, 0, W(), H());
    scena(S.view, W() / 2, H() / 2, W(), H(), 1);
    if (S.lupa) {   // lupa: uvecan isecak iznad prsta (2.5x u cistom CAD-u kao mobi.js, 3x u skolskom Studiju)
      const R0 = 62, cx = Math.max(R0 + 4, Math.min(W() - R0 - 4, S.lupa.x)), cy = Math.max(R0 + 4, S.lupa.y - 110);
      const c = tackaKursora(), uvecanje = jeCistCad(S.v) ? 2.5 : 3;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#0e1116'; ctx.fillRect(cx - R0, cy - R0, 2 * R0, 2 * R0);
      scena({ s: S.view.s * uvecanje, vx: c.x, vy: c.y }, cx, cy, W(), H(), 1.4);
      ctx.restore();
      ctx.strokeStyle = '#4fb3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); ctx.stroke();
    }
    const c = tackaKursora();
    osveziOcitavanje(c);
    $('koordinate').textContent = `${c.x.toFixed(2)}, ${c.y.toFixed(2)} ${jedinica()}${S.snap ? ' · ' + S.snap.kind : ''}${S.snapJednom ? ' · ' + S.snapJednom + '(1×)' : ''}${S.ortho ? ' · ORTHO' : ''}${jeCistCad(S.v) && S.gridSnap ? ' · SNAP ' + S.korak : ''}`;
  }

  // ------------------------------------------------------------ kursor, OSNAP, ORTHO
  function azurirajKursor(ekran) {
    S.ekran = ekran; S.imaKursor = true;
    const sirovo = uSvet(ekran);
    S.snap = null;
    if (S.ent.length && (S.snapJednom || S.osnap)) {
      const modovi = jeCistCad(S.v)
        ? (S.snapJednom === 'NON' ? [] : S.snapJednom ? [S.snapJednom] : (S.osnapModovi.length ? S.osnapModovi : ['END']))
        : ['END', 'MID', 'CEN', 'QUAD', 'INT'];
      const tol = (jeCistCad(S.v) && S.dodir ? 22 : 12) / S.view.s;
      const sn = modovi.length ? SN.findSnap(S.ent.filter((e) => SLJ.vidljiv(S, e.layer)), { p: sirovo, tol, enabled: modovi, from: jeCistCad(S.v) ? M.oslonac() : undefined }) : null;
      if (sn) S.snap = sn;
    }
    S.kursor = sirovo;
    osveziDyn();
    crtaj();
  }
  /** Tacka pod kursorom pre otkucanih mera: snap ima prednost, pa ORTHO, pa grid snap. */
  function sirovaTacka() {
    if (S.snap) return S.snap.point;
    const od = M.orthoOd();
    let p = S.imaKursor ? S.kursor : (jeCistCad(S.v) && S.drzi ? S.drzi.p : S.kursor);
    if (S.ortho && od) p = U.orthoTacka(od, p);
    if (jeCistCad(S.v) ? S.gridSnap : S.grid) p = jeCistCad(S.v) ? MJ.naMrezu(p, S.korak) : { x: Math.round(p.x), y: Math.round(p.y) };
    return p;
  }
  /** Tacka koju bi klik sada predao. Otkucane mere (DYN) je vezuju: duzina ostaje, kursor daje samo smer. */
  function tackaKursora() {
    const p = sirovaTacka(), o = dynOpis();
    if (o && o.vrsta === 'luk' && (brava.a != null || brava.b != null)) {
      const r = MR.rezultat(o, p, brava);
      if (r && r.p) { if (r.luk) r.p._luk = r.luk; return r.p; }
      return p;
    }
    if (o && (brava.a != null || brava.b != null)) return MR.tacka(o, p, brava) || p;
    return p;
  }

  // ------------------------------------------------------------ komande (tabela i motor: studio/komande.js)
  const M = K.motor(S, {
    zapisi, poruka, sacuvaj: () => { sacuvajCrtez(); crtezIzmenjen(); },
    zum: (v) => (v === 'V' ? zumVezba() : zumSve()),
    tolerancija: () => 14 / S.view.s,
    slojevi: () => otvoriSlojeve(),   // F87: LAYER (LA)
    slojeviPromenjeni: () => osveziSlojeve(),   // F91: U/REDO ili kopija iz Zadatka 1 menjaju slojeve
  });
  function osvezi() { osveziUpit(); crtaj(); }

  // ------------------------------------------------------------ dinamicki unos mera (DYN, F12): racun je u studio/mere.js
  const dynEl = $('dyn'), dA = $('dynA'), dB = $('dynB');
  function dynDodatak(id, tag, klasa, naslov) {
    let el = $(id);
    if (!el && dynEl) {
      el = document.createElement(tag); el.id = id; el.className = klasa; el.hidden = true;
      if (tag === 'button') { el.type = 'button'; el.textContent = 'R'; el.title = naslov || ''; dynEl.prepend(el); }
      else dynEl.appendChild(el);
    }
    return el;
  }
  const dynRD = dynDodatak('dynRD', 'button', 'dyn-dugme dyn-rd', 'Prebaci poluprečnik R i prečnik Ø');
  const dynPorukaEl = dynDodatak('dynPoruka', 'span', 'dyn-poruka');
  const postaviDynPoruku = (t) => { if (dynPorukaEl) { dynPorukaEl.textContent = t || ''; dynPorukaEl.hidden = !t; } };
  if (dynRD) {
    dynRD.addEventListener('pointerdown', (ev) => ev.preventDefault());
    dynRD.addEventListener('click', () => {
      if (!S.kom || S.kom.ime !== 'CIRCLE' || S.kom.nacin || !S.kom.centar) return;
      S.kom.precnik = !S.kom.precnik;
      postaviDynPoruku('');
      osvezi();
    });
  }
  /** Otkucane ("zakljucane") mere tekuceg koraka; null = polje prazno, vrednost daje kursor. */
  let brava = { a: null, b: null }, dynKljuc = '';
  /** Opis mera koje tekuci korak prima, ili null (DYN iskljucen, nema komande, korak ne prima meru). */
  function dynOpis() { return S.dyn && S.kom ? M.mere() : null; }
  const uDynu = () => document.activeElement === dA || document.activeElement === dB;
  function dynOcisti() { brava = { a: null, b: null }; dA.value = ''; dB.value = ''; dA.classList.remove('otkucano'); dB.classList.remove('otkucano'); postaviDynPoruku(''); }
  function uVidno(p) {
    if (!p || !jeCistCad(S.v) || !S.dodir) return;
    const h = H(), w = W(); if (h < 120 || w < 80) return;
    const q = uEkran(p), dno = dynEl && !dynEl.hidden ? Math.max(84, h - dynEl.offsetTop + 20) : 64;
    let izmenjen = false;
    if (q.y > h - dno) { S.view.vy -= (q.y - (h - dno - 24)) / S.view.s; izmenjen = true; }
    else if (q.y < 36) { S.view.vy += (36 - q.y + 16) / S.view.s; izmenjen = true; }
    if (q.x < 24) { S.view.vx -= (24 - q.x + 20) / S.view.s; izmenjen = true; }
    else if (q.x > w - 24) { S.view.vx += (q.x - (w - 24) + 20) / S.view.s; izmenjen = true; }
    if (izmenjen) crtaj();
  }
  /** Tabla prati stanje komande i kursor. Zove se posle svakog koraka komande i svakog pomeranja kursora. */
  function osveziDyn() {
    const o = dynOpis();
    const kljucKoraka = o ? [o.vrsta, o.od.x, o.od.y, o.precnik ? 'd' : 'r', S.kom.ime].join('|') : '';
    if (kljucKoraka !== dynKljuc) { dynKljuc = kljucKoraka; dynOcisti(); }   // nov korak: prazna polja
    if (!o) {
      if (!dynEl.hidden) { const bio = uDynu(); dynEl.hidden = true; if (bio) document.activeElement.blur(); }
      return;
    }
    const polja = MR.polja(o), jedno = polja.length === 1;
    if (dynRD) {
      const jesteKrug = o.vrsta === 'krug' && (jeCistCad(S.v) || S.dodir);
      dynRD.hidden = !jesteKrug;
      if (jesteKrug) { dynRD.textContent = o.precnik ? 'Ø' : 'R'; dynRD.classList.toggle('precnik', !!o.precnik); }
    }
    $('dynNatpisA').textContent = polja[0].kratko; dA.setAttribute('aria-label', polja[0].natpis);
    $('dynPoljeB').hidden = jedno;
    if (!jedno) { $('dynNatpisB').textContent = polja[1].kratko; dB.setAttribute('aria-label', polja[1].natpis); }
    $('dynSmer').hidden = o.vrsta !== 'polarno';
    dynEl.classList.toggle('usidrena', S.dodir); dynEl.classList.toggle('uz-kursor', !S.dodir);
    dynEl.hidden = !S.dodir && !S.imaKursor && !uDynu();
    // zive mere u praznom polju: ono sto bi klik sada dao
    const ziv = (S.imaKursor || (jeCistCad(S.v) && S.drzi)) && !(S.dodir && !S.lupa && !S.drzi) ? MR.izKursora(o, tackaKursora()) : null;
    dA.placeholder = ziv ? MR.prikaz(ziv.a) : polja[0].natpis;
    if (!jedno) dB.placeholder = ziv ? MR.prikaz(ziv.b) + (polja[1].sufiks || '') : polja[1].natpis;
    if (S.dodir) { dynEl.style.left = ''; dynEl.style.top = ''; return; }
    if (dynEl.hidden) return;
    // uz kursor: desno ispod nisana, unutar platna
    const q = uEkran(tackaKursora()), sw = dynEl.offsetWidth || 190, sh = dynEl.offsetHeight || 26;
    dynEl.style.left = Math.max(4, Math.min(W() - sw - 4, q.x + 18)) + 'px';
    dynEl.style.top = Math.max(4, Math.min(H() - sh - 4, q.y + 20)) + 'px';
  }
  /** Mere iz polja postaju tacka. ugao: strelica smera na tabli (stepeni) ili nista. */
  function dynPotvrdi(ugao) {
    const o = dynOpis();
    if (!o) return;
    const z = { a: MR.broj(dA.value), b: MR.polja(o).length > 1 ? MR.broj(dB.value) : null };
    if (ugao != null) z.b = ugao;
    const prazno = z.a == null && z.b == null && !dA.value.trim() && !dB.value.trim();
    if (prazno) { predaj(''); return; }   // bez mera: Enter kao i do sada (zavrsava korak)
    // smer daje kursor na racunaru, a u cistom CAD-u na dodir i lepljivi prst ako je pomeren od oslonca
    const losA = dA.value.trim() && z.a == null, losB = dB.value.trim() && MR.polja(o).length > 1 && z.b == null && ugao == null;
    if (losA || losB) {
      const m = 'Mera mora biti broj, npr. 500 ili 12.5.';
      postaviDynPoruku(m); poruka(m); return;
    }
    let p = null;
    if (o.vrsta === 'luk' || (jeCistCad(S.v) && S.dodir && S.drzi)) {
      const kur = S.imaKursor && !S.dodir ? sirovaTacka() : (jeCistCad(S.v) && S.dodir && S.drzi ? S.drzi.p : null);
      const r = MR.rezultat(o, kur, z);
      if (r && r.p) { p = r.p; if (r.luk) p._luk = r.luk; }
      else if (r && r.greska) { postaviDynPoruku(r.greska); poruka(r.greska); return; }
    } else {
      p = (dA.value.trim() && z.a == null) || (dB.value.trim() && MR.polja(o).length > 1 && z.b == null && ugao == null) ? null : MR.tacka(o, S.imaKursor && !S.dodir ? sirovaTacka() : null, z);
    }
    if (!p) { const m = MR.staFali(o, z, S.dodir); postaviDynPoruku(m); poruka(m); return; }
    const bioFokus = uDynu();
    dynOcisti();
    tacka(p, 'mera');
    if (bioFokus && dynOpis() && !dynEl.hidden) { dA.focus(); uVidno(M.oslonac()); }   // sledeca duz: tastatura ostaje otvorena
  }
  for (const [polje, ime] of [[dA, 'a'], [dB, 'b']]) {
    polje.addEventListener('input', () => { brava[ime] = MR.broj(polje.value); polje.classList.toggle('otkucano', brava[ime] != null); crtaj(); });
    polje.addEventListener('keydown', (ev) => {
      if (precicaIstorije(ev, polje)) return;   // F85: prazno DYN polje: Ctrl+Z vraca potez na crtezu
      const o = dynOpis();
      if (!o) return;
      const dva = MR.polja(o).length > 1, drugo = polje === dA ? dB : dA;
      if (ev.key === 'Tab' || (ev.key === '<' && o.vrsta === 'polarno' && polje === dA)) {   // kao u AutoCAD-u: Tab (ili <) prelazi na sledece polje
        ev.preventDefault(); if (dva) { drugo.focus(); drugo.select(); } return;
      }
      if (ev.key === 'Enter' || (ev.key === ' ' && !S.dodir)) {
        ev.preventDefault();
        if (S.dodir && dva && polje === dA && !dB.value.trim() && (o.vrsta === 'luk' || o.vrsta === 'pravougaonik')) {
          dB.focus(); dB.select(); return;
        }
        dynPotvrdi(); return;
      }
      if (ev.key === 'Escape') { ev.preventDefault(); if (dA.value || dB.value) { dynOcisti(); crtaj(); } else { polje.blur(); prekiniKom(); } return; }
      if (ev.key === 'F8') { ev.preventDefault(); prekidac('ortho'); return; }
      if (ev.key === 'F3') { ev.preventDefault(); prekidac('osnap'); return; }
      if (ev.key === 'F7') { ev.preventDefault(); prekidac('grid'); return; }
      if (ev.key === 'F9') { ev.preventDefault(); prekidac('gridSnap'); return; }
      if (ev.key === 'F12') { ev.preventDefault(); prekidac('dyn'); return; }
      const decimalniZarez = ev.key === ',' && S.dodir;   // tastatura telefona daje zarez kao decimalu
      if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !/[0-9.+-]/.test(ev.key) && !decimalniZarez) {
        // slovo, @ ili zarez: to je unos za komandnu liniju (opcija, koordinate); zarez nosi vec otkucan broj: 30, -> "30,"
        ev.preventDefault();
        const nosi = /[,;]/.test(ev.key) ? polje.value : '';
        dynOcisti(); unos.value = nosi + ev.key; unos.focus(); crtaj();
      }
    });
    polje.addEventListener('focus', () => { vidljivo(); setTimeout(() => uVidno(M.oslonac()), 60); });
    polje.addEventListener('blur', () => { vidljivo(); osveziDyn(); });
  }
  dynEl.addEventListener('submit', (ev) => { ev.preventDefault(); dynPotvrdi(); });
  // dugmad table ne uzimaju fokus od polja (tastatura telefona ostaje otvorena)
  dynEl.querySelectorAll('.dyn-dugme').forEach((b) => {
    if (b === dynRD) return;
    b.addEventListener('pointerdown', (ev) => ev.preventDefault());
    b.addEventListener('click', () => dynPotvrdi(b.dataset.ugao == null ? undefined : Number(b.dataset.ugao)));
  });
  const pokreni = (ime) => { S.drzi = null; M.pokreni(ime); if (!S.kom) { S.snapJednom = null; } osvezi(); };
  const tacka = (p, izvor) => {
    M.tacka(p, izvor); S.snapJednom = null;
    if (typeof osveziSnapDugme === 'function') osveziSnapDugme();
    if (!S.kom) S.drzi = null;
    else if (jeCistCad(S.v) && S.dodir) S.drzi = { q: { ...S.ekran }, p: { x: p.x, y: p.y }, snap: null };
    osvezi();
  };
  const nazivSnapa = (k) => (k === 'NON' ? 'bez hvatanja' : MJ.OSNAP_MODOVI[k] || k);
  const predaj = (tekst) => {
    const jed = jeCistCad(S.v) && S.kom && MJ.prepisSnapa(tekst);
    if (jed) { S.snapJednom = jed; if (typeof osveziSnapDugme === 'function') osveziSnapDugme(); poruka(`Jednokratni snap: ${jed} · ${nazivSnapa(jed)}`); crtaj(); return; }
    M.predaj(tekst); if (!S.kom) { S.drzi = null; S.snapJednom = null; } osvezi();
  };
  const prekiniKom = (tiho) => {
    if (S.beleskaMod) { S.beleskaMod = false; if (typeof osveziFeedback === 'function') osveziFeedback(); }
    S.drzi = null; S.snapJednom = null; if (typeof osveziSnapDugme === 'function') osveziSnapDugme(); M.prekini(tiho); osvezi();
  };
  /** F50: klik bez komande bira objekat ili ugao okvira (Window nadesno, Crossing nalevo). */
  const izborKlik = (p, opcije) => { M.izborKlik(p, opcije); osvezi(); };
  const ponisti = () => { M.ponisti(); if (!S.kom) S.drzi = null; osvezi(); };
  /** F85: REDO (Ctrl+Y): vraca ono sto je U ponistio, dok se crtez ne promeni novom komandom. */
  const ponovi = () => { M.ponovi(); osvezi(); };

  function osveziUpit() {
    const [tekst, opc] = M.upit();
    // F51: upit i opcije u izabranom jeziku (engleski tekst je AutoCAD-a 2025; srpski ispod u SR+EN)
    const u = J.upit(S.jezik, S.kom ? S.kom.ime : null, tekst, opc);
    $('upit').textContent = u.glavni;
    if (u.sporedni) $('upit').title = u.sporedni; else $('upit').removeAttribute('title');
    const sr = $('upitSr'); sr.textContent = u.sporedni || ''; sr.hidden = !u.sporedni;
    // F67: dok TEXT ceka red teksta, tastatura telefona ne pise sve velikim slovima (inace: komande velikim)
    const ap = kucaTekst() ? 'sentences' : 'characters';
    if ($('unos').getAttribute('autocapitalize') !== ap) $('unos').setAttribute('autocapitalize', ap);
    const box = $('opcije'); box.innerHTML = '';
    for (const [natpis, vr, srNatpis] of u.opcije) {
      const b = document.createElement('button'); b.textContent = natpis; b.onclick = () => predaj(vr);
      // drugi natpis ide kroz CSS (::after), pa tekst dugmeta ostaje sama kljucna rec
      if (srNatpis && S.jezik === 'sren') b.dataset.sr = srNatpis;
      if (srNatpis) b.title = srNatpis;
      box.appendChild(b);
    }
    osveziDyn();
    osveziTraku();
  }

  // ------------------------------------------------------------ F69: traka po panelima (kao kartica Home u AutoCAD-u)
  // Na racunaru se vide svi paneli; na telefonu jedan, izabran jezickom. Izbor se pamti u pregledacu.
  const traka = $('alati'), KLJUC_PANELA = 'cadlab.panel';
  /** Pokazuje panel p (na telefonu). pamti=true kad ga je student sam izabrao. */
  function izaberiPanel(p, pamti) {
    if (!J.PANELI[p]) return;
    // F88: panel skriven u rezimu ucenje se ne bira (komanda otkucana pre svoje nedelje ostavlja traku kakva je)
    const el = traka.querySelector(`[data-panel="${p}"]`);
    if (el && el.hidden) return;
    traka.dataset.izabran = p;
    traka.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === p)));
    if (pamti) upisi(KLJUC_PANELA, p);
  }
  traka.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => izaberiPanel(b.dataset.tab, true)));
  izaberiPanel(J.PANELI[localStorage.getItem(KLJUC_PANELA)] ? localStorage.getItem(KLJUC_PANELA) : 'crtanje');
  /** Dugme komande koja sada radi je oznaceno; komanda otkucana u komandnoj liniji otvara svoj panel,
   *  pa student na telefonu vidi gde je taj alat na traci. */
  let radiKom = null;
  /** F88: rezim Alati: ucenje ({ n, dozvoljene, nove }) ili null (svi alati); racuna ga primeniRezim(). */
  let ucenje = null;
  const najavljeno = new Set();
  function osveziTraku() {
    const ime = S.kom ? S.kom.ime : null;
    if (ime === radiKom) return;
    radiKom = ime;
    if (ime && ucenje && !ucenje.dozvoljene.has(ime) && !najavljeno.has(S.vezba + '|' + ime)) {
      najavljeno.add(S.vezba + '|' + ime);
      const n = KUR.nedeljaKomande(ime);
      poruka(`${ime} radi i sada${n ? `, a na traci se pojavljuje u ${n}. nedelji` : ''}. Celu traku daje dugme Alati: svi.`);
    }
    traka.querySelectorAll('.alat[data-k]').forEach((b) => b.classList.toggle('radi', b.dataset.k === ime));
    const p = ime && J.panelAlata(ime);
    if (p && p !== traka.dataset.izabran) izaberiPanel(p);
  }

  // ------------------------------------------------------------ F51: jezik interfejsa (SR / SR+EN / EN)
  /** Srpski natpis i opis svakog dugmeta alata, sloja i pogleda, onako kako su u index.html. */
  // F69: dugme sa ikonicom nosi natpis u <span class="natpis">, pa se menja samo on (ikonica ostaje); paneli i jezicci trake idu istim putem
  const PREVODIVA = [...document.querySelectorAll('.alat[data-k], [data-sloj], [data-pogled], [data-panel-ime], [data-tab]')].map((b) => ({
    b, t: b.querySelector('.natpis') || b,
    vrsta: b.dataset.k ? 'alat' : b.dataset.sloj ? 'sloj' : b.dataset.pogled ? 'pogled' : 'panel',
    kljuc: b.dataset.k || b.dataset.sloj || b.dataset.pogled || b.dataset.panelIme || b.dataset.tab,
    sr: (b.querySelector('.natpis') || b).textContent, naslov: b.getAttribute('title'),
  }));
  // Oblačići su van trake koja se na uskom ekranu pomera i odseca sadržaj.
  function poveziOblacice() {
    let otvoren, sat, prst, zadrzano, skriven;
    function zatvori() {
      clearTimeout(sat);
      if (otvoren) otvoren.hidden = true;
      otvoren = prst = null;
      if (skriven) { skriven.el.setAttribute('title', skriven.t); skriven = null; }   // F80: opis (title) se vraća dugmetu
    }
    function prikazi(b, opis) {
      zatvori();
      const r = b.getBoundingClientRect();
      if (!r.width) return;
      otvoren = opis;
      opis.hidden = false;
      const v = window.visualViewport;
      const x = v ? v.offsetLeft : 0, y = v ? v.offsetTop : 0;
      const w = v ? v.width : innerWidth, h = v ? v.height : innerHeight;
      opis.style.setProperty('--sirina', (w - 16) + 'px');
      const sredina = r.left + r.width / 2, sir = opis.offsetWidth, vis = opis.offsetHeight;
      const levo = Math.max(x + 8, Math.min(sredina - sir / 2, x + w - sir - 8));
      const ispod = r.top - y < vis + 16 && y + h - r.bottom > r.top - y;
      opis.classList.toggle('ispod', ispod);
      opis.style.left = levo + 'px';
      opis.style.top = Math.max(y + 8, Math.min(ispod ? r.bottom + 8 : r.top - vis - 8, y + h - vis - 8)) + 'px';
      opis.style.setProperty('--vrh', (sredina - levo) + 'px');
    }
    function odloziZatvaranje() {
      clearTimeout(sat);
      sat = setTimeout(zatvori, 160); // prelazak preko razmaka između dugmeta i oblačića
    }
    document.addEventListener('pointerdown', () => { zatvori(); zadrzano = null; }, true);
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (otvoren) { ev.preventDefault(); ev.stopPropagation(); }
      zatvori();
    }, true);
    window.addEventListener('blur', zatvori);
    window.addEventListener('resize', zatvori);
    document.addEventListener('scroll', zatvori, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', zatvori);
      window.visualViewport.addEventListener('scroll', zatvori);
    }
    for (const d of PREVODIVA) {
      if (d.vrsta !== 'alat') continue;
      const { b, kljuc } = d;
      const opis = document.createElement('div');
      opis.id = 'opis-' + kljuc;
      opis.className = 'oblacic';
      opis.setAttribute('role', 'tooltip');
      opis.hidden = true;
      d.imeAlata = document.createElement('strong');
      d.imeAlata.setAttribute('aria-hidden', 'true');
      opis.append(d.imeAlata, J.OPISI_ALATA[kljuc]);
      document.body.append(opis);
      b.setAttribute('aria-describedby', opis.id);
      if (kljuc === 'ENTER' || kljuc === 'UNDO' || kljuc === 'REDO') b.setAttribute('aria-label', kljuc);
      b.addEventListener('pointerenter', (ev) => {
        if (ev.pointerType !== 'mouse' || ev.buttons) return;
        clearTimeout(sat);
        if (otvoren === opis) return;
        zatvori();
        sat = setTimeout(() => prikazi(b, opis), 350);
      });
      b.addEventListener('pointerleave', (ev) => {
        if (ev.pointerType === 'mouse') odloziZatvaranje();
      });
      opis.addEventListener('pointerenter', () => clearTimeout(sat));
      opis.addEventListener('pointerleave', odloziZatvaranje);
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) prikazi(b, opis); });
      b.addEventListener('blur', () => { if (otvoren === opis) zatvori(); });
      b.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'touch' || !ev.isPrimary) return;
        prst = ev;
        sat = setTimeout(() => { zadrzano = b; prikazi(b, opis); }, 500);
      });
      b.addEventListener('pointermove', (ev) => {
        if (prst && prst.pointerId === ev.pointerId &&
            Math.hypot(ev.clientX - prst.clientX, ev.clientY - prst.clientY) > 10) zatvori();
      });
      b.addEventListener('pointercancel', zatvori);
      b.addEventListener('pointerup', (ev) => { if (prst && prst.pointerId === ev.pointerId) zatvori(); });
      b.addEventListener('contextmenu', (ev) => { if (prst || zadrzano === b) ev.preventDefault(); });
      // Telefon posle držanja može da pošalje i klik. Sledeći kratak dodir normalno pokreće komandu.
      b.addEventListener('click', (ev) => {
        if (zadrzano === b && ev.detail) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
        zatvori();
      }, true);
    }
    // F80: isti oblačić i za ostale opcije (zaglavlje, prekidači, pogledi, slojevi, jezičci, opcije komande, tabla mera).
    // Jedan zajednički oblačić; tekst je iz J.OPISI_UI, inače iz opisa dugmeta (title) ili njegovog imena (aria-label).
    const ui = document.createElement('div');
    ui.id = 'opis-ui'; ui.className = 'oblacic'; ui.setAttribute('role', 'tooltip'); ui.hidden = true;
    const uiIme = document.createElement('strong'), uiTekst = document.createElement('span');
    ui.append(uiIme, uiTekst);
    document.body.append(ui);
    const OPCIJE_UI = '#traka button, #traka a.dugme, .prekidaci button, .jezicci button, .panel-alata .izbor, .komandna button, .dyn button';
    const cilj = (t) => { const b = t && t.closest ? t.closest(OPCIJE_UI) : null; return b && !b.matches('.alat[data-k]') && opisUi(b) ? b : null; };
    function opisUi(b) {
      const kljuc = b.id || (b.dataset.prek ? 'prek:' + b.dataset.prek : b.dataset.tab ? 'tab:' + b.dataset.tab : '');
      if (J.OPISI_UI[kljuc]) return J.OPISI_UI[kljuc];
      const ime = ((b.querySelector('.natpis') || b).textContent || '').trim() || b.getAttribute('aria-label') || '';
      const naslov = skriven && skriven.el === b ? skriven.t : b.getAttribute('title');
      if (naslov) return [ime, naslov];
      if (b.closest('.opcije')) return [ime, 'Opcija trenutne komande: dodir je bira, isto kao da si je otkucao.'];
      return b.getAttribute('aria-label') ? [b.getAttribute('aria-label'), ''] : null;
    }
    function prikaziUi(b) {
      const o = opisUi(b);
      if (!o) return;
      uiIme.textContent = o[0]; uiIme.hidden = !o[0];
      uiTekst.textContent = o[1]; uiTekst.hidden = !o[1];
      prikazi(b, ui);
      if (otvoren === ui && b.hasAttribute('title')) { skriven = { el: b, t: b.getAttribute('title') }; b.removeAttribute('title'); }   // bez dvostrukog opisa pregledača
    }
    let uiCilj = null;
    document.addEventListener('pointerover', (ev) => {
      if (ev.pointerType !== 'mouse' || ev.buttons) return;
      const b = cilj(ev.target);
      if (!b) return;
      clearTimeout(sat);
      if (otvoren === ui && uiCilj === b) return;
      if (otvoren) zatvori();
      uiCilj = b;
      sat = setTimeout(() => prikaziUi(b), 350);
    });
    document.addEventListener('pointerout', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      const b = cilj(ev.target);
      if (b && !b.contains(ev.relatedTarget)) odloziZatvaranje();
    });
    ui.addEventListener('pointerenter', () => clearTimeout(sat));
    ui.addEventListener('pointerleave', odloziZatvaranje);
    document.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'touch' || !ev.isPrimary) return;
      const b = cilj(ev.target);
      if (!b) return;
      prst = ev; uiCilj = b;
      sat = setTimeout(() => { zadrzano = b; prikaziUi(b); }, 500);
    });
    document.addEventListener('pointermove', (ev) => {
      if (prst && prst.pointerId === ev.pointerId && cilj(ev.target) &&
          Math.hypot(ev.clientX - prst.clientX, ev.clientY - prst.clientY) > 10) zatvori();
    });
    document.addEventListener('pointerup', (ev) => { if (prst && prst.pointerId === ev.pointerId && cilj(ev.target)) zatvori(); });
    document.addEventListener('pointercancel', (ev) => { if (prst && prst.pointerId === ev.pointerId) zatvori(); });
    document.addEventListener('contextmenu', (ev) => { const b = cilj(ev.target); if (b && (prst || zadrzano === b)) ev.preventDefault(); });
    // posle držanja telefon pošalje i klik: on ne pokreće opciju (ni link Prijava); sledeći kratak dodir radi normalno
    document.addEventListener('click', (ev) => {
      const b = cilj(ev.target);
      if (b && zadrzano === b && ev.detail) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
    document.addEventListener('focusin', (ev) => { const b = cilj(ev.target); if (b && b.matches(':focus-visible')) { uiCilj = b; prikaziUi(b); } });
    document.addEventListener('focusout', (ev) => { if (otvoren === ui && uiCilj === ev.target) zatvori(); });
    return zatvori;
  }
  const zatvoriOblacic = poveziOblacice();
  function osveziNatpise() {
    zatvoriOblacic();
    for (const d of PREVODIVA) {
      const n = J.natpis(S.jezik, d.vrsta, d.kljuc, d.sr);
      // sitan engleski natpis je u data-en i crta ga CSS (::after): tekst dugmeta ostaje srpski naziv kao pre F51
      d.t.textContent = n.glavni;
      if (n.sporedni) d.b.dataset.en = n.sporedni; else delete d.b.dataset.en;
      if (d.imeAlata) {
        const sr = { UNDO: 'Poništi', ENTER: 'Potvrdi', ZOOM: 'Prikaži sve' }[d.kljuc] || d.sr;
        d.imeAlata.textContent = S.jezik === 'sr' ? sr : S.jezik === 'sren' && sr.toUpperCase() !== d.kljuc ? d.kljuc + ' · ' + sr : d.kljuc;
      }
      const naslov = d.imeAlata ? null : [n.naslov, d.naslov].filter(Boolean).join(' — ');
      if (naslov) d.b.title = naslov; else d.b.removeAttribute('title');
      d.b.classList.toggle('dvojezicno', !!n.sporedni);
      d.b.classList.toggle('uzi', S.jezik !== 'sr');   // engleski nazivi su duzi: uzi razmak, red alata ostaje jedan
    }
    document.querySelectorAll('button[data-jezik]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.jezik === S.jezik)));
  }
  /** Prekidac jezika: pamti se u pregledacu i upisuje u dnevnik poteza (ide profesoru u .cadpack). */
  function postaviJezik(j, tiho) {
    j = J.jezik(j);
    const promena = j !== S.jezik;
    S.jezik = j;
    upisi(J.KLJUC, j);
    osveziNatpise(); osveziUpit();
    if (promena && !tiho) zapisi('jezik', { vr: j });
  }
  document.querySelectorAll('[data-jezik]').forEach((b) => b.addEventListener('click', () => postaviJezik(b.dataset.jezik)));
  let ist = [];
  function poruka(t) { ist.push(t); ist = ist.slice(-3); $('istorija').textContent = ist.join('\n'); }

  // ------------------------------------------------------------ mis i dodir (pointer events)
  const prsti = new Map();
  let pinch = null, drzanje = null, pomereno = false, dodirStart = null, dodirOkvir = false, pan = null, vuca = null;
  const tackaEkrana = (ev) => { const r = platno.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };

  platno.addEventListener('pointerdown', (ev) => {
    try { platno.setPointerCapture(ev.pointerId); } catch (_) { /* sinteticki događaji u proveri nemaju aktivan pokazivac */ }
    const q = tackaEkrana(ev);
    prsti.set(ev.pointerId, q);
    S.dodir = ev.pointerType === 'touch';
    if (ev.pointerType === 'touch') {
      if (prsti.size === 2) {      // dva prsta: pan + pinch, prekida postavljanje tacke
        clearTimeout(drzanje); S.lupa = null; dodirStart = null; pomereno = false; dodirOkvir = false;
        const [a, b] = [...prsti.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s: S.view.s, vx: S.view.vx, vy: S.view.vy };
        crtaj(); return;
      }
      if (prsti.size > 2 || pinch) { clearTimeout(drzanje); S.lupa = null; dodirStart = null; dodirOkvir = false; pinch = { mrtvo: true }; return; }
      pomereno = false; dodirOkvir = false; dodirStart = q; azurirajKursor(q);
      if (jeCistCad(S.v)) {
        clearTimeout(drzanje);
        if (S.kom || S.beleskaMod) { S.lupa = { ...q }; crtaj(); }
        return;
      }
      drzanje = setTimeout(() => { S.lupa = { ...q }; crtaj(); }, 180);
      return;
    }
    // F85: srednji taster i Shift + levi pomeraju pogled; desni taster pomera pogled samo kad se povuce, a kratak klik je Cancel / ponovi
    if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && ev.shiftKey)) { pan = { q, vx: S.view.vx, vy: S.view.vy, shiftKlik: ev.button === 0, desni: ev.button === 2 }; ev.preventDefault(); return; }
    azurirajKursor(q);
    // F50: levi taster pritisnut u prazno i povucen = okvir izbora (prvi ugao je mesto pritiska)
    vuca = ev.button === 0 ? { q, p: uSvet(q), okvir: false } : null;
  });
  platno.addEventListener('pointermove', (ev) => {
    const q = tackaEkrana(ev);
    if (prsti.has(ev.pointerId)) prsti.set(ev.pointerId, q);
    if (pinch) {
      if (!pinch.mrtvo && prsti.size >= 2) {
        const [a, b] = [...prsti.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const s = Math.min(200, Math.max(0.05, pinch.s * d / Math.max(pinch.d, 1)));
        // tacka sveta pod pocetnim centrom ostaje pod trenutnim centrom
        const w0 = { x: pinch.vx + (pinch.m.x - W() / 2) / pinch.s, y: pinch.vy - (pinch.m.y - H() / 2) / pinch.s };
        S.view.s = s; S.view.vx = w0.x - (m.x - W() / 2) / s; S.view.vy = w0.y + (m.y - H() / 2) / s;
        crtaj();
      }
      return;
    }
    if (pan) { S.view.vx = pan.vx - (q.x - pan.q.x) / S.view.s; S.view.vy = pan.vy + (q.y - pan.q.y) / S.view.s; crtaj(); return; }
    if (ev.pointerType === 'touch') {
      // K13 N62 (obrazac mobi.js:457): prag 8 px razdvaja dodir (tap) od prevlacenja bez lupe
      if (!pomereno && dodirStart && Math.hypot(q.x - dodirStart.x, q.y - dodirStart.y) >= 8) {
        pomereno = true;
        if (!S.lupa) clearTimeout(drzanje);
        if (jeCistCad(S.v) && !S.kom && !S.beleskaMod && !S.lupa && !dodirOkvir && M.biraSada() && !M.prozor(uSvet(dodirStart)) && M.pocniProzor(uSvet(dodirStart))) {
          dodirOkvir = true; osveziUpit();
        }
      }
      if (S.lupa) S.lupa = { ...q };
    }
    else if (vuca && !vuca.okvir && prsti.has(ev.pointerId) && Math.hypot(q.x - vuca.q.x, q.y - vuca.q.y) > 6) {
      // okvir pocinje samo kad se sada bira, kad pod mestom pritiska nema objekta i kad okvir vec ne ceka drugi klik
      if (M.biraSada() && !M.prozor(vuca.p) && !M.najblizi(vuca.p) && M.pocniProzor(vuca.p)) { vuca.okvir = true; osveziUpit(); }
      else vuca = null;
    }
    azurirajKursor(q);
  });
  function kraj(ev) {
    const bio = prsti.get(ev.pointerId); prsti.delete(ev.pointerId);
    if (ev.pointerType === 'touch') {
      clearTimeout(drzanje);
      // K13 P1 (obrazac mobi.js:472): posle pinch-a preostali prst prelazi u mrtvu gestu dok svi prsti ne sidju
      if (pinch) {
        if (!prsti.size) { pinch = null; dodirStart = null; pomereno = false; dodirOkvir = false; S.lupa = null; S.imaKursor = false; crtaj(); }
        else pinch = { mrtvo: true };
        return;
      }
      if (dodirOkvir) {
        dodirOkvir = false; dodirStart = null; pomereno = false; S.lupa = null; S.imaKursor = false;
        if (ev.type === 'pointerup') izborKlik(uSvet(tackaEkrana(ev)), { prebaci: true });
        else { M.prekini(true); osvezi(); }
        return;
      }
      const bioPovucen = pomereno && !S.lupa;
      dodirStart = null; pomereno = false;
      if (ev.type === 'pointerup' && bio && !bioPovucen) {
        const qEv = tackaEkrana(ev);
        if (CIST_CAD && S.beleskaMod) {
          S.beleskaMod = false; if (typeof osveziFeedback === 'function') osveziFeedback();
          dodajBeleskuNa(tackaKursora());
        } else if (S.kom) tacka(tackaKursora(), S.lupa ? 'dodir-lupa' : 'dodir');
        else if (CIST_CAD && S.prikaziFb && pogodiBelesku(qEv)) otvoriBelesku(pogodiBelesku(qEv));
        else if (poljeZaglavljaNa(qEv)) otvoriUredjivac();   // F23: dodir na polje IME zaglavlja
        else if (!S.prozorIzbora && zaglavljeNa(qEv)) otvoriZaglavlje(zaglavljeNa(qEv).oznaka);   // F67: INDEKS ili VEZBA
        else izborKlik(S.kursor, { prebaci: true });   // F50: dodir bez komande bira objekat ili ugao okvira
      }
      if (jeCistCad(S.v)) S.imaKursor = false;
      S.lupa = null; osveziDyn(); crtaj(); return;
    }
    if (pan) {
      // Shift + klik bez pomeranja skida objekat iz izbora (kao u AutoCAD-u); Shift + prevlacenje ostaje pomeranje pogleda
      const q = tackaEkrana(ev), mirno = ev.type === 'pointerup' && Math.hypot(q.x - pan.q.x, q.y - pan.q.y) < 4;
      const klik = pan.shiftKlik && mirno, desni = pan.desni && mirno;
      pan = null;
      if (klik && !S.kom) izborKlik(uSvet(q), { ukloni: true });
      if (desni) desniKlik();
      return;
    }
    const v = vuca; vuca = null;
    if (ev.type === 'pointerup' && ev.button === 0) {
      const okvir = !!(v && v.okvir), qEv = tackaEkrana(ev);
      if (CIST_CAD && S.beleskaMod) {
        S.beleskaMod = false; if (typeof osveziFeedback === 'function') osveziFeedback();
        dodajBeleskuNa(tackaKursora());
      } else if (S.kom) tacka(okvir ? uSvet(qEv) : tackaKursora(), okvir ? 'mis-okvir' : 'mis');
      else if (CIST_CAD && !okvir && S.prikaziFb && pogodiBelesku(qEv)) otvoriBelesku(pogodiBelesku(qEv));
      else if (!okvir && poljeZaglavljaNa(qEv)) otvoriUredjivac();   // F23: klik na polje IME zaglavlja
      else if (!okvir && !S.prozorIzbora && zaglavljeNa(qEv)) otvoriZaglavlje(zaglavljeNa(qEv).oznaka);   // F67: INDEKS ili VEZBA
      else izborKlik(uSvet(tackaEkrana(ev)));   // F50: klik bez komande bira objekat ili ugao okvira
    }
  }
  /** F85 (ideja 16.12.2026): kratak desni klik kao u AutoCAD-u bez menija. U komandi: Cancel (kao Esc).
   *  Bez komande: izabrani objekti se skidaju (Esc), a bez izbora ponavlja se poslednji alat (kao Enter). */
  function desniKlik() {
    if (S.kom) { zapisi('desni-klik', { k: S.kom.ime, radnja: 'cancel' }); prekiniKom(); return; }
    if ((S.izbor && S.izbor.length) || S.prozorIzbora) { zapisi('desni-klik', { radnja: 'izbor' }); prekiniKom(); return; }
    if (S.poslednjaKom) { zapisi('desni-klik', { radnja: 'ponovi', k: S.poslednjaKom }); pokreni(S.poslednjaKom); return; }
    poruka('Desni klik ponavlja poslednji alat; još nijedan nije korišćen.');
  }
  platno.addEventListener('pointerup', kraj);
  platno.addEventListener('pointercancel', kraj);
  platno.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') { S.imaKursor = false; osveziDyn(); crtaj(); } });
  platno.addEventListener('contextmenu', (ev) => ev.preventDefault());
  // F67: dvoklik na zaglavlje otvara Uredi zaglavlje (kao dvoklik na blok sa atributima u AutoCAD-u)
  platno.addEventListener('dblclick', (ev) => {
    if (S.kom) return;
    const c = zaglavljeNa(tackaEkrana(ev));
    if (c) { ev.preventDefault(); otvoriZaglavlje(c.oznaka); }
  });
  platno.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const q = tackaEkrana(ev), w0 = uSvet(q);
    const s = Math.min(200, Math.max(0.05, S.view.s * Math.exp(-ev.deltaY * 0.0015)));
    S.view.s = s; S.view.vx = w0.x - (q.x - W() / 2) / s; S.view.vy = w0.y + (q.y - H() / 2) / s;
    azurirajKursor(q);
  }, { passive: false });

  // ------------------------------------------------------------ tastatura i komandna linija
  const unos = $('unos');
  /** F67: TEXT ceka red teksta: razmak je razmak, ne Enter (isto kao u AutoCAD-u dok se kuca tekst). */
  function kucaTekst() { return !!(S.kom && S.kom.ime === 'TEXT' && S.kom.p && S.kom.visina != null && S.kom.ugao != null); }
  /** F85: Ctrl+Z / Ctrl+Y (i Ctrl+Shift+Z) kao u AutoCAD-u: rade i dok je fokus u komandnoj liniji ili DYN polju.
   *  Kad u polju ima otkucanog teksta, Ctrl+Z ostaje pregledacu (vraca otkucano), kao i do sada. */
  function precicaIstorije(ev, polje) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return false;
    const k = ev.key.toLowerCase();
    const nazad = k === 'z' && !ev.shiftKey, napred = k === 'y' || (k === 'z' && ev.shiftKey);
    if (!nazad && !napred) return false;
    if (polje && polje.value) return false;
    ev.preventDefault();
    if (nazad) ponisti(); else ponovi();
    return true;
  }
  /**
   * F92: Ctrl+C kopira izabrane objekte u ostavu Studija, Ctrl+V ih ubacuje na iste koordinate (u ovom ili drugom
   * prozoru, npr. iz Zadatka 1 u Zadatak 2). U polju sa otkucanim tekstom precice ostaju pregledacu (kopiranje teksta).
   */
  function precicaOstave(ev, polje) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey) return false;
    const k = ev.key.toLowerCase();
    if (k !== 'c' && k !== 'v') return false;
    if (polje && polje.value) return false;
    if (k === 'c') {
      if (S.kom) return false;
      if (!(S.izbor && S.izbor.length)) { ev.preventDefault(); poruka('Ctrl+C: prvo izaberi objekte (klik ili okvir), pa Ctrl+C.'); return true; }
      ev.preventDefault();
      const d = M.uOstavu();
      if (!d) return true;
      if (!upisi(POD.KLJUC_OSTAVE, JSON.stringify(d))) { poruka('Ostava nije upisana: skladište pregledača je puno.'); return true; }
      poruka(`Kopirano u ostavu: ${d.ent.length} objekata iz ${d.od}. U drugom crtežu ili prozoru pritisni Ctrl+V (ubacuje na iste koordinate).`);
      return true;
    }
    ev.preventDefault();
    let t = null; try { t = localStorage.getItem(POD.KLJUC_OSTAVE); } catch (_) { t = null; }
    if (M.izOstave(POD.citajOstavu(t))) { osveziSlojeve(); osvezi(); }
    return true;
  }
  unos.addEventListener('keydown', (ev) => {
    if (precicaIstorije(ev, unos)) return;
    if (precicaOstave(ev, unos)) return;   // F92
    if (ev.key === 'Enter' || (ev.key === ' ' && !kucaTekst())) {   // kao u AutoCAD-u: razmak = Enter
      ev.preventDefault(); const t = unos.value; unos.value = ''; predaj(t);
    } else if (ev.key === 'Escape') { unos.value = ''; prekiniKom(); }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target === unos || ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'SELECT') return;
    if (!CIST_CAD) if ($('dnevnikDlg').open || $('uvecanjeDlg').open) return;   // F58: Esc u uvecanju zatvara samo uvecanje, komanda ostaje
    if ($('stampaDlg').open) return;   // F65: Esc u dijalogu Štampa A4 zatvara samo dijalog, komanda ostaje
    if ($('zaglavljeDlg').open) return;   // F67: isto za Uredi zaglavlje (Enter i razmak pripadaju dugmadima dijaloga)
    if ($('slojeviDlg').open || ($('drilDlg') && $('drilDlg').open)) return;   // F87/F88: Layer Manager i trening komandi imaju svoja polja
    if (document.querySelector('dialog[open]')) return;   // K13 P2 (obrazac mobi.js:843): svi otvoreni dijalozi (kako, psvt, uputstva, zadatak1, server...)
    if (ev.key === 'F8') { ev.preventDefault(); prekidac('ortho'); return; }
    if (ev.key === 'F3') { ev.preventDefault(); prekidac('osnap'); return; }
    if (ev.key === 'F7') { ev.preventDefault(); prekidac('grid'); return; }
    if (ev.key === 'F9') { ev.preventDefault(); prekidac('gridSnap'); return; }
    if (ev.key === 'F12') { ev.preventDefault(); prekidac('dyn'); return; }
    if (ev.key === 'Escape') { prekiniKom(); return; }
    if (ev.key === 'Delete') { if (!S.kom && S.izbor.length) { ev.preventDefault(); pokreni('ERASE'); } return; }   // F50: izabrano pa Delete
    if (precicaIstorije(ev, null)) return;   // F85: Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z
    if (precicaOstave(ev, null)) return;   // F92: Ctrl+C, Ctrl+V
    if (ev.key === ' ' && kucaTekst()) { unos.focus(); return; }   // F67: razmak ide u red teksta
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); predaj(''); return; }
    // broj otkucan dok komanda ceka meru ide u polje na platnu (DYN); sve ostalo pravo u komandnu liniju
    if (/^[0-9.-]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && dynOpis()) { dynEl.hidden = false; dA.focus(); return; }
    if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) { unos.focus(); }   // kucanje ide pravo u komandnu liniju
  });

  // ------------------------------------------------------------ dugmad
  function osveziSnapDugme() {
    const b = $('btnSnapPodes');
    if (b) { b.textContent = S.snapJednom ? `${S.snapJednom}▾` : '▾'; b.classList.toggle('aktivno', !!S.snapJednom); }
    const sn = $('btnSnap');
    if (sn) sn.textContent = `SNAP ${S.korak}`;
  }
  function osveziPrekidace() {
    document.querySelectorAll('.prek[data-prek]').forEach((b) => b.setAttribute('aria-pressed', String(!!S[b.dataset.prek])));
    osveziSnapDugme();
  }
  function prekidac(ime, vr) {
    if (!(ime in S)) return;
    S[ime] = vr == null ? !S[ime] : vr;
    osveziPrekidace();
    saveCadPrek();
    zapisi('prekidac', { ime, vr: S[ime] }); osveziDyn(); crtaj();
  }
  document.querySelectorAll('.prek[data-prek]').forEach((b) => b.addEventListener('click', () => prekidac(b.dataset.prek)));
  osveziPrekidace();

  // ------------------------------------------------------------ K1: OSNAP modovi (8) i Snap korak (F9)
  function ensureSnapDlg() {
    let d = $('snapDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'snapDlg'; d.className = 'dlg snap-dlg';
      d.innerHTML = '<h2>OSNAP i Snap mreža</h2>'
        + '<p class="sitno"><b>OSNAP (F3)</b> hvata tačke na postojećim objektima. <b>Jednokratni snap</b> (ili kucaj <code>MID</code>, <code>PER</code>, <code>TAN</code>…) važi samo za sledeću tačku.</p>'
        + '<div id="snapJednokratno" class="snap-jednom"></div><div id="snapLista" class="snap-mreza"></div>'
        + '<div class="stampa-red snap-korak-red"><span class="stampa-naziv">Snap korak (F9)</span><span id="snapKoraci" class="grupa" role="radiogroup" aria-label="Korak mreže"></span></div>'
        + '<div class="dlg-dugmad"><button id="zatvoriSnap" class="dugme naglasak" type="button">Gotovo</button></div>';
      document.body.appendChild(d);
    }
    if (!d.dataset.povezan) {
      d.dataset.povezan = '1';
      $('zatvoriSnap').addEventListener('click', () => d.close());
      d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
    }
    return d;
  }
  function otvoriSnapDlg() {
    const d = ensureSnapDlg();
    const jed = $('snapJednokratno');
    jed.innerHTML = '<span class="sitno" style="align-self:center;margin-right:4px">Jednokratni:</span>'
      + Object.entries(MJ.OSNAP_MODOVI).map(([k, ime]) => `<button type="button" data-snap-jed="${k}" class="${S.snapJednom === k ? 'ukljucen' : ''}" title="${bezHtml(k + ' · ' + ime)}">${k} · ${bezHtml(ime)}</button>`).join('')
      + `<button type="button" data-snap-jed="NON" class="${S.snapJednom === 'NON' ? 'ukljucen' : ''}">NON · bez</button>`
      + (S.snapJednom ? '<button type="button" data-snap-jed="">Očisti</button>' : '');
    jed.querySelectorAll('[data-snap-jed]').forEach((b) => b.addEventListener('click', () => {
      S.snapJednom = b.dataset.snapJed || null;
      osveziSnapDugme(); d.close(); crtaj();
      if (S.snapJednom) poruka(`Jednokratni snap: ${S.snapJednom} · ${nazivSnapa(S.snapJednom)}. Sledeća tačka hvata samo to.`);
    }));
    const lst = $('snapLista');
    lst.innerHTML = Object.entries(MJ.OSNAP_MODOVI).map(([k, ime]) =>
      `<label title="${bezHtml(k + ' · ' + ime)}"><input type="checkbox" data-snap-mod="${k}"${S.osnapModovi.includes(k) ? ' checked' : ''}><span><b>${k}</b> ${bezHtml(ime)}</span></label>`
    ).join('');
    lst.querySelectorAll('input[data-snap-mod]').forEach((cb) => cb.addEventListener('change', () => {
      S.osnapModovi = [...lst.querySelectorAll('input[data-snap-mod]:checked')].map((x) => x.dataset.snapMod);
      if (S.osnapModovi.length && !S.osnap) prekidac('osnap', true);
      saveCadPrek(); crtaj();
    }));
    const kor = $('snapKoraci');
    kor.innerHTML = MJ.KORACI.map((k) => `<button type="button" class="izbor" data-korak="${k}" aria-pressed="${S.korak === k}">${k}</button>`).join('');
    kor.querySelectorAll('[data-korak]').forEach((b) => b.addEventListener('click', () => {
      S.korak = Number(b.dataset.korak);
      if (!S.gridSnap) prekidac('gridSnap', true); else { saveCadPrek(); osveziPrekidace(); crtaj(); }
      otvoriSnapDlg();
    }));
    if (!d.open) d.showModal();
  }
  on('btnSnapPodes', 'click', otvoriSnapDlg);
  function izaberi(grupa, vr) {
    S[grupa] = vr;
    document.querySelectorAll(`[data-${grupa}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[grupa] === vr)));
    if (grupa === 'sloj' && typeof osveziSlojeve === 'function') osveziSlojeve();
    zapisi(grupa, { vr });
  }
  /** Da li vezba ima ijednu ocekivanu liniju ili luk na tom sloju. */
  const vezbaImaSloj = (sloj) => ['nacrt', 'tlocrt', 'bokocrt'].some((p) => {
    const e = S.ocekivano && S.ocekivano[p], t = TIP_SLOJA[sloj];
    return !!e && ((e[t] || []).length > 0 || ((e.lukovi && e.lukovi[t]) || []).length > 0);
  });
  /** F50: dok su objekti izabrani, dugme sloja ih prebacuje na taj sloj (kao lista slojeva u AutoCAD-u); inace bira sloj za crtanje. */
  function klikSloja(vr) {
    if (!S.kom && S.izbor.length) {
      const n = M.dodeli({ sloj: vr });
      if (n) poruka(`Na sloj ${IME_SLOJA[vr]} prebačeno objekata: ${n}.` + (S.sloj !== vr ? ` Novo crtanje i dalje ide na sloj ${IME_SLOJA[S.sloj]}; klikni ${IME_SLOJA[vr]} još jednom da ga promeniš.` : ''));
      osvezi(); return;
    }
    izaberi('sloj', vr);
    if (vr !== 'VIDLJIVE' && !vezbaImaSloj(vr)) poruka(`Ova vežba nema linije na sloju ${IME_SLOJA[vr]}: sve se crta na sloju Vidljive.`);
  }
  /** F50: isto za pogled: izabrani objekti prelaze u taj pogled (kad je sve nacrtano pod jednim pogledom). */
  function klikPogleda(vr) {
    if (!S.kom && S.izbor.length) {
      const n = M.dodeli({ pogled: vr });
      if (n) poruka(`U pogled ${P.NAZIVI_POGLEDA[vr]} prebačeno objekata: ${n}.`);
      osvezi(); return;
    }
    izaberi('pogled', vr);
  }
  document.querySelectorAll('[data-pogled]').forEach((b) => b.addEventListener('click', () => klikPogleda(b.dataset.pogled)));
  document.querySelectorAll('[data-sloj]').forEach((b) => b.addEventListener('click', () => klikSloja(b.dataset.sloj)));

  // ------------------------------------------------------------ F87: Layer Manager (LA) i tekuci sloj na traci
  const imeSloja = (ime) => IME_SLOJA[ime] || (SLJ.OSNOVNI[ime] && SLJ.OSNOVNI[ime].sr) || ime;
  /** Padajuca lista tekuceg sloja na traci i tabela u dijalogu prate stanje crteza. */
  function osveziSlojeve() {
    const sel = $('tekuciSloj');
    if (sel) {
      sel.innerHTML = SLJ.svi(S).filter((s) => !['KOTE', 'TEKST', 'SRAFURA'].includes(s.name))
        .map((s) => `<option value="${bezHtml(s.name)}">${bezHtml(imeSloja(s.name))}${s.on ? '' : ' (isklj.)'}${s.lock ? ' 🔒' : ''}</option>`).join('');
      sel.value = S.sloj;
    }
    if ($('slojeviDlg').open) tabelaSlojeva();
  }
  const opcijeIz = (lista, izabrano) => lista.map(([v, t]) => `<option value="${v}"${String(v) === String(izabrano) ? ' selected' : ''}>${bezHtml(t)}</option>`).join('');
  function tabelaSlojeva() {
    const n = new Map();
    for (const e of S.ent) if (e && e.layer) n.set(e.layer, (n.get(e.layer) || 0) + 1);
    $('slojeviTelo').innerHTML = SLJ.svi(S).map((s) => {
      const z = s.zasticen && !punCad(S.v) ? ' disabled' : '';   // F98: u punom CAD-u se menjaju i osnovni slojevi
      return `<tr data-ime="${bezHtml(s.name)}"${s.name === S.sloj ? ' class="tekuci"' : ''}>`
        + `<td><input type="radio" name="tekuci" data-polje="tekuci" aria-label="Tekući sloj ${bezHtml(s.name)}"${s.name === S.sloj ? ' checked' : ''}${['KOTE', 'TEKST', 'SRAFURA'].includes(s.name) ? ' disabled' : ''}></td>`
        + `<td class="ime-sloja">${bezHtml(s.name)}${s.zasticen ? `<span class="sitno"> · ${punCad(S.v) ? 'osnovni' : s.vezba ? 'vežba' : 'napomene'}</span>` : ''}<span class="sitno"> · ${n.get(s.name) || 0}</span></td>`
        + `<td><input type="checkbox" data-polje="on" aria-label="Uključen"${s.on ? ' checked' : ''}></td>`
        + `<td><input type="checkbox" data-polje="lock" aria-label="Zaključan"${s.lock ? ' checked' : ''}></td>`
        + `<td><span class="boja-sloja" style="background:${SLJ.BOJE[s.color] ? SLJ.BOJE[s.color][1] : '#fff'}"></span><select data-polje="color" aria-label="Boja"${z}>${opcijeIz(Object.entries(SLJ.BOJE).map(([k, b]) => [k, `${k} ${b[0]}`]), s.color)}</select></td>`
        + `<td><select data-polje="linetype" aria-label="Tip linije"${z}>${opcijeIz(Object.keys(SLJ.TIPOVI).map((t) => [t, t]), s.linetype)}</select></td>`
        + `<td><select data-polje="lineweight" aria-label="Debljina"${z}>${opcijeIz(SLJ.DEBLJINE.map((d) => [d, (d / 100).toFixed(2) + ' mm']), s.lineweight)}</select></td>`
        + `<td>${s.zasticen ? (punCad(S.v) ? '<span class="sitno" title="Osnovni sloj: boja, tip i debljina se menjaju, a sloj se ne briše (Studio na njega stavlja kote, tekst i šrafure, kao Layer 0 u AutoCAD-u)">osnovni</span>' : '<span class="sitno" title="Sloj vežbe ili napomena: ne briše se (Studio po njemu ocenjuje i bira sloj)">zaštićen</span>') : '<button type="button" class="dugme malo" data-polje="obrisi" title="Delete layer · Obriši sloj (sa objektima: traži potvrdu, U vraća)">× Delete</button>'}</td></tr>`;
    }).join('');
    $('ltscale').value = String(SLJ.ltscale(S, K.razmeraNapomena(S)));
  }
  function porukaSlojeva(t, greska) { const el = $('slojeviPoruka'); el.textContent = t || ''; el.classList.toggle('greska', !!greska); }
  function otvoriSlojeve() {
    if (S.kom) prekiniKom(true);
    porukaSlojeva(''); brisanjeSloja = null; $('slojeviPotvrda').hidden = true;
    tabelaSlojeva();
    if (!$('slojeviDlg').open) $('slojeviDlg').showModal();
    zapisi('slojevi-dijalog', {});
  }
  function slojeviIzmenjeni(ev, podaci) { sacuvajCrtez(); zapisi(ev, podaci); osveziSlojeve(); crtezIzmenjen(); crtaj(); }
  $('slojeviTelo').addEventListener('change', (ev) => {
    const el = ev.target, tr = el.closest('tr'), ime = tr && tr.dataset.ime, polje = el.dataset.polje;
    if (!ime || !polje) return;
    if (polje === 'tekuci') { izaberi('sloj', ime); porukaSlojeva(`Tekući sloj: ${ime}. Novo crtanje ide na njega.`); tabelaSlojeva(); return; }
    const d = polje === 'on' || polje === 'lock' ? { [polje]: el.checked } : { [polje]: polje === 'linetype' ? el.value : Number(el.value) };
    const r = SLJ.izmeni(S, ime, d, { osnovniUredivi: punCad(S.v) });
    if (r.greska) { porukaSlojeva(r.greska, true); tabelaSlojeva(); return; }
    if (polje === 'on' && !el.checked && S.sloj === ime) porukaSlojeva(`Sloj ${ime} je isključen, a tekući je: ono što nacrtaš neće se videti.`, true);
    else porukaSlojeva(`Sloj ${ime}: ${polje === 'on' ? (el.checked ? 'uključen' : 'isključen') : polje === 'lock' ? (el.checked ? 'zaključan (ne bira se i ne menja)' : 'otključan') : 'izmenjen'}.`);
    if (polje === 'on' || polje === 'lock') { S.izbor = (S.izbor || []).filter((id) => { const e = S.ent.find((x) => x.id === id); return e && K.dostupan(S, e); }); }
    slojeviIzmenjeni('sloj-izmena', { ime, ...d });
  });
  $('slojeviTelo').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-polje="obrisi"]');
    if (!b) return;
    const ime = b.closest('tr').dataset.ime;
    const p = SLJ.proveriBrisanje(S, ime, S.ent, { saObjektima: true });
    if (!p.ok) { porukaSlojeva(p.greska, true); return; }
    if (p.ids.length) {   // kao AutoCAD: sloj sa objektima se ne brise bez upozorenja
      brisanjeSloja = ime;
      $('slojeviPotvrdaTekst').textContent = `Sloj ${ime} ima objekata: ${p.ids.length}. Layer ${ime} contains ${p.ids.length} object(s). Obriši sloj i sve objekte na njemu? Poništi se sa U (Undo).`;
      $('slojeviPotvrda').hidden = false; $('slojeviPotvrdaDa').focus();
      return;
    }
    izvrsiBrisanjeSloja(ime);
  });
  let brisanjeSloja = null;
  /** Brisanje preko motora: jedan snimak za U (sa slojevima), dnevnik, osvezen prikaz. */
  function izvrsiBrisanjeSloja(ime) {
    brisanjeSloja = null; $('slojeviPotvrda').hidden = true;
    const r = M.obrisiSloj(ime, true);
    if (!r.ok) { porukaSlojeva(r.greska, true); return; }
    porukaSlojeva(r.ids.length ? `Sloj ${ime} je obrisan zajedno sa objektima: ${r.ids.length}. U (Undo) ih vraća.` : `Sloj ${ime} je obrisan. U (Undo) ga vraća.`);
    osveziSlojeve(); crtaj(); osvezi();
  }
  $('slojeviPotvrdaDa').addEventListener('click', () => { if (brisanjeSloja) izvrsiBrisanjeSloja(brisanjeSloja); });
  $('slojeviPotvrdaNe').addEventListener('click', () => { brisanjeSloja = null; $('slojeviPotvrda').hidden = true; porukaSlojeva('Brisanje sloja je otkazano.'); });
  function noviSlojIzPolja() {
    const d = { color: Number($('noviSlojBoja').value), linetype: $('noviSlojTip').value };
    const r = SLJ.novi(S, $('noviSlojIme').value, d);
    if (r.greska) { porukaSlojeva(r.greska, true); return; }
    $('noviSlojIme').value = '';
    izaberi('sloj', r.sloj.name);
    porukaSlojeva(`Nov sloj ${r.sloj.name} (${r.sloj.linetype}) je tekući. Za ocenu: ${SLJ.slojZaOcenu(S, r.sloj.name) === 'VIDLJIVE' ? 'vidljive ivice' : SLJ.slojZaOcenu(S, r.sloj.name) === 'NEVIDLJIVE' ? 'nevidljive ivice' : 'ose'} (po tipu linije).`);
    slojeviIzmenjeni('sloj-nov', { ime: r.sloj.name, ...d });
  }
  $('noviSloj').addEventListener('click', noviSlojIzPolja);
  $('noviSlojIme').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); noviSlojIzPolja(); } });
  $('noviSlojBoja').innerHTML = opcijeIz(Object.entries(SLJ.BOJE).map(([k, b]) => [k, `${k} ${b[0]}`]), 5);
  $('noviSlojTip').innerHTML = opcijeIz(Object.keys(SLJ.TIPOVI).map((t) => [t, `${t} · ${SLJ.TIPOVI[t].sr}`]), 'CONTINUOUS');
  $('ltscale').addEventListener('change', () => {
    const v = Number(String($('ltscale').value).replace(',', '.'));
    if (!(v > 0)) { porukaSlojeva('LTSCALE mora biti pozitivan broj.', true); tabelaSlojeva(); return; }
    S.ltscale = v; porukaSlojeva(`LTSCALE = ${v}.`);
    slojeviIzmenjeni('ltscale', { vr: v });
  });
  $('zatvoriSlojeve').addEventListener('click', () => $('slojeviDlg').close());
  $('btnSlojevi').addEventListener('click', () => otvoriSlojeve());
  $('tekuciSloj').addEventListener('change', () => {
    const vr = $('tekuciSloj').value;
    if (SLJ.OSNOVNI[vr]) { klikSloja(vr); osveziSlojeve(); return; }
    if (!S.kom && S.izbor.length) { const n = M.dodeli({ sloj: vr }); if (n) poruka(`Na sloj ${vr} prebačeno objekata: ${n}.`); osvezi(); osveziSlojeve(); return; }
    izaberi('sloj', vr);
  });
  document.querySelectorAll('.alat').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (k === 'ENTER') return predaj('');
    if (k === 'ESC') return prekiniKom();
    if (k === 'ZOOM') { zumSve(); return; }
    pokreni(k);
  }));

  const selV = $('vezba');
  if (selV) {
    for (const v of VEZBE) { const o = document.createElement('option'); o.value = v.id; o.textContent = `${v.id} · ${v.naziv}`; selV.appendChild(o); }
    { const g = document.createElement('optgroup'); g.label = 'Zadatak za predaju (pregleda profesor)';
      for (const v of SLB.ZADACI) { const o = document.createElement('option'); o.value = v.id; o.textContent = `${v.id} · ${v.naziv}`; g.appendChild(o); }
      selV.appendChild(g); }
    { const g = document.createElement('optgroup'); g.label = 'Bez zadatka (za štampu i DXF)';
      for (const v of SLB.SLOBODNI) { const o = document.createElement('option'); o.value = v.id; o.textContent = v.naziv; g.appendChild(o); }
      selV.appendChild(g); }
    selV.addEventListener('change', () => { S.vezba = selV.value; ucitajVezbu(); osveziPrijavu(); });
  }
  const inIndeks = $('indeks');
  if (inIndeks) inIndeks.addEventListener('change', () => { const t = inIndeks.value.trim(); if (!t) return; S.indeks = t; ucitajVezbu(); osveziPrijavu(); });

  const panel = $('zadatak'), radno = document.querySelector('.radno'), rucica = $('rucicaPanela');
  function prikaziZadatak(da) { if (!panel) return; panel.hidden = !da; $('rucicaPanela').hidden = !da; $('btnZadatak').setAttribute('aria-pressed', String(da)); requestAnimationFrame(() => { osveziPlatno(); crtaj(); }); }
  if ($('btnZadatak')) $('btnZadatak').onclick = () => prikaziZadatak(panel.hidden);
  if ($('zatvoriZadatak')) $('zatvoriZadatak').onclick = () => prikaziZadatak(false);

  // ------------------------------------------------------------ F58: sirina panela (rucica na levoj ivici, pamti se)
  // Sirinu nose promenljive --panel-sirina i --panel-max na .radno (studio.css); na telefonu panel ima svoja pravila i rucice nema.
  const sirinaRadnog = () => radno.getBoundingClientRect().width;
  const sirinaPanela = () => (panel ? Math.round(panel.getBoundingClientRect().width) : 0);
  /** Postavlja sirinu panela (px, u granicama) ili podrazumevanu (null); pamti je ako je pamti=true. */
  function postaviSirinu(px, pamti) {
    if (!panel || !rucica) return null;
    const w = px == null ? null : PN.sirina(px, sirinaRadnog());
    if (w == null) { radno.style.removeProperty('--panel-sirina'); radno.style.removeProperty('--panel-max'); }
    else { radno.style.setProperty('--panel-sirina', w + 'px'); radno.style.setProperty('--panel-max', 'none'); }
    if (pamti) { if (w == null) localStorage.removeItem(PN.KLJUC); else upisi(PN.KLJUC, String(w)); }
    rucica.setAttribute('aria-valuemin', String(PN.MIN)); rucica.setAttribute('aria-valuemax', String(PN.maks(sirinaRadnog())));
    rucica.setAttribute('aria-valuenow', String(sirinaPanela()));
    return w;
  }
  /** Zapamcena sirina, svedena na sadasnji prozor (posle promene velicine prozora ponovo se svodi). */
  const primeniZapamcenu = () => (panel ? postaviSirinu(PN.procitaj(localStorage.getItem(PN.KLJUC), sirinaRadnog()), false) : null);
  let rucVuca = null;
  if (rucica) {
    rucica.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      rucVuca = { id: ev.pointerId, x: ev.clientX, w: sirinaPanela(), pomereno: false };
      rucica.setPointerCapture(ev.pointerId); document.body.classList.add('vuce-panel');
    });
    rucica.addEventListener('pointermove', (ev) => {
      if (!rucVuca || ev.pointerId !== rucVuca.id || (ev.clientX === rucVuca.x && !rucVuca.pomereno)) return;
      rucVuca.pomereno = true; postaviSirinu(PN.prevuci(rucVuca.w, rucVuca.x, ev.clientX, sirinaRadnog()), false);
    });
    const pustiRucicu = (ev) => {
      if (!rucVuca || ev.pointerId !== rucVuca.id) return;
      const bilo = rucVuca.pomereno; rucVuca = null; document.body.classList.remove('vuce-panel');
      if (bilo) postaviSirinu(sirinaPanela(), true);   // pamti se tek pravo povlacenje, ne obican klik na rucicu
    };
    rucica.addEventListener('pointerup', pustiRucicu); rucica.addEventListener('pointercancel', pustiRucicu);
    rucica.addEventListener('dblclick', () => postaviSirinu(null, true));
    rucica.addEventListener('keydown', (ev) => {
      const w = sirinaPanela(), nova = { ArrowLeft: w + PN.KORAK, ArrowRight: w - PN.KORAK, Home: PN.MIN, End: PN.maks(sirinaRadnog()) }[ev.key];
      if (nova == null) return;
      ev.preventDefault(); ev.stopPropagation(); postaviSirinu(nova, true);
    });
  }

  // ------------------------------------------------------------ F58: uvecan crtez zadatka (preko celog ekrana)
  const uvDlg = $('uvecanjeDlg'), uvProzor = $('uvecanjeProzor'), uvSlika = $('uvecanjeSlika');
  let uv = { s: 1, x: 0, y: 0 }, uvO = null;   // stanje zuma i okvir { W, H, cw, ch } (studio/panel.js)
  const uvPrsti = new Map();   // jedan prst ili mis: pomeranje; dva prsta: zum i pomeranje
  const uvOkvir = () => {
    const r = uvProzor.getBoundingClientRect(), g = uvSlika.querySelector('svg'), vb = g && g.viewBox && g.viewBox.baseVal;
    const o = PN.okvir(r.width, r.height, vb && vb.width, vb && vb.height);
    uvSlika.style.width = o.cw + 'px'; uvSlika.style.height = o.ch + 'px';
    return o;
  };
  const uvTacka = (ev) => { const r = uvProzor.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const uvPrikazi = () => { uvSlika.style.transform = PN.transformacija(uv); };
  const uvCeo = () => { uv = PN.ceo(uvO); uvPrikazi(); };
  const uvPocetak = () => { uvO = uvOkvir(); uv = PN.pocetak(uvO); uvPrikazi(); };
  const uvZum = (faktor, p) => { p = p || { x: uvO.W / 2, y: uvO.H / 2 }; uv = PN.zum(uv, faktor, p.x, p.y, uvO); uvPrikazi(); };
  function otvoriUvecanje() {
    if (!uvDlg) return;
    const svg = $('zadatakSvg').innerHTML;
    if (!svg.trim() || uvDlg.open) return;
    uvSlika.innerHTML = svg;
    $('uvecanjeNaslov').textContent = $('zadatakNaslov').textContent;
    uvDlg.showModal();
    uvPocetak();
  }
  if (uvDlg) {
    on('uvecajCrtez', 'click', otvoriUvecanje);
    on('zadatakSvg', 'click', otvoriUvecanje);
    on('zatvoriUvecanje', 'click', () => uvDlg.close());
    uvDlg.addEventListener('click', (ev) => { if (ev.target === uvDlg) uvDlg.close(); });
    uvDlg.addEventListener('close', () => { uvSlika.innerHTML = ''; uvPrsti.clear(); uvProzor.classList.remove('vuce'); });
    uvDlg.querySelectorAll('[data-zum]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.zum === 'ceo') uvCeo(); else uvZum(b.dataset.zum === 'vise' ? PN.ZUM_KORAK : 1 / PN.ZUM_KORAK);
    }));
    uvDlg.addEventListener('keydown', (ev) => {
      if (ev.key === '+' || ev.key === '=') uvZum(PN.ZUM_KORAK);
      else if (ev.key === '-') uvZum(1 / PN.ZUM_KORAK);
      else if (ev.key === '0') uvCeo();
      else return;
      ev.preventDefault();
    });
    uvProzor.addEventListener('wheel', (ev) => { ev.preventDefault(); uvZum(Math.exp(-ev.deltaY * 0.0015), uvTacka(ev)); }, { passive: false });
    uvProzor.addEventListener('dblclick', (ev) => { if (uv.s > 1.01) uvCeo(); else uvZum(2.5, uvTacka(ev)); });
    uvProzor.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      uvProzor.setPointerCapture(ev.pointerId); uvPrsti.set(ev.pointerId, uvTacka(ev)); uvProzor.classList.add('vuce');
    });
    uvProzor.addEventListener('pointermove', (ev) => {
      if (!uvPrsti.has(ev.pointerId)) return;
      const pre = [...uvPrsti.values()];
      uvPrsti.set(ev.pointerId, uvTacka(ev));
      const posle = [...uvPrsti.values()];
      uv = posle.length >= 2 ? PN.stipanje(uv, pre.slice(0, 2), posle.slice(0, 2), uvO)
        : PN.pomeri(uv, posle[0].x - pre[0].x, posle[0].y - pre[0].y, uvO);
      uvPrikazi();
    });
    const pustiPrst = (ev) => { uvPrsti.delete(ev.pointerId); if (!uvPrsti.size) uvProzor.classList.remove('vuce'); };
    uvProzor.addEventListener('pointerup', pustiPrst); uvProzor.addEventListener('pointercancel', pustiPrst);
  }

  // ------------------------------------------------------------ auto-provera
  /** F87: crtez za ocenu i predaju: polilinije razlozene na linije, sopstveni slojevi svedeni na sloj vezbe po tipu linije. */
  const zaOcenu = () => SLJ.zaOcenu(S, S.ent);
  function predato() { return PK.predatoIzEntiteta(zaOcenu()); }
  const fmtMera = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : String(+v.toFixed(1)));
  const tekstMera = (m) => `${fmtMera(m.sirina)}×${fmtMera(m.visina)}`;
  function osveziOznakeCip() {
    const ima = !!(S.proveraRazlika && S.proveraRazlika.komadi.length);
    if ($('sakrijOznake')) $('sakrijOznake').hidden = !ima || !$('ocena').hidden;
  }
  function ocistiProveru() {
    S.proveraRazlika = null;
    if ($('ocena')) $('ocena').hidden = true;
    osveziOznakeCip();
    crtaj();
  }
  /** F39: ocena i oznake važe samo za crtež koji je proveren. Prva izmena (komanda ili U) uklanja oznake sa platna;
   *  otvorena kartica ostaje, ali kaže da je crtež posle nje menjan. Poziva se iz motora komandi posle svakog upisa crteža. */
  function crtezIzmenjen() {
    osveziKorake();   // F50: kvacice koraka u panelu Zadatak prate svaku izmenu crteza
    const el = $('ocena');
    if (!el) return;
    const imaOznaka = !!S.proveraRazlika, svezaKartica = !el.hidden && !el.querySelector('.ocena-zastarela');
    if (!imaOznaka && !svezaKartica) return;
    S.proveraRazlika = null;
    if (svezaKartica) {
      const leg = el.querySelector('.ocena-legenda'), glava = el.querySelector('.ocena-glava'), poeni = el.querySelector('.poeni');
      if (leg) leg.remove();
      if (poeni) poeni.classList.add('stara');
      const n = document.createElement('div'); n.className = 'ocena-zastarela';
      n.textContent = 'Crtež je izmenjen posle ove provere. Klikni Proveri za novu ocenu.';
      if (glava) glava.after(n); else el.prepend(n);
    } else if (imaOznaka && el.hidden) {
      poruka('Crtež je izmenjen: oznake provere su uklonjene.');
    }
    osveziOznakeCip();
  }
  /** Uzak ili nizak ekran (telefon uspravno ili polozeno): kartica ocene prekriva veliki deo platna. */
  const MALI_EKRAN = '(max-width: 760px), (max-height: 500px)';
  /** F40: kad kartica ocene prekrije vise od petine platna (telefon), crtez sa oznakama gresaka se uklapa u deo
   *  platna koji je ostao slobodan: ispod kartice (uspravan telefon) ili levo od nje (polozen). Na velikom platnu
   *  pogled se ne dira. Vraca true kad je pogled pomeren. */
  function uklopiUzKarticu() {
    const el = $('ocena'), raz = S.proveraRazlika;
    if (!el || el.hidden || !raz || !raz.komadi.length) return false;
    const pw = W(), ph = H(), kw = el.offsetWidth, kh = el.offsetHeight;
    if (pw < 20 || ph < 20 || kw * kh < 0.2 * pw * ph) return false;
    const tacke = S.ent.flatMap((e) => DOC.tackeObuhvata(e) || DOC.endpoints(e));
    for (const k of raz.komadi) {
      if ('cx' in k) tacke.push({ x: k.cx - k.r, y: k.cy - k.r }, { x: k.cx + k.r, y: k.cy + k.r });
      else tacke.push({ x: k.x1, y: k.y1 }, { x: k.x2, y: k.y2 });
    }
    if (!tacke.length) return false;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of tacke) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
    // kartica preko cele sirine stoji gore; uza kartica stoji desno
    const uvlaka = kw >= 0.7 * pw ? { gore: el.offsetTop + kh } : { desno: pw - el.offsetLeft };
    if ((uvlaka.gore || 0) > ph - 60 || (uvlaka.desno || 0) > pw - 60) return false;   // nema slobodnog dela vrednog uklapanja
    zumOkvir(a, b, c, d, uvlaka);
    return true;
  }
  if ($('btnProveri')) $('btnProveri').onclick = () => {
    if (S.v && S.v.slobodan) {
      poruka(S.v.predaja ? `${S.v.id} nema automatsku ocenu: rad pregleda profesor. Površinu možeš da proveriš šrafurom (HATCH). Predaja: dugme Predaja.`
        : 'Slobodan crtež nema zadatak ni ocenu. List za papir: Štampa; crtež za AutoCAD: Predaja → Preuzmi DXF.');
      return;
    }
    const r = G.oceni(S.ocekivano, predato());
    const raz = G.razlikaNaCrtezu(r);
    // F50: tacan oblik na pogresnom sloju (cas 08.12.2026: cela plocica nacrtana na sloju Ose dala je 0 / 100 bez objasnjenja)
    const ps = G.pogresanSloj(S.ocekivano, predato());
    for (const [ime, sl] of Object.entries(ps.pogledi)) {
      // pogled bez ijedne konturne linije ocena poravnava u 0,0, pa bi oznake nedostaje/visak stajale na pogresnom mestu
      if (!sl.redovnoPoravnanje) raz.komadi = raz.komadi.filter((x) => x.pogled !== ime);
      for (const st of sl.stavke) for (const x of st.komadi) {
        raz.komadi.push('cx' in x ? { pogled: ime, tip: st.treba, vrsta: 'sloj', cx: x.cx + sl.pomak.x, cy: x.cy + sl.pomak.y, r: x.r, od: x.od, do: x.do }
          : { pogled: ime, tip: st.treba, vrsta: 'sloj', x1: x.x1 + sl.pomak.x, y1: x.y1 + sl.pomak.y, x2: x.x2 + sl.pomak.x, y2: x.y2 + sl.pomak.y });
      }
    }
    S.proveraRazlika = raz.komadi.length ? raz : null;
    const redSloja = (ime) => (ps.pogledi[ime] ? ps.pogledi[ime].stavke.map((st) => `<div class="ocena-sloj">Na sloju <b>${IME_SLOJA[st.jeste.toUpperCase()]}</b> je ono što treba da bude na sloju <b>${IME_SLOJA[st.treba.toUpperCase()]}</b>.</div>`).join('') : '');
    const red = (ime, nat) => {
      const q = r.pogledi[ime];
      if (q.tacno) return `<div class="ok">✓ ${nat}</div>`;
      if (ps.pogledi[ime] && ps.pogledi[ime].samoSloj) return `<div class="ne">✗ ${nat} — oblik je nacrtan, ali na pogrešnom sloju</div>${redSloja(ime)}`;
      const mo = q.mere && q.mere.ocekivano, mp = q.mere && q.mere.predato;
      if (q.prazan) return `<div class="ne">✗ ${nat} — nije nacrtan${ime === 'tlocrt' ? 'a' : ''}${mo ? ` (očekivano ${tekstMera(mo)} ${jedinica()})` : ''}</div>`;
      const nd = G.TIPOVI.reduce((n, t) => n + q[t].nedostaje.length, 0), sv = G.TIPOVI.reduce((n, t) => n + q[t].suvisno.length, 0);
      let mereHtml = '';
      if (mo && mp) {
        const razl = Math.abs(mp.sirina - mo.sirina) > 0.05 || Math.abs(mp.visina - mo.visina) > 0.05;
        mereHtml = `<div class="ocena-mere${razl ? ' razlika' : ''}">tvoj ${tekstMera(mp)} ${jedinica()} · očekivano ${tekstMera(mo)} ${jedinica()}</div>`;
        const savet = razl ? RV.savetJedinice(S.v, mo, mp) : '';
        if (savet) mereHtml += `<div class="ocena-mere razlika" id="savetJedinice">${savet}</div>`;
      }
      return `<div class="ne">✗ ${nat} — nedostaje ${nd}, višak ${sv}</div>${mereHtml}${redSloja(ime)}`;
    };
    const imaNd = raz.komadi.some((k) => k.vrsta === 'nedostaje'), imaVk = raz.komadi.some((k) => k.vrsta === 'visak'), imaSl = raz.komadi.some((k) => k.vrsta === 'sloj');
    const kakoSloj = ps.ima ? '<div class="ocena-sloj-kako" id="savetSloja">Ne moraš da crtaš ponovo: izaberi te linije (klik na liniju, ili okvir zdesna nalevo), pa klikni dugme pravog sloja dole.</div>' : '';
    const legenda = raz.komadi.length
      ? `<div class="ocena-legenda">${imaNd ? '<span><i class="leg-nd"></i>nedostaje</span>' : ''}${imaVk ? '<span><i class="leg-vk"></i>višak</span>' : ''}${imaSl ? '<span><i class="leg-sl"></i>pogrešan sloj</span>' : ''}<button type="button" class="dugme malo" data-sakrij-oznake>Sakrij oznake</button></div>${kakoSloj}` : kakoSloj;
    const kt = PK.oceniKoteStudija(zaOcenu(), S.vezba, S.indeks);
    const kote = kt ? `<div class="${kt.poeni === 100 ? 'ok' : 'ne'}">${kt.poeni === 100 ? '✓' : '✗'} Kote: ${kt.poeni} / 100 (${kt.kota})</div>`
      + kt.greske.concat(kt.preporuke.map((p) => 'preporuka: ' + p)).map((g) => `<div class="sitno">${g.replace(/[<>&]/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[z])}</div>`).join('') : '';
    // F53: vezba izbora: uz poene kartica kaze da li je svaki zadatak resen jednim okvirom
    const prisutni = new Set(S.ent.map((e) => e.id));
    const zadaciOkvira = S.v && S.v.pocetak ? S.v.koraci.filter((k) => k.okvir).map((k) => KOR.stanjeOkvira(k.okvir, prisutni, S.pracenje)) : [];
    const redoviOkvira = zadaciOkvira.map((so, i) => (so.gotovo ? `<div class="ok">✓ Zadatak ${i + 1}: jednim okvirom (${KOR.NAZIV_SMERA[so.smer]})</div>`
      : `<div class="ne">✗ Zadatak ${i + 1}: nije rešen jednim okvirom</div>${so.upozorenje ? `<div class="sitno">${saKodom(so.upozorenje)}</div>` : ''}`)).join('');
    const el = $('ocena');
    // F40: objasnjenje poredjenja je na telefonu sklopljeno (kartica je inace prekrivala vise od pola platna)
    const napomena = (t) => `<details class="ocena-napomena"${matchMedia(MALI_EKRAN).matches ? '' : ' open'}><summary>Kako se poredi</summary><div class="sitno">${t}</div></details>`;
    el.innerHTML = `<div class="ocena-glava"><div class="poeni ${r.tacno ? 'ok' : ''}">${r.poeni} / 100</div><button type="button" class="dugme malo ocena-zatvori" aria-label="Zatvori ocenu">×</button></div>${S.v && S.v.ravna ? red('nacrt', 'Crtež') + redoviOkvira + legenda + napomena('Crtež se poredi bez obzira gde je nacrtan. ' + (S.v.napomena || 'Obriši sve što nije deo zadatka.')) : red('nacrt', P.NAZIVI_POGLEDA.nacrt) + red('tlocrt', P.NAZIVI_POGLEDA.tlocrt) + red('bokocrt', P.NAZIVI_POGLEDA.bokocrt) + legenda + kote + napomena('Pogled se poredi bez obzira gde je nacrtan; nevidljive ivice idu na sloj Nevidljive, ose na sloj Ose (prelaze konturu 2–5 mm). Kote (DLI) se hvataju OSNAP-om za ivice i ocenjuju posebno.')}`;
    el.hidden = false;
    const det = el.querySelector('.ocena-napomena');
    if (det) det.addEventListener('toggle', () => { if (uklopiUzKarticu()) crtaj(); });
    osveziOznakeCip();
    uklopiUzKarticu();
    crtaj();
    zapisi('proveri', { poeni: r.poeni, tacno: r.tacno, pokrivenost: r.pokrivenost, visak: r.visak, entiteta: S.ent.length, ...(kt ? { kote: kt.poeni, kota: kt.kota } : {}), ...(ps.ima ? { pogresanSloj: Object.keys(ps.pogledi) } : {}), ...(zadaciOkvira.length ? { jednimOkvirom: zadaciOkvira.map((so) => so.gotovo) } : {}) });
  };

  // ------------------------------------------------------------ F57: „O vežbi“ u panelu Zadatak (katalog/objasnjenja.js)
  /** Tekst objasnjenja: `ovako` je kod, **ovako** je naglasak. */
  const saNaglaskom = (t) => saKodom(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  /** F85: okvir je podrazumevano sklopljen (crtez zadatka mora da se vidi bez skrolovanja); pamte se vezbe ciji ga je student otvorio. */
  const O_OTVORENO = 'cadlab.oVezbiOtvoreno';
  const otvoreneObj = () => { try { return JSON.parse(localStorage.getItem(O_OTVORENO) || '[]'); } catch (_) { return []; } };
  function prikaziObjasnjenje(v) {
    const det = $('oVezbi');
    if (!det) return;
    const o = OBJ.objasnjenjeVezbe(v.id);
    det.hidden = !o;
    if (!o) return;
    const deo = (naslov, telo) => `<div class="o-deo"><div class="o-naslov">${naslov}</div>${telo}</div>`;
    const podsetnik = v.ravna ? '' : `<details class="o-podsetnik"${v.id === 'V01' ? ' open' : ''}><summary>${OBJ.TRI_POGLEDA.naslov}</summary>`
      + OBJ.TRI_POGLEDA.tekst.map((t) => `<p>${saNaglaskom(t)}</p>`).join('') + '</details>';
    $('oVezbiTelo').innerHTML = deo('Šta učiš', `<p>${saNaglaskom(o.uci)}</p>`) + deo('Zašto je to važno', `<p>${saNaglaskom(o.zasto)}</p>`)
      + podsetnik + deo('Kako se radi', `<ol>${o.kako.map((t) => `<li>${saNaglaskom(t)}</li>`).join('')}</ol>`)
      + '<p class="panel-sitno">Tačno šta se kuca za svaki deo piše u koracima ispod crteža.</p>';
    det.open = otvoreneObj().includes(v.id);
  }
  on('oVezbi', 'toggle', () => {
    if (!S.v) return;
    const s = otvoreneObj().filter((id) => id !== S.v.id);
    if ($('oVezbi').open) s.push(S.v.id);
    upisi(O_OTVORENO, JSON.stringify(s));
  });

  // ------------------------------------------------------------ koraci vezbe u panelu Zadatak (F50, katalog/koraci.js)
  /** Koraci ciji je opis student sam otvorio ili zatvorio (po vezbi): gotov korak je inace sklopljen na naslov. */
  const korakRucno = new Map();
  /** F53: korak vezbe izbora koji nije resen kako zadatak trazi (pogresan smer, vise okvira) kaze zasto. */
  const upozorenjeKoraka = (k) => (k.upozorenje ? `<div class="korak-upozorenje">${saKodom(k.upozorenje)}</div>` : '');
  function osveziKorake() {
    const lista = $('koraciLista');
    if (!lista || !S.v || !S.ocekivano) return;
    const pt = poslednjaPotvrda();
    const koraci = KOR.koraciVezbe(S.v, S.ocekivano, G.oceni(S.ocekivano, predato()), { jedinica: jedinica(), poslato: !!pt && istiPotpis(pt.potpis), ent: S.ent, pracenje: S.pracenje });
    const saProverom = koraci.filter((k) => k.gotovo != null), gotovih = saProverom.filter((k) => k.gotovo).length;
    const sledeci = koraci.find((k) => k.gotovo === false);
    $('koraciBroj').textContent = `${gotovih} / ${saProverom.length}`;
    // sledeci korak na vrhu panela: vidi se i kad je spisak ispod crteza van ekrana
    const sada = $('korakSada');
    sada.hidden = false; sada.classList.toggle('gotovo', !sledeci);
    $('korakSadaOznaka').textContent = sledeci ? `Sledeći korak · urađeno ${gotovih} / ${saProverom.length}` : `Urađeno ${gotovih} / ${saProverom.length}`;
    $('korakSadaNaslov').textContent = sledeci ? `${koraci.indexOf(sledeci) + 1}. ${sledeci.naslov}` : '✓ Svi koraci su urađeni.';
    $('korakSadaKako').innerHTML = sledeci ? upozorenjeKoraka(sledeci) + saKodom(sledeci.kako) : '';
    lista.innerHTML = koraci.map((k) => {
      const rucno = korakRucno.get(S.vezba + '|' + k.id);
      const otvoren = rucno != null ? rucno : !k.gotovo;
      const klase = ['korak', k.gotovo ? 'gotov' : '', k === sledeci ? 'sledeci' : '', k.vezbanje ? 'vezbanje' : '', otvoren ? 'otvoren' : ''].filter(Boolean).join(' ');
      const znak = k.gotovo ? '✓' : k.gotovo === false ? '○' : '·';
      return `<li class="${klase}" data-korak="${k.id}"><button type="button" class="korak-naslov" aria-expanded="${otvoren}"><span class="korak-znak" aria-hidden="true">${znak}</span><span>${bezHtml(k.naslov)}${k.gotovo ? '<span class="sr"> (gotovo)</span>' : ''}</span></button>`
        + `<div class="korak-telo">${upozorenjeKoraka(k)}<div class="korak-kako">${saKodom(k.kako)}</div>${k.posle ? `<div class="korak-posle">${saKodom(k.posle)}</div>` : ''}${k.autocad ? `<div class="korak-acad"><b>U AutoCAD-u:</b> ${saKodom(k.autocad)}</div>` : ''}</div></li>`;
    }).join('');
  }
  on('sviKoraci', 'click', (ev) => {
    ev.preventDefault();
    $('zadatakKoraci').open = true;
    $('zadatakKoraci').scrollIntoView({ block: 'start' });
  });
  on('koraciLista', 'click', (ev) => {
    const li = ev.target.closest && ev.target.closest('.korak');
    if (!li || !ev.target.closest('.korak-naslov')) return;
    const otvoren = !li.classList.contains('otvoren');
    korakRucno.set(S.vezba + '|' + li.dataset.korak, otvoren);
    li.classList.toggle('otvoren', otvoren);
    li.querySelector('.korak-naslov').setAttribute('aria-expanded', String(otvoren));
  });
  if ($('ocena')) $('ocena').onclick = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('[data-sakrij-oznake]')) { ocistiProveru(); return; }
    if (ev.target && ev.target.closest && ev.target.closest('.ocena-napomena')) return;   // otvaranje objasnjenja ne zatvara karticu
    $('ocena').hidden = true;
    osveziOznakeCip();
  };
  if ($('sakrijOznake')) $('sakrijOznake').onclick = ocistiProveru;
  /** F53: vezba izbora: vraca pocetnu scenu (jedan UNDO vraca crtez od pre toga) i brise pracenje brisanja. */
  if ($('vratiScenu')) $('vratiScenu').onclick = () => {
    if (!S.v || !S.v.pocetak) return;
    M.prekini(true); M.snimak();
    S.ent = RV.pocetnaScena(S.v); S.izbor = []; S.prozorIzbora = null; S.pracenje = KOR.novoPracenje();
    sacuvajCrtez(); zapisi('scena', { vracena: true, n: S.ent.length }); crtezIzmenjen(); osvezi();
    poruka('Početni crtež je vraćen. ↶ (U) vraća crtež od pre toga.');
  };

  // ------------------------------------------------------------ dnevnik dijalog
  const dlg = $('dnevnikDlg');
  const dnevnikDet = $('dnevnikDet');
  /** Dnevnik je sklopljen dok ga student ne otvori: sirovi redovi na telefonu ne guraju dugmad i potvrdu van ekrana. */
  function osveziDnevnik() {
    if (!dnevnikDet) return;
    const t = localStorage.getItem(kljuc('dnevnik')) || '';
    $('dnevnikNaslov').textContent = `Dnevnik poteza (${t ? t.trimEnd().split('\n').length : 0})`;
    $('dnevnikTekst').textContent = dnevnikDet.open ? (t || '(prazno)') : '';
  }
  on('dnevnikDet', 'toggle', osveziDnevnik);
  if ($('btnDnevnik')) $('btnDnevnik').onclick = () => {
    dnevnikDet.open = false; ponovoPotvrdjeno = false;
    if (!$('slanjeInfo').classList.contains('lose')) slanjeInfo('', '');
    osveziDnevnik(); prikaziPotvrdu(); osveziRed();
    $('predajaInfo').textContent = S.v && S.v.predaja ? ZADATAK_BEZ_OCENE : S.v && S.v.slobodan ? SLOBODAN_SE_NE_PREDAJE : '';
    $('prilogBlok').hidden = !(S.v && S.v.predaja);
    if (S.v && S.v.predaja) osveziPrilog();
    dlg.showModal();
  };
  if ($('zatvoriDnevnik')) $('zatvoriDnevnik').onclick = () => dlg.close();
  if ($('izvozDnevnika')) $('izvozDnevnika').onclick = () => {
    const blob = new Blob([localStorage.getItem(kljuc('dnevnik')) || ''], { type: 'application/x-ndjson' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `cadlab-${S.indeks.replace(/[^\w-]+/g, '_')}-${S.vezba}.jsonl`; a.click(); URL.revokeObjectURL(a.href);
  };
  // ------------------------------------------------------------ nedelja 0: PSVT:R upitnik (F34)
  // Stanje studenta zavisi samo od indeksa (ne od vežbe): kljuc "cadlab.psvt.<kljuc-indeksa>".
  const kljucPsvt = () => 'cadlab.psvt.' + P.kljucIndeksa(S.indeks);
  function psvtStanje() { return UP.parsajRezultat(localStorage.getItem(kljucPsvt()) || ''); }
  /** F34: rezultat upitnika za .cadpack manifest (null kad student jos nije radio upitnik). */
  function nedelja0ZaPaket() {
    const r = psvtStanje();
    if (!r) return null;
    return { skor: r.ocena.skor, procenat: r.ocena.procenat, tacno: r.ocena.tacno, odgovoreno: r.ocena.odgovoreno, ukupno: r.ocena.ukupno, poziv: r.poziv, datum: r.datum };
  }
  function psvtOceni(odgovori) {
    const r = UP.rezultatNedelja0(odgovori, new Date().toISOString());
    upisi(kljucPsvt(), UP.serijalizujRezultat(r));
    zapisi('psvt', { skor: r.ocena.skor, procenat: r.ocena.procenat, tacno: r.ocena.tacno, ukupno: r.ocena.ukupno, poziv: r.poziv });
    return r;
  }
  function psvtOpisRezultata(r) {
    return `<b>${r.ocena.procenat}%</b> (${r.ocena.tacno}/${r.ocena.ukupno} tačno, odgovoreno ${r.ocena.odgovoreno}) — ` +
      (r.poziv ? '<b class="ne">poziv u radionicu prostorne vizuelizacije</b> (skor strogo ispod 70%); radionica nosi 5% ocene kursa, uz ponovni test posle svake faze'
               : 'bez poziva u radionicu (prag 70%)') +
      `<br><span class="sitno">Izvor: ${r.izvor}. Efekat programa: ${PSVT.CITAT_EFEKTA}.</span>`;
  }
  function psvtRenderuj() {
    const st = psvtStanje();
    const host = $('psvtPitanja'); host.innerHTML = '';
    UP.PITANJA.forEach((q, i) => {
      const fsEl = document.createElement('fieldset'); fsEl.className = 'psvt-pitanje';
      const lg = document.createElement('legend'); lg.textContent = `${i + 1}. ${q.tekst}`; fsEl.appendChild(lg);
      q.opcije.forEach((op, j) => {
        const lb = document.createElement('label'); lb.className = 'psvt-opcija';
        const inp = document.createElement('input');
        inp.type = 'radio'; inp.name = 'psvt-' + q.id; inp.value = String(j);
        if (st && st.odgovori[i] === j) inp.checked = true;
        lb.appendChild(inp); lb.appendChild(document.createTextNode(' ' + op));
        fsEl.appendChild(lb);
      });
      host.appendChild(fsEl);
    });
    $('psvtRezultat').innerHTML = st ? 'Poslednji rezultat (' + (st.datum || 'bez datuma') + '):<br>' + psvtOpisRezultata(st) : 'Još nisi radio upitnik nedelje 0.';
  }
  if ($('btnPsvt')) $('btnPsvt').onclick = () => { psvtRenderuj(); $('psvtDlg').showModal(); };
  if ($('zatvoriPsvt')) $('zatvoriPsvt').onclick = () => $('psvtDlg').close();
  if ($('btnKako')) $('btnKako').onclick = () => $('kakoDlg').showModal();
  // F74: Zadatak 1 (V21, vikendica): obavestenje iz Semirovog mejla 11.12.2026, prelaz na V21 i predaja fajla iz AutoCAD-a
  const naZadatak1 = () => { if (selV && S.vezba !== 'V21') { selV.value = 'V21'; selV.dispatchEvent(new Event('change')); } };
  if ($('btnZadatak1')) $('btnZadatak1').onclick = () => {
    $('z1Prijava').href = 'ulaz.html?' + (S.indeks && S.indeks !== 'primer' ? 'indeks=' + encodeURIComponent(S.indeks.trim()) + '&' : '') + 'vezba=V21';
    $('zadatak1Dlg').showModal();
  };
  if ($('z1Crtaj')) $('z1Crtaj').onclick = () => { naZadatak1(); $('zadatak1Dlg').close(); };
  if ($('z1Fajl')) $('z1Fajl').onclick = () => { naZadatak1(); $('zadatak1Dlg').close(); $('btnDnevnik').click(); };
  if ($('zatvoriZadatak1')) $('zatvoriZadatak1').onclick = () => $('zadatak1Dlg').close();
  // F96: Zadatak 2 (V22): isto kao Zadatak 1, jasno dugme na traci umesto samo izbora vezbe
  const naZadatak2 = () => { if (selV && S.vezba !== 'V22') { selV.value = 'V22'; selV.dispatchEvent(new Event('change')); } };
  if ($('btnZadatak2')) $('btnZadatak2').onclick = () => {
    $('z2Prijava').href = 'ulaz.html?' + (S.indeks && S.indeks !== 'primer' ? 'indeks=' + encodeURIComponent(S.indeks.trim()) + '&' : '') + 'vezba=V22';
    $('zadatak2Dlg').showModal();
  };
  if ($('z2Crtaj')) $('z2Crtaj').onclick = () => { naZadatak2(); $('zadatak2Dlg').close(); };
  if ($('z2Fajl')) $('z2Fajl').onclick = () => { naZadatak2(); $('zadatak2Dlg').close(); $('btnDnevnik').click(); };
  if ($('zatvoriZadatak2')) $('zatvoriZadatak2').onclick = () => $('zadatak2Dlg').close();
  if ($('zatvoriKako')) $('zatvoriKako').onclick = () => $('kakoDlg').close();
  if ($('btnUputstva')) $('btnUputstva').onclick = () => $('uputstvaDlg').showModal();
  if ($('zatvoriUputstva')) $('zatvoriUputstva').onclick = () => $('uputstvaDlg').close();
  if ($('psvtOceni')) $('psvtOceni').onclick = () => {
    const odgovori = UP.PITANJA.map((q) => {
      const el = document.querySelector(`input[name="psvt-${q.id}"]:checked`);
      return el ? Number(el.value) : null;
    });
    $('psvtRezultat').innerHTML = psvtOpisRezultata(psvtOceni(odgovori));
  };

  // ------------------------------------------------------------ predaja .cadpack
  // crtez.json + crtez.dxf + dnevnik.jsonl + manifest (SHA-256 svakog dela); profesor proverava sa tools/cadpack-proveri.js
  function paket() {
    const bezOcene = !!(S.v && S.v.predaja);
    const podaci = bezOcene
      ? { bez_ocene: true, entiteta: S.ent.length }
      : (() => { const r = G.oceni(S.ocekivano, predato()); return { poeni: r.poeni, tacno: r.tacno, entiteta: S.ent.length }; })();
    const k = kljuc('dnevnik');
    const red = JSON.stringify({ t: new Date().toISOString(), sid: SESIJA, indeks: S.indeks, vezba: S.vezba, ev: 'predaja', ...podaci });
    const dnevnik = skratiDnevnik((localStorage.getItem(k) || '') + red + '\n');
    const p = bezOcene
      ? PK.sastavi({ indeks: S.indeks, vezba: S.vezba, ime: S.ime, ent: zaOcenu(), dnevnik, sesija: SESIJA })
      : PK.sastavi({ indeks: S.indeks, vezba: S.vezba, ime: S.ime, ent: zaOcenu(), dnevnik, sesija: SESIJA, nedelja0: nedelja0ZaPaket() });
    // K13 N57: zapis predaje ide u dnevnik tek kad sastavi() uspe (nema laznog traga posle greske)
    upisi(k, dnevnik);
    return p;
  }
  const SLOBODAN_SE_NE_PREDAJE = 'Slobodan crtež se ne šalje profesoru i nema ocenu. Za papir: Štampa. Za AutoCAD: Preuzmi DXF.';
  const ZADATAK_BEZ_OCENE = 'Ovaj zadatak nema automatsku ocenu: rad pregleda profesor. Pošalji crtež iz Studija ili, ispod, fajl iz svog CAD-a.';
  if ($('predajPaket')) $('predajPaket').onclick = () => {
    if (S.v && S.v.slobodan) { if (!S.v.predaja) { $('predajaInfo').textContent = SLOBODAN_SE_NE_PREDAJE; return; } }   // F70: V21 se predaje
    if (!S.indeks.trim() || S.indeks.trim().toLowerCase() === 'primer') { poruka('Pre predaje upiši svoj broj indeksa gore levo.'); dlg.close(); inIndeks.focus(); return; }
    let p;
    try { p = paket(); } catch (e) {
      zapisi('predaja-greska', { razlog: String((e && e.message) || e).slice(0, 160) });
      $('predajaInfo').textContent = 'Paket nije sastavljen: ' + ((e && e.message) || 'neočekivana greška');
      osveziDnevnik(); return;
    }
    osveziDnevnik();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([p.tekst], { type: 'application/json' }));
    a.download = p.ime; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const o = p.paket.manifest.ocena_studija, sd = p.paket.manifest.sadrzaj;
    $('predajaInfo').textContent = o ? `Sačuvano: ${p.ime} · ${o.linija} linija · ${o.poeni}/100. Ako „Pošalji profesoru“ ne radi, pošalji ovaj fajl mejlom.`
      : `Sačuvano: ${p.ime} · ${sd ? sd.linija : 0} linija · bez automatske ocene. Ako „Pošalji profesoru“ ne radi, pošalji ovaj fajl mejlom.`;
  };
  // ------------------------------------------------------------ pošalji profesoru (server Urbanog zurnala, predaja/slanje.js)
  // prijava: studio/ulaz.html (QR kod tima + indeks) -> token u localStorage; ako server nije dostupan, paket ceka u redu
  const fetchStudija = (u, o) => window.fetch(u, o);
  const citajJson = (k, pod) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || pod; } catch { return pod; } };
  const prijavaStudija = () => { const p = citajJson(SL.KLJUC_PRIJAVE, null); return p && p.token && p.indeks ? p : null; };
  const adresaPredaje = () => SL.adresaServera(fetchStudija, { api: q.get('api') || '', lokalno: LOKALNO });
  /**
   * F94: Moji radovi sa servera. Student vraca SVOJ poslat crtez sa servera (GET /api/cad/paket/<broj>, isti token kao
   * predaja: QR tima + indeks), bez fajla od profesora: drugi racunar, obrisano skladiste. Crtez se otvara istim putem kao
   * „Otvori .cadpack“ (otvoriPaket: potvrda pre zamene, rezerva, dnevnik). Zadatak 2 nudi Zadatak 1; Predaja sve zadatke.
   */
  let serverVezba = '';
  const brojCrteza = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? ' crtež' : ' crteža');
  function serverPoruka(tekst, lose, saPrijavom) {
    const el = $('serverInfo');
    el.className = 'sitno' + (lose ? ' lose' : '');
    el.textContent = tekst;
    if (saPrijavom) {
      const ind = S.indeks.trim().toLowerCase() === 'primer' ? '' : S.indeks.trim();
      const a = document.createElement('a'); a.href = 'ulaz.html?indeks=' + encodeURIComponent(ind) + '&vezba=' + S.vezba; a.textContent = ' Prijava QR kodom tima →';
      el.appendChild(a);
    }
  }
  async function otvoriServerDlg(vezba) {
    serverVezba = vezba || '';
    const d = $('serverDlg'), lista = $('serverLista');
    lista.textContent = ''; $('serverSve').hidden = true;
    if (!d.open) d.showModal();
    const p = prijavaStudija();
    if (!p) { serverPoruka('Prvo se prijavi QR kodom svog tima (isti kao za predaju), pa ponovo klikni ovo dugme.', true, true); return; }
    serverPoruka(`Učitavam tvoje predaje (${p.tim} · ${p.indeks})…`);
    let j;
    try { j = await SL.ja(fetchStudija, await adresaPredaje(), p.token); } catch (e) {
      if (e.kod === 'NEVAZECA_PRIJAVA') { localStorage.removeItem(SL.KLJUC_PRIJAVE); osveziPrijavu(); serverPoruka('Prijava je istekla. Prijavi se ponovo QR kodom tima, pa ponovo klikni ovo dugme.', true, true); return; }
      serverPoruka(e.message || 'Server nije dostupan.', true); return;
    }
    const sve = SL.paketiZaVracanje(j.predaje), izbor = SL.paketiZaVracanje(j.predaje, serverVezba);
    $('serverSve').hidden = !serverVezba || izbor.length === sve.length;
    if (!izbor.length) {
      serverPoruka(`Na serveru nema tvojih predaja${serverVezba ? ' za ' + serverVezba : ''} (${j.tim} · ${j.indeks}). Prijavi se pod indeksom pod kojim si predao crtež.`, true, true);
      return;
    }
    serverPoruka(`${j.tim} · ${j.indeks}: ${brojCrteza(izbor.length)}${serverVezba ? ' za ' + serverVezba : ''}, najnoviji prvi. „Otvori“ vraća taj crtež.`);
    for (const pr of izbor) {
      const li = document.createElement('li');
      const t = document.createElement('span'); t.textContent = SL.opisPredaje(pr);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dugme malo'; b.textContent = 'Otvori';
      b.addEventListener('click', () => vratiSaServera(pr));
      li.append(t, ' ', b); lista.appendChild(li);
    }
  }
  async function vratiSaServera(pr) {
    const p = prijavaStudija();
    if (!p) { otvoriServerDlg(serverVezba); return; }
    const dugmad = [...$('serverLista').querySelectorAll('button')];
    dugmad.forEach((b) => { b.disabled = true; });
    serverPoruka(`Preuzimam ${SL.opisPredaje(pr)}…`);
    let tekst;
    try { tekst = await SL.paket(fetchStudija, await adresaPredaje(), p.token, pr.broj); } catch (e) {
      dugmad.forEach((b) => { b.disabled = false; });
      serverPoruka(e.message || 'Crtež nije preuzet.', true, e.kod === 'NEVAZECA_PRIJAVA'); return;
    }
    $('serverDlg').close();
    if (dlg.open) dlg.close();
    otvoriPaket(tekst, `${pr.vezba}-predaja-${pr.broj}.cadpack`);
  }
  if (!CIST_CAD) {
    $('saServera').addEventListener('click', () => otvoriServerDlg(''));
    $('podlogaServer').addEventListener('click', () => otvoriServerDlg((S.v && S.v.podloga) || ''));
    $('serverSve').addEventListener('click', () => otvoriServerDlg(''));
    $('zatvoriServer').addEventListener('click', () => $('serverDlg').close());
  }
  function slanjeInfo(tekst, vrsta, saLinkom) {
    const el = $('slanjeInfo');
    if (!el) return;
    el.className = 'sitno' + (vrsta ? ' ' + vrsta : '');
    el.textContent = tekst;
    if (saLinkom) { const a = document.createElement('a'); a.href = 'ulaz.html?indeks=' + encodeURIComponent(S.indeks.trim()) + '&vezba=' + S.vezba; a.textContent = ' Prijavi se QR kodom tima.'; el.appendChild(a); }
  }
  function osveziPrijavu() {
    const p = prijavaStudija(), b = $('btnPrijava');
    if (!b) return;
    b.textContent = p ? `${p.tim} · prijavljen` : 'Prijava';
    b.classList.toggle('prijavljen', !!p);
    b.href = 'ulaz.html?indeks=' + encodeURIComponent(S.indeks.trim()) + '&vezba=' + S.vezba;
    osveziMobiIndeks();
  }
  /** F80: red ispod vežbe u zaglavlju telefona: indeks (žuto dok je „primer“) i da li je Studio prijavljen. */
  function osveziMobiIndeks() {
    const b = $('mobiIndeks');
    if (!b) return;
    const ind = ($('indeks').value || '').trim() || 'primer', primer = ind.toLowerCase() === 'primer';
    b.textContent = primer ? 'Indeks: primer · upiši svoj' : 'Indeks ' + ind + ($('btnPrijava').classList.contains('prijavljen') ? ' · prijavljen' : '');
    b.classList.toggle('upozorenje', primer);
  }
  /** F79: potvrda fajla iz svog CAD-a nosi i ime fajla (prilog), da se vidi i kad student ponovo otvori Predaju. */
  function upisiPotvrdu(pt, potpis, prilog) {
    const lista = citajJson(SL.KLJUC_POTVRDA, []);
    lista.unshift({ broj: pt.broj, vezba: pt.vezba, indeks: pt.indeks, vreme: pt.vreme, sha256: pt.sha256, ...(pt.kasno === true ? { kasno: true } : {}), ...(potpis ? { potpis } : {}), ...(prilog ? { prilog } : {}) });
    upisi(SL.KLJUC_POTVRDA, JSON.stringify(lista.slice(0, 50)));
    osveziKorake();   // korak "Pošalji profesoru" dobija kvacicu
  }
  /** Otisak crteza i paketa u ovom pregledacu (vezba, indeks, ime, objekti, nedelja 0): isti sadrzaj daje isti otisak.
   *  Sluzi samo za poruku "ovaj crtez je vec primljen"; dokaz prijema je sha256 koji vraca server. */
  function otisakTeksta(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '.' + s.length;
  }
  function potpisCrteza() {
    const s = JSON.stringify([S.vezba, SL.kljucIndeksa(S.indeks), S.ime, S.ent, nedelja0ZaPaket()]);
    return otisakTeksta(s);
  }
  /** Otisak kakav je studio pisao 07.12.2026 od 16:24 do 19:54 (bez nedelje 0). Potvrde iz tog perioda nose njega,
   *  pa bi bez ovoga nemenjan crtez dobio poruku "Crtež je menjan posle poslednje predaje". */
  function potpisCrtezaStari() {
    return otisakTeksta(JSON.stringify([S.vezba, SL.kljucIndeksa(S.indeks), S.ime, S.ent]));
  }
  /** F78: otisak crteza kakav je bio pre nego sto su stare kote u crtezu u cm dobile razmeru (ucitajCrtez): potvrda
   *  predaje poslate pre F78 i dalje vazi za isti crtez. Polje razmera je poslednje u objektu kota, pa je zapis isti. */
  function potpisCrtezaBezRazmereKota() {
    if (!S.ent.some((e) => e && e.type === 'DIMENSION' && e.kota && e.kota.razmera != null)) return null;
    const ent = S.ent.map((e) => { if (!(e && e.type === 'DIMENSION' && e.kota && e.kota.razmera != null)) return e; const { razmera, ...kota } = e.kota; return { ...e, kota }; });
    return otisakTeksta(JSON.stringify([S.vezba, SL.kljucIndeksa(S.indeks), S.ime, ent, nedelja0ZaPaket()]));
  }
  /** Da li potvrda sa ovim otiskom vazi za crtez kakav je sada (novi ili stari zapis otiska). */
  const istiPotpis = (p) => !!p && (p === potpisCrteza() || p === potpisCrtezaStari() || p === potpisCrtezaBezRazmereKota());
  /** F44: otisci sadasnjeg crteza kakvi bi bili pod drugim zapisom indeksa istog studenta ("91/26" uz "91/2026" gore).
   *  Paket koji je cekao pod tim zapisom nosi takav otisak; crtez je isti jer se cuva po broju/godini. */
  function potpisiPodZapisom(zapis) {
    if (!zapis || !SL.istiStudent(zapis, S.indeks)) return [];
    const moj = S.indeks;
    S.indeks = zapis;
    try { return [potpisCrteza(), potpisCrtezaStari()]; } finally { S.indeks = moj; }
  }
  /** Potvrde servera za ovaj indeks i ovu vezbu, najnovija prva. */
  const potvrdeOve = () => citajJson(SL.KLJUC_POTVRDA, []).filter((x) => x && x.vezba === S.vezba && SL.istiStudent(x.indeks, S.indeks));
  /** Poslednja potvrda za crtez iz Studija (ili null). F79: potvrda fajla iz svog CAD-a nije potvrda crteza. */
  const poslednjaPotvrda = () => potvrdeOve().find((x) => !x.prilog) || null;
  /** F79: poslednja potvrda fajla iz svog CAD-a (PDF, DWG, DXF) za ovu vezbu (ili null). */
  const poslednjiPrilog = () => potvrdeOve().find((x) => x.prilog) || null;
  /** Potvrda prijema na vrhu dijaloga: zelena kad je bas ovaj crtez kod profesora, neutralna kad je crtez posle menjan.
   *  F79: fajl iz svog CAD-a ima svoj red ("✓ Fajl primljen"), i posle ponovnog otvaranja Predaje.
   *  uzivo = odgovor servera iz upravo zavrsenog slanja (nosi i napomene servera; za fajl i prilog: ime). */
  function prikaziPotvrdu(uzivo) {
    const el = $('potvrdaPrijema');
    const pt = uzivo && !uzivo.prilog ? uzivo : poslednjaPotvrda(), fajl = uzivo && uzivo.prilog ? uzivo : poslednjiPrilog();
    if (!pt && !fajl) { el.hidden = true; return; }
    const delovi = [];
    const red = (n, t) => { const naslov = document.createElement('strong'), tekst = document.createElement('span'); naslov.textContent = n; tekst.textContent = t; delovi.push(naslov, tekst); };
    if (fajl) red('✓ Fajl primljen', `„${fajl.prilog}“: ${SL.tekstPotvrde(fajl).replace(/^Primljeno: /, '')}. Fajl je kod profesora, ne moraš ga slati ponovo.`);
    const ista = !!pt && (pt === uzivo || istiPotpis(pt.potpis));
    if (pt) {
      const opis = SL.tekstPotvrde(pt).replace(/^Primljeno: /, '');
      red(ista ? '✓ Primljeno' : pt.potpis ? 'Crtež je menjan posle poslednje predaje' : 'Ranije primljeno',
        ista ? `${opis}. Crtež je kod profesora, ne moraš ga slati ponovo.`
          : pt.potpis ? `Kod profesora je: ${opis}. Pošalji ponovo da dobije novu verziju.` : `${opis}.`);
    }
    el.className = 'potvrda' + (ista || fajl ? '' : ' ranije') + (fajl && pt ? ' dve' : '');
    el.replaceChildren(...delovi);
    el.hidden = false;
    if (uzivo && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
  // red: najviše jedan paket po studentu i vezbi (poslednji koji je student hteo da preda). F44: student je broj/godina,
  // pa paket sacuvan pod "91/26" pripada i prijavi "91/2026" (server prima isti indeks u drugom zapisu).
  function uRed(pr, p, potpis) {
    const red = citajJson(SL.KLJUC_REDA, {});
    for (const k of SL.kljuceviStudenta(red, pr.indeks, S.vezba)) delete red[k];
    red[SL.kljucIndeksa(pr.indeks) + '|' + S.vezba] = { tekst: p.tekst, vezba: S.vezba, vreme: new Date().toISOString(), potpis };
    return upisi(SL.KLJUC_REDA, JSON.stringify(red));
  }
  function izReda(kljucReda) {
    const red = citajJson(SL.KLJUC_REDA, {});
    delete red[kljucReda];
    if (Object.keys(red).length) upisi(SL.KLJUC_REDA, JSON.stringify(red)); else localStorage.removeItem(SL.KLJUC_REDA);
  }
  /** Paketi u redu za prijavljenog studenta (pod svim zapisima njegovog indeksa): [{kljuc, tekst, vezba, vreme, potpis}]. */
  function stavkeReda() {
    const pr = prijavaStudija();
    return pr ? SL.stavkeStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks) : [];
  }
  /** „Čeka slanje“ u dijalogu predaje i oznaka na dugmetu Predaja: student vidi da crtež nije otišao i da ne mora ništa da radi.
   *  Bez prijave (istekla dok je paket čekao) prikazuje se sve što čeka na ovom uređaju, uz poziv na ponovnu prijavu. */
  function osveziRed() {
    const el = $('cekaSlanje'), b = $('btnDnevnik');
    if (!el || !b) return;
    const pr = prijavaStudija(), red = citajJson(SL.KLJUC_REDA, {});
    const stavke = pr ? stavkeReda() : Object.keys(red).filter((k) => red[k] && red[k].tekst).map((k) => ({ kljuc: k, ...red[k] }));
    b.classList.toggle('ceka', stavke.length > 0);
    b.title = stavke.length ? 'Predaja čeka slanje' : '';
    prikaziOdbijene();
    if (!stavke.length) { el.hidden = true; el.replaceChildren(); return; }
    const dva = (n) => String(n).padStart(2, '0');
    const kad = (v) => { const d = new Date(v); return isNaN(d) ? '' : ' · sačuvano ' + dva(d.getDate()) + '.' + dva(d.getMonth() + 1) + '. u ' + dva(d.getHours()) + ':' + dva(d.getMinutes()); };
    const ova = stavke.find((x) => x.vezba === S.vezba && (!pr || SL.istiStudent(pr.indeks, S.indeks)));
    const naslov = document.createElement('strong'), tekst = document.createElement('span');
    naslov.textContent = '⏳ Čeka slanje';
    tekst.textContent = stavke.map((x) => x.vezba + kad(x.vreme)).join('; ') + '. ' +
      (pr ? 'Još nije kod profesora. Studio šalje sam čim veza proradi; možeš da nastaviš da radiš.'
        : 'Još nije kod profesora, a prijava je istekla: prijavi se ponovo QR kodom tima i predaja se šalje sama.') +
      (ova && ova.potpis && ova.potpis !== potpisCrteza() && !potpisiPodZapisom(SL.indeksIzKljucaReda(ova.kljuc)).includes(ova.potpis) ? ' Crtež si posle toga menjao: dodirni „Pošalji profesoru“ da čeka nova verzija.' : '');
    el.replaceChildren(naslov, tekst);
    el.hidden = false;
  }
  /** F90: paketi iz reda koje je server odbio (npr. vežba zatvorena posle roka). Student ih preuzima i šalje mejlom ili uklanja. */
  function prikaziOdbijene() {
    const el = $('odbijenoSlanje');
    if (!el) return;
    const odb = citajJson(SL.KLJUC_ODBIJENO, {}), kljucevi = Object.keys(odb).filter((k) => odb[k] && odb[k].tekst);
    if (!kljucevi.length) { el.hidden = true; el.replaceChildren(); return; }
    const delovi = [];
    const naslov = document.createElement('strong'); naslov.textContent = '⚠ Nije primljeno'; delovi.push(naslov);
    for (const k of kljucevi) {
      const x = odb[k], red = document.createElement('span');
      red.textContent = x.vezba + ' (' + SL.indeksIzKljucaReda(k) + '): ' + (x.poruka || 'server je odbio predaju.') + ' ';
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([x.tekst], { type: 'application/json' }));
      a.download = 'cadlab-' + x.vezba + '-' + SL.indeksIzKljucaReda(k).replace(/[^0-9A-Za-z]+/g, '_') + '.cadpack'; a.textContent = 'Preuzmi paket (mejl profesoru)';
      setTimeout(() => URL.revokeObjectURL(a.href), 600000);
      const u = document.createElement('a'); u.href = '#'; u.textContent = 'Ukloni';
      u.onclick = (ev) => { ev.preventDefault(); const o = citajJson(SL.KLJUC_ODBIJENO, {}); delete o[k]; if (Object.keys(o).length) upisi(SL.KLJUC_ODBIJENO, JSON.stringify(o)); else localStorage.removeItem(SL.KLJUC_ODBIJENO); prikaziOdbijene(); };
      red.append(a, ' · ', u); delovi.push(red);
    }
    el.replaceChildren(...delovi); el.hidden = false;
  }
  let saljem = false, ponovoPotvrdjeno = false;
  let redUToku = null, satReda = null, pokusajReda = 0;
  /** Sledeci pokusaj slanja reda dok u njemu ima paketa: posle 15 s, 30 s, pa na svakih 60 s. odPocetka vraca na 15 s. */
  function zakaziRed(odPocetka) {
    if (odPocetka) pokusajReda = 0;
    clearTimeout(satReda); satReda = null;
    if (!stavkeReda().length) return;
    satReda = setTimeout(posaljiIzReda, [15000, 30000, 60000][Math.min(pokusajReda++, 2)]);
  }
  // ------------------------------------------------------------ F79 (Semir, 14.12.2026): prazan crtez se ne salje
  // V21: 12 od 57 predaja bez ijednog objekta, dnevnici bez ijedne linije. Student je dobijao "✓ Primljeno" za prazno platno,
  // a kod 5 studenata je prazan paket stigao posle PDF-a. Prazan = nijedan objekat; F82: samo V00 sa resenim upitnikom nije prazan.
  const prazanCrtez = () => !S.ent.some(Boolean) && !(S.vezba === 'V00' && nedelja0ZaPaket());
  function porukaPraznog() {
    const fajl = poslednjiPrilog();
    if (fajl) return `Crtež je prazan, pa ga Studio ne šalje. Tvoj fajl „${fajl.prilog}“ je već kod profesora (predaja br. ${fajl.broj}): ne moraš ništa više da šalješ.`;
    if (S.v && S.v.predaja) return 'Crtež je prazan, pa ga Studio ne šalje. Ako si radio u AutoCAD-u ili drugom programu, izaberi fajl ispod (Fajl iz svog CAD-a) i dodirni „Pošalji fajl profesoru“. Ako si crtao ovde pre prijave, crtež je ostao pod starim indeksom: upiši ga gore levo (bez indeksa: primer), preuzmi DXF i pošalji ga ispod kao fajl.';
    return 'Crtež je prazan, pa ga Studio ne šalje. Nacrtaj vežbu, pa je pošalji.';
  }
  async function posaljiProfesoru() {
    if (saljem) return;
    if (S.v && S.v.slobodan) { if (!S.v.predaja) { slanjeInfo(SLOBODAN_SE_NE_PREDAJE, 'lose'); return; } }   // F70: V21 se predaje
    // F81 (Semir, 14.12.2026): student izabere PDF pa dodirne veliko dugme, a crtez je prazan. Izabran fajl se tada
    // salje kao fajl (posaljiPrilog: prijava, provera fajla, potvrda), umesto da se odbije kao "prazan crtez".
    if (prazanCrtez() && S.v && S.v.predaja && $('prilogFajl').files && $('prilogFajl').files[0]) { zapisi('prazan-salje-fajl', {}); await posaljiPrilog(); return; }
    if (prazanCrtez()) { slanjeInfo(porukaPraznog(), 'lose'); zapisi('prazan-nije-poslat', {}); prikaziPotvrdu(); return; }   // F79
    if (!S.indeks.trim() || SL.kljucIndeksa(S.indeks) === 'primer') { slanjeInfo('Pre slanja upiši svoj broj indeksa gore levo.', 'lose'); return; }
    const pr = prijavaStudija();
    if (!pr) { slanjeInfo('Studio na ovom uređaju nije prijavljen.', 'lose', true); return; }
    // F41: isti student u drugom zapisu ("91/2026" gore, prijava "91/26"): studio preuzima zapis iz prijave, da paket i
    // potvrda nose isti zapis; zadatak i crtez su isti (kljuc je broj/godina). Server od F44 prima i drugi zapis.
    if (SL.kljucIndeksa(pr.indeks) !== SL.kljucIndeksa(S.indeks) && SL.istiStudent(pr.indeks, S.indeks)) {
      S.indeks = pr.indeks; inIndeks.value = pr.indeks; upisi('cadlab.indeks', S.indeks); crtaj();
    }
    if (SL.kljucIndeksa(pr.indeks) !== SL.kljucIndeksa(S.indeks)) {
      slanjeInfo(`Studio je prijavljen za indeks ${pr.indeks}, a gore piše ${S.indeks.trim()}. Vrati svoj indeks ili se prijavi ponovo.`, 'lose', true); return;
    }
    // isti crtez je vec primljen: prvi dodir samo pokaze potvrdu (student ne salje cetiri puta jer je nije video), drugi salje
    const potpis = potpisCrteza(), ranija = poslednjaPotvrda();
    // potvrda sa starim zapisom otiska (F40) vazi kao da nosi sadasnji; ranija je kopija iz skladista, ne samo skladiste
    if (ranija && ranija.potpis !== potpis && istiPotpis(ranija.potpis)) ranija.potpis = potpis;
    if (ranija && ranija.potpis === potpis && !ponovoPotvrdjeno) {
      ponovoPotvrdjeno = true; prikaziPotvrdu();
      slanjeInfo(`Ovaj crtež je već primljen (predaja br. ${ranija.broj}). Ako ipak hoćeš da ga pošalješ ponovo, dodirni „Pošalji profesoru“ još jednom.`, '');
      return;
    }
    ponovoPotvrdjeno = false;
    saljem = true; $('posaljiProfesoru').disabled = true;
    slanjeInfo('Šaljem…', '');
    let p = null;
    try {
      p = paket();
      if (redUToku) await redUToku;   // stariji paket iz reda ne sme da stigne serveru posle ovog
      const pt = await SL.posalji(fetchStudija, await adresaPredaje(), pr.token, p.tekst);
      upisiPotvrdu(pt, potpis); for (const k of SL.kljuceviStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks, S.vezba)) izReda(k); osveziRed();
      zapisi('poslato', { broj: pt.broj, sha256: pt.sha256 });
      slanjeInfo('', ''); prikaziPotvrdu(pt);
      poruka(`Predaja br. ${pt.broj} je primljena.`);
    } catch (e) {
      if (!p) {
        // K13 N44: greska pri sastavljanju paketa (pre mreze) ne sme otici u privremena() / uRed(pr, null)
        zapisi('predaja-greska', { razlog: String((e && e.message) || e).slice(0, 160) });
        slanjeInfo('Paket nije sastavljen: ' + ((e && e.message) || 'neočekivana greška'), 'lose');
      } else if (e.kod === 'NEVAZECA_PRIJAVA') {
        // F43: prijava je istekla usred rucnog slanja: paket ide u red (kao kod smetnje veze) i salje se sam posle ponovne prijave
        const cuva = uRed(pr, p, potpis);
        zapisi('ceka-slanje', { razlog: e.kod, sacuvano: !!cuva });
        localStorage.removeItem(SL.KLJUC_PRIJAVE); osveziPrijavu();
        slanjeInfo(SL.porukaIsteklePrijave(!!cuva), cuva ? 'ceka' : 'lose', true);
        osveziRed();
      }
      else if (SL.privremena(e)) {
        // F42: nema veze ili server ne radi: paket ide u red, a studio ga salje sam (dogadjaj online, povratak na karticu, sat)
        const cuva = uRed(pr, p, potpis);
        zapisi('ceka-slanje', { razlog: e.kod || 'neocekivano', sacuvano: !!cuva });
        slanjeInfo(SL.porukaCekanja(navigator.onLine, !!cuva), cuva ? 'ceka' : 'lose');
        if (cuva) zakaziRed(true);
        osveziRed();
      } else if (e.kod === 'VEZBA_ZATVORENA') {
        // F90: profesor je zatvorio prijem; crtez ostaje u Studiju, a paket se nudi za mejl
        zapisi('odbijeno', { razlog: e.kod });
        slanjeInfo(e.message, 'lose'); ponudiPaket(p);
      } else slanjeInfo(e.message, 'lose');
    } finally { saljem = false; $('posaljiProfesoru').disabled = false; osveziDnevnik(); }
  }
  if ($('posaljiProfesoru')) $('posaljiProfesoru').onclick = posaljiProfesoru;
  // ------------------------------------------------------------ F70: fajl iz svog CAD-a (PDF, DWG, DXF) za zadatak bez ocene
  // Fajl se pakuje u .cadpack u pregledacu (prilog + SHA-256 fajla) i ide istim putem kao crtez; server se ne menja.
  // Ne ide u red za kasnije slanje (do 3,9 MB ne staje pouzdano u skladiste pregledaca): bez veze se nudi .cadpack za mejl.
  if ($('prilogGranica')) $('prilogGranica').textContent = `do ${(PK.MAKS_PRILOG / 1048576).toFixed(1).replace('.', ',')} MB`;
  function ponudiPaket(p) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([p.tekst], { type: 'application/json' }));
    a.download = p.ime; a.textContent = 'preuzmi paket i pošalji ga mejlom'; setTimeout(() => URL.revokeObjectURL(a.href), 600000);
    $('slanjeInfo').append(' Rezerva: ', a, '.');
  }
  // F79: fajl koji nije otisao (nema prijave, istekla prijava, nema veze) ostaje zapamcen po imenu. QR prijava ponovo
  // otvara stranicu i izbor fajla nestaje, pa Predaja posle kaze koji fajl treba izabrati ponovo. Brise se kad fajl stigne.
  const KLJUC_PRILOG_NIJE = 'cadlab.prilogNijePoslat';
  const drugiPrilozi = () => citajJson(KLJUC_PRILOG_NIJE, []).filter((x) => x && !(x.vezba === S.vezba && (SL.istiStudent(x.indeks, S.indeks) || SL.kljucIndeksa(x.indeks) === 'primer')));
  function prilogNijePoslat(ime, razlog) {
    const lista = drugiPrilozi();
    lista.unshift({ indeks: S.indeks.trim(), vezba: S.vezba, ime, razlog, vreme: new Date().toISOString() });
    upisi(KLJUC_PRILOG_NIJE, JSON.stringify(lista.slice(0, 10)));
  }
  function prilogStigao() {
    const lista = drugiPrilozi();
    if (lista.length) upisi(KLJUC_PRILOG_NIJE, JSON.stringify(lista)); else localStorage.removeItem(KLJUC_PRILOG_NIJE);
  }
  /** Stanje bloka "Fajl iz svog CAD-a": upozorenje bez prijave (pre izbora fajla) i fajl koji ranije nije poslat. */
  function osveziPrilog() {
    const el = $('prilogStanje'), pr = prijavaStudija();
    const nije = citajJson(KLJUC_PRILOG_NIJE, []).find((x) => x && x.vezba === S.vezba && (SL.istiStudent(x.indeks, S.indeks) || SL.kljucIndeksa(x.indeks) === 'primer'));
    const delovi = [];
    if (nije) {
      const d = new Date(nije.vreme), dva = (n) => String(n).padStart(2, '0');
      const kad = isNaN(d) ? '' : ` (izabran ${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())})`;
      const b = document.createElement('strong'); b.textContent = `⚠ Fajl „${nije.ime}“${kad} NIJE poslat profesoru.`;
      delovi.push(b, pr ? ' Izaberi ga ponovo i dodirni „Pošalji fajl profesoru“.' : ' Prvo se prijavi, pa ga izaberi ponovo i pošalji.');
    }
    if (!pr) {
      const a = document.createElement('a'); a.href = 'ulaz.html?indeks=' + encodeURIComponent(S.indeks.trim()) + '&vezba=' + S.vezba; a.textContent = 'Prijavi se QR kodom tima';
      if (delovi.length) delovi.push(' ');
      delovi.push(a, ' pre nego što izabereš fajl: prijava ponovo otvara stranicu i izabran fajl se gubi.');
    }
    el.replaceChildren(...delovi);
    el.hidden = !delovi.length;
  }
  /** F84: cim student izabere fajl, Studio kaze da li valja (slika, prevelik, nije PDF/DWG/DXF) i da li je PDF na papiru zadatka. */
  let izborPrilogaBr = 0;
  async function proveriIzborPriloga() {
    const el = $('prilogProvera'), f = $('prilogFajl').files && $('prilogFajl').files[0], br = ++izborPrilogaBr;
    if (!f) { el.hidden = true; el.textContent = ''; return null; }
    let r = PK.pregledPriloga(f.name, f.size, null, S.v);
    if (r.ok) {
      try { r = PK.pregledPriloga(f.name, f.size, new Uint8Array(await f.arrayBuffer()), S.v); }
      catch (_) { r = { ok: true, nivo: 'dobro', poruka: '' }; }   // citanje ce pokusati i slanje, uz svoju poruku
    }
    if (br !== izborPrilogaBr) return null;   // student je u medjuvremenu izabrao drugi fajl
    el.className = 'sitno prilog-provera ' + r.nivo;
    el.textContent = r.poruka; el.hidden = !r.poruka;
    zapisi('prilog-izbor', { ime: f.name, bajtova: f.size, nivo: r.nivo, papir: r.strana ? r.strana.papir : null });
    return r;
  }
  if (!CIST_CAD) $('prilogFajl').addEventListener('change', proveriIzborPriloga);
  async function posaljiPrilog() {
    if (saljem) return null;
    if (!(S.v && S.v.predaja)) { slanjeInfo('Fajl iz svog CAD-a se predaje samo za zadatak bez automatske ocene (V21).', 'lose'); return null; }
    const f = $('prilogFajl').files && $('prilogFajl').files[0];
    if (!f) { slanjeInfo('Izaberi fajl iz svog CAD-a: PDF, DWG ili DXF.', 'lose'); return null; }
    if (!S.indeks.trim() || SL.kljucIndeksa(S.indeks) === 'primer') { slanjeInfo('Pre slanja upiši svoj broj indeksa gore levo.', 'lose'); return null; }
    saljem = true; $('posaljiPrilog').disabled = true; $('posaljiProfesoru').disabled = true;
    try {
      const bajtovi = new Uint8Array(await f.arrayBuffer());
      const pv = PK.proveriPrilog(f.name, bajtovi);
      if (!pv.ok) { slanjeInfo(pv.poruka, 'lose'); return null; }
      const pr = prijavaStudija();
      // isti student u drugom zapisu ("91/2026" gore, prijava "91/26"): paket nosi zapis iz prijave (kao Pošalji profesoru)
      if (pr && pr.indeks !== S.indeks.trim() && SL.istiStudent(pr.indeks, S.indeks)) {
        S.indeks = pr.indeks; inIndeks.value = pr.indeks; upisi('cadlab.indeks', S.indeks); crtaj();
      }
      const p = PK.sastavi({ indeks: S.indeks, vezba: S.vezba, ime: S.ime, prilog: { ime: f.name, bajtovi }, sesija: SESIJA });
      const pm = p.paket.manifest.prilog;
      zapisi('prilog', { ime: pm.ime, vrsta: pm.vrsta, bajtova: pm.bajtova, sha256: pm.sha256 });
      if (!pr) {   // F79: jasno da fajl NIJE kod profesora; prijava je glavni put, paket za mejl samo rezerva
        prilogNijePoslat(pm.ime, 'nije-prijavljen'); zapisi('prilog-nije-poslat', { razlog: 'nije-prijavljen' });
        slanjeInfo(`⚠ Fajl „${pm.ime}“ NIJE poslat profesoru: Studio na ovom uređaju nije prijavljen. Posle prijave izaberi fajl ponovo i pošalji ga.`, 'lose', true);
        ponudiPaket(p); osveziPrilog(); return null;
      }
      if (!SL.istiStudent(pr.indeks, S.indeks)) {
        slanjeInfo(`Studio je prijavljen za indeks ${pr.indeks}, a gore piše ${S.indeks.trim()}. Vrati svoj indeks ili se prijavi ponovo.`, 'lose', true); return null;
      }
      slanjeInfo(`Šaljem ${pm.ime}…`, '');
      try {
        if (redUToku) await redUToku;   // F82: stariji crtez iz reda ne sme da stigne serveru posle novijeg fajla
        const pt = await SL.posalji(fetchStudija, await adresaPredaje(), pr.token, p.tekst);
        zapisi('poslato', { broj: pt.broj, sha256: pt.sha256, prilog: pm.ime });
        upisiPotvrdu(pt, null, pm.ime); prilogStigao(); osveziPrilog();   // F79: potvrda fajla ostaje i posle ponovnog otvaranja
        for (const k of SL.kljuceviStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks, S.vezba)) izReda(k); osveziRed();   // F82: stariji crtez u redu ne prepisuje noviji fajl
        try { $('prilogFajl').value = ''; } catch (_) {}   // F82: cisti izbor tek posle uspeha; kod greske ostaje za ponovni pokusaj
        $('prilogProvera').hidden = true;
        slanjeInfo(`Fajl ${pm.ime} je primljen.`, ''); prikaziPotvrdu({ ...pt, prilog: pm.ime });
        poruka(`Predaja br. ${pt.broj} (fajl ${pm.ime}) je primljena.`);
        return pt;
      } catch (e) {
        prilogNijePoslat(pm.ime, e.kod || 'neocekivano');
        if (e.kod === 'NEVAZECA_PRIJAVA') { localStorage.removeItem(SL.KLJUC_PRIJAVE); osveziPrijavu(); slanjeInfo(`⚠ Fajl „${pm.ime}“ NIJE poslat: prijava Studija je istekla. Prijavi se ponovo, pa izaberi fajl i pošalji ga još jednom.`, 'lose', true); }
        else if (e.kod === 'VEZBA_ZATVORENA') { slanjeInfo(`⚠ Fajl „${pm.ime}“ NIJE poslat. ${e.message}`, 'lose'); ponudiPaket(p); }   // F90
        else { slanjeInfo(`⚠ Fajl „${pm.ime}“ NIJE poslat. ${e.message} Pošalji ga ponovo kad veza proradi.`, 'lose'); ponudiPaket(p); }
        zapisi('prilog-nije-poslat', { razlog: e.kod || 'neocekivano' }); osveziPrilog();
        return null;
      }
    } finally { saljem = false; $('posaljiPrilog').disabled = false; $('posaljiProfesoru').disabled = false; osveziDnevnik(); }
  }
  if ($('posaljiPrilog')) $('posaljiPrilog').onclick = posaljiPrilog;
  /** Paketi koji nisu otišli šalju se sami: pri otvaranju studija, kad pregledač javi da je veza tu (online), kad se
   *  student vrati na karticu i na sat (zakaziRed). Paket izlazi iz reda tek kad ga server primi ili odbije sa razlogom;
   *  smetnja veze i istekla prijava ga ostavljaju u redu. Vraca obecanje koje se ne odbija. */
  function posaljiIzReda() {
    if (redUToku) return redUToku;
    redUToku = (async () => {
      const pr = prijavaStudija(), stavke = stavkeReda();
      if (!stavke.length || saljem) return;   // rucno slanje ima prednost; sat (zakaziRed) pokusava ponovo
      try {
        const api = await adresaPredaje();
        const { prekid } = await SL.posaljiRed(fetchStudija, api, pr.token, stavke, (ishod) => {
          const st = stavke.find((x) => x.kljuc === ishod.kljuc);
          // F90: paket koji server odbije (npr. vežba zatvorena) ne nestaje bez traga: ostaje u Predaji za preuzimanje
          if (!ishod.potvrda) upisi(SL.KLJUC_ODBIJENO, JSON.stringify(SL.zadrziOdbijeno(citajJson(SL.KLJUC_ODBIJENO, {}), st, ishod.greska)));
          izReda(st.kljuc);
          if (!ishod.potvrda) { poruka('Predaja koja je čekala nije primljena: ' + ishod.greska.message + ' Paket je sačuvan u Predaji.'); return; }
          // paket je cekao pod drugim zapisom indeksa, a crtez nije menjan: potvrda dobija sadasnji otisak (inace bi pisalo "Crtež je menjan")
          const nemenjan = st.vezba === S.vezba && potpisiPodZapisom(SL.indeksIzKljucaReda(st.kljuc)).includes(st.potpis);
          upisiPotvrdu(ishod.potvrda, nemenjan ? potpisCrteza() : st.potpis);
          if (st.vezba === S.vezba && SL.istiStudent(pr.indeks, S.indeks)) zapisi('poslato', { broj: ishod.potvrda.broj, sha256: ishod.potvrda.sha256, izReda: true });
          poruka('Predaja koja je čekala je poslata. ' + SL.tekstPotvrde(ishod.potvrda));
          if ($('slanjeInfo').classList.contains('ceka')) slanjeInfo('', '');
          if (dlg.open) prikaziPotvrdu();
        });
        if (prekid && prekid.kod === 'NEVAZECA_PRIJAVA') {
          localStorage.removeItem(SL.KLJUC_PRIJAVE); osveziPrijavu();
          poruka('Predaja još čeka, a prijava je istekla. Prijavi se ponovo QR kodom tima (dugme Prijava): predaja se posle toga šalje sama.');
        }
      } catch (_) { /* adresa servera nije dostupna: paket ostaje u redu */ }
    })().finally(() => { redUToku = null; osveziRed(); zakaziRed(); });
    return redUToku;
  }
  // ------------------------------------------------------------ na telefon: QR ovog linka (indeks + vezba)
  function linkStudija() {
    const enc = (x) => encodeURIComponent(x).replace(/%2F/gi, '/');
    return location.origin + location.pathname + '?indeks=' + enc(S.indeks.trim()) + '&vezba=' + enc(S.vezba);
  }
  if ($('naTelefon')) $('naTelefon').onclick = () => {
    const polje = $('telefonPolje');
    if (!polje.hidden) { polje.hidden = true; return; }
    const url = linkStudija();
    $('telefonQr').innerHTML = QR.uSvg(QR.napravi(url), { modul: 4, naslov: 'QR za otvaranje studija na telefonu' });
    $('telefonTekst').textContent = (location.protocol === 'file:'
      ? 'Ovaj studio je otvoren kao lokalni fajl, pa ga telefon ne može otvoriti ovim kodom. Kod radi kad je studio na mreži (GitHub Pages ili adresa učionice). '
      : 'Skeniraj kamerom telefona: otvara se ista vežba za isti indeks. ') +
      'Crtež se čuva posebno na svakom uređaju. ' + url;
    polje.hidden = false;
    zapisi('na-telefon', { url });
  };
  if ($('obrisiCrtez')) $('obrisiCrtez').onclick = () => { M.snimak(); S.ent = []; M.posle('novi-crtez', {}); ocistiProveru(); dlg.close(); };

  // ------------------------------------------------------------ F65: Štampa A4 (PLOT) i Preuzmi DXF
  // List je SVG u mm papira (studio/stampa.js); stampa ga pregledac: @page A4, sve ostalo sakriveno (studio.css, body.stampa).
  const stDlg = $('stampaDlg'), stRazmera = $('stampaRazmera');
  // F66: zaglavlje je deo lista (kao u Layout-u), ne crteza; student ga ukljucuje i iskljucuje, izbor se pamti
  const ST_KLJUC_ZAGLAVLJA = 'cadlab.stampa.zaglavlje';
  const ST_KLJUC_FORMATA = 'cadlab.stampa.format';
  const ST_IZBOR = { orijentacija: 'uspravno', n: 1, fit: false, centar: true, pomak: { x: 0, y: 0 }, predlog: null, zaglavlje: localStorage.getItem(ST_KLJUC_ZAGLAVLJA) !== '0', format: ST.formatLista(localStorage.getItem(ST_KLJUC_FORMATA)) };
  if (CIST_CAD && localStorage.getItem(ST_KLJUC_ZAGLAVLJA) == null) ST_IZBOR.zaglavlje = false;
  for (const n of ST.RAZMERE) { const o = document.createElement('option'); o.value = String(n); o.textContent = '1:' + n; stRazmera.appendChild(o); }
  /** Sta ide na list i u DXF: isto pravilo kao crtez predaje (LINE, CIRCLE, ARC, kote; bez pomocnih pravih). */
  const izlaz = () => PK.zaIzlaz(zaOcenu());   // F87: polilinija na listu kao linije, sopstveni sloj sa tipom linije sloja vezbe
  /** F91: Plot scale > Fit to paper: razmera u kojoj crtez popunjava list (nije iz liste); inace izabrana iz liste. */
  const razmeraStampe = () => (ST_IZBOR.fit && ST.uklopi(ST.obuhvat(izlaz()), jedinica(), ST_IZBOR.orijentacija, ST_IZBOR.zaglavlje, ST_IZBOR.format)) || ST_IZBOR.n;
  const listStampe = (pregled) => ST.list({ ent: izlaz(), slojevi: SLJ.zaStampu(S), zaglavlje: ST_IZBOR.zaglavlje ? zaglavljeStudija() : false, jedinica: jedinica(), n: razmeraStampe(), fit: ST_IZBOR.fit, pomak: ST_IZBOR.centar ? null : ST_IZBOR.pomak, pregled: !!pregled, orijentacija: ST_IZBOR.orijentacija, format: ST_IZBOR.format, oznaka: S.vezba });
  /** Predlog razmere i orijentacije: Extents samo po crtezu (zaglavlje ne menja razmeru), list sa zaglavljem ili bez. */
  /** Predlog razmere i orijentacije. F81: zadatak sa propisanom razmerom (V21: 1:100) dobija nju kad crtez staje na list,
   *  a ne najkrupniju koja staje (kompaktne osnove su dobijale 1:50 ili 1:20, pa su listovi bili u razlicitim razmerama). */
  const predlogStampe = () => {
    const p = ST.predlog(ST.obuhvat(izlaz()), jedinica(), ST_IZBOR.zaglavlje, ST_IZBOR.format);
    const n = S.v && S.v.razmeraLista;
    if (!n || !p.n || p.n >= n) return p;
    const ob = ST.obuhvat(izlaz()), j = jedinica();
    const prva = ob && ob.visina > ob.sirina ? 'uspravno' : 'polozeno';
    const or = [prva, prva === 'polozeno' ? 'uspravno' : 'polozeno'].find((o) => ST.staje(ob, j, n, o, ST_IZBOR.zaglavlje, ST_IZBOR.format));
    return or ? { orijentacija: or, n, propisana: true } : p;
  };
  /** F81: napomena o propisanoj razmeri (pitanje studenta 14.12.: "sve tri osnove su male na A3" — u 1:100 to je ispravno). */
  function napomenaRazmere(n) {
    const r = S.v && S.v.razmeraLista;
    if (!r) return '';
    if (n === r) return ` Zadatak traži 1:${r}: na papiru je sve ${r} puta manje (zid od 8 m je 8 cm), pa je vikendica od 40 m² oko 6 × 7 cm. Tako i treba.`;
    return ` Zadatak traži razmeru 1:${r}, a izabrana je 1:${n}.`;
  }
  const broj = (x) => String(+x.toFixed(2)).replace('.', ',');
  /** F84: Safari je studentkinji ostavio Portrait za list A3 Landscape (@page nije primenjen), pa se list smanjio na ~1:141.
   *  Upozorenje zato imenuje tacno papir, orijentaciju i razmeru koje treba izabrati u prozoru za stampu. */
  const orijentacijaEn = (o) => (o === 'polozeno' ? 'Landscape' : 'Portrait');
  function upozorenjeStampe() {
    const fmt = ST.formatLista(ST_IZBOR.format), o = ST_IZBOR.orijentacija, drugo = o === 'polozeno' ? 'uspravno' : 'polozeno';
    const trazi = S.v && S.v.list && ST.formatLista(S.v.list) !== fmt ? ` <b>Zadatak traži ${ST.formatLista(S.v.list)}.</b>` : '';
    return `U prozoru za štampu podesi isto kao ovde: <b>Paper size ${fmt}</b> · <b>Orientation ${orijentacijaEn(o)}</b> (${o === 'polozeno' ? 'položeno' : 'uspravno'}) · <b>Scale 100 %</b> (Actual size / Stvarna veličina), <b>ne „Fit to page“</b>.${trazi}` +
      ` Ako tamo ostane ${orijentacijaEn(drugo)} (dešava se u Safariju), sam izaberi ${orijentacijaEn(o)}: inače se list smanji i crtež više nije u razmeri.` +
      ` U pregledu list mora da popuni celu stranu${ST_IZBOR.zaglavlje ? ', a zaglavlje da bude dole desno' : ''}.` +
      (fmt === 'A3' ? ' List A3 na A4 štampaču nije u razmeri: sačuvaj PDF i odštampaj ga u kopirnici na A3.' : '') +
      ' Posle štampe izmeri lenjirom kontrolnu duž na dnu lista: mora imati tačno 50 mm.';
  }
  function osveziStampu() {
    const l = listStampe(true), j = jedinica(), n = l.n, rn = ST.tekstRazmere(n);
    // F67: polja zaglavlja u dijalogu (ne prepisuju se dok student kuca u njih); bez zaglavlja na listu su skrivena
    if (document.activeElement !== $('stampaIme')) $('stampaIme').value = S.ime || '';
    if (document.activeElement !== $('stampaIndeks')) $('stampaIndeks').value = S.indeks === 'primer' ? '' : S.indeks;
    $('stampaPoljaZag').hidden = !ST_IZBOR.zaglavlje;
    stRazmera.value = String(ST_IZBOR.n); stRazmera.disabled = ST_IZBOR.fit; $('stampaFit').checked = ST_IZBOR.fit;
    $('stampaCentar').checked = ST_IZBOR.centar; $('stampaPomakX').disabled = $('stampaPomakY').disabled = ST_IZBOR.centar;
    stDlg.querySelectorAll('[data-orijentacija]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.orijentacija === ST_IZBOR.orijentacija)));
    stDlg.querySelectorAll('[data-zaglavlje]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.zaglavlje === 'da') === ST_IZBOR.zaglavlje)));
    const pap = ST.papirZa(ST_IZBOR.orijentacija, ST_IZBOR.format);
    $('stampaPapir').textContent = `ISO ${ST_IZBOR.format} (${pap.sirina.toFixed(2)} × ${pap.visina.toFixed(2)} MM)`;
    stDlg.querySelectorAll('[data-format]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === ST_IZBOR.format)));
    $('stampaNaslovFormat').textContent = ST_IZBOR.format;
    $('stampaPregled').innerHTML = l.svg;
    $('stampaPregled').classList.toggle('polozeno', ST_IZBOR.orijentacija === 'polozeno');
    const p = ST_IZBOR.predlog;
    $('stampaPredlog').textContent = p && p.n ? `predlog: 1:${p.n}${p.propisana ? " (traži zadatak)" : ""}, ${p.orijentacija === 'polozeno' ? 'položeno' : 'uspravno'}` : '';
    $('stampaJedinica').textContent = `Crtež je u ${j}: 1 jedinica = ${ST.MM_PO_JEDINICI[j]} mm. U razmeri ${rn} je 1 jedinica na papiru ${broj(ST.mmNaPapiru(j, n))} mm. U AutoCAD-u je to „1 mm = ${broj(ST.jedinicaPoMm(j, n))} units“.`;
    $('stampaUpozorenje').innerHTML = upozorenjeStampe();
    const el = $('stampaStaje');
    el.classList.toggle('lose', !l.staje);
    el.textContent = l.prazan ? 'Crtež je prazan. Nacrtaj nešto ili pritisni Zum E da vidiš šta je na platnu.'
      : ST_IZBOR.fit ? `Fit to paper: crtež popunjava list u razmeri ${rn} (${broj(l.mera.sirina)} × ${broj(l.mera.visina)} mm na papiru). To nije razmera iz liste: lenjirom se mere ne čitaju. Za predaju zadatka isključi Fit to paper i izaberi razmeru${S.v && S.v.razmeraLista ? ` 1:${S.v.razmeraLista}` : ' iz liste'}.`   // F91
      : l.staje ? `Crtež na papiru: ${broj(l.mera.sirina)} × ${broj(l.mera.visina)} mm. Staje na list${ST_IZBOR.zaglavlje ? ' pored zaglavlja' : ''}.${napomenaRazmere(n)}`
        : S.v && S.v.razmeraLista && n === S.v.razmeraLista ? `Crtež ne staje na list u 1:${n} (${broj(l.mera.sirina)} × ${broj(l.mera.visina)} mm). Zadatak traži 1:${n}: ne menjaj razmeru, nego približi osnove jednu drugoj (MOVE), pa ponovo otvori Štampu.`   // F81
        : `Crtež ne staje na list u 1:${n} (${broj(l.mera.sirina)} × ${broj(l.mera.visina)} mm). Izaberi sitniju razmeru${p && p.n ? ` (npr. 1:${p.n})` : ''} ili drugu orijentaciju.`;
    return l;
  }
  /** F75: zadatak koji traži list (V21 → A3) bira taj papir dok student u tom zadatku sam ne izabere drugi. */
  const ST_RUCNO = new Set();
  function otvoriStampu() {
    if (S.v && S.v.list && !ST_RUCNO.has(S.vezba)) ST_IZBOR.format = ST.formatLista(S.v.list);
    const p = predlogStampe();
    ST_IZBOR.predlog = p; ST_IZBOR.orijentacija = p.orijentacija; ST_IZBOR.n = p.n || ST.RAZMERE[ST.RAZMERE.length - 1];
    osveziStampu();
    if (!stDlg.open) stDlg.showModal();
    zapisi('stampa-dijalog', { predlog: p, jedinica: jedinica(), zaglavlje: ST_IZBOR.zaglavlje });
  }
  stRazmera.addEventListener('change', () => { ST_IZBOR.n = Number(stRazmera.value); osveziStampu(); });
  // F91: Fit to paper i Plot offset (Center the plot ili X, Y u mm), kao u AutoCAD-ovom dijalogu PLOT
  $('stampaFit').addEventListener('change', () => { ST_IZBOR.fit = $('stampaFit').checked; zapisi('stampa-fit', { fit: ST_IZBOR.fit }); osveziStampu(); });
  $('stampaCentar').addEventListener('change', () => { ST_IZBOR.centar = $('stampaCentar').checked; zapisi('stampa-pomak', { centar: ST_IZBOR.centar, pomak: ST_IZBOR.pomak }); osveziStampu(); });
  const brojPolja = (el) => { const v = Number(String(el.value).replace(',', '.')); return Number.isFinite(v) ? v : 0; };
  for (const id of ['stampaPomakX', 'stampaPomakY']) $(id).addEventListener('change', () => { ST_IZBOR.pomak = { x: brojPolja($('stampaPomakX')), y: brojPolja($('stampaPomakY')) }; zapisi('stampa-pomak', { centar: ST_IZBOR.centar, pomak: ST_IZBOR.pomak }); osveziStampu(); });
  stDlg.querySelectorAll('[data-orijentacija]').forEach((b) => b.addEventListener('click', () => { ST_IZBOR.orijentacija = b.dataset.orijentacija; osveziStampu(); }));
  /** Format lista A4 ili A3 (pamti se): predlog razmere i orijentacije se preracuna za novi papir. */
  function postaviFormat(f) {
    ST_IZBOR.format = ST.formatLista(f);
    upisi(ST_KLJUC_FORMATA, ST_IZBOR.format);
    const p = predlogStampe();
    ST_IZBOR.predlog = p; ST_IZBOR.orijentacija = p.orijentacija; ST_IZBOR.n = p.n || ST.RAZMERE[ST.RAZMERE.length - 1];
    zapisi('stampa-format', { format: ST_IZBOR.format, predlog: p });
    return osveziStampu();
  }
  stDlg.querySelectorAll('[data-format]').forEach((b) => b.addEventListener('click', () => { ST_RUCNO.add(S.vezba); postaviFormat(b.dataset.format); }));
  /** Zaglavlje na listu: ukljuci/iskljuci, pamti se; razmera koju je student izabrao ostaje, predlog se preracuna. */
  function postaviZaglavljeLista(da) {
    ST_IZBOR.zaglavlje = !!da;
    upisi(ST_KLJUC_ZAGLAVLJA, da ? '1' : '0');
    ST_IZBOR.predlog = predlogStampe();
    zapisi('stampa-zaglavlje', { zaglavlje: ST_IZBOR.zaglavlje });
    return osveziStampu();
  }
  stDlg.querySelectorAll('[data-zaglavlje]').forEach((b) => b.addEventListener('click', () => postaviZaglavljeLista(b.dataset.zaglavlje === 'da')));
  // F67: IME i INDEKS se upisuju i ovde, gde se zaglavlje vidi; pregled lista se osvezi cim se polje potvrdi (Enter ili izlaz iz polja)
  $('stampaIme').addEventListener('change', () => { upisiIme($('stampaIme').value); osveziStampu(); });
  $('stampaIndeks').addEventListener('change', () => {
    if (upisiIndeks($('stampaIndeks').value)) { ST_IZBOR.predlog = predlogStampe(); poruka(`Indeks u zaglavlju: ${S.indeks}. Otvoren je zadatak za taj indeks.`); }
    osveziStampu();
  });
  stDlg.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && /^stampa(Ime|Indeks)$/.test(ev.target.id)) { ev.preventDefault(); ev.target.blur(); } });
  // F67: dijalog Uredi zaglavlje
  $('zagSacuvaj').onclick = sacuvajZaglavlje;
  $('zagOdustani').onclick = () => $('zaglavljeDlg').close();
  // drugi klik dvoklika (dijalog se otvorio na prvom) pada u dijalog van polja: fokus ostaje u polju za upis
  $('zaglavljeDlg').addEventListener('mousedown', (ev) => { if (!ev.target.closest('input, button, a, label')) ev.preventDefault(); });
  $('zaglavljeDlg').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); sacuvajZaglavlje(); } });
  /** List u stranu za stampu: SVG u #listZaStampu, @page A4 u orijentaciji, body.stampa sakriva studio. */
  function pripremiStampu() {
    const l = listStampe();
    $('listZaStampu').innerHTML = l.svg;
    let st = $('stranaStampe');
    if (!st) { st = document.createElement('style'); st.id = 'stranaStampe'; document.head.appendChild(st); }
    st.textContent = ST.stilStrane(ST_IZBOR.orijentacija, ST_IZBOR.format);
    document.body.classList.add('stampa');
    zapisi('stampa', { format: ST_IZBOR.format, razmera: l.n, fit: ST_IZBOR.fit, pomak: ST_IZBOR.centar ? null : ST_IZBOR.pomak, orijentacija: ST_IZBOR.orijentacija, jedinica: jedinica(), staje: l.staje, zaglavlje: ST_IZBOR.zaglavlje });
    return l;
  }
  function zavrsiStampu() { document.body.classList.remove('stampa'); }
  window.addEventListener('afterprint', zavrsiStampu);
  $('btnStampa').onclick = otvoriStampu;
  $('zatvoriStampu').onclick = () => stDlg.close();
  $('stampaj').onclick = () => {
    pripremiStampu(); stDlg.close();
    poruka(`Štampa ${ST_IZBOR.format} ${orijentacijaEn(ST_IZBOR.orijentacija)}, razmera ${ST.tekstRazmere(razmeraStampe())}. U prozoru za štampu: Paper size ${ST_IZBOR.format}, Orientation ${orijentacijaEn(ST_IZBOR.orijentacija)}, Scale 100 %, ne „Fit to page“.`);
    window.print();
  };
  /** Crtez kao DXF (isti kao crtez.dxf u .cadpack): student ga otvara u AutoCAD-u. */
  const slugImena = (t) => String(t || 'crtez').toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'crtez';
  function preuzmiDxf() {
    // F87: DXF za AutoCAD cuva sopstvene slojeve (ime, boja, tip linije) i LTSCALE; polilinija ide kao linije (R12)
    const t = PK.dxfCrteza({ ent: SLJ.razlozi(S.ent), indeks: CIST_CAD ? (S.ime || 'cadlab') : S.indeks, vezba: CIST_CAD ? S.projNaziv : S.vezba, ime: S.ime, jedinice: jedinica(), razmeraZaglavlja: S.v && S.v.razmeraZaglavlja,
      slojevi: SLJ.zaDxf(S), ltscale: S.ltscale || (K.razmeraNapomena(S) !== 1 ? K.razmeraNapomena(S) : null) });
    const ime = CIST_CAD
      ? `cadlab-${slugImena(S.projNaziv)}-${jedinica()}.dxf`
      : `cadlab-${(S.indeks.trim() || 'primer').replace(/[^\w-]+/g, '_')}-${S.vezba}.dxf`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'image/vnd.dxf' }));
    a.download = ime; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    zapisi('dxf', { bajtova: t.length, objekata: izlaz().length });
    poruka(`Sačuvano: ${ime}. U AutoCAD-u: OPEN, tip fajla DXF.`);
    return { ime, tekst: t };
  }
  on('preuzmiDxf', 'click', preuzmiDxf);
  on('stampaDxf', 'click', preuzmiDxf);

  // ------------------------------------------------------------ F88: Alati: ucenje (postepeno otkrivanje komandi po vezbama)
  /** Rezim se pamti u pregledacu. Ucenje: na traci su komande uvedene do nedelje ove vezbe (katalog/kurikulum.js) i
   *  komande same vezbe; nove u toj nedelji su oznacene. Kucati se moze svaka komanda (poruka kaze kad se uci). */
  const KLJUC_REZIMA = 'cadlab.alatiRezim', UVEK = ['UNDO', 'REDO', 'ZOOM', 'ERASE', 'LAYER'];
  let rezimAlata = localStorage.getItem(KLJUC_REZIMA) === 'svi' ? 'svi' : 'ucenje';
  /** Alati vezbe v u rezimu ucenje, ili null kad vezba trazi sve (slobodan crtez, zadatak za predaju, vezba van nedelja). */
  function alatiVezbe(v) {
    if (!v || v.slobodan || v.predaja) return null;
    const n = KUR.nedeljaVezbe(v.id) || (v.ravna ? 1 : 0);
    if (!n) return null;
    const uvedeno = KUR.NEDELJE.filter((x) => x.n <= n).flatMap((x) => x.uvodi);
    const dozvoljene = new Set([...uvedeno, ...(v.komande || []), ...UVEK]);
    const nove = new Set([...dozvoljene].filter((k) => KUR.nedeljaKomande(k) === n));
    return { n, dozvoljene, nove };
  }
  function primeniRezim() {
    ucenje = rezimAlata === 'ucenje' ? alatiVezbe(S.v) : null;
    traka.querySelectorAll('.alat[data-k]').forEach((b) => {
      b.hidden = !!ucenje && !ucenje.dozvoljene.has(b.dataset.k);
      b.classList.toggle('novo', !!ucenje && ucenje.nove.has(b.dataset.k));
    });
    traka.querySelectorAll('.panel-alata').forEach((p) => {
      const d = [...p.querySelectorAll('.alat[data-k]')];
      p.hidden = d.length > 0 && d.every((b) => b.hidden);
    });
    traka.querySelectorAll('[data-tab]').forEach((t) => { const p = traka.querySelector(`[data-panel="${t.dataset.tab}"]`); t.hidden = !!(p && p.hidden); });
    const izabran = traka.querySelector(`[data-panel="${traka.dataset.izabran}"]`);
    if (izabran && izabran.hidden) izaberiPanel('crtanje');
    const b = $('btnAlati'), t = $('trakaAlati');
    if (b) {
      b.setAttribute('aria-pressed', String(rezimAlata === 'ucenje'));
      b.textContent = rezimAlata === 'svi' ? 'Alati: svi' : ucenje ? `Alati: učenje · ${ucenje.n}. ned.` : 'Alati: učenje · sve';
    }
    if (t) {
      t.setAttribute('aria-pressed', String(rezimAlata === 'ucenje'));
      t.querySelector('.natpis').textContent = rezimAlata === 'svi' ? 'Svi alati' : ucenje ? `Učenje ${ucenje.n}.` : 'Učenje';
    }
    radiKom = undefined; osveziTraku();
  }
  const promeniRezim = () => {
    rezimAlata = rezimAlata === 'svi' ? 'ucenje' : 'svi';
    upisi(KLJUC_REZIMA, rezimAlata);
    primeniRezim();
    zapisi('alati-rezim', { vr: rezimAlata });
    poruka(rezimAlata === 'svi' ? 'Alati: svi. Na traci je svaka komanda Studija.' : ucenje ? `Alati: učenje. Na traci su komande do ${ucenje.n}. nedelje; nove su označene tačkom.` : 'Ova vežba koristi sve alate.');
  };
  on('btnAlati', 'click', promeniRezim);
  on('trakaAlati', 'click', promeniRezim);

  // ------------------------------------------------------------ F88: trening kucanja komandi
  const drilDlg = $('drilDlg'), KLJUC_DRILA = 'cadlab.dril.najbolje';
  let dril = null;
  function drilKrug() {
    dril = { pitanja: DR.krug(ucenje ? [...ucenje.dozvoljene] : null, 10, null, ucenje ? [...ucenje.nove] : []), i: 0, tacno: 0, pocetak: Date.now() };
    $('drilOdgovor').textContent = ''; $('drilOdgovor').className = 'dril-odgovor';
    drilPrikazi();
  }
  function drilPrikazi() {
    const q = dril.pitanja[dril.i], gotovo = !q;
    $('drilBroj').textContent = gotovo ? '' : `${dril.i + 1} / ${dril.pitanja.length}`;
    if (gotovo) {
      const sek = Math.round((Date.now() - dril.pocetak) / 1000);
      let staro = null; try { staro = JSON.parse(localStorage.getItem(KLJUC_DRILA) || 'null'); } catch (_) { staro = null; }
      const bolje = !staro || dril.tacno > staro.tacno || (dril.tacno === staro.tacno && sek < staro.sek);
      if (bolje) upisi(KLJUC_DRILA, JSON.stringify({ tacno: dril.tacno, ukupno: dril.pitanja.length, sek }));
      $('drilRadnja').textContent = `Krug je gotov: ${dril.tacno} / ${dril.pitanja.length} tačno za ${sek} s.`;
      $('drilRezultat').textContent = bolje ? 'Najbolji rezultat do sada na ovom uređaju.' : `Najbolje do sada: ${staro.tacno} / ${staro.ukupno} za ${staro.sek} s.`;
      zapisi('dril', { tacno: dril.tacno, ukupno: dril.pitanja.length, sek, rezim: rezimAlata });
      $('drilUnos').disabled = true; $('drilNovi').focus();
      return;
    }
    $('drilRadnja').textContent = q.radnja;
    $('drilRezultat').textContent = `Tačno do sada: ${dril.tacno}`;
    $('drilUnos').disabled = false; $('drilUnos').value = ''; $('drilUnos').focus();
  }
  if (drilDlg) {
    $('drilForma').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const q = dril && dril.pitanja[dril.i];
      if (!q) return;
      const r = DR.oceni(q, $('drilUnos').value);
      if (r.tacno) dril.tacno++;
      $('drilOdgovor').textContent = r.poruka; $('drilOdgovor').className = 'dril-odgovor ' + (r.tacno ? 'ok' : 'ne');
      dril.i++;
      drilPrikazi();
    });
    $('drilUnos').addEventListener('keydown', (ev) => { if (ev.key === ' ') { ev.preventDefault(); $('drilForma').requestSubmit(); } });
    $('drilNovi').addEventListener('click', drilKrug);
    $('zatvoriDril').addEventListener('click', () => drilDlg.close());
  }
  const otvoriDril = () => { if (!drilDlg) return; if (S.kom) prekiniKom(true); drilKrug(); if (!drilDlg.open) drilDlg.showModal(); $('drilUnos').focus(); };
  on('btnDril', 'click', otvoriDril);
  on('trakaDril', 'click', otvoriDril);

  // ------------------------------------------------------------ F88: traka gore na racunaru (kao Ribbon u AutoCAD-u)
  /** Na racunaru i tabletu traka sa alatima stoji ispod zaglavlja, a dole su istorija, komandna linija i statusna traka
   *  (OSNAP, ORTHO, GRID, DYN, pogledi), kao u AutoCAD-u. Na telefonu ostaje raspored F80 (traka dole, jezicci). */
  (function trakaGore() {
    const mq = matchMedia('(min-width: 761px) and (min-height: 501px)'), donje = document.querySelector('.donje'), radnoEl = document.querySelector('.radno');
    function rasporedi() {
      if (mq.matches) { if (traka.nextElementSibling !== radnoEl) document.body.insertBefore(traka, radnoEl); document.body.classList.add('traka-gore'); }
      else { if (traka.parentNode !== donje) donje.append(traka); document.body.classList.remove('traka-gore'); }
      requestAnimationFrame(() => { osveziPlatno(); crtaj(); });
    }
    if (mq.addEventListener) mq.addEventListener('change', rasporedi); else mq.addListener(rasporedi);
    rasporedi();
  })();

  // ------------------------------------------------------------ start
  /** Platno se ponovo meri cim mu se velicina promeni, ma sta bio uzrok; crta se odmah, u istom okviru (bez treptaja). */
  const osveziPlatno = () => { if (meraJeStara()) { velicina(); okvirCrtanja(); } };
  if (window.ResizeObserver) new ResizeObserver(osveziPlatno).observe(platno);
  /** Tastatura telefona smanjuje vidljivi deo strane (visualViewport), a ne samu stranu: studio se zato smesta
   *  u vidljivi deo (--vvh, --vvt u studio.css). Dok se kuca u komandnu liniju, zaglavlje i prekidaci se sklanjaju
   *  (body.tastatura), pa iznad tastature ostaju platno, upit, polje za kucanje i alati. */
  let najvisa = 0, sirinaMere = 0;
  function vidljivo() {
    const v = window.visualViewport, koren = document.documentElement;
    if (v && v.scale > 1.01) return;   // stranica je uvecana prstima (pristupacnost): raspored se ne dira
    const h = Math.round(v ? v.height : window.innerHeight), t = Math.max(0, Math.round(v ? v.offsetTop : 0));
    if (!h) return;
    koren.style.setProperty('--vvh', h + 'px'); koren.style.setProperty('--vvt', t + 'px');
    if (window.innerWidth !== sirinaMere) { sirinaMere = window.innerWidth; najvisa = 0; }   // okretanje ekrana: nova mera
    najvisa = Math.max(najvisa, h);
    // samo telefon i tablet (glavni pokazivac je prst) i samo dok je fokus u komandnoj liniji
    document.body.classList.toggle('tastatura', matchMedia('(pointer: coarse)').matches && [unos, dA, dB].includes(document.activeElement) && najvisa - h > 120);
    if (S.v) osveziPlatno();   // pre ucitane vezbe nema sta da se crta
    if (jeCistCad(S.v) && S.dodir && uDynu() && S.kom) uVidno(M.oslonac());
  }
  window.addEventListener('resize', () => {
    vidljivo(); primeniZapamcenu();
    if (uvDlg && uvDlg.open) uvPocetak();   // okretanje telefona ili nova velicina prozora: crtez se ponovo smesta
    osveziPlatno(); crtaj();
  });
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', vidljivo); window.visualViewport.addEventListener('scroll', vidljivo); }
  unos.addEventListener('focus', vidljivo); unos.addEventListener('blur', vidljivo);
  vidljivo();
  // ------------------------------------------------------------ F80: telefon uspravno — platno što veće
  /** Zaglavlje je jedan red, ostalo je u meniju ☰; red prekidača (pogledi, OSNAP, ORTHO, GRID, DYN, ⛶) stoji preko
   *  platna; komandna linija se otvara dugmetom ⌨ ili kucanjem; ⛶ sklanja zaglavlje i traži ceo ekran. CSS: studio.css F80. */
  (function telefonUspravno() {
    const mq = matchMedia('(max-width: 760px) and (min-height: 501px)'), body = document.body;
    const zaglavlje = $('traka'), btnMeni = $('btnMeni'), btnPuno = $('btnPuno');
    const prek = document.querySelector('.prekidaci'), donje = document.querySelector('.donje'), okvir = document.querySelector('.platno-okvir');
    function meni(otvori) {
      body.classList.toggle('meni', !!otvori);
      btnMeni.setAttribute('aria-expanded', String(!!otvori));
      btnMeni.textContent = otvori ? '×' : '☰';
      if (otvori) osveziMobiIndeks();
    }
    function puno(da) {
      body.classList.toggle('puno', !!da);
      btnPuno.setAttribute('aria-pressed', String(!!da));
      const fs = document.fullscreenElement, koren = document.documentElement;
      try {
        if (da && !fs && koren.requestFullscreen) koren.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        else if (!da && fs && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch (e) { /* pregledač bez celog ekrana (iPhone): ostaje samo sklonjeno zaglavlje */ }
    }
    function rasporedi() {
      if (mq.matches) { if (prek.parentNode !== okvir) okvir.append(prek); return; }
      if (prek.parentNode !== donje) donje.prepend(prek);
      meni(false); if (body.classList.contains('puno')) puno(false);
    }
    btnMeni.addEventListener('click', () => meni(!body.classList.contains('meni')));
    btnPuno.addEventListener('click', () => puno(!body.classList.contains('puno')));
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && body.classList.contains('puno')) puno(false); });
    zaglavlje.addEventListener('click', (ev) => {
      const b = ev.target.closest('button, a');
      if (!b || b === btnMeni || b.dataset.jezik) return;
      if (b.id === 'mobiIndeks') { meni(true); inIndeks.focus(); inIndeks.select(); return; }
      meni(false);   // izabrana stavka menija (dijalog, Proveri, Predaja): meni se sklanja
    });
    // dodir van otvorenog menija samo zatvara meni (ne crta po platnu i ne pokreće alat)
    let progutaj = false;
    document.addEventListener('pointerdown', (ev) => {
      progutaj = false;
      if (!body.classList.contains('meni') || zaglavlje.contains(ev.target) || ev.target.closest('dialog, .oblacic')) return;
      meni(false); progutaj = true; ev.preventDefault(); ev.stopPropagation();
    }, true);
    document.addEventListener('click', (ev) => { if (progutaj) { progutaj = false; ev.preventDefault(); ev.stopPropagation(); } }, true);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && body.classList.contains('meni')) meni(false); }, true);
    $('btnTastatura').addEventListener('pointerdown', (ev) => ev.preventDefault());   // fokus ostaje gde jeste do klika
    $('btnTastatura').addEventListener('click', () => { body.classList.add('kucanje'); unos.focus(); });
    unos.addEventListener('blur', () => { if (!unos.value) body.classList.remove('kucanje'); });
    if (inIndeks) inIndeks.addEventListener('input', osveziMobiIndeks);
    if (mq.addEventListener) mq.addEventListener('change', rasporedi); else mq.addListener(rasporedi);
    rasporedi();
  })();

  // ------------------------------------------------------------ K1/K2: projekti, .cadlab.json i .dxf uvoz u cistom CAD-u
  function prebaciProjekat(id) {
    if (!CIST_CAD) return null;
    const p = PR.postaviAktivni(localStorage, id);
    if (!p) return null;
    S.projId = p.id; S.projNaziv = p.naziv;
    S.vezba = p.jedinica === 'mm' ? 'SLOBODNO' : 'SLOBODNO-CM';
    ucitajVezbu(); zumSve();
    if (jeOtvoren('projektiDlg')) osveziProjektiListu();
    return p;
  }
  function osveziProjektiListu() {
    const d = $('projektiDlg');
    if (!d) return;
    if ($('projSacuvajJson')) $('projSacuvajJson').hidden = false;
    if ($('projUvezi')) $('projUvezi').hidden = false;
    const nm = $('projIme');
    if (nm) nm.value = S.projNaziv || 'Slobodan crtež';
    d.querySelectorAll('[data-jed]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.jed === jedinica())));
    const lst = $('projLista');
    if (!lst) return;
    const reg = PR.spisak(localStorage);
    const vise = reg.spisak.length > 1;
    lst.innerHTML = reg.spisak.map((s) => `<li class="proj-stavka${s.id === S.projId ? ' aktivan' : ''}">`
      + `<button type="button" class="proj-stavka-info" data-proj-otvori="${bezHtml(s.id)}"><strong>${bezHtml(s.naziv)}</strong><small>${bezHtml(s.jedinica)} · ${s.brObjekata} obj.</small></button>`
      + `<span class="proj-stavka-akcije"><button type="button" class="dugme malo" data-proj-dup="${bezHtml(s.id)}">Dupliraj</button>`
      + (vise ? `<button type="button" class="dugme malo" data-proj-obrisi="${bezHtml(s.id)}">Obriši</button>` : '')
      + `</span></li>`).join('');
    lst.querySelectorAll('[data-proj-otvori]').forEach((b) => b.addEventListener('click', () => { prebaciProjekat(b.dataset.projOtvori); d.close(); }));
    lst.querySelectorAll('[data-proj-dup]').forEach((b) => b.addEventListener('click', () => {
      sacuvajCrtez();
      const k = PR.duplirajProjekat(localStorage, b.dataset.projDup);
      if (k) prebaciProjekat(k.id);
    }));
    lst.querySelectorAll('[data-proj-obrisi]').forEach((b) => b.addEventListener('click', () => {
      const s = reg.spisak.find((x) => x.id === b.dataset.projObrisi);
      if (s && s.brObjekata && !confirm(`Obrisati crtež „${s.naziv}“ (${s.brObjekata} obj.)?`)) return;
      const r = PR.obrisiProjekat(localStorage, b.dataset.projObrisi);
      if (r.ok) { if (b.dataset.projObrisi === S.projId) prebaciProjekat(r.aktivan); else osveziProjektiListu(); }
    }));
  }
  function otvoriProjekte() {
    const d = $('projektiDlg');
    if (!d) return;
    if (CIST_CAD) sacuvajCrtez();
    osveziProjektiListu();
    if (!d.open) d.showModal();
  }
  function izveziJsonCrtez() {
    const txt = PR.serijalizuj({
      naziv: S.projNaziv, jedinica: jedinica(), ent: S.ent, nextId: S.nextId, ime: S.ime,
      slojevi: S.slojevi, ltscale: S.ltscale, dimstil: S.dimstil, beleske: S.beleske, utisak: S.utisak,
    }, true);
    const ime = `${slugImena(S.projNaziv)}.cadlab.json`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    a.download = ime; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    poruka(`Sačuvano: ${ime} (${S.ent.length} obj., bez gubitka polilinija, slojeva i šrafura).`);
    return { ime, tekst: txt };
  }
  function uveziTekstCrtez(imeFajla, tekst) {
    const r = PR.otvoriFajl(imeFajla, tekst);
    if (!r.ok) { poruka(r.greska); return r; }
    sacuvajCrtez();
    const p = PR.noviProjekat(localStorage, r.podaci);
    prebaciProjekat(p.id);
    const d = $('projektiDlg'); if (d && d.open) d.close();
    const nap = r.upozorenja && r.upozorenja.length ? ' · ' + r.upozorenja.slice(0, 2).join('; ') : '';
    poruka(`Uvezeno „${p.naziv}“: ${p.ent.length} objekata (${p.jedinica})${nap}`);
    return { ok: true, id: p.id, podaci: p, upozorenja: r.upozorenja };
  }
  on('btnProjekti', 'click', otvoriProjekte);
  on('zatvoriProjekte', 'click', () => { const d = $('projektiDlg'); if (d && d.open) d.close(); });
  on('projPreuzmiDxf', 'click', () => { preuzmiDxf(); });
  on('projSacuvajJson', 'click', izveziJsonCrtez);
  on('projUvezi', 'click', () => { const f = $('projFajl'); if (f) { f.value = ''; f.click(); } });
  on('projFajl', 'change', () => {
    const fajl = $('projFajl').files && $('projFajl').files[0];
    if (!fajl) return;
    if (fajl.size > PR.NAJVECI_FAJL) { poruka('Fajl je prevelik za otvaranje (granica 8 MB).'); return; }
    const rd = new FileReader();
    rd.onload = () => uveziTekstCrtez(fajl.name, String(rd.result || ''));
    rd.onerror = () => poruka('Fajl nije pročitan.');
    rd.readAsText(fajl);
  });
  on('projNovi', 'click', () => {
    if (CIST_CAD) {
      sacuvajCrtez();
      const p = PR.noviProjekat(localStorage, { jedinica: jedinica() });
      prebaciProjekat(p.id);
      const d = $('projektiDlg'); if (d && d.open) d.close();
      poruka(`Nov prazan crtež: „${p.naziv}“ (${p.jedinica}). Prethodni crteži ostaju sačuvani u listi.`);
      return;
    }
    if (S.ent.length && !confirm('Obrisati trenutni crtež i započeti nov prazan crtež?')) return;
    M.snimak(); S.ent = []; S.beleske = []; S.slojevi = SLJ.prazno(); S.ltscale = null; S.dimstil = null;
    M.posle('novi-crtez', {}); osveziSlojeve(); crtaj();
    const d = $('projektiDlg'); if (d && d.open) d.close();
  });
  on('projIme', 'change', () => {
    const t = ($('projIme').value || '').trim().slice(0, 60) || 'Slobodan crtež';
    S.projNaziv = CIST_CAD && S.projId ? (PR.preimenujProjekat(localStorage, S.projId, t) || t) : t;
    osveziBtnProjekti(); osveziProjektiListu();
  });
  if ($('projektiDlg')) {
    $('projektiDlg').querySelectorAll('[data-jed]').forEach((b) => b.addEventListener('click', () => {
      const nova = b.dataset.jed === 'mm' ? 'SLOBODNO' : 'SLOBODNO-CM';
      if (S.vezba === nova) return;
      S.vezba = nova;
      if (CIST_CAD) {
        S.v = SLB.SLOBODNI.find((x) => x.id === nova) || S.v;
        upisi('cadlab.cad.jedinica', b.dataset.jed);
        sacuvajCrtez(); osveziBtnProjekti(); osveziProjektiListu(); crtaj();
        poruka(`Jedinica crteža promenjena u ${b.dataset.jed}.`);
      } else {
        ucitajVezbu();
        $('projektiDlg').querySelectorAll('[data-jed]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.jed === jedinica())));
      }
    }));
  }

  // ------------------------------------------------------------ K3: Feedback beleske u cistom CAD-u
  let uredjujeBel = null, novaTackaBel = null, belKontekstObj = '';
  function osveziFeedback() {
    if (!CIST_CAD) return;
    const belBtn = $('btnBeleska'), fbBtn = $('btnFb'), tog = $('btnFbPrikazi'), br = $('fbBroj');
    if (belBtn) { belBtn.hidden = !S.prikaziFb; belBtn.classList.toggle('aktivno', !!S.beleskaMod); }
    if (fbBtn) fbBtn.hidden = !S.prikaziFb;
    if (br) br.textContent = String((S.beleske || []).length);
    if (tog) {
      tog.hidden = false;
      tog.setAttribute('aria-pressed', String(!!S.prikaziFb));
      tog.textContent = S.prikaziFb ? 'Beleške: uključene' : 'Beleške: isključene';
    }
  }
  function pogodiBelesku(qPx) {
    if (!CIST_CAD || !Array.isArray(S.beleske)) return null;
    for (let i = S.beleske.length - 1; i >= 0; i--) {
      const e = uEkran(S.beleske[i]);
      if (Math.hypot(e.x - qPx.x, e.y - qPx.y) <= 18) return S.beleske[i];
    }
    return null;
  }
  function dodajBeleskuNa(p) {
    const pog = MJ.pogodak(S.ent, p, 18 / S.view.s);
    belKontekstObj = pog && pog.e ? MJ.opisObjekta(pog.e) : '';
    uredjujeBel = null; novaTackaBel = { x: +p.x.toFixed(2), y: +p.y.toFixed(2) };
    otvoriBelDijalog(novaTackaBel, belKontekstObj, '', false);
  }
  function otvoriBelesku(b) {
    uredjujeBel = b; novaTackaBel = { x: b.x, y: b.y }; belKontekstObj = b.kontekst || '';
    otvoriBelDijalog(b, b.kontekst || '', b.tekst || '', true);
  }
  function otvoriBelDijalog(p, kontekst, tekst, postoji) {
    const d = $('belDlg'); if (!d) return;
    $('belNaslov').textContent = postoji ? 'Uredi belešku' : 'Nova beleška na crtežu';
    $('belKontekst').textContent = `Tačka (${p.x.toFixed(1)}, ${p.y.toFixed(1)} ${jedinica()})${kontekst ? ' · ' + kontekst : ''}`;
    $('belTekst').value = tekst;
    $('belObrisi').hidden = !postoji;
    d.showModal();
    $('belTekst').focus();
  }
  on('btnBeleska', 'click', () => {
    if (!CIST_CAD) return;
    if (S.kom) prekiniKom(true);
    S.beleskaMod = !S.beleskaMod;
    osveziFeedback();
    poruka(S.beleskaMod ? 'Dodirni mesto ili objekat na crtežu za žutu belešku (Esc otkazuje).' : 'Beleška otkazana.');
  });
  on('belOtkazi', 'click', () => { const d = $('belDlg'); if (d && d.open) d.close(); });
  on('belSacuvaj', 'click', () => {
    const tekst = ($('belTekst').value || '').trim().slice(0, 500);
    if (!tekst) { $('belTekst').focus(); return; }
    if (!Array.isArray(S.beleske)) S.beleske = [];
    if (uredjujeBel) { uredjujeBel.tekst = tekst; }
    else if (novaTackaBel) {
      S.beleske.push({
        id: 'b' + Date.now().toString(36), x: novaTackaBel.x, y: novaTackaBel.y,
        tekst, ...(belKontekstObj ? { kontekst: belKontekstObj } : {}), vreme: new Date().toISOString(),
      });
    }
    sacuvajCrtez(); osveziFeedback(); crtaj();
    $('belDlg').close();
    poruka('Beleška je sačuvana na crtežu.');
  });
  on('belObrisi', 'click', () => {
    if (uredjujeBel && Array.isArray(S.beleske)) S.beleske = S.beleske.filter((x) => x !== uredjujeBel);
    sacuvajCrtez(); osveziFeedback(); crtaj();
    $('belDlg').close();
  });
  function fbPaketObj() {
    const beleske = (S.beleske || []).map((b, i) => ({
      n: i + 1, tekst: b.tekst, p: { x: b.x, y: b.y }, alat: b.alat || '', objekat: b.kontekst || '', vreme: b.vreme || '',
    }));
    const pk = MJ.paket({
      verzija: VERZIJA, utisak: S.utisak || '', beleske, entities: S.ent,
      prekidaci: { osnap: S.osnap, ortho: S.ortho, mreza: S.grid, snap: S.gridSnap, korak: S.korak, modovi: S.osnapModovi },
      uredjaj: { ekran: `${window.innerWidth}x${window.innerHeight}`, dodir: !!S.dodir, pregledac: navigator.userAgent.slice(0, 80) },
      dnevnik: (S.dnevnikKad || []).slice(-MJ.DNEVNIK_MAX),
    });
    return { pk, tekst: MJ.tekstPaketa(pk) };
  }
  function otvoriFeedbackDlg() {
    const d = $('fbDlg'); if (!d) return;
    $('fbUtisak').value = S.utisak || '';
    const lst = $('fbLista'), bel = S.beleske || [];
    lst.innerHTML = !bel.length
      ? '<p class="sitno">Još nema beleški. Dodirni „Beleška“, pa mesto na crtežu.</p>'
      : bel.map((b, i) => `<div class="fb-stavka"><div><b>#${i + 1}</b> ${bezHtml(b.tekst)}<small>(${b.x.toFixed(1)}, ${b.y.toFixed(1)} ${jedinica()})${b.kontekst ? ' · ' + bezHtml(b.kontekst) : ''}</small></div>`
        + `<span class="proj-stavka-akcije"><button type="button" class="dugme malo" data-fb-idi="${i}" title="Prikaži na platnu">📍</button><button type="button" class="dugme malo" data-fb-uredi="${i}" title="Uredi belešku">✎</button></span></div>`).join('');
    lst.querySelectorAll('[data-fb-idi]').forEach((btn) => btn.addEventListener('click', () => {
      const b = S.beleske[Number(btn.dataset.fbIdi)];
      if (!b) return;
      S.view.vx = b.x; S.view.vy = b.y;
      d.close(); crtaj();
    }));
    lst.querySelectorAll('[data-fb-uredi]').forEach((btn) => btn.addEventListener('click', () => {
      const b = S.beleske[Number(btn.dataset.fbUredi)];
      if (!b) return;
      d.close(); otvoriBelesku(b);
    }));
    if (!d.open) d.showModal();
  }
  on('btnFb', 'click', otvoriFeedbackDlg);
  on('zatvoriFb', 'click', () => { const d = $('fbDlg'); if (d && d.open) d.close(); });
  on('fbUtisak', 'change', () => { S.utisak = ($('fbUtisak').value || '').trim().slice(0, 500); sacuvajCrtez(); });
  on('fbPreuzmi', 'click', () => {
    const { pk } = fbPaketObj();
    const ime = `cadlab-feedback-${slugImena(S.projNaziv)}.json`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(pk, null, 2)], { type: 'application/json' }));
    a.download = ime; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    poruka(`Preuzet Feedback paket: ${ime}`);
  });
  on('fbKopiraj', 'click', async () => {
    const { tekst } = fbPaketObj();
    try { await navigator.clipboard.writeText(tekst); poruka('Feedback tekst je kopiran.'); }
    catch (_) { poruka('Kopiranje nije dozvoljeno — koristi „Preuzmi .json“.'); }
  });
  on('fbPosalji', 'click', async () => {
    const { pk, tekst } = fbPaketObj();
    if (navigator.share) {
      try { await navigator.share({ title: `CadLab feedback · ${S.projNaziv}`, text: tekst }); poruka('Feedback podeljen.'); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(tekst); } catch (_) {}
    const ime = `cadlab-feedback-${slugImena(S.projNaziv)}.json`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(pk, null, 2)], { type: 'application/json' }));
    a.download = ime; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    poruka(`Feedback tekst kopiran i paket ${ime} preuzet za Svemir.`);
  });
  on('fbOcisti', 'click', () => {
    if (!((S.beleske && S.beleske.length) || S.utisak)) return;
    if (!confirm('Obrisati sve beleške sa ovog crteža?')) return;
    S.beleske = []; S.utisak = '';
    sacuvajCrtez(); osveziFeedback(); otvoriFeedbackDlg(); crtaj();
  });
  on('btnFbPrikazi', 'click', () => {
    S.prikaziFb = !S.prikaziFb;
    upisi('cadlab.cad.prikaziFeedback', S.prikaziFb ? '1' : '0');
    if (!S.prikaziFb) S.beleskaMod = false;
    osveziFeedback(); crtaj();
    poruka(S.prikaziFb ? 'Dugmad za beleške su prikazana.' : 'Dugmad za beleške su skrivena (čist CAD bez viška kontrola).');
  });
  osveziFeedback();

  if (matchMedia(MALI_EKRAN).matches && panel) { panel.hidden = true; if (rucica) rucica.hidden = true; if ($('btnZadatak')) $('btnZadatak').setAttribute('aria-pressed', 'false'); }
  primeniZapamcenu();   // F58: zapamcena sirina panela
  // link/QR moze da nosi indeks i vezbu: index.html?indeks=2024/0123&vezba=V05
  const q = new URLSearchParams(location.search);
  // lokalno (fajl ili localhost): samoproba i ?api= za probu predaje; mora pre posaljiIzReda() ispod (TDZ)
  const LOKALNO = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (q.get('indeks')) S.indeks = q.get('indeks').trim();
  // F51: ?jezik=sr|sren|en (link sa table moze da zada jezik interfejsa)
  if (J.JEZICI.includes(q.get('jezik'))) S.jezik = q.get('jezik');
  osveziNatpise();
  if (q.get('vezba') && SVE.some((v) => v.id === q.get('vezba').toUpperCase())) S.vezba = q.get('vezba').toUpperCase();
  if (inIndeks) inIndeks.value = S.indeks; if (selV) selV.value = S.vezba;
  velicina(); ucitajVezbu(); osveziUpit(); osveziPrijavu(); if (!CIST_CAD) posaljiIzReda();
  if (q.get('kopija') === '1') poruka(`Ovo je ${S.vezba} u drugom prozoru, za kopiranje u Zadatak 2: izaberi osnovu okvirom, pritisni Ctrl+C, pa u prozoru Zadatka 2 pritisni Ctrl+V. Ovde ništa ne moraš da menjaš ni da šalješ.`);   // F92
  // F42: red se salje cim veza proradi, ne tek pri sledecem otvaranju studija
  if (!CIST_CAD) {
    window.addEventListener('online', () => { pokusajReda = 0; clearTimeout(satReda); satReda = setTimeout(posaljiIzReda, 1000); });
    window.addEventListener('offline', osveziRed);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { pokusajReda = 0; posaljiIzReda(); } });
    window.addEventListener('pageshow', (e) => { if (e.persisted) { osveziPrijavu(); pokusajReda = 0; posaljiIzReda(); } });
  }
  // ulaz za automatske provere (headless): window.cadlabStudio
  window.cadlabStudio = { S, VERZIJA, CIST_CAD, jeCistCad, izaberiPanel, otvoriZaglavlje, sacuvajZaglavlje, upisiIndeks, zaglavljeNa, kucaTekst, stampa: { otvori: otvoriStampu, format: postaviFormat, list: listStampe, pripremi: pripremiStampu, zavrsi: zavrsiStampu, izbor: ST_IZBOR, osvezi: osveziStampu, zaglavlje: postaviZaglavljeLista }, preuzmiDxf, postaviJezik, izborKlik, klikSloja, klikPogleda, osveziKorake, postaviSirinu, primeniZapamcenu, uvecanje: () => ({ otvoren: jeOtvoren('uvecanjeDlg'), ...uv, okvir: uvO }), biraSada: () => M.biraSada(), uProzoruSada: (p) => M.uProzoruSada(p), pogresanSloj: () => G.pogresanSloj(S.ocekivano, predato()), vidljivo, potpisCrteza, potpisCrtezaStari, potpisCrtezaBezRazmereKota, istiPotpis, uklopiUzKarticu, prikaziPotvrdu, zumOkvir, zumSve, ocistiProveru, crtezIzmenjen, ponisti, razlika: () => S.proveraRazlika, predaj, tacka, pokreni, predato, paket, kljuc, okvirCrtanja, zaglavlje: () => zaglavljeStudija(), pregled: (p) => M.pregled(p, okvirPogleda(S.view, W() / 2, H() / 2, W(), H())), prozor: (p) => M.prozor(p), oceni: () => G.oceni(S.ocekivano, predato()), oceniKote: () => PK.oceniKoteStudija(zaOcenu(), S.vezba, S.indeks), slojevi: { otvori: () => otvoriSlojeve(), osvezi: () => osveziSlojeve() }, snap: { otvori: otvoriSnapDlg, osvezi: osveziPrekidace }, projekti: { otvori: otvoriProjekte, osveziNaziv: osveziBtnProjekti, prebaci: prebaciProjekat, uveziTekst: uveziTekstCrtez, izveziJson: izveziJsonCrtez, spisak: () => PR.spisak(localStorage) }, feedback: { osvezi: osveziFeedback, dodajNa: dodajBeleskuNa, otvoriDlg: otvoriFeedbackDlg, paket: fbPaketObj }, ponovi, desniKlik, alati: { rezim: () => rezimAlata, ucenje: () => ucenje, primeni: primeniRezim }, dril: { krug: drilKrug, stanje: () => dril }, upisiIme, otvoriUredjivac, poljeNaEkranu, poljeZaglavljaNa, psvtKljuc: kljucPsvt, psvtStanje, psvtOceni, nedelja0ZaPaket, posaljiProfesoru, posaljiPrilog, prazanCrtez, poslednjiPrilog, prijavaStudija, posaljiIzReda, osveziRed, stavkeReda, otvoriPodloguUProzoru, precicaOstave, osvezi, crtaj, ucitajVezbu, sacuvajCrtez, ucitajCrtez, poruka, osveziSlojeve };
  // samoproba sama otkuca resenje vezbe: ucitava se samo lokalno (fajl ili localhost), nikad sa javne adrese
  if (LOKALNO && /[?&]proba=1/.test(location.search)) { const sc = document.createElement('script'); sc.src = 'proba.js'; document.body.appendChild(sc); }
})();
