---
generated-from-commit: a0b3420
generated-from-branch: main
generated-date: 2026-09-01
covers-paths:
  - tools/verifica-excel.ps1
  - tests/**
  - app/test/**
  - app/vitest.config.ts
  - app/vitest.workers.config.ts
last-verified-commit: 2449d8c
---

# Verifica

> Verificata il 25 e il 27 dicembre 2026 sul contenuto poi committato in `6c53aaa`. La sera del 27 la prima corsa su GitHub è caduta su `genera-motore.py --check`: il confronto era sul testo e Linux scrive diversa l'ultima cifra di alcune potenze. Ora i numeri dei vettori si confrontano entro la tolleranza che i file dichiarano, un miliardesimo, mentre nomi, struttura e testi devono coincidere.

## I quattro livelli

Il primo livello è la verifica formale del workbook. Lo script `tools/verifica-excel.ps1` lo apre con Excel via automazione COM, forza un ricalcolo completo con `CalculateFullRebuild`, raccoglie con `SpecialCells` tutte le celle che valutano a errore e le elenca con la formula che le ha prodotte, poi stampa i valori chiave e le sezioni di sintesi. Termina con codice diverso da zero se trova errori, quindi è usabile come cancello prima di un commit.

Due dettagli di ambiente che vanno ricordati perché fanno perdere tempo. L'automazione COM di Excel espone i metodi nella lingua di installazione, e con una console italiana il late binding di PowerShell non risolve `Open`: la chiamata va fatta con `InvokeMember` passando esplicitamente la cultura `en-US`. E il messaggio di errore che dice che il metodo non esiste è lo stesso che si ottiene quando il metodo esiste ma il file è malformato, per cui va isolata la causa provando ad aprire un file banale.

Il secondo livello è la bisezione sui fogli, quando il workbook non si apre. Si generano workbook progressivi con un foglio in più alla volta e si prova ad aprirli tutti: il primo che fallisce identifica il foglio responsabile. È così che è stato trovato l'elemento di validazione vuoto sul foglio Mutuo.

Il terzo livello sono i test automatici in Python, in sei file sotto `tests/`. `tests/test_calcoli.py` copre il motore di dominio e congela il caso di riferimento. `tests/test_workbook.py` copre la struttura del workbook generato: l'elenco dei fogli, la presenza dei nomi definiti essenziali, e soprattutto la corrispondenza posizionale fra le colonne del foglio Annunci e l'ordine con cui `annunci.esporta_in_excel` le scrive, che è il contratto più fragile del progetto perché vive in due file diversi e nessun tipo lo protegge. Quel test esporta un annuncio noto e rilegge le celle una per una, e ha già ripagato il costo trovando un difetto reale: `openpyxl` ignora l'assegnazione quando si passa `value=None` a `cell()`, quindi un campo azzerato non ripuliva la cella e l'annuncio esportato ereditava in silenzio il dato di quello che occupava prima quella riga.

`tests/test_rischio.py`, dal 9 settembre 2026, copre la simulazione probabilistica in due modi distinti: congela le proprietà dichiarate in ADR-023, che sono la specifica del fattore comune, e congela i numeri che Excel calcola sul foglio Rischio, che sono la prova dell'accordo fra le due implementazioni. La seconda famiglia è la più preziosa e la più insolita del progetto, perché mette in un test il risultato di una misura fatta con un altro programma: se qualcuno cambia il modulo Python senza cambiare il foglio, o viceversa, il test lo dice il giorno stesso invece di lasciare che le due versioni della verità coesistano.

Dal 25 dicembre 2026 ci sono altri tre file. `tests/test_simulatore.py` copre simulatore del mutuo, surroga, regimi, proiezione, prezzo massimo e scenari, e tiene i valori letti da Excel sulle stesse ipotesi. `tests/test_catasto.py` copre i clienti di Zornade e di `visura-api` con risposte costruite dalla documentazione, quindi prova che il codice legge quella forma e non che i servizi rispondano così; contiene anche il controllo che il codice dell'applicazione non nomini l'indirizzo di `visura-api`. `tests/test_ponte.py` copre il passaggio fra registro, applicazione e workbook, compreso ciò che dal registro non deve uscire.

Il conto si rifà con `python -m pytest tests --collect-only -q`. Il 27 dicembre 2026, fra le 12:00 e le 12:04, sull'albero non committato, erano 349 prove tutte passate, eseguite in tre gruppi: 54 in `test_calcoli.py`, 173 in `test_catasto.py`, 25 in `test_ponte.py`, 31 in `test_rischio.py`, 37 in `test_simulatore.py` e 29 in `test_workbook.py`. La sera, con la prova sulla tolleranza dei vettori in `test_rischio.py`, sono diventate 350. Si usa il Python dell'ambiente del progetto, `.venv/Scripts/python`: con uno senza `openpyxl` tre file non si caricano e il conto si ferma a 123. Le ultime e quelle del ponte scrivono workbook interi e a macchina carica sembrano ferme: ciascuno dei due file ha richiesto quasi un minuto.

Una famiglia di test aggiunta il 1 settembre 2026 merita una nota di metodo, perché presidia una classe di difetto e non un calcolo. Sono i test che verificano come una formula cita altre celle, e sono scritti in termini di etichette e non di numeri di riga, così che continuino a valere dopo un riordino del foglio. Il test sul verdetto del Cruscotto verifica che il nome definito `conf_differenza` punti alla riga la cui etichetta è "Differenza a favore dell'acquisto", che è l'asserzione che avrebbe intercettato il difetto reale trovato quel giorno, cioè una coordinata fissa che era diventata la riga del patrimonio comprando e faceva dire al primo foglio del workbook il contrario di quello che il foglio di dettaglio concludeva. Il test sul conto economico della locazione verifica che il reddito operativo netto sommi esattamente le righe comprese fra il ricavo effettivo e se stesso, su tutte e quattro le colonne dei regimi e non solo sulla prima. Il test sulla tabella dei tre scenari è generico e non enumera le formule: estrae con un'espressione regolare tutti i riferimenti di colonna e verifica che ciascuno cada dentro la tabella e prima della riga che lo cita.

Un secondo criterio ricorrente in questi test è l'asserzione negativa, che spesso è quella che conta. Verificare che le due colonne del regime di acquisto esistano non protegge da nulla: se la formula delle imposte tornasse a citare i nomi globali, le colonne resterebbero al loro posto mostrando il regime della riga mentre il foglio calcola con quello globale. L'asserzione utile è che nella formula delle imposte i nomi `agevolata` e `da_impresa` non compaiano. Allo stesso modo, sul prezzo massimo sostenibile l'asserzione utile è che la formula non citi `incidenza_costi`, cioè che non sia tornata all'approssimazione per proporzione.

Un test che tocca la rete non è un test. La scansione delle risalite storiche dell'Euribor si verifica sostituendo la funzione di download con una lambda che restituisce una serie sintetica, costruita perché la peggiore finestra e l'escursione fra massimo e minimo divergano: è l'unico modo di verificare che la funzione stia misurando la finestra e non l'escursione. Accanto, un test di coerenza interna sui valori congelati in `parametri.RISALITE_EURIBOR` controlla che la finestra lunga non sia inferiore alla corta, che nessuna finestra superi l'escursione totale, e che i valori siano scritti in punti percentuali e non in frazione, perché un 3,78 riscritto come 0,0378 supererebbe ogni altro controllo e produrrebbe note del workbook che parlano di zero punti di rialzo.

Allo stesso genere appartiene il test sul foglio Dossier tecnico, che verifica che ogni riga porti uno dei tre soli valori ammessi nella colonna del peso. La ragione è che il contatore dei documenti bloccanti è un `COUNTIFS` su stringa esatta: un valore scritto anche solo con l'iniziale maiuscola non solleverebbe alcun errore, sparirebbe dal conteggio, e il Cruscotto direbbe che non manca nessun documento bloccante. È il modello di difetto contro cui vale la pena scrivere un test, cioè quello che produce un numero plausibile invece di un errore.

Il quarto livello, e il più importante per la correttezza sostanziale, è il confronto fra le due implementazioni. Lo stesso caso passa per il motore Python con `python tools/valuta.py riepilogo` e per il workbook, e i risultati devono coincidere. Sul caso di riferimento coincidono su costo totale, esborso, imposte, rata, reddito operativo netto, utile netto, rendimento netto, cap rate, cash on cash, debt service coverage ratio e cash flow.

## Il caso di riferimento

Immobile di categoria A/3, cinquantacinque metri quadri, rendita catastale di quattrocentocinquanta euro, prezzo trattato centoventimila, acquisto da privato con agevolazione prima casa e opzione prezzo-valore, mutuo di novantamila a tasso fisso del tre virgola due per cento su venticinque anni, canone atteso di cinquecento euro al mese in cedolare secca.

I valori attesi sono un valore catastale di 51.975 euro, imposte di trasferimento per 1.140, costi accessori per 11.557 pari al 9,63 per cento del prezzo, costo totale di 131.557, esborso iniziale di 41.557, rata mensile di 436,21, reddito operativo netto di 1.805, utile netto di 684, rendimento netto dello 0,52 per cento, cap rate dell'1,37, cash on cash del meno 10,95, debt service coverage ratio di 0,34 e cash flow annuo di meno 4.550 euro.

Se un cambiamento al generatore sposta uno di questi numeri senza che sia stata cambiata la regola corrispondente, è una regressione.

## Verifiche di dominio da tenere presenti

L'IRPEF lorda su trentamila euro di imponibile deve dare 7.100 euro con gli scaglioni 2026, cioè ventotto mila al ventitré per cento più duemila al trentatré. È il controllo più rapido per accorgersi che gli scaglioni sono rimasti a un'annualità precedente.

L'imposta di registro non può mai scendere sotto il minimo di legge, il che diventa vincolante su immobili con rendita catastale bassa: la formula usa un massimo e non una semplice moltiplicazione.

La detrazione degli interessi deve azzerarsi quando l'immobile non è abitazione principale, e il massimale deve scalare con la quota di acquisto.

Il prezzo-valore non si applica quando si compra da impresa con IVA, perché è una regola dell'imposta di registro: se il calcolo lo applicasse comunque, l'imposta risulterebbe sistematicamente sottostimata sugli acquisti da costruttore.

Il moltiplicatore catastale deve seguire l'agevolazione effettivamente applicabile e non quella richiesta. Sulle categorie A/1, A/8 e A/9 l'agevolazione non spetta mai, quindi il moltiplicatore torna a centoventi insieme all'aliquota del nove per cento: usare centodieci perché l'acquirente ha chiesto la prima casa sottostima l'imposta di circa un dodicesimo. Era un difetto reale, presente sia in Python sia nelle formule, trovato dal test sulla categoria di lusso.

## Prove di comportamento con Excel, oltre alla verifica formale

La verifica formale dice che nessuna cella è in errore, che è necessario e non sufficiente: una formula corretta che legge la cella sbagliata passa quel controllo. Per le funzionalità che dipendono da un input dell'utente serve una prova di comportamento, cioè aprire il workbook via automazione COM, scrivere gli input in memoria, forzare il ricalcolo e leggere l'esito, senza salvare.

Il pattern è quello dello script di verifica: `InvokeMember` con cultura `en-US` per aprire, `CalculateFullRebuild` dopo ogni scrittura, `$wb.Names.Item("nome").RefersToRange` per raggiungere una cella per nome definito invece che per coordinata, e chiusura con `Close(false)` perché il file su disco non va toccato. Le celle di un altro foglio non si raggiungono con `$ws.Range("nome")`, che è relativo al foglio e solleva un errore COM: va usata la collezione dei nomi del workbook.

Le prove eseguite il 1 settembre 2026, che vale ripetere dopo una modifica alle formule interessate: il regime di acquisto per riga, scrivendo NO nella colonna della prima casa di un annuncio e verificando che le sue imposte passino da 1.740 a 7.480 euro; l'avvertenza del confronto affitto, portando a zero l'importo del mutuo e verificando che il testo compaia; il verdetto del Cruscotto, marcando l'immobile come abitazione principale e portando il rendimento del portafoglio al nove per cento, dove la differenza vale meno 173.722 euro e il verdetto deve dire di restare in affitto, mentre il valore letto quel giorno, meno 114.579, contava la sola quota di condominio della locazione ed è superato dalla correzione del 25 dicembre 2026; il prezzo massimo con la sua cella di verifica, che deve chiudere a zero; il percorso del tasso a gradini, leggendo il tasso applicato ai mesi di confine, che sul rialzo 2022-2023 in tre gradini deve dare 3,20 fino al dodicesimo mese, poi 4,46, poi 5,72, poi 6,98; e la chiusura del piano nelle due modalità di rimborso, dove quella che riduce la durata non chiude e lascia 87.082 euro di debito, mentre quella che riduce la rata chiude in 300 mesi con la rata a 625,52 euro.

La prova del 9 settembre 2026 ha una forma diversa dalle precedenti e conviene descriverla, perché è riusabile ogni volta che una parte del foglio viene portata in Python. Invece di scrivere input e leggere un esito, legge tutto: le celle con nome definito che alimentano il foglio Rischio, la tabella dei percentili, le quattro probabilità e le ventiquattro celle del tornado, più le prime righe del foglio nascosto delle estrazioni, e le scrive in un file JSON. Un secondo script costruisce la base della simulazione da quei nomi ed esegue il modulo Python sugli stessi mille numeri estratti, poi confronta voce per voce. Il vantaggio è che il confronto non dipende dalla lettura a occhio di una schermata e produce un unico numero da guardare, cioè lo scarto relativo massimo, che quel giorno valeva 1,5 su dieci alla tredicesima dopo aver corretto la sola divergenza vera, cioè l'arrotondamento del mezzo. Lo stesso metodo è stato ripetuto il 27 dicembre 2026 su workbook scritti dal ponte, con dentro locazione breve al 26 per cento, IRPEF a cavallo di uno scaglione, negozio e ufficio: 324 valori in nove casi, scarto relativo massimo 5,6 su dieci alla dodicesima. I due script vivono fuori dal repository perché servono una volta per porto, mentre i valori che hanno prodotto restano dentro, congelati in `tests/test_rischio.py`.

Se Excel resta appeso dopo una prova, cosa che accade quando lo script termina senza rilasciare l'oggetto, la rigenerazione successiva del workbook falla con un errore di permesso sul file. Il processo va chiuso prima di rigenerare.

## Quando rigenerare e riverificare

Dopo ogni modifica alla simulazione del rischio, cioè a `src/immobiliare/rischio.py` o alle formule del foglio Rischio e del foglio nascosto delle estrazioni, si rigenerano i vettori e si guarda se i valori congelati in `tests/test_rischio.py` reggono ancora. Se non reggono la domanda da farsi è quale delle due parti si è mossa: un cambio voluto del modello va portato in entrambe e i valori congelati vanno rimisurati con Excel, mentre un cambio non voluto è un difetto e il test ha fatto il suo lavoro.

Dopo ogni modifica a `excel_builder.py` va rigenerato il workbook e rieseguita la verifica. Dopo ogni modifica a `parametri.py` vanno rieseguiti sia il riepilogo sia la verifica, e va aggiornata la data di revisione in testa al file insieme alla riga corrispondente in [`docs/fonti.md`](../../docs/fonti.md).

## Le prove dell'applicazione web, che sono un impianto a parte

Dal 7 settembre 2026 esiste una seconda suite, sotto `app/test/`, e non si somma alla prima ma le sta accanto: la prima verifica il modello e il workbook, questa verifica l'applicazione. Il 27 dicembre 2026, poco dopo mezzogiorno, le prove delle rotte erano 91 e quelle eseguite in Node 435, tutte passate, e il controllo dei tipi non dava errori.

I comandi, da `app/`, sono questi. Il primo esegue le due suite in fila e crea prima la cartella delle risorse statiche, senza la quale quella delle rotte non parte.

```
npm test                 le due suite, una dopo l'altra
npm run test:motore      motore, regole condivise, interfaccia e limiti, in Node
npm run test:server      rotte, identita', accessi e catasto, dentro workerd
npm run tipi             controllo dei tipi, senza emettere niente
```

Dal 25 dicembre 2026 le due suite sono due invocazioni di vitest 3 con due configurazioni, `vitest.config.ts` e `vitest.workers.config.ts`, e il file che le riuniva è stato tolto. La ragione dell'aggiornamento è concreta: la versione precedente del pacchetto che esegue le prove nel runtime di Cloudflare non si avviava quando il percorso del progetto contiene uno spazio, quindi le prove delle rotte non giravano affatto. Il flusso su GitHub esegue le due suite e il controllo dei tipi con Node 22, e poi il controllo che i vettori non siano scaduti. Dal 27 dicembre 2026 esegue anche le prove Python, in una forma che su Linux non è ancora stata provata. Parte solo dalle spinte su `main` e `web` e dalle richieste verso `main`.

Due esiti rossi non sono difetti del codice e vanno riconosciuti. Su Windows la suite delle rotte può chiudersi con avvisi `EBUSY` sulla cancellazione di cartelle temporanee, dopo che le prove sono passate. E le prove dell'interfaccia che attendono la comparsa di un elemento possono scadere se sulla stessa macchina gira insieme un lavoro pesante: è successo quel giorno lanciandole accanto alla suite Python, e una prova caduta così si rilancia da sola prima di cercarne la causa.

Girano in due ambienti diversi e la divisione non è organizzativa. Il motore di calcolo, le regole condivise, i modelli puri delle aree e i componenti dell'interfaccia girano in Node, perché sono aritmetica e funzioni pure e non hanno bisogno d'altro; quelli che hanno bisogno di un documento lo dichiarano da sé con una riga in testa al file. Le rotte e l'identità girano invece dentro workerd, cioè il runtime che Cloudflare esegue davvero, con un D1 vero creato per l'occasione: provarle contro un finto database darebbe una suite verde che non dice niente sul comportamento reale, e in particolare non direbbe nulla sui vincoli di integrità, che sono metà della difesa. Non serve alcun account e non esce niente in rete.

La regola di ripartizione, che discende da ADR-027, è che il contenuto di una regola condivisa si prova una volta sola in Node su una funzione pura, mentre la sua applicazione si prova dove ha una conseguenza. Provarla due volte nello stesso modo non aggiungerebbe niente; provarla nei due modi diversi copre sia il contenuto sia il collegamento.

Dal 27 dicembre 2026 una correzione si considera provata quando la sua prova cade togliendola. La mutazione si applica al volo, con una configurazione di vitest tenuta fuori dal progetto che sostituisce il testo mentre il file viene caricato, oppure su una copia temporanea: il sorgente non si tocca. Ha trovato due prove verdi che non misuravano niente, quella sull'aliquota della locazione breve nel foglio, che cercava il nome della cella in tutto il foglio e trovava la sua definizione, e l'assenza di una prova su `useLayoutEffect`, raccontata nella voce 24 dello studio didattico.

Tre presidi meritano di essere ricordati perché coprono difetti che non falliscono da soli. I vettori di riscontro tengono allineate le due implementazioni del motore, e la suite si rifiuta di partire se la revisione dei parametri non coincide con quella dei vettori. Il presidio della gratuità legge `wrangler.toml` e fallisce se vi compare uno dei prodotti del suo elenco, che dal 25 dicembre 2026 comprende anche R2, Workers KV, Pipelines, Workers AI e Browser Rendering, o se la modalità distribuita non è quella di esercizio. E per ogni rotta esiste la coppia di prove sul caso permesso e su quello negato, con il negato scritto per primo, perché una prova che verifica solo il permesso passa anche su un'applicazione che non controlla niente.

La prova più importante dell'intera suite è quella che pretende un non trovato quando un superamministratore chiede gli immobili di un'organizzazione di cui non è membro, per ADR-029. Fallirebbe se qualcuno aggiungesse al controllo di appartenenza una scorciatoia per il livello di piattaforma, e nessuna altra prova se ne accorgerebbe.

Un avvertimento di metodo emerso il 14 settembre: una prova che non trova un elemento per il suo nome sta quasi sempre dicendo che quel nome non è quello che credi. Il nome che una prova vede è lo stesso che sente chi naviga con un lettore di schermo, quindi quel genere di fallimento va letto come una segnalazione di accessibilità e non come un test da aggiustare.
