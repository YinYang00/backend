# Oferta pentru un loc eliberat ține locul până la termen

Când o rezervare se anulează și slotul are listă de așteptare, locul nu redevine liber: primul de pe listă fără ofertă primește o ofertă, adică `lista_asteptare.expirare_oferta` = acum + `OFERTA_MINUTE` (30–60, implicit 45). Oferta ocupă un loc ca o rezervare activă: `POST /rezervari` primește `409 SLOT_OCUPAT`, iar `locuri_libere` din listarea sloturilor o scade. Ocuparea rămâne calculată (ADR 0003), din rezervările active plus ofertele active, fără coloană nouă și fără tabelă separată pentru oferte.

O ofertă cu termenul trecut nu mai poate fi acceptată (`410 OFERTA_EXPIRATA`), dar ține locul până e procesată: cine nu a acceptat la timp iese de pe listă (cazul de utilizare 2), iar locul trece la următorul, în aceeași tranzacție. Așa un loc nu ajunge liber între expirare și procesare, unde l-ar putea lua altcineva decât următorul de pe listă. Procesarea o face un timer de un minut din `server.js`, dar și cererile care depind de oferte (`GET /lista-asteptare`, `POST /rezervari`, acceptarea), ca utilizatorii să nu aștepte timerul.

## Consequences

Totul se face cu rândul slotului blocat, inclusiv anularea, care acum blochează slotul înaintea rezervării, în aceeași ordine ca rezervarea și mentenanța. Timerul ține starea în memoria unui singur proces, ca fluxul SSE: cu mai multe instanțe, procesarea rămâne corectă (fiecare slot e blocat), doar se repetă. Blocarea slotului pentru mentenanță golește lista de așteptare, cu ofertele ei, în tranzacția blocării; deblocarea nu reface lista și nu face oferte. O acceptare refuzată de regulile de acces (`422`) sau de o rezervare suprapusă (`409`) lasă oferta să țină locul până la termen; utilizatorul o poate retrage de pe listă.

## Locurile eliberate de neprezentări (YT-93)

O rezervare fără check-in trece în `Neonorata` după închiderea ferestrei de check-in, deci locul ei se eliberează după începutul slotului. Ca locul să ajungă totuși la lista de așteptare, un slot început primește oferte până la sfârșitul lui, iar termenul ofertei este cel mai devreme dintre acum + `OFERTA_MINUTE` și `ora_sfarsit`. Oferta se poate accepta în timpul slotului; rezervarea directă și înscrierea pe listă rămân închise după începutul slotului, ca locul să meargă la cei care așteaptă. Fereastra de check-in a unei rezervări făcute în timpul slotului se închide la `CHECK_IN_MINUTE_DUPA` minute după momentul rezervării, nu după începutul slotului, și cel târziu la sfârșitul slotului.
