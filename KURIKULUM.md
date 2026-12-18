# Kurikulum AutoCAD bloka: nedelje 0-5

> Generisano iz `katalog/kurikulum.js` (`npm run kurikulum`, tj. `node tools/gen-kurikulum.js`); testovi `tests/kurikulum.test.js` i `tests/f33-nedelja0.test.js` proveravaju isti sadrzaj. Predlog za odluku profesora, ne potvrdjen raspored predmeta.

## Nedelja 0 — PSVT:R screening i remedijalna radionica (pre svih vezbi, F33)

- **Provera prostorne vizuelizacije (PSVT:R) i remedijalna radionica:** Svaki student radi PSVT:R u prvoj nedelji kursa; skor ispod 70% poziva u 4-nedeljnu radionicu prostorne vizuelizacije (Sorby), ucesce u radionici nosi 5% ocene kursa, uz ponovni PSVT:R posle svake faze. Upitnik se radi kao GUI u studiju (dugme "Nedelja 0", F34): skor se cuva u stanje studenta i ulazi u .cadpack manifest (polje nedelja0).
- Prag poziva u radionicu: PSVT:R skor strogo ispod 70%. Radionica nosi 5% ocene kursa (max 5 bodova — Workshop A = 3, oba workshopa = 5), uz ponovni PSVT:R posle svake radionice.
- Izvor: Fontaine i sar., ASEE 2019, PaperID#24792, DOI 10.18260/1-2--31736 — prolaznost prvog kursa: zene 53% -> 89%, muskarci 83% -> 91% (URM 55% -> 82%, non-URM 77% -> 92%).

Pravilo za nedelje 1-5: nedelja n dobija vezbe nivoa n; komanda se uvodi najkasnije u nedelji prve vezbe koja je trazi. Komanda koja nije u komandnoj liniji studija ima opisan put (taster ili dugme).

| Ned. | Tema i ishod | Uvodi se (studio) | Samo u AutoCAD-u | Vezbe u studiju |
|---|---|---|---|---|
| 1 | **Prostor, preciznost i prve izmene**<br>Student crta tacno po merama (koordinate, ORTHO, OSNAP), nevidljivu ivicu stavlja na njen sloj i cita tri pogleda kvadra. | LINE, PLINE, RECTANG, ORTHO (taster F8 ili dugme ORTHO), OSNAP (taster F3 ili dugme OSNAP), ZOOM, ERASE, UNDO, REDO, OFFSET, TRIM, LAYER (dugme sloja (Vidljive, Nevidljive, Ose) ili LA: Layer Manager sa sopstvenim slojevima (F87)), LAYDEL, LINETYPE (tip linije ide sa slojem: Nevidljive HIDDEN, Ose CENTER; LT menja tip sopstvenog sloja (F87)) | UNITS, interfejs i radni prostor, cuvanje .dwg i izvoz .dxf | V01 Kvadar; V02 L-profil; V03 Stepenik pozadi |
| 2 | **Izmene i ponavljanje**<br>Student gradi simetrican i ponovljen oblik izmenom postojecih linija umesto crtanja iz pocetka. | MOVE, COPY, MIRROR, ARRAY, FILLET, CHAMFER, EXPLODE, ZADATAK1 | ROTATE, EXTEND | V04 Obrnuti T-blok; V05 U-kanal; V06 Stepenice (tri gazista) |
| 3 | **Organizacija i citanje crteza**<br>Student prenosi mere izmedju pogleda konstrukcionim linijama i razlikuje vidljivo od skrivenog u sva tri pogleda. | XLINE, LTSCALE | svojstva objekta u Properties (boja, debljina po objektu) | V07 Ugaoni izrez; V08 Ploca sa prolaznim otvorom; V09 Slepi dzep; V17 Ploca sa zakosenim uglovima |
| 4 | **Anotacija**<br>Student kotira i oznacava crtez tako da ga drugi moze izraditi bez pitanja. | DIMLINEAR, DIMALIGNED, DIMSTYLE, TEXT, HATCH | BLOCK, INSERT | V10 Krst sa glavom; V11 Viljuska; V12 Postolje sa zidom i rebrom |
| 5 | **Kruzni oblici, list i predaja**<br>Student crta krug i luk sa osama, stavlja crtez na list u razmeri i predaje PDF i .dxf. | CIRCLE, ARC, CENTERMARK, CENTERLINE, DIMDIAMETER, DIMRADIUS | LAYOUT, viewport u razmeri, PLOT u PDF | V13 Ploca sa rupom; V14 Postolje sa valjkom; V15 Caura; V16 Ploca sa zaobljenim uglovima i rupama |

Nesklad: nema (svaka vezba trazi samo vec uvedene komande, svaka komanda studija je uvedena).

Uvedeno u studiju, a nijedna ocenjena vezba ga ne trazi: PLINE, ERASE, MOVE, ARC, DIMLINEAR, DIMALIGNED, DIMSTYLE, DIMDIAMETER, DIMRADIUS, CENTERMARK, CENTERLINE, TEXT, HATCH, ZADATAK1, LAYDEL, ZOOM, UNDO, REDO, EXPLODE, LTSCALE.
