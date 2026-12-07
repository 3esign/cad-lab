# cad-lab

Trenažer tehničkog crtanja u pregledaču: dobiješ telo u tri projekcije i precrtavaš ga AutoCAD komandama, na telefonu ili laptopu. Napravljen je za završni AutoCAD deo predmeta *Computing Basics* na Fakultetu za graditeljski menadžment (FGM, Univerzitet „Union – Nikola Tesla“, Beograd), kao priprema za rad u pravom AutoCAD-u.

Nema instalacije, naloga ni servera: studio je obična stranica, a crtež i dnevnik rada ostaju u tvom pregledaču.

## Za studente

1. Otvori studio (`studio/index.html`, ili javnu adresu koju dobiješ od profesora).
2. Upiši svoj **broj indeksa** gore levo. Mere zadatka se računaju iz indeksa, pa svako ima svoje.
3. Izaberi vežbu, pogledaj **Zadatak** i crtaj: komande se kucaju kao u AutoCAD-u (`L`, `REC`, `C`, `O`, `TR`, `F`, `CHA`, `M`, `CO`, `MI`, `AR`, `XL`, kote i ose), razmak je Enter, `F3` je OSNAP, `F8` je ORTHO.
4. **Proveri** odmah pokazuje šta je tačno, šta fali i šta je višak.
5. **Predaja → Pošalji profesoru** šalje crtež direktno profesoru, uz potvrdu prijema (broj i vreme). Prvi put se prijaviš dugmetom **Prijava** (`studio/ulaz.html`): učitaš sliku QR koda svog tima, istog kao za Urbani žurnal, i upišeš indeks. **Preuzmi .cadpack** čuva isti paket kao fajl, kao rezerva za mejl. **Na telefon** daje QR kod iste vežbe za tvoj indeks.

**Prvi čas (V00):** probna vežba *Pločica sa ručkom* sa istim merama za sve, za telefon: `studio/?vezba=V00`, a koraci su u [studio/uputstva/Vezba_00_telefon.html](studio/uputstva/Vezba_00_telefon.html). Prolazi osnovne komande (LINE, UNDO, OFFSET, TRIM, CIRCLE, ARC, RECTANG, ERASE, Zum) i probu prijave, provere i slanja. Na telefonu se rastojanje za OFFSET bira dugmetom (5, 10, 15, 20, 25) ili se kuca; posle slanja dijalog **Predaja** pokazuje „✓ Primljeno“ sa brojem predaje.

Još dve stvari u studiju:
- **Nedelja 0**: kratak ulazni upitnik prostorne vizuelizacije (10 domaćih pitanja po uzoru na PSVT:R).
- **Autodesk 2025**: uputstva za besplatnu studentsku licencu za AutoCAD 2025 i Revit 2025 (FGM Beograd), kao HTML i PDF.

Crtež se čuva posebno na svakom uređaju i pregledaču. Brisanje podataka pregledača ili privatni prozor ga brišu, zato pošalji crtež profesoru kad završiš. Ako server nije dostupan, crtež čeka u pregledaču i šalje se sam pri sledećem otvaranju studija.

## Šta je unutra

| Folder | Sadržaj |
|---|---|
| `studio/` | WebCAD studio: platno sa zumom i lupom za prst, komandna linija, OSNAP/ORTHO, pogledi i slojevi, zaglavlje crteža, provera, predaja, QR. `cadlab.bundle.js` se generiše (`npm run studio`), ne menja se ručno. |
| `core/` | 2D CAD jezgro: geometrija, entiteti, OSNAP, komande, kote, ose, čitanje i pisanje DXF (R12 i 2018). |
| `katalog/` | probna vežba V00 (`vezbe-ravne.js`, jedan crtež sa stalnim merama) i 17 vežbi u 5 nivoa, projekcije po metodi E (ISO 5456-2), automatsko ocenjivanje, SVG listovi zadatka, kurikulum ([KURIKULUM.md](KURIKULUM.md)) i upitnik nedelje 0. `katalog/izlaz/` su generisani listovi za indeks `primer`. |
| `predaja/`, `tools/` | Format `.cadpack` sa SHA-256 integritetom, QR enkoder, A4 QR listići i profesorski alat `tools/cadpack-proveri.js` za ocenu `.cadpack`, `.dxf` i `.dwg` predaja. |
| `tests/` | Testovi jezgra, kataloga, studija i predaje; `tests/acad2025/` su uzorci i skripte snimljeni u pravom AutoCAD-u 2025. |

Projekat nema nijednu npm zavisnost.

## Pokretanje i provera

Potreban je samo [Node.js](https://nodejs.org) 20 ili noviji; za sam studio nije potrebno ništa osim pregledača.

```
npm test                          # svi testovi
npm run studio                    # ponovo izgradi studio/cadlab.bundle.js
npm run katalog                   # ponovo generiši katalog/izlaz/
node tools/e2e-studio.js <izlaz>  # studio u headless Edge/Chrome: sve vežbe, .cadpack, QR, snimci ekrana
node tools/cadpack-proveri.js <fajl ili folder> [--rekurzivno]   # profesorska ocena predaja (--rekurzivno za cad-predaje/<tim>/<indeks>/)
```

Testovi koji traže AutoCAD 2025 (`accoreconsole.exe`) preskaču se na računaru bez njega. Skripte u `tests/acad2025/` (`*.sh`, `*.scr`) nose putanje računara na kom su snimljene i služe kao zapis postupka, ne kao prenosiv alat.

## Granice

- Geometrija pokriva kvadre, zakošene i zaobljene uglove i uspravne valjke sa prolaznim rupama. Kose površi, slepe i vodoravne rupe i upuštanja nisu podržani.
- Izometrija na listu zadatka je skica za čitanje oblika, ne pun izometrijski crtež.
- Ocenjivanje radi u pregledaču, pa je očekivano rešenje dostupno onome ko otvori izvor ili konzolu. Studio je trenažer; ocena za predmet oslanja se na lične mere po indeksu, dnevnik rada, ponovnu proveru kod profesora i rad u pravom AutoCAD-u.
- `.cadpack` dokazuje da fajl nije menjan posle snimanja, ne ko ga je nacrtao.
- Studio je proveren automatski u pregledaču Edge. Safari na iPhone-u i Firefox još nisu provereni uživo.

## Licenca

Sva prava zadržana; repozitorijum je javan radi nastave i uvida u metod. Uslovi su u fajlu [LICENSE](LICENSE). AutoCAD i Revit su zaštićeni znaci kompanije Autodesk, Inc.; projekat nije povezan sa kompanijom Autodesk.
