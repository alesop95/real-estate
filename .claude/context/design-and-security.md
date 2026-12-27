---
generated-from-commit: a0b3420
generated-from-branch: main
generated-date: 2026-09-01
covers-paths:
  - src/immobiliare/annunci.py
  - src/immobiliare/llm_locale.py
  - src/immobiliare/ponte.py
  - src/immobiliare/zornade.py
  - src/immobiliare/visura.py
  - .gitignore
  - app/src/server/**
  - app/src/condiviso/**
  - app/migrazioni/**
last-verified-commit: bea2cfc
---

# Design e limiti legali

> Verificata il 25 dicembre 2026 sull'albero di lavoro del branch `web-allineamento-catasto`. L'ancora resta `bea2cfc`, che è l'ultimo commit: ciò che la scheda dice di quel giorno e del 27 dicembre, quando sono state riscritte le parti toccate dalla correzione dei rilievi, sta nell'albero e non è ancora committato.

## Il principio che governa l'acquisizione dei dati

Il progetto tratta l'acquisizione automatica come una facoltà subordinata, non come la modalità principale. L'ordine di preferenza è inserimento manuale, incolla del testo con strutturazione locale, prelievo diretto della pagina, ed è un ordine di preferenza anche giuridica oltre che tecnica.

Il prelievo diretto è vincolato in tre modi che il codice impone da sé. Il `robots.txt` viene letto e rispettato per ogni singolo URL e non una volta per dominio, perché un portale può consentire le pagine di dettaglio ed escludere quelle di ricerca. In caso di file non leggibile la risposta è negativa: in assenza di permesso esplicito ci si astiene, non si presume. La frequenza è limitata a una richiesta ogni cinque secondi per dominio, e lo user agent dichiara chi è e a quale scopo.

Non esiste, e non va aggiunto, alcun meccanismo di aggiramento delle protezioni anti bot: nessuna rotazione di identità, nessun browser headless per superare un blocco, nessun servizio di risoluzione di sfide. Se un sito risponde con un blocco, la risposta corretta è fermarsi. Il valore dello strumento non dipende dal prelievo automatico, e le due vie alternative restano sempre praticabili.

## I servizi autenticati dell'area riservata, e i loro vincoli

Il progetto usa quattro servizi dell'area riservata dell'Agenzia delle Entrate, a mano e non da programma, con la sola eccezione facoltativa detta in fondo a questa sezione: le forniture dei dati OMI, le visure e le ispezioni ipotecarie, la consultazione dei valori immobiliari dichiarati e la consultazione dei fogli di mappa. Accedendovi si accettano le condizioni generali per l'accesso diretto ai servizi telematici di consultazione della banca dati catastale, emanate con decreto del direttore dell'Agenzia del Territorio del 4 maggio 2007 e da ultimo integrate con provvedimento del 28 giugno 2017. Da quelle condizioni discendono tre vincoli operativi che vale enunciare, perché due riguardano il codice e uno riguarda l'uso.

Il primo è che l'accesso avviene previa autenticazione personale nell'area riservata, e questo chiude la questione dell'automazione: simulare quell'autenticazione significherebbe usare le credenziali di una persona per far interrogare la banca dati a un programma, che è esattamente il contrario di ciò che l'articolo 2 prevede. È la stessa conclusione di ADR-004, raggiunta per una via diversa: lì era il `robots.txt` a mancare, qui è l'autenticazione a esserci.

Il secondo è l'articolo 5, per cui l'Agenzia si riserva di introdurre limiti al numero di interrogazioni giornaliere per singolo utente. Anche prescindendo dall'autenticazione, un uso automatizzato e ripetuto ricadrebbe nell'uso eccessivo di cui l'articolo 3 rende responsabile l'utente, e l'articolo 4 sanziona la violazione con l'inibizione del servizio. Il rischio, quindi, non è teorico: è la perdita dell'accesso.

Il terzo riguarda cosa si fa dei dati una volta ottenuti. L'articolo 3 impegna a usare informazioni e documenti esclusivamente per i fini consentiti dalla legge e nel rispetto della normativa sulla protezione dei dati personali. Valutare l'acquisto di un immobile su cui si sta trattando è un fine consentito e proporzionato; costruire un archivio, ridistribuire i documenti o consultare immobili estranei alla trattativa non lo sono. Le visure e le ispezioni sul venditore contengono dati personali di terzi, e restano quindi sotto `_notes/`, che non è versionato, insieme a tutto il materiale della trattativa.

A queste si aggiunge un obbligo specifico della fornitura OMI, che è gratuita ma richiede di citare la fonte quando i dati vengono usati. La stringa dovuta è `Agenzia Entrate - OMI`, sta nella costante `omi.ATTRIBUZIONE`, ed è stampata in coda a ogni interrogazione e dichiarata nel foglio Fonti del workbook accanto alle colonne che ne derivano.

L'eccezione è del 25 dicembre 2026, per ADR-031. Il comando `valuta.py visura` parla con `visura-api`, un programma di terzi che entra in SISTER in modo automatico con le credenziali di chi lo ha avviato, cioè proprio ciò che i primi due vincoli sconsigliano. L'autore stesso avverte che può violare le condizioni del servizio. Il progetto non risolve la questione e non la nasconde: l'uso è una scelta di chi possiede le credenziali e ne rischia l'accesso, nessuna richiesta parte o si ripete da sola, le credenziali non passano da qui, e la rendita si può sempre chiedere all'agenzia. Il comando non può stare nell'applicazione web, perché chiunque vi avesse accesso interrogherebbe il catasto con l'identità di una persona sola; una prova in `tests/test_catasto.py` lo controlla. Gli intestatari escono solo a video, salvo l'opzione che li conserva in una cartella non versionata.

## Che cosa parte verso Zornade

A Zornade arrivano Comune, foglio e particella, sia dalla riga di comando sia dal Worker; la sola riga di comando può mandare anche le coordinate di un punto o, in un caso, il nome della via senza il civico. Non partono il prezzo né l'obiettivo di trattativa. Il fornitore impone un'attribuzione visibile, che il comando stampa, e vieta di ridistribuire i dati grezzi. Prima di vendere l'applicazione i suoi termini vanno riletti, perché l'uso oggi previsto è quello proprio.

## I dati che non si raccolgono

Recapiti telefonici, indirizzi email e nomi di venditori privati e di agenti sono dati personali. Non vengono estratti dal prelievo, e il prompt del modello locale contiene l'istruzione esplicita di non riportarli. Il registro raccoglie i soli attributi economici e tecnici dell'immobile, più il link alla fonte, che è il modo corretto di riferirsi al contenuto altrui senza appropriarsene.

Sul diritto sui generis del costitutore di banca dati la posizione è che la raccolta qui è puntuale e finalizzata a una decisione di acquisto personale, non un'estrazione sistematica di cataloghi. Il limite pratico è la scala: decine di annunci seguiti nel tempo, non migliaia raccolti in massa.

## Perché il modello linguistico è locale

La strutturazione del testo di un annuncio è un compito che un modello linguistico svolge bene ed è l'unico punto del progetto in cui ne serve uno. La scelta di usare un'istanza sulla rete di casa invece di un servizio in cloud è una scelta di riservatezza: il testo dell'annuncio, e con esso l'informazione su quali immobili si sta valutando e a che prezzo, è informazione sensibile su una trattativa in corso, e non c'è ragione perché lasci la rete locale.

La dipendenza è opzionale in senso forte. Il cliente solleva un'eccezione dedicata quando l'host non risponde, la riga di comando la intercetta e suggerisce la verifica, e tutto il resto continua a funzionare.

Ciò che si chiede al modello, però, va scelto con un criterio, e il criterio non è quanto il modello sia capace di rispondere. Lo schema di estrazione contiene solo dati che stanno scritti nell'annuncio. Quando il 1 settembre 2026 il registro ha guadagnato i due campi del regime di acquisto, `venditore_impresa` è entrato nello schema perché la vendita diretta dal costruttore, o il prezzo dichiarato soggetto a IVA, sono informazioni che il testo porta; `prima_casa` non è entrato, perché non è una caratteristica dell'immobile ma della posizione di chi compra rispetto a esso, e il testo non la conosce. Chiederla comunque avrebbe prodotto una risposta, perché un modello linguistico risponde: sarebbe stata un'ipotesi presentata come dato estratto, che è il modo peggiore di riempire un campo che decide le imposte.

Dallo stesso passaggio viene un presidio sull'output. Un modello, a una domanda che somiglia a un booleano, risponde volentieri `true`, ed Excel confronta il testo senza distinguere le maiuscole ma `true` resta diverso da `SI`: il foglio lo avrebbe letto come un NO senza segnalare nulla. I quattro campi a tre stati si normalizzano quindi in `__post_init__` della dataclass, cioè su ogni annuncio da qualunque origine e non solo su quelli che passano dal modello, e la normalizzazione si ferma dove finisce la certezza, lasciando intatto ciò che non riconosce. Il principio generale, che vale per qualunque output di un modello linguistico che entri in un calcolo, è che va normalizzato al confine e non nel punto d'uso, e che ciò che non si riconosce non si traduce per ipotesi.

## Che cosa non entra nel repository

Il `.gitignore` esclude tre categorie distinte. Il materiale personale dell'utente in radice, cioè le cartelle di documentazione dei singoli immobili, le visure, le planimetrie e i fogli di calcolo storici, perché contiene dati di trattative reali. Il materiale di terzi scaricato come riferimento sotto `_notes/`, perché non è nostro da ridistribuire. Gli artefatti rigenerabili, cioè il workbook prodotto e i file OMI scaricati, perché si ricostruiscono dal codice e peserebbero inutilmente sulla storia.

Anche l'archivio degli annunci in `data/annunci.csv` resta fuori, e la scelta merita una riga di spiegazione perché non è ovvia. Il file è piccolo ed è il lavoro di ricerca di chi usa lo strumento, quindi versionarlo sarebbe naturale; contiene però i link agli immobili in trattativa e la colonna del prezzo obiettivo, che è la propria strategia di acquisto. In una repository destinata a diventare pubblica quella colonna è esattamente ciò che non si vuole pubblicare, e il valore di avere lo storico non compensa. Chi lavora in un repository privato tolga la riga dal `.gitignore`.

## Robustezza del generatore

Il generatore ha un modo di fallire che va conosciuto: scrive le formule senza valutarle, quindi produce file sintatticamente validi ma funzionalmente rotti senza segnalare nulla. Durante la costruzione un elemento di validazione dichiarato e mai associato ad alcuna cella ha generato un blocco XML vuoto che ha reso il file irricevibile per Excel. La difesa è lo script di verifica, non l'attenzione.

Il secondo modo di fallire è più insidioso perché non produce errori: una formula che punta alla riga sbagliata calcola un numero plausibile. La difesa qui è la doppia implementazione, cioè il confronto fra il risultato del workbook e quello del motore Python sullo stesso caso, ed è esattamente così che è stato trovato l'errore nella differenza fra i due patrimoni del foglio di confronto.

Quella difesa, però, ha un limite di copertura che il 1 settembre 2026 si è manifestato: vale sui valori che il motore Python calcola, e non su tutto ciò che il workbook contiene. Il verdetto fra comprare e affittare sul Cruscotto leggeva una coordinata fissa di un altro foglio, quella coordinata era diventata la riga sbagliata, e nessun confronto fra le due implementazioni lo copriva perché il motore Python non produce quel verdetto. Ne è seguita ADR-013, che vieta i riferimenti per coordinata e li sostituisce con nomi definiti fra fogli e con righe restituite dagli helper dentro le tabelle. La ragione è che quelle due forme falliscono in modo visibile, con un `#NOME?` in cella o un'eccezione alla generazione, mentre una coordinata sbagliata resta un riferimento valido a una cella diversa. È la stessa logica del presidio contro il primo modo di fallire: non si difende l'attenzione, si sceglie la forma che rende l'errore rumoroso.

## La sicurezza applicativa dell'applicazione web

Dal 7 settembre 2026 questa scheda copre anche il Worker, dove la sicurezza smette di essere una questione di perimetro legale e diventa codice che concede o nega.

Il verso dell'errore è la cosa da tenere a mente, ed è ADR-024. Con un database che applica regole dichiarative una regola dimenticata nega l'accesso, quindi si sbaglia rumorosamente e qualcuno se ne accorge subito. Con un'interfaccia di programmazione, come qui, una rotta che dimentica il controllo concede, quindi si sbaglia in silenzio e il dato di un cliente resta visibile a un altro finché non lo scopre lui. La contromisura non è raccomandare la forma giusta ma rendere impossibile quella sbagliata: una rotta non si registra chiamando il router, si registra passando da una funzione che pretende il requisito come argomento obbligatorio e consegna al gestore un contesto già autorizzato.

Le famiglie di rotte sono due, per ADR-029, e la separazione è una difesa. Quelle sotto un'organizzazione toccano i dati e chiedono un ruolo fra lettore, membro e amministratore; quelle di piattaforma toccano il registro delle organizzazioni e chiedono un livello fra supporto e superamministratore. Le due non si sommano e non si implicano: un superamministratore crea l'organizzazione di un cliente e ne nomina l'amministratore, e non ne legge gli immobili. Il registro delle rotte le distingue con un requisito discriminato e non con due campi facoltativi, perché con due facoltativi esisterebbe la rotta senza requisito.

Il limite di quella difesa va dichiarato. Dall'applicazione un superamministratore non può aggiungersi ai membri di un'organizzazione che esiste già, perché la rotta dei membri chiede il ruolo di amministratore dentro di essa: deve farsi aggiungere, e l'aggiunta lascia una riga. Questa scheda diceva il contrario fino al 27 dicembre 2026. Chi ha accesso diretto al database resta però in grado di leggere tutto. Cifrare i dati con una chiave che il fornitore non possiede è una scelta diversa e più costosa, che questo progetto non ha preso. Va detto per intero, perché le due promesse si confondono con facilità e chi compra il prodotto ha diritto di sapere quale gli si sta dando.

Tre difese non stanno nel codice delle rotte e vale sapere dove sono. Chiavi esterne, controllo sui valori ammessi e cancellazione a cascata vivono nello schema, in `app/migrazioni/`, dove nessuna rotta distratta può aggirarli. La forma valida di ciò che arriva dal browser vive in `app/src/condiviso/`, ed è la stessa che il browser applica per cortesia e che il Worker riapplica come difesa, perché chiunque può parlare all'interfaccia di programmazione senza passare dalla pagina. E l'invariante che un'organizzazione non resti senza amministratori vive nel server, perché è una condizione su un insieme di righe che lo schema non sa esprimere.

Dal 27 dicembre 2026 ogni scrittura deve dichiarare il corpo come `application/json`, altrimenti riceve 415. Serve contro la pagina di un altro sito: un modulo HTML può mandare testo con la sessione di chi lo visita, mentre per mandare JSON il browser chiede prima un permesso che il Worker non concede. Le letture non passano da quel controllo. Quelle del catasto non scrivono niente ma consumano quota, e le copre la proprietà `SameSite` del cookie di Access, prescritta in [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md).

Nello stesso giro tre controlli sono diventati condizioni della scrittura, invece di letture fatte prima: la versione da cui parte un salvataggio, che se è superata riceve 409 e non scrive; il tetto di cinquecento immobili per organizzazione; la presenza di un altro amministratore quando se ne revoca o retrocede uno. Fatti prima, due richieste insieme li superavano entrambe. Le scelte stanno in ADR-035.

Le due rotte del catasto, dal 25 dicembre 2026 e per ADR-030, sono le sole che chiamano un servizio esterno. Il browser non parla con il fornitore, perché la chiave vi sarebbe leggibile da chiunque: la tiene il Worker, come segreto facoltativo. Vogliono il ruolo di membro anche se non scrivono niente, perché ogni richiesta consuma una quota unica per tutta l'applicazione.

Lo scambio con un file attraversa lo stesso confine delle rotte. Il documento importato è testo di provenienza ignota, quindi ogni voce passa dalla validazione condivisa, il file ha un limite in byte e uno in numero di voci, e la creazione parte solo dopo un'anteprima confermata. In uscita dal registro, `ponte.py` non scrive prezzo obiettivo, agenzia, contatto, note e link; restano indirizzi e prezzi richiesti, quindi il file esportato non si condivide.

Sui codici di rifiuto c'è una scelta di sicurezza travestita da dettaglio. A chi non è membro di un'organizzazione si risponde non trovato e non vietato, perché un divieto esplicito confermerebbe che quell'organizzazione esiste, e su un prodotto venduto a più agenzie l'esistenza di un cliente è già un'informazione. Il divieto esplicito resta per chi è membro con un ruolo insufficiente, dove la conferma non aggiunge nulla che il chiamante non sappia già.

L'identità non è scritta da noi: la stabilisce Cloudflare Access e arriva come token firmato a ogni richiesta. In sviluppo si accetta un'identità dichiarata da un'intestazione di comodo, e quella scorciatoia non si deduce dall'assenza di configurazione ma si dichiara: il valore predefinito della modalità è esercizio, quindi dimenticare la configurazione rende l'applicazione prudente e non aperta.
