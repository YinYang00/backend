# Campus Sports Booking - Backend

Serverul REST al aplicației Campus Sports Booking (Node.js + Express.js + PostgreSQL + Sequelize).

## Pornirea întregii aplicații (fără Node.js)

Pentru beneficiar și pentru demo: cu [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalat, dublu-click pe `porneste.bat`. Scriptul pornește Docker Desktop dacă e nevoie, apoi baza de date, backend-ul, interfața (construită din ramura `main` a [frontend-ului](https://github.com/YinYang00/frontend)) și Mailpit, din `docker-compose.aplicatie.yml`, și deschide aplicația pe `http://localhost:8080`. E-mailurile trimise se văd pe `http://localhost:8081`, inclusiv link-ul de confirmare al unui cont nou (conturile de demo sunt deja confirmate).

La fiecare pornire, backend-ul aplică migrările noi și adaugă datele de demo care lipsesc (`docker/porneste.sh`), deci baza nu se creează de mână. `JWT_SECRET` se generează la prima pornire și se păstrează în volumul `date-backend`, împreună cu imaginile facilităților. Cu `DATE_DEMO: 'false'` în `docker-compose.aplicatie.yml` se aplică doar schema, fără facilitățile și conturile de demo.

| Fișier              | Ce face                                                               |
| ------------------- | --------------------------------------------------------------------- |
| `porneste.bat`      | pornește aplicația și o deschide în browser                           |
| `opreste.bat`       | oprește aplicația; datele rămân                                       |
| `sterge-datele.bat` | după confirmare, șterge toate datele; la pornire rămân doar cele demo |

Baza de date și API-ul nu se expun pe calculator, iar porturile diferă de cele de mai jos, deci aplicația pornită așa nu intră în conflict cu mediul de dezvoltare. Pentru a construi interfața dintr-o copie locală în loc de GitHub, se setează `FRONTEND_SRC` (de exemplu `../frontend`) înainte de `porneste.bat`.

## Instalare

Cerințe: Node.js 20+ și [Docker Desktop](https://www.docker.com/products/docker-desktop/) pornit. Nu se instalează PostgreSQL și nu se scrie SQL de mână.

```bash
git clone https://github.com/YinYang00/backend.git
cd backend
docker compose up -d   # PostgreSQL 16 pe portul 5432 (baza de dezvoltare si cea de test) si Mailpit
npm install            # dependentele si hook-urile git
npm run setup          # .env (daca lipseste), migrarile si datele de demo
npm run dev            # serverul pe http://localhost:3000/api/v1
```

`npm run setup` se poate rula de oricâte ori: un `.env` existent nu se modifică, iar datele care există deja nu se adaugă din nou. Datele de demo sunt cele cinci facilități și regulile lor de acces din pagina Confluence „Implementarea bazei de date”, sloturi de o oră (08:00–22:00) pentru azi și următoarele 6 zile, și două conturi:

| Cont          | E-mail                        | Parolă            | Ce poate face                               |
| ------------- | ----------------------------- | ----------------- | ------------------------------------------- |
| Administrator | `admin.demo@usv.ro`           | `AdminDemo2026`   | gestionează facilitățile, generează sloturi |
| Student       | `student.demo@student.usv.ro` | `StudentDemo2026` | rezervă sloturi                             |

Conturile sunt doar pentru demo, pe baza locală. Sloturile pentru zilele următoare se adaugă rulând din nou `npm run setup`.

Testele rulează pe baza `campus_sports_booking_test`, creată de `docker compose` la prima pornire:

```bash
DB_NAME=campus_sports_booking_test npm test          # bash
$env:DB_NAME="campus_sports_booking_test"; npm test  # PowerShell
```

Containerul se oprește cu `docker compose stop`; datele rămân în volumul `date-postgres`. Sloturile de azi care au trecut deja nu se mai pot rezerva; pentru demo se folosesc cele din zilele următoare.

Dacă portul 5432 e ocupat (de exemplu de un PostgreSQL instalat local), alege alt port în terminal înainte de primele două comenzi; `npm run setup` îl scrie și în `.env`:

```bash
export DB_PORT=5433     # bash
$env:DB_PORT="5433"     # PowerShell
```

Cine folosește un PostgreSQL instalat local în loc de Docker creează cele două baze goale, completează `DB_PASSWORD` în `.env` și rulează tot `npm run setup`.

## Baza de date și migrările

Schema se construiește doar din migrări, rulate cu [Umzug](https://github.com/sequelize/umzug) ([ADR 0001](docs/adr/0001-migrari-umzug.md)); codul nu apelează `sequelize.sync()`. Migrările stau în `src/migrations/` și rulează în ordinea numelui fișierului. Cele deja rulate sunt notate în tabela `SequelizeMeta`, deci fiecare rulează o singură dată.

```bash
npm run db:migrate   # ruleaza doar migrarile noi
npm run db:init      # migrarile, apoi datele de demo care lipsesc (scripts/date-demo.js)
```

Ambele comenzi se pot rula de oricâte ori; a doua rulare nu schimbă nimic. `npm run setup` face același lucru ca `db:init`, după ce creează `.env` și așteaptă pornirea bazei.

Un tichet care schimbă schema adaugă un fișier nou `src/migrations/<NNNN>-<descriere>.js`, care exportă `up` și `down`; ambele primesc conexiunea Sequelize în `context`. O migrare cu mai multe instrucțiuni le rulează într-o tranzacție (`context.transaction(...)`), ca o eroare să nu lase schema aplicată pe jumătate. O migrare deja integrată în `main` nu se mai modifică. Odată cu migrarea se actualizează și modelul Sequelize al tabelei (`src/modules/<modul>/<entitate>.model.js`: tipuri, lungimi, `unique`, validări), ca să corespundă cu baza de date, și pagina „Implementarea bazei de date” din Confluence.

O bază creată înainte de migrări (cu vechiul `db:init`, cu vechile teste care foloseau `sync()` sau cu scriptul `campus_sports_booking.sql`) nu are tabela `SequelizeMeta`, iar prima migrare dă eroarea `relation "facilitate" already exists`. O astfel de bază se șterge și se creează din nou goală; pentru baza de dezvoltare se rulează apoi `npm run db:init`. Același lucru este valabil pentru baza de test `campus_sports_booking_test`.

## API – Facilități

| Metodă   | Rută                                | Acces         | Răspuns                                                              |
| -------- | ----------------------------------- | ------------- | -------------------------------------------------------------------- |
| `GET`    | `/api/v1/facilitati`                | public        | `200` lista facilităților                                            |
| `GET`    | `/api/v1/facilitati/:id_facilitate` | public        | `200` facilitatea / `404`                                            |
| `POST`   | `/api/v1/facilitati`                | administrator | `201` facilitatea creată / `400` / `401` / `403` / `409`             |
| `PUT`    | `/api/v1/facilitati/:id_facilitate` | administrator | `200` facilitatea modificată / `400` / `401` / `403` / `404` / `409` |
| `DELETE` | `/api/v1/facilitati/:id_facilitate` | administrator | `204` / `401` / `403` / `404`                                        |

Rutele de administrator cer antetul `Authorization: Bearer <token>`: fără token valid răspund `401 NEAUTENTIFICAT`, iar pentru un utilizator fără rolul `Administrator` răspund `403 ACCES_INTERZIS`.

Corpul pentru `POST` și `PUT`:

```json
{
  "denumire": "Teren tenis",
  "tip": "Tenis",
  "capacitate_maxima": 2,
  "locatie": "Complex sportiv, terenul 1"
}
```

Erorile au formatul `{ "cod": "FACILITATE_NEGASITA", "mesaj": "..." }`.

## API – Sloturi

| Metodă  | Rută                                        | Acces         | Răspuns                                                    |
| ------- | ------------------------------------------- | ------------- | ---------------------------------------------------------- |
| `GET`   | `/api/v1/facilitati/:id_facilitate/sloturi` | public        | `200` sloturile zilei sau ale intervalului / `400` / `404` |
| `POST`  | `/api/v1/facilitati/:id_facilitate/sloturi` | administrator | `201` sloturile create / `400` / `401` / `403` / `404`     |
| `PATCH` | `/api/v1/sloturi/:id_slot`                  | administrator | `200` slotul / `400` / `401` / `403` / `404`               |

`GET` primește ziua în query, `?data=2026-11-20` (ora României), și întoarce sloturile care încep în ziua aceea, ordonate după `ora_inceput`, și în zilele în care se schimbă ora. `locuri_libere` este capacitatea facilității minus rezervările active, niciodată sub 0; `stare` este `Mentenanta` dacă slotul e blocat, altfel `Ocupat` dacă nu mai are locuri, altfel `Liber`. Data lipsă sau invalidă primește `400 DATE_INVALIDE`, iar o facilitate inexistentă `404 FACILITATE_NEGASITA`.

În locul unei zile, `GET` poate primi un interval de zile, `?de_la=2026-11-20&pana_la=2026-11-26`, cu ambele capete incluse, și întoarce în același format sloturile care încep în zilele lui. Intervalul are cel mult 31 de zile, iar `pana_la` e cel mult la `FEREASTRA_REZERVARE_ZILE` zile după ziua de azi din România (fereastra de rezervare din PRD; între 7 și 14, implicit 14). Un interval invers, prea lung, în afara ferestrei, cu o dată invalidă sau trimis împreună cu `data` primește `400 DATE_INVALIDE`.

`POST` generează sloturile consecutive ale unei zile. Fiecare slot durează exact `durata_minute`, și în zilele în care se schimbă ora. Data și orele sunt în ora României (`Europe/Bucharest`); ultimul slot nu depășește `ora_sfarsit`, iar sloturile care există deja se sar (o cerere repetată primește `201` cu lista goală). Ziua din trecut, sfârșitul înaintea începutului și durata nepozitivă sau mai mare decât programul zilei primesc `400 DATE_INVALIDE`.

```json
{
  "data": "2026-11-20",
  "ora_inceput": "08:00",
  "ora_sfarsit": "22:00",
  "durata_minute": 60
}
```

Fiecare slot din răspuns are orele în ISO 8601 cu offset, de exemplu `"ora_inceput": "2026-11-20T08:00:00+02:00"`, plus `stare` și `locuri_libere`. Un slot nou are `stare: "Liber"` și toate locurile libere (`locuri_libere` este capacitatea facilității); la listarea sloturilor, ocuparea se calculează din rezervări (ADR 0003).

`PATCH` primește `{ "stare": "Mentenanta" }` (blocare) sau `{ "stare": "Liber" }` (deblocare) și întoarce slotul în forma de la listare. Blocarea anulează rezervările active ale slotului, în aceeași tranzacție, iar rezervările noi primesc `409 SLOT_OCUPAT`; deblocarea nu reface rezervările anulate. Orice altă stare, inclusiv `Ocupat`, primește `400 DATE_INVALIDE`, iar un slot inexistent `404 SLOT_NEGASIT`.

## API – Reguli de acces

| Metodă | Rută                                             | Acces         | Răspuns                                                |
| ------ | ------------------------------------------------ | ------------- | ------------------------------------------------------ |
| `GET`  | `/api/v1/facilitati/:id_facilitate/reguli-acces` | administrator | `200` regulile facilității / `401` / `403` / `404`     |
| `PUT`  | `/api/v1/facilitati/:id_facilitate/reguli-acces` | administrator | `200` regulile salvate / `400` / `401` / `403` / `404` |

O regulă de acces limitează o categorie de utilizatori la o facilitate; o categorie fără regulă nu are limite. `GET` întoarce cel mult o regulă pe categorie, în ordinea `Student`, `CadruDidactic`, `PersonalAdministrativ`.

`PUT` primește lista completă de reguli și le înlocuiește pe cele vechi într-o tranzacție; lista goală le șterge pe toate. O categorie necunoscută sau repetată, `ore_maxim_saptamana` în afara intervalului 1–168, `prioritate` în afara 1–5 sau `zile_avans_maxim` în afara 1–30 primesc `400 DATE_INVALIDE`, iar regulile vechi rămân. `prioritate` se salvează, dar nu se folosește încă la rezervare.

```json
[
  {
    "categorie_utilizator": "Student",
    "ore_maxim_saptamana": 6,
    "prioritate": 2,
    "zile_avans_maxim": 7
  }
]
```

## API – Rezervări

| Metodă | Rută                                      | Acces        | Răspuns                                                         |
| ------ | ----------------------------------------- | ------------ | --------------------------------------------------------------- |
| `GET`  | `/api/v1/rezervari`                       | autentificat | `200` rezervările proprii / `401`                               |
| `GET`  | `/api/v1/rezervari/:id_rezervare`         | autentificat | `200` rezervarea / `400` / `401` / `404`                        |
| `POST` | `/api/v1/rezervari`                       | autentificat | `201` rezervarea creată / `400` / `401` / `404` / `409` / `422` |
| `POST` | `/api/v1/rezervari/:id_rezervare/anulare` | autentificat | `200` rezervarea anulată / `400` / `401` / `404` / `409`        |

`GET /rezervari` întoarce rezervările utilizatorului curent, în toate stările (și cele anulate), ordonate după `ora_inceput` a slotului, fără `cod_qr`. `GET /rezervari/:id_rezervare` întoarce o rezervare cu `cod_qr`; rezervarea altui utilizator primește `404 REZERVARE_NEGASITA`, la fel ca una inexistentă, ca să nu se afle că există. Administratorul vede orice rezervare. Un id care nu e număr pozitiv primește `400 DATE_INVALIDE`.

Corpul este `{ "id_slot": 15 }`. Rezervarea se face într-o tranzacție, cu rândul slotului blocat (`SELECT ... FOR UPDATE`, ADR 0003), deci un slot nu trece niciodată peste capacitatea facilității. Doar rezervările active (`Confirmata`, `PrezentaConfirmata`) ocupă locuri.

- `409 SLOT_OCUPAT`: slotul este în mentenanță, a început deja sau nu mai are locuri libere.
- `409 REZERVARE_SUPRAPUSA`: utilizatorul are deja o rezervare activă suprapusă în timp, pe acest slot sau la altă facilitate. O garantează constrângerea `EXCLUDE USING gist` `ex_rezervare_suprapusa` (migrarea 0005), chiar și pentru cereri trimise în paralel; o rezervare anulată nu blochează.
- `404 SLOT_NEGASIT`: slotul nu există.
- `422 PREA_DEVREME`: slotul începe mai târziu de `zile_avans_maxim` zile de acum.
- `422 LIMITA_SAPTAMANALA`: duratele rezervărilor active ale utilizatorului la aceeași facilitate, în săptămâna slotului (luni–duminică, ora României), plus slotul cerut, depășesc `ore_maxim_saptamana`. Rândul utilizatorului e blocat pe durata rezervării, deci nici cererile trimise în paralel nu trec împreună peste limită.

Cele două coduri `422` vin din regula de acces a facilității pentru categoria utilizatorului; fără regulă, nu există limite.

Răspunsul conține `id_rezervare`, `stare_rezervare` (`Confirmata`), `cod_qr` (un UUID aleator), `data_crearii`, slotul (`id_slot`, `ora_inceput`, `ora_sfarsit`) și facilitatea (`id_facilitate`, `denumire`), cu orele în ISO 8601 cu offset.

`POST /rezervari/:id_rezervare/anulare` trece rezervarea în starea `Anulata` și răspunde cu rezervarea actualizată (cu `cod_qr`). Rândul rămâne în baza de date, dar nu mai ocupă loc, deci slotul se poate rezerva din nou. Anulează proprietarul sau un administrator; rezervarea altui utilizator primește `404 REZERVARE_NEGASITA`. Rândul rezervării e blocat pe durata anulării, deci două anulări simultane nu trec amândouă.

- `409 REZERVARE_INACTIVA`: rezervarea este deja `Anulata` sau `Neonorata` (se verifică prima).
- `409 ANULARE_TARZIE`: slotul a început deja.

## API – Notificări

| Metodă  | Rută                                       | Acces        | Răspuns                                    |
| ------- | ------------------------------------------ | ------------ | ------------------------------------------ |
| `GET`   | `/api/v1/notificari`                       | autentificat | `200` notificările proprii / `400` / `401` |
| `PATCH` | `/api/v1/notificari/:id_notificare/citita` | autentificat | `204` / `400` / `401` / `404`              |

Notificările se creează în tranzacția schimbării pe care o anunță, deci există doar dacă schimbarea s-a salvat:

- `Confirmare`, pentru proprietar, la fiecare rezervare nouă (directă sau din oferta de pe lista de așteptare);
- `Anulare`, pentru proprietar, la anularea rezervării, și când anulează un administrator;
- `LocEliberat`, pentru cel care primește oferta unui loc eliberat (la anulare, retragere sau expirarea ofertei anterioare), cu termenul până la care o poate accepta.

Mesajul are facilitatea și intervalul slotului în ora României, de exemplu `Rezervarea la Teren tenis, 11 martie 10:00 - 11:00, a fost confirmata.` Tipurile `Reminder` și `Mentenanta` există în baza de date, dar notificările lor în aplicație vin cu tichetele lor; reminderele se trimit deocamdată doar pe e-mail (vezi **Reminderele pe e-mail**), iar rezervările anulate prin blocarea slotului pentru mentenanță nu primesc nicio notificare.

`GET /notificari` întoarce doar notificările utilizatorului curent, cele mai noi primele: `id_notificare`, `id_rezervare`, `tip`, `mesaj`, `data_trimiterii` (ISO 8601 cu offset) și `citita`. `id_rezervare` este rezervarea anunțată de notificările `Confirmare` și `Anulare` și `null` pentru cele fără rezervare, de exemplu oferta `LocEliberat` de pe lista de așteptare sau notificările create înainte de migrarea 0012; dacă rezervarea se șterge, notificarea rămâne, cu `id_rezervare` `null`. `?citita=false` (sau `true`) le păstrează doar pe cele necitite (sau citite); altă valoare primește `400 DATE_INVALIDE`. `PATCH /notificari/:id_notificare/citita` marchează notificarea ca citită (o notificare deja citită rămâne citită); notificarea altui utilizator primește `404 NOTIFICARE_NEGASITA`, la fel ca una inexistentă.

## API – Evenimente

| Metodă | Rută                 | Acces  | Răspuns                                 |
| ------ | -------------------- | ------ | --------------------------------------- |
| `GET`  | `/api/v1/evenimente` | public | `200` flux `text/event-stream`, deschis |

Fluxul Server-Sent Events rămâne deschis și trimite evenimentul `slot-actualizat` după fiecare rezervare, anulare, neprezentare și blocare sau deblocare pentru mentenanță, după ce tranzacția s-a încheiat. Datele sunt starea slotului calculată după schimbare, ca la listarea sloturilor; interfața filtrează după `id_facilitate`. O cerere refuzată (`409`, `422`) nu trimite nimic. Un comentariu `: ping` la 25 de secunde ține conexiunea deschisă prin proxy-uri.

```text
event: slot-actualizat
data: {"id_slot":15,"id_facilitate":5,"stare":"Liber","locuri_libere":1}
```

Evenimentul `oferta-noua` anunță o ofertă nouă pentru un loc eliberat, făcută primului de pe lista de așteptare care nu are încă ofertă. Se trimite câte unul pentru fiecare ofertă nouă, după ce tranzacția s-a încheiat, când:

- se anulează o rezervare (de utilizator sau de un administrator);
- se retrage de pe listă cineva care avea o ofertă activă;
- expiră o ofertă și locul trece la următorul (job-ul periodic și cererile care procesează întâi ofertele expirate, `POST /rezervari` și `GET /lista-asteptare`);
- o rezervare devine `Neonorata` (vezi **Neprezentarea**).

Datele sunt `id_inscriere`, `id_slot` și `expirare_oferta` (ISO 8601 cu offset, ora României). Fluxul e public, deci evenimentul nu spune cui i s-a făcut oferta: interfața compară `id_inscriere` cu înscrierile proprii. Nu se trimite nimic când nu se face nicio ofertă (lista e goală, slotul e în mentenanță sau s-a terminat). Starea slotului se anunță separat, cu `slot-actualizat`.

```text
event: oferta-noua
data: {"id_inscriere":42,"id_slot":15,"expirare_oferta":"2026-11-20T08:45:00+02:00"}
```

Evenimentul `lista-actualizata` anunță că pozițiile de pe lista de așteptare a unui slot s-au schimbat: cineva din față s-a retras, a acceptat oferta sau i-a expirat oferta. Nu spune cine s-a mutat; interfața reîncarcă `GET /lista-asteptare` dacă are o înscriere pe acel slot. Nu se trimite când nicio poziție nu s-a schimbat (de exemplu, când pleacă ultimul de pe listă).

```text
event: lista-actualizata
data: {"id_slot":15}
```

Evenimentul `notificare-noua` anunță o notificare nouă, după ce tranzacția care a creat-o s-a încheiat. Fluxul e public, deci evenimentul nu spune cui e notificarea și nici ce conține: interfața reîncarcă `GET /notificari`, care întoarce doar notificările proprii.

```text
event: notificare-noua
data: {"id_notificare":7}
```

Lista conexiunilor e în memorie, deci evenimentele ajung doar la clienții aceluiași proces de server.

## Confirmarea e-mailului

Un cont nou e neconfirmat: `POST /auth/inregistrare` trimite la adresa contului un link `GET /auth/confirmare/:token`, valabil 24 de ore, iar până la deschiderea lui `POST /auth/login` răspunde `403 EMAIL_NECONFIRMAT`. Link-ul confirmă contul și trimite browserul la `CORS_ORIGIN/autentificare?confirmat=1`; un link inexistent, folosit deja sau expirat primește `400 TOKEN_CONFIRMARE_INVALID`. Adresa serverului din link vine din `URL_PUBLIC` (implicit `http://localhost:PORT`). În baza de date se păstrează doar hash-ul SHA-256 al tokenului (migrarea 0013, care marchează confirmate conturile existente).

Dacă e-mailul nu pleacă, contul nu se creează (`503 EMAIL_NETRIMIS`). După expirarea link-ului, adresa se poate înregistra din nou: contul neconfirmat se înlocuiește și primește un link nou. Conturile de demo din `npm run setup` sunt create confirmate.

## Reminderele pe e-mail

Un job pornit din `server.js` rulează în fiecare minut și trimite fiecărei rezervări `Confirmata` un e-mail cu 24h și unul cu 2h înainte de slot, cu facilitatea, intervalul în ora României și locația. Fiecare reminder pleacă o singură dată: job-ul îl marchează în `rezervare` (`reminder_24h_trimis`, `reminder_2h_trimis`, migrarea 0010) înainte de e-mail, într-o singură interogare, deci rulările repetate sau simultane nu trimit duplicate. Dacă trimiterea eșuează, marcajul se șterge și reminderul se reîncearcă la rularea următoare.

Un reminder se trimite doar dacă rezervarea exista deja la momentul lui: o rezervare făcută cu 5 ore înainte primește doar reminderul de 2h, iar una făcută cu 30 de minute înainte niciunul. În ultimele 2 ore nu mai pleacă reminderul de 24h (de exemplu după o oprire a serverului), ci doar cel de 2h. Rezervările anulate nu primesc reminder.

E-mailurile pleacă prin serverul SMTP din `.env` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`). Fără `SMTP_HOST`, se scriu în consola serverului. În dezvoltare, `docker compose up -d` pornește și [Mailpit](https://mailpit.axllent.org/), un server SMTP de test care nu trimite nimic mai departe: cu `SMTP_HOST=localhost` și `SMTP_PORT=1025` în `.env`, e-mailurile se văd pe http://localhost:8025.

## Neprezentarea

Un job pornit din `server.js` rulează în fiecare minut și trece în `Neonorata` rezervările `Confirmata` fără check-in, după închiderea ferestrei de check-in: `CHECK_IN_MINUTE_DUPA` minute (implicit 15) după începutul slotului sau, pentru o rezervare făcută în timpul slotului, după momentul rezervării; cel târziu la sfârșitul slotului. O rezervare `PrezentaConfirmata` nu trece niciodată în `Neonorata`. Rezervările neonorate rămân în baza de date, ca să poată fi numărate la penalizări.

Locul eliberat se oferă primului de pe lista de așteptare, ca la anulare, iar clienții primesc `slot-actualizat` și `oferta-noua`. Oferta se poate accepta și în timpul slotului, dar termenul ei nu trece de sfârșitul slotului; după sfârșitul slotului nu se mai fac oferte. Rezervarea directă și înscrierea pe listă rămân închise după începutul slotului.

## Teste

Testele rulează pe o bază de date separată, al cărei nume trebuie să se termine în `_test`:

```bash
DB_NAME=campus_sports_booking_test npm test
```

Înainte de teste se rulează migrările pe baza de test, iar înaintea fiecărui test se golesc toate tabelele (`TRUNCATE ... RESTART IDENTITY CASCADE`, în `tests/setup/`). Baza de test trebuie doar să existe (goală, sau creată deja de migrări); nu are nevoie de `db:init`.

## Convenții

- [CODING_STYLE.md](CODING_STYLE.md) – coding style-ul backend-ului și cum este impus.
- [CONTRIBUTING.md](CONTRIBUTING.md) – branch-uri, commit-uri, pull request-uri.
- [CLAUDE.md](CLAUDE.md) și [docs/agents/setup.md](docs/agents/setup.md) – lucrul cu Claude Code: plugin-ul `mattpocock-skills`, conectorul Atlassian și ce skill se folosește la fiecare pas. La prima sesiune, Claude verifică singur ce lipsește.
