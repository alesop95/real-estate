---
generated-from-commit: a0b3420
generated-from-branch: main
generated-date: 2026-09-01
covers-paths:
  - src/**
  - app/**
last-verified-commit: 2449d8c
---

# Direzione

## Principio di selezione

Ogni aggiunta deve rispondere a una domanda che oggi resta senza risposta, non aggiungere una funzione perché è possibile. Lo strumento vale finché resta leggibile: un modello che nessuno riesce più a verificare produce numeri che nessuno dovrebbe usare.

## Piano unificato, dal 25 dicembre 2026

Unisce la direzione già scritta con ciò che è stato chiesto a dicembre. L'applicazione web autenticata resta la direzione principale, per i due scopi di ADR-025: usare lo strumento dal browser e venderlo a un'agenzia. Il ragionamento sulla piattaforma, compreso il confronto con Netlify e Vercel, sta in [`docs/architettura-web.md`](../../docs/architettura-web.md).

| Tappa | Contenuto | Stato al 25 dicembre 2026 |
|---|---|---|
| 1. Motore | Calcolo in TypeScript con vettori generati da Python; da dicembre anche simulatore, surroga, regimi, proiezione, prezzo massimo e scenari | scritto e provato |
| 2. Server | Schema, rotte autorizzate, livelli di accesso, dati di particella | scritto e provato in locale |
| 3. Interfaccia | Sei aree: immobile, costo, finanziamento, reddito, decisione, portafoglio | scritta e percorsa in un browser con Worker e database locali |
| 4. Ponte dei dati | Registro, applicazione e workbook sullo stesso documento JSON | scritto e provato |
| 5. Messa in rete temporanea e gratuita | Passi 3-9 di [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md) | in corso dal 27 dicembre 2026, accesso di Cloudflare scelto con ADR-036; i comandi sull'account sono del proprietario |
| 6. Prova d'uso reale | Il proprietario usa l'applicazione al posto del file per una valutazione vera e annota che cosa manca | dopo la tappa 5 |
| 7. Pronta per la vendita | Dominio proprio, licenza diversa da MIT, termini di Zornade, ambienti separati, copie di sicurezza verificate, informativa sui dati | da pianificare dopo la tappa 6 |

La messa in rete della tappa 5 è temporanea in un senso preciso: usa l'indirizzo gratuito della piattaforma, si ferma invece di addebitare quando finisce la quota del piano gratuito, e si smonta con i comandi scritti nella stessa guida.

Restano piccole e senza una tappa: la griglia tasso per canone e il canone minimo del foglio Scenari, non ancora nell'applicazione; la simulazione del rischio sulla locazione breve, che usa volatilità pensate per quella lunga; il confronto fra comprare e affittare, che nel motore è più semplice che nel foglio.

La voce che stava sotto "più avanti" e prevedeva una versione parallela per l'agente immobiliare non è più una direzione facoltativa: è diventata lo scopo, e in questa forma la sostituisce.

## Prossimo, se serve

Le tre voci che stavano qui sono chiuse al 1 settembre 2026, e restano registrate perché la roadmap serve anche a ricordare cosa si è deciso di fare e non solo cosa manca. La suite di test automatici esiste e conta sessantuno test in due file. Il confronto fra più immobili è il foglio Confronto immobili, alimentato dal registro annunci, che dal 1 settembre porta il blocco delle quotazioni OMI di zona e il regime di acquisto dichiarato per riga. Il tasso variabile con scenario di risalita è il percorso a gradini del foglio Simulatore mutuo, con la misura del rialzo presa dalla serie storica dell'Euribor invece che dall'intuizione, secondo ADR-015 e la voce 11 dello studio didattico.

Dal 25 dicembre 2026 è chiusa anche la surroga, che stava fra le voci di più avanti: il motore la calcola con il mese di pareggio e l'area Finanziamento la mostra. Non resta quindi nulla in questa sezione, e questo è un fatto sullo stato del progetto e non un invito a riempirla. Le voci qui sotto vanno promosse solo se una domanda concreta le rende necessarie, secondo il principio di selezione in testa a questo documento.

## Più avanti, se il progetto lo giustifica

Riconoscimento semantico dei duplicati fra portali, per cui il cliente del modello locale espone già il calcolo dell'embedding ma manca la procedura che lo applica al registro.

Serie storica delle quotazioni OMI di una zona, per distinguere una zona che si rivaluta da una che si svuota. I dati storici esistono nel mirror open data fino al 2018 e sarebbero sufficienti a mostrare una tendenza decennale.

Una versione parallela per l'agente immobiliare, o per chi lavora con lui. Lo stesso motore di calcolo servirebbe un caso d'uso rovesciato: non un compratore che valuta pochi immobili a fondo, ma un professionista che ne seguono molti in superficie e deve ricordarsi di richiamare le persone. Servirebbero un'anagrafica dei clienti con le loro preferenze di ricerca, l'accoppiamento fra immobili e clienti interessati, e un promemoria con scadenze sui contatti da riprendere. La parte di calcolo, cioè imposte, mutuo, rendimento e confronto, resterebbe identica e riusabile; cambierebbero l'unità di lavoro, che diventa la relazione invece dell'immobile, e il vincolo sui dati, perché un'anagrafica di clienti è un trattamento di dati personali di terzi con basi giuridiche e obblighi che questo progetto, essendo personale, oggi non ha. Va quindi tenuta come progetto separato che condivide i moduli di dominio, non come opzione di questo.

## Deliberatamente fuori perimetro

La ristrutturazione come progetto, con computo metrico, detrazioni edilizie e stato di avanzamento lavori. È una materia a sé che raddoppierebbe la superficie del modello, ed è stata esclusa esplicitamente in fase di definizione dell'obiettivo. Resta dentro la sola ristrutturazione periodica di fine ciclo, come costo ricorrente.

Le aste giudiziarie erano fuori perimetro e non lo sono più dal 31 agosto 2026: il perimetro è stato ampliato su richiesta, e la decisione che lo dichiarava è superata da ADR-012. Restano fuori le vendite nella liquidazione giudiziale, che seguono il codice della crisi d'impresa, le aste con incanto ormai residuali e i beni diversi dalle abitazioni.

Qualunque forma di prelievo automatico che aggiri le protezioni dei portali. Non è una questione di difficoltà tecnica ma di perimetro: si veda ADR-004.
