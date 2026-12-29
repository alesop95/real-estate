---
generated-from-commit: a0b3420
generated-from-branch: main
generated-date: 2026-09-01
covers-paths:
  - src/**
  - tools/**
  - docs/**
  - app/**
last-verified-commit: 2449d8c
stato: applicazione web autenticata su Cloudflare; motore, server, sei aree e ponte dei dati scritti e provati in locale, niente in rete. Lavoro sul branch web-allineamento-catasto, pubblicato, con la richiesta di unione verso main aperta
---

# Lavoro in corso

> Verificata il 25 e il 27 dicembre 2026 sul contenuto poi committato in `6c53aaa`.

## Feature attiva: l'applicazione web da vendere

Cosa fa. Sposta lo strumento da workbook Excel generato in locale ad applicazione web autenticata, con i dati per organizzazione, in modo che si usi dal browser e si possa vendere a un'agenzia immobiliare. Il motore di calcolo resta lo stesso modello, riscritto in TypeScript per girare nel browser, con il motore Python come implementazione di riferimento da cui si generano i vettori di riscontro.

Dove vive. Branch `web-allineamento-catasto`, aperto da `web` al commit `bea2cfc`. La direzione, le piattaforme misurate, le alternative scartate, il funzionamento senza codice lato server e il piano in fasi stanno in [`docs/architettura-web.md`](../../docs/architettura-web.md). Le decisioni sono ADR-024 per la piattaforma e ADR-025 per la scelta di prodotto. La voce didattica è la 13 dello studio didattico.

Stato al 9 settembre 2026. È scritto e provato tutto ciò che non richiede un account. La fase uno è chiusa, cioè il motore in TypeScript con i duecentoundici vettori generati dal motore Python. La parte locale della fase due è chiusa, cioè lo schema del database, il Worker con le cinque rotte autorizzate e le trentacinque prove che girano dentro il runtime di Cloudflare con un D1 vero, senza account e senza rete. L'8 settembre si è aggiunto ciò che il passaggio successivo richiede: la procedura in nove passi di [`messa-in-rete.md`](../../docs/messa-in-rete.md), con il registro che ne segue l'avanzamento, e il flusso `.github/workflows/distribuzione.yml`, che prova a ogni spinta e distribuisce da `main` soltanto dopo che le prove sono passate. Da qui in avanti la parte remota è dell'utente, perché richiede di aprire l'account. Il 9 settembre, in attesa, è stata portata nel motore la simulazione del rischio, in Python come riferimento e in TypeScript per il browser: era l'ultima parte del modello a esistere soltanto come formule, l'interfaccia ne avrà bisogno nella sua area della decisione, e la conversione ha fatto emergere due difetti reali del foglio. Le prove dell'applicazione salgono a cinquantadue e i test Python a centosette.

Stato al 14 settembre 2026. La fase tre è cominciata e la prima delle sei aree è scritta e provata. Esiste la catena di costruzione, cioè l'interfaccia React costruita da Vite e servita come risorse statiche dallo stesso rilascio del Worker; esiste il modulo condiviso in cui vivono le regole che i due lati applicano entrambi, per ADR-027; e il catalogo delle trenta verifiche pre-acquisto ha smesso di essere una lista dentro il generatore Excel ed è diventato una fonte sola che alimenta il foglio e l'applicazione. L'area immobile porta anagrafica, regime di acquisto dichiarato per singolo immobile, le verifiche con stato e note, e l'anteprima esatta delle imposte di trasferimento ricalcolata dal motore a ogni battitura. Le prove dell'applicazione salgono a centotre, e con i livelli di accesso del 14 settembre a centosettantaquattro. La parte remota resta ferma in attesa dell'account, e la fase tre prosegue senza dipenderne.

Stato al 25 dicembre 2026. Le sei aree sono scritte tutte. Finanziamento, messa a reddito, decisione e portafoglio si sono aggiunte a immobile e costo, sopra un motore che adesso calcola anche simulatore del mutuo, surroga, confronto dei sei regimi, proiezione, prezzo massimo e scenari. Nell'area immobile c'è il pannello dei dati di particella, servito da due rotte nuove del Worker, che senza chiave si dichiara non attivo. Gli immobili passano fra registro locale, applicazione e workbook con un solo documento JSON. Non è ancora in rete niente: dei nove passi della procedura sono chiusi i primi due, e prima del terzo c'è una decisione del proprietario. Le decisioni della giornata sono ADR-030, 031, 032, 033 e 034, tutte proposte dall'agente e da confermare.

Stato al 27 dicembre 2026. I rilievi della revisione finale sono stati corretti, e un secondo agente ha provato a rompere ogni correzione, comprese le ultime due, sull'IRPEF del canone concordato e sulla gestione affidata a terzi. Ciò che resta è elencato sotto, in due gruppi: le decisioni del proprietario e i punti aperti che non ne dipendono.

### Definizione di completamento della feature web

- [x] Studio dello stack, con gli assi derivati dalle capacità del programma e non dal listino
- [x] Limiti delle fasce gratuite letti sulle pagine dei fornitori, datati e registrati fra le fonti
- [x] Scelta della piattaforma con il prezzo dichiarato, e alternative scartate con la ragione
- [x] Vincolo di riservatezza riscritto: che cosa può stare in rete e che cosa no
- [x] Voce didattica sul metodo di misura di una fascia gratuita
- [x] Fase uno: motore in TypeScript, generatore di vettori dal motore Python, suite che li verifica. Duecentoundici casi, tolleranza 1e-9 relativo dichiarata prima, tutti passati, più un caso che deve fallire
- [x] Fase uno, ricaduta: corretto il difetto del motore Python che il generatore ha fatto emergere, cioè la divisione per zero nel tasso interno sui flussi mensili
- [x] Fase due, parte locale: schema del database, verifica del token di Access, autorizzazione dichiarata, cinque rotte, trentacinque prove contro un D1 vero dentro il runtime di Cloudflare
- [x] Fase due, presidio: il test che fallisce se la configurazione esce dal piano gratuito
- [x] Fase due, struttura: [`docs/struttura-del-progetto.md`](../../docs/struttura-del-progetto.md) e la voce didattica 15 sull'autorizzazione
- [x] Fase due, procedura: [`messa-in-rete.md`](../../docs/messa-in-rete.md) in nove passi, ciascuno con la ragione, l'azione esatta, che cosa riportare e come si verifica, più il registro dell'avanzamento con le date
- [x] Fase due, distribuzione automatica: `.github/workflows/distribuzione.yml`, con le prove a ogni spinta su `main` e `web` e sulle richieste verso `main`, la distribuzione dal solo `main` dopo che sono passate, le migrazioni applicate prima del codice e il controllo che i vettori di riscontro non siano scaduti
- [ ] Fase due, parte remota: account aperto, D1 creato, Access configurato, prima distribuzione. Chiusa quando l'applicazione risponde all'indirizzo e le prove girano anche contro il database vero. È l'unica voce che l'ambiente di sviluppo non può chiudere da solo
- [x] Simulazione del rischio nel motore, in Python come riferimento e in TypeScript per il browser, con le estrazioni come parametro per ADR-026, cinquantadue vettori, l'accordo con il foglio congelato in un test e la voce didattica 16
- [x] Fase tre, catena di costruzione: interfaccia React con TypeScript costruita da Vite verso `app/statico/`, sezione delle risorse statiche in `wrangler.toml` con il non trovato che passa al Worker, e il ripiego della pagina singola scritto nel Worker perché non intercetti anche `/api`
- [x] Fase tre, regole condivise: `app/src/condiviso/` con la forma dell'immobile, la sua validazione, i suoi predefiniti e la gerarchia dei ruoli, importati dal Worker e dal browser, per ADR-027
- [x] Fase tre, catalogo delle verifiche: estratto dal generatore Excel in `src/immobiliare/verifiche.py` ed emesso in TypeScript da `tools/genera-motore.py`, quarta uscita del presidio con il suo controllo di scadenza
- [x] Fase tre, prima area: l'immobile con anagrafica, regime di acquisto per singolo immobile, le trenta verifiche con stato e note, e l'anteprima esatta delle imposte di trasferimento calcolata dal motore mentre si digita
- [x] Fase tre, prove: cinquantuno nuove fra modulo condiviso, modello puro dell'area, cliente e sezione con il suo hook, per un totale di centotre
- [x] Fase tre, design: sgrossatura iniziale sul sistema di `minimalist_real_estate_spec.md`, con i caratteri dichiarati nei token ma nessuna richiesta a un dominio di terzi; il raffinamento passerà da Claude Design
- [x] Fase tre, architettura delle aree: il contesto di lavoro passa al guscio e una sezione riceve immobile, ruolo e salvataggio, per ADR-028; la forma del documento delle ipotesi è dichiarata una volta in `app/src/condiviso/ipotesi.ts` e la conservazione diventa l'unico modo di scrivere
- [x] Fase tre, predefiniti generati: quinta uscita del presidio, i valori delle dataclass di ingresso di `calcoli.py` emessi in TypeScript, e i tre che l'introspezione non vede derivati con una prova che li presidia
- [x] Fase tre, seconda area: il costo dell'operazione, con mediazione, notaio, altri costi e gli oneri iniziali del mutuo, il costo totale, l'esborso iniziale e l'avviso sul rapporto fra mutuo e prezzo
- [x] Livelli di accesso: quattro, cioè lettore, membro e amministratore dentro un'organizzazione, più il livello di piattaforma con supporto e superamministratore, per ADR-029; rotte per i membri e per le organizzazioni, invariante dell'ultimo amministratore, e la schermata di amministrazione con i suoi due pannelli
- [x] Presidio del flusso corretto: il controllo sul segnaposto del database è passato dalle prove al passo che distribuisce, dove suona una volta sola invece che a ogni spinta
- [x] Fase tre, le altre quattro aree: finanziamento, messa a reddito, decisione, portafoglio
- [x] Motore esteso: simulatore, surroga, regimi, proiezione, confronto con l'affitto, prezzo massimo, sensibilità al prezzo e scenari, in Python e in TypeScript con la terza famiglia di vettori, per ADR-034
- [x] Dati di particella: due rotte del Worker e il pannello nell'area immobile, per ADR-030, provati su risposte costruite
- [ ] Dati di particella: prima chiamata vera, che aspetta la chiave del proprietario
- [x] Giro completo delle sei aree in un browser, con il Worker e il database locali, il 25 dicembre 2026 su un immobile inventato: chiude la fase tre. Lo stesso immobile, esportato e portato nel workbook, dà in Excel gli stessi numeri
- [x] Due persone sullo stesso immobile non si cancellano più il lavoro: il salvataggio dice da quale versione è partito, il server risponde 409 se è cambiata, l'interfaccia unisce le due versioni e lo dice. Visto nel browser il 26 dicembre
- [x] Rilievi della revisione finale sull'applicazione, corretti e provati il 27 dicembre 2026: tipo del corpo delle scritture, tetto all'elenco e all'importazione, campi che Costo non mostra, pulsante Nuovo fuori dall'area Immobile, ruolo cambiato a se stessi, errori di rete in italiano, prove Python e gruppo di concorrenza nel flusso di distribuzione. Le scelte sono in ADR-035
- [x] Rilievi della stessa revisione sul modello, corretti e provati il 27 dicembre 2026 in Python, in TypeScript e nel foglio: costi in quota del ricavo nella simulazione e nel tornado, moltiplicatore IMU per categoria, reddito dichiarato e locazione breve al 26 per cento portati nel workbook, imponibile IRPEF del canone concordato al 66,5 per cento, gestione affidata a terzi nei fogli Scenari e Confronto immobili
- [x] Fase quattro: passaggio dal registro all'applicazione, con le verifiche comunali già lette, e dall'applicazione al workbook, per ADR-032
- [x] Decisione sul metodo di pagamento chiesto per attivare Zero Trust: accettato dal proprietario il 27 dicembre 2026, ADR-036
- [ ] Fase cinque: una voce didattica per ogni passo che introduce un pattern, con il codice reale prima e dopo. Al 27 dicembre 2026 lo studio arriva alla voce 24
- [ ] Licenza rivista, perché MIT permette a chiunque di rivendere lo stesso codice

### Decisioni che aspettano il proprietario

Nessuna blocca più la messa in rete. Bloccano la vendita la licenza, i termini di Zornade e gli ambienti separati. La chiave di Zornade accende la parte catastale. La pulizia della storia git dai dati reali già pubblicati non blocca niente ma non migliora aspettando.

Da confermare o correggere le decisioni da ADR-030 ad ADR-035, tutte proposte dall'agente, compreso il tetto di cinquecento immobili per organizzazione.

Nomina di un amministratore da parte del superamministratore, dentro un'organizzazione che esiste già. Oggi non può, e se l'unico amministratore se ne va serve una scrittura SQL a mano. Con quella rotta potrebbe però nominare se stesso ed entrare nei dati del cliente, cioè cambierebbe il perimetro di ADR-029.

Categorie non abitative, cioè uffici, negozi e gli altri gruppi. Soltanto l'IMU è calcolata con la loro regola; imposte di acquisto, prezzo-valore e regimi di locazione restano quelli di un'abitazione. O si escludono dall'applicazione o si modellano. Il limite è scritto nel foglio e nei documenti.

Effetti dell'inflazione, cioè rendimento reale e canone perso rinunciando all'indicizzazione. Il motore TypeScript li calcola e le prove li coprono, ma nessuna schermata li mostra. O entrano nell'area Decisione o si tolgono da `app/src/motore/esito.ts`.

«Salva come nuovo» quando un collega elimina l'immobile che si sta modificando. La bozza resta a video e il salvataggio risponde che l'immobile non esiste, ma non c'è un gesto per farne uno nuovo, e la voce resta nell'elenco fino alla ricarica.

Aggiornamento fiscale del 2027. Dal 1° gennaio si applica il testo unico approvato con d.lgs. 117/2026, e una parte dei riferimenti al TUIR in [`docs/fonti.md`](../../docs/fonti.md) va rinumerata. La legge di bilancio 2027 al 27 dicembre non risultava approvata: va letta in Gazzetta Ufficiale e recepita in `parametri.py`, almeno per la cedolare sui concordati stipulati nel 2027. Al proprietario spetta dire quando farlo e da quale data usare i valori nuovi.

### Punti aperti che non aspettano una decisione

- [x] Prima corsa su GitHub del flusso nuovo: la prima è caduta sull'ultima cifra dei vettori, la seconda, sul commit `2449d8c`, è passata in ogni passo in un minuto e trentadue secondi, prove Python su Linux comprese. Il lavoro di distribuzione non è mai partito, perché parte solo da `main`
- [ ] Tempo di calcolo della rotta dell'elenco, da misurare in esercizio contro i dieci millisecondi del piano
- [ ] Forma vera delle risposte di Zornade, compresi i caratteri ammessi nell'identificativo di particella: il server accetta lettere, cifre, punto, trattino e trattino basso
- [ ] Unione di due versioni nell'area Messa a reddito: scegliendo un regime concordato mentre un collega dichiara il canone concordato vero, resta la copia del canone libero. Letto nel codice, non eseguito
- [ ] Immobili salvati prima del 27 dicembre: portano tasso e durata predefiniti scritti da Costo, e il portafoglio li crede dichiarati. Dal documento non si distinguono
- [x] Chi ha un livello di piattaforma e nessuna organizzazione legge ora, in tutte le aree, che non fa parte di nessuna organizzazione; prima leggeva che il suo ruolo era di sola lettura
- [x] I commenti di `app/migrazioni/0002_gestori.sql` dicono ora ciò che fanno le rotte: un superamministratore non può aggiungersi ai membri da solo, e il supporto vede quanti membri ha un'organizzazione e non chi sono
- [ ] I fogli Rischio e Scenari tassano sempre con la cedolare sul canone libero, anche per una locazione breve al 26 per cento o in IRPEF. Il comando `app workbook` ora lo segnala, il calcolo del foglio non cambia
- [ ] La trattazione LaTeX è modificata e non ricompilata, perché su questa macchina TinyTeX manca

## Feature chiusa: strumento di valutazione completo

Cosa fa. Genera un workbook Excel interattivo di ventun fogli che valuta l'acquisto di un immobile residenziale in Italia nelle tre destinazioni possibili, con i parametri fiscali 2026, la simulazione probabilistica del rischio e la ripartizione fra comproprietari, e tiene un registro degli immobili in valutazione con acquisizione dei dati rispettosa delle regole dei portali.

Stato al 1 settembre 2026, seconda parte della giornata: non c'è una feature aperta sul modello. L'ultima aggiunta non riguarda il calcolo ma l'uso, cioè l'indice navigabile del workbook e il manuale operativo, nati da una segnalazione d'uso e non da un difetto di numeri. Tutte le voci della definizione di completamento sono chiuse, le tre voci di "Prossimo" della roadmap sono chiuse, i quattro limiti dichiarati che avevano una correzione delimitata sono stati corretti, e il lavoro è committato con l'albero pulito. Le schede di questa cartella erano allora ancorate al commit `a0b3420`.

## Definizione di completamento

- [x] Parametri fiscali 2026 verificati sulle fonti e datati
- [x] Motore di calcolo in Python con imposte, mutuo, locazione, metriche, confronto
- [x] Generatore del workbook con formule vive e nomi definiti
- [x] Verifica del workbook con Excel, nessuna cella in errore
- [x] Coincidenza fra motore Python e workbook sul caso di riferimento
- [x] Registro degli annunci con verifica del robots.txt e riversamento nel workbook
- [x] Modulo delle quotazioni OMI, con mirror open data e import della fornitura ufficiale
- [x] Modulo dei tassi correnti dal portale dati della Banca centrale europea
- [x] Cliente del modello linguistico locale, opzionale
- [x] Schede di dominio e registro delle fonti
- [x] Adozione del sistema di progetto del template
- [x] Suite di test automatici: motore di calcolo e struttura del workbook
- [x] Riordino della cartella, con il materiale personale sotto `_notes/` e la sua mappa
- [x] Foglio Confronto immobili, alimentato dal registro annunci
- [x] Simulatore mutuo con rimborsi volontari e percorso del tasso
- [x] Guide d'uso, tecnica e non tecnica, foglio per foglio
- [x] Foglio Comproprietà e documento sull'acquisto in più persone
- [x] Cruscotto di sintesi come primo foglio
- [x] Foglio Rischio: mille scenari con estrazioni fisse, analisi a tornado
- [x] Guida di avvio da zero
- [x] Registro delle fonti con l'uso tecnico di ciascuna e le lacune dichiarate
- [x] Strato didattico: master a undici voci e undici approfondimenti
- [x] Foglio Dossier tecnico: settantatré documenti pre-acquisto con norma, peso e costo
- [x] Modulo `indicatori.py`: euro short-term rate e prezzi al consumo ISTAT
- [x] Blocco delle quotazioni OMI di zona nel foglio Confronto immobili, con lo scarto calcolato sul prezzo che il foglio usa
- [x] Regime di acquisto per riga, con il vuoto come terzo stato che eredita dal foglio Immobile
- [x] Normalizzazione dei campi a tre stati in ingresso
- [x] Riferimenti fra fogli per nome definito, e righe delle tabelle catturate invece che calcolate per offset
- [x] Prezzo massimo sostenibile in forma chiusa, con la cella di verifica accanto
- [x] Avvertenza nel foglio Confronto affitto per il caso senza mutuo
- [x] Percorso del tasso a sei gradini, con la misura del rialzo dalla serie storica dell'Euribor
- [x] Segnale di chiusura del piano nel Simulatore mutuo
- [x] Commit del lavoro del 1 settembre e ancoraggio dei frontmatter
- [x] Indice navigabile come primo foglio, con collegamento a ogni foglio e ritorno da ogni foglio
- [x] Manuale operativo: ogni comando con ogni opzione, ogni campo del registro, ogni foglio, diagnostica
- [x] Catena dei tassi: dall'overnight della BCE al preventivo, con gli scarti che la scompongono
- [x] Effetto dell'inflazione: Fisher esatto, scomposizione per componente, costo dell'indicizzazione rinunciata
- [x] Trattazione LaTeX della matematica del modello, con la tavola simbolo-cella-funzione
- [x] Workbook precompilato da una riga del registro, con l'azzeramento dei campi assenti
- [x] Comando che dice che cosa manca su ogni immobile e che cosa quel dato blocca
- [x] Controlli di plausibilità sugli input, nel Cruscotto, con il contatore in testa
- [x] Scheda di trattativa di una pagina in LaTeX, con il rifiuto di stampare ciò che non è calcolabile
- [x] Cinque colori con la legenda che li mostra, e colore proprio per le celle da scegliere
- [x] Fascia in testa a ogni foglio: qui si scrive oppure qui si legge
- [x] Opzioni della riga di comando per i campi che il comando mancanti chiede
- [x] Il percorso operativo e la mappa delle fonti in due diagrammi
- [x] Riordino di output in una cartella per immobile, e del LaTeX sotto docs/matematica
- [x] Il workbook precompilato non sovrascrive più il file-modello
- [x] Trattazione leggibile da zero: capitolo sulla notazione e 27 letture a parole
- [x] Tipografia italiana su tutto il progetto: accenti, trattini, con gli strumenti istanziati
- [x] Fusione delle due guide d'uso in [`guida-al-workbook.md`](../../docs/guida-al-workbook.md), senza perdita di contenuto
- [x] README pubblico completo, con architettura, modello, fonti e collegamenti verificati
- [x] Indice della documentazione, e prova di organizzazione in un vault Obsidian
- [x] Vault Obsidian aperto sulla radice, con la configurazione scritta nei file e non cliccata
- [x] Plugin allineati agli altri vault della macchina, alle stesse versioni
- [x] Forma del grafo misurata invece che prevista, e la previsione sbagliata conservata come lezione
- [x] Riferimenti fra documenti convertiti in collegamenti veri, da 15 a 186 archi, con lo strumento che mantiene la convenzione
- [x] Convenzione dei collegamenti dichiarata in [`interaction-style.md`](../rules/interaction-style.md), perché uno strumento senza regola è conoscenza che si perde
- [x] Trascrizione ChatGPT assorbita e cancellata, con l'imposta di soggiorno portata in [`fiscalita-locazione.md`](../../docs/fiscalita-locazione.md)
- [x] Comando `comune`: collegamento calcolato agli atti IMU, registro delle verifiche con la data, quattro esiti di scadenza
- [x] Tariffa dell'imposta di soggiorno di Civitanova letta e registrata, con la distinzione fra fonte operativa e atto
- [x] Cinque fonti nuove registrate in [`fonti.md`](../../docs/fonti.md), tutte aperte e verificate, nessuna citata di seconda mano
- [x] Fornitura OMI ripulita dalle righe del Piemonte, e il filtro trasformato in opzione `omi importa --regione`
- [x] Importazione resa atomica, con il rifiuto di un filtro che non tiene nessuna riga
- [x] Fattore comune nella simulazione del rischio, con la riduzione esatta al caso indipendente verificata in Excel
- [x] Studio dello stack per portare lo strumento in rete, con le fasce gratuite misurate e le piattaforme escluse
- [x] Commit della tracciatura del 4 settembre, eseguito dal proprietario

## Riconciliazione

L'ultima è del 27 dicembre 2026: `design-and-security.md` è ancorata a `6c53aaa`, le altre cinque a `2449d8c`, il commit che ha corretto le verifiche su GitHub. Lo studio didattico resta ancorato ad `a0b3420`. Lo stato di ciascuna lo dice `python tools/verifica-schede.py`.

La precedente è del 1 settembre 2026. Allora le sette schede di questa cartella, cioè [`STACK.md`](STACK.md), [`design-and-security.md`](design-and-security.md), [`deployment.md`](deployment.md), [`dev-testing.md`](dev-testing.md), `current-work.md`, [`roadmap.md`](roadmap.md) e [`studio-didattico-master.md`](studio-didattico-master.md), ebbero `generated-from-commit` e `last-verified-commit` ancorati ad `a0b3420`, al posto dei segnaposto. Prima di ancorarle, `design-and-security.md` e `deployment.md` sono state allineate al lavoro della giornata, perché erano le due schede che non avevo toccato ma che il lavoro aveva reso in parte non più vere: la prima sul criterio con cui si sceglie cosa chiedere al modello locale e sul limite di copertura della doppia implementazione, la seconda sulla terza scadenza ricorrente e sul principio che una funzione di rete non entra nella catena che produce un artefatto.

Alla riconciliazione successiva la cosa da verificare per prima è se `parametri.py` sia stato toccato, perché governa due date indipendenti: la `REVISIONE` fiscale e il `verificato_il` delle risalite dell'Euribor.

## Domande aperte

Restano aperte le questioni che non hanno una correzione delimitata, e per ciascuna è scritto perché.

La fornitura OMI aggiornata richiede autenticazione personale ai servizi telematici e non è automatizzabile, per ADR-011. La scelta è accettare il download manuale semestrale, normalizzato da `omi.importa_fornitura`.

L'approssimazione che questa scheda segnalava nella tabella sul prezzo del foglio Scenari non c'è più: ogni riga ricalcola imposte, provvigione, parti fisse e utile a quel prezzo, e l'applicazione fa lo stesso con `sensibilitaPrezzo`. Di quel foglio restano da portare nell'applicazione la griglia tasso per canone e il canone minimo.

La simulazione del rischio applicata alla locazione breve usa le volatilità pensate per quella lunga, quindi sottostima l'incertezza di quel caso. Correggerla richiede una misura della volatilità dell'occupazione breve, che il progetto non ha da una fonte.

La decisione sul metodo di pagamento per Zero Trust, con le due strade, è scritta in [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md#la-decisione-da-prendere-prima-del-passo-3) ed è presa con ADR-036; le altre sono raccolte sopra, in «Decisioni che aspettano il proprietario».

Il piano del Simulatore mutuo si ferma a quarant'anni di rate, e sotto la modalità che riduce la durata un rialzo forte può non chiudere il piano entro la tabella. Dal 1 settembre il foglio lo dichiara con due righe di esito, ma non lo risolve: risolverlo richiederebbe una tabella più lunga di quanto abbia senso per un mutuo residenziale.

Nel foglio Confronto immobili restano globali l'opzione prezzo-valore e la qualifica di immobile di lusso, prese dal foglio Immobile. Dal 14 settembre 2026 il limite vale per il solo workbook: nell'applicazione web i quattro valori del regime di acquisto, cioè prima casa, prezzo-valore, venditore impresa e nuova costruzione, sono attributi di ciascun immobile, e l'area portafoglio confronta ogni riga con le proprie ipotesi. Portarle nel registro sarebbe meccanicamente identico a quanto fatto per prima casa e venditore impresa, e non è stato fatto perché la prima è una scelta che conviene quasi sempre e la seconda riguarda un caso raro: se in lista compare un immobile in categoria A/1, A/8 o A/9, va valutato a parte.

## Prossima azione concreta

La messa in rete, dal passo 3, dopo l'accesso di wrangler sulla postazione in uso. La [richiesta di unione verso `main`](https://github.com/alesop95/real-estate/pull/1) è aperta e si fonde al passo 9, quando `wrangler.toml` porta i valori dei passi 3 e 7 e il token è fra i segreti del repository. Per rifare il giro nel browser servono `npm run migra:locale` una volta, poi `npm run anteprima` per il Worker e il database locali e `npm run sviluppo` per l'interfaccia.

Il login della riga di comando, la carta, il pannello di Access e i segreti sono gesti del proprietario. I comandi sull'account li lancia lui, oppure l'agente quando lui lo chiede per quel comando. Sono i passi da 3 a 8 di [`messa-in-rete.md`](../../docs/messa-in-rete.md). Il passo 9 serve solo se l'applicazione resta in piedi, e fino ad allora la richiesta di unione resta aperta. Lo stato di avanzamento è il registro in fondo a quel documento.

Sull'uso dello strumento di oggi, che resta il banco di prova, manca la rendita catastale sugli immobili a registro. Dal 25 dicembre c'è un comando che può leggerla, `valuta.py visura`, da valutare con le cautele di [`docs/catasto-e-visure.md`](../../docs/catasto-e-visure.md); la via ordinaria resta chiederla all'agenzia. L'aliquota IMU del Comune si legge dal collegamento che `valuta.py comune` costruisce e si annota con la data.
