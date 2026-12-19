/* cad-lab · stranica ulaza: QR kod tima (isti kao za Urbani zurnal) + indeks -> token Studija za „Pošalji profesoru“.
 * Logika razgovora sa serverom je u predaja/slanje.js (isti modul testira Node); ovde su samo stranica i slika QR-a. */
(function () {
  'use strict';
  const SL = window.cadlab.require('predaja/slanje.js');
  const $ = (id) => document.getElementById(id);
  const LOKALNO = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const q = new URLSearchParams(location.search);
  const f = (u, o) => window.fetch(u, o);
  let API = '';
  let qr = null;

  async function adresa() {
    if (!API) API = await SL.adresaServera(f, { api: q.get('api') || '', lokalno: LOKALNO });
    return API;
  }
  function status(el, tekst, vrsta) { el.textContent = tekst; el.className = 'status' + (vrsta ? ' ' + vrsta : ''); }
  function procitajPrijavu() { try { return JSON.parse(localStorage.getItem(SL.KLJUC_PRIJAVE) || 'null'); } catch { return null; } }
  const enc = (x) => encodeURIComponent(x).replace(/%2F/gi, '/');
  const linkStudija = (indeks) => './?indeks=' + enc(indeks) + (q.get('vezba') ? '&vezba=' + enc(q.get('vezba')) : '') + (LOKALNO && q.get('api') ? '&api=' + enc(q.get('api')) : '');

  function prikaziPrijavu() {
    const p = procitajPrijavu();
    $('vecPrijavljen').hidden = !p;
    $('z1Otvori').href = './?' + (p ? 'indeks=' + enc(p.indeks) + '&' : '') + 'vezba=V21';   // F74: Zadatak 1 pod indeksom prijave
    $('z2Otvori').href = './?' + (p ? 'indeks=' + enc(p.indeks) + '&' : '') + 'vezba=V22';   // F96: Zadatak 2 pod indeksom prijave
    if (!p) return;
    $('prijavaOpis').textContent = `Tim ${p.tim} · indeks ${p.indeks}. Predaje iz studija na ovom uređaju idu profesoru pod ovim indeksom.`;
    $('nastavi').href = linkStudija(p.indeks);
  }
  $('odjava').onclick = () => { localStorage.removeItem(SL.KLJUC_PRIJAVE); prikaziPrijavu(); status($('qrStatus'), 'Odjavljen si na ovom uređaju.', ''); };

  function postaviQr(par) {
    qr = par;
    status($('qrStatus'), `QR kod tima ${par.tim} je prepoznat.`, 'dobro');
    $('korak2').hidden = false;
    $('indeks').focus();
  }

  // Slika do 1200 px (PNG): ista priprema kao u Urbanom zurnalu, da server ne cita fotografiju od 12 MP.
  async function manjaSlika(fajl) {
    const url = URL.createObjectURL(fajl);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const maks = 1200;
      let w = img.naturalWidth || 800, h = img.naturalHeight || 800;
      if (w > maks || h > maks) { if (w >= h) { h = Math.round(h * maks / w); w = maks; } else { w = Math.round(w * maks / h); h = maks; } }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return (await new Promise((r) => c.toBlob(r, 'image/png'))) || fajl;
    } catch { return fajl; } finally { URL.revokeObjectURL(url); }
  }

  async function procitajSliku(fajl) {
    if (!fajl) return;
    status($('qrStatus'), 'Čitam QR kod…', '');
    // 1) u samom pregledacu (Android Chrome, macOS); 2) server Urbanog zurnala (iPhone Safari, Windows)
    if (typeof window.BarcodeDetector === 'function') {
      try {
        const bmp = await createImageBitmap(fajl);
        try {
          for (const k of await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp)) {
            const par = SL.izvuciQr(k.rawValue);
            if (par) return postaviQr(par);
          }
        } finally { if (bmp.close) bmp.close(); }
      } catch {}
    }
    try {
      const slika = await manjaSlika(fajl);
      const citaj = async () => {
        const t0 = Date.now();
        const r = await f((await adresa()) + '/api/procitaj-qr', { method: 'POST', headers: { 'Content-Type': slika.type || 'image/png' }, body: slika });
        return { r, j: await r.json().catch(() => null), ms: Date.now() - t0 };
      };
      let { r, j, ms } = await citaj();
      // Server cita QR Python programom; prvo pokretanje posle pauze moze preci rok servera (8 s) i vratiti 422 iako je
      // slika dobra (izmereno 06.12.2026: 8,6 s hladno, 0,2 s toplo). Spor odgovor 422 = istek roka -> jos jedan pokusaj.
      if (r.status === 422 && ms > 6000) {
        status($('qrStatus'), 'Prvo čitanje traje duže, pokušavam još jednom…', '');
        ({ r, j } = await citaj());
      }
      if (r.ok && j && j.ok && j.tim && j.kod) return postaviQr({ tim: j.tim, kod: j.kod });
      status($('qrStatus'), (j && j.poruka) || 'QR kod tima nije prepoznat na slici. Probaj jasniju sliku, bliže i bez odsjaja.', 'lose');
    } catch (e) {
      status($('qrStatus'), e && e.kod === 'BEZ_ADRESE' ? e.message : 'QR kod nije prepoznat, a server za čitanje nije dostupan. Nalepi link iz QR koda (ispod).', 'lose');
    }
  }
  $('qrFajl').onchange = (e) => { procitajSliku(e.target.files && e.target.files[0]); e.target.value = ''; };
  $('qrPrimeni').onclick = () => {
    const par = SL.izvuciQr($('qrTekst').value);
    if (par) postaviQr(par); else status($('qrStatus'), 'U tekstu nema koda tima. Treba link oblika …/#T05-… iz QR koda.', 'lose');
  };

  $('korak2').onsubmit = async (e) => {
    e.preventDefault();
    const indeks = $('indeks').value.trim().replace(/\s+/g, ' ');
    if (!qr) { status($('ulazStatus'), 'Prvo učitaj QR kod tima.', 'lose'); return; }
    if (!indeks || SL.kljucIndeksa(indeks) === 'primer') { status($('ulazStatus'), 'Upiši svoj broj indeksa.', 'lose'); return; }
    $('udji').disabled = true;
    status($('ulazStatus'), 'Prijavljujem…', '');
    try {
      const r = await SL.ulaz(f, await adresa(), { tim: qr.tim, kod: qr.kod, indeks });
      localStorage.setItem(SL.KLJUC_PRIJAVE, JSON.stringify({ tim: r.tim, indeks: r.indeks, token: r.token, u_timu: r.u_timu, vreme: new Date().toISOString() }));
      localStorage.setItem('cadlab.indeks', r.indeks);
      status($('ulazStatus'), r.u_timu === false
        ? `Prijavljen si (tim ${r.tim}). Indeks ${r.indeks} nije na spisku tog tima; predaje se primaju, a profesor će proveriti.`
        : `Prijavljen si: tim ${r.tim}, indeks ${r.indeks}. Otvaram studio…`, r.u_timu === false ? '' : 'dobro');
      setTimeout(() => { location.href = linkStudija(r.indeks); }, r.u_timu === false ? 2600 : 700);
    } catch (err) {
      status($('ulazStatus'), err.message || 'Prijava nije uspela.', 'lose');
    } finally {
      $('udji').disabled = false;
    }
  };

  // QR moze da stigne i u linku (ulaz.html#T05-KOD); kod se odmah uklanja iz adrese
  const izLinka = SL.izvuciQr(location.hash);
  if (izLinka) { history.replaceState(null, '', location.pathname + location.search); postaviQr(izLinka); }
  const poznat = q.get('indeks') || localStorage.getItem('cadlab.indeks') || '';
  if (poznat && SL.kljucIndeksa(poznat) !== 'primer') $('indeks').value = poznat;
  prikaziPrijavu();
  window.cadlabUlaz = { postaviQr, procitajPrijavu };
})();
