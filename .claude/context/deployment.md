---
generated-from-commit: a0b3420
generated-from-branch: main
generated-date: 2026-09-01
covers-paths:
  - pyproject.toml
  - requirements.txt
  - tools/**
  - app/package.json
  - app/wrangler.toml
  - .github/workflows/**
last-verified-commit: 2449d8c
---

# Ambiente ed esecuzione

> Verificata il 25 e il 27 dicembre 2026 sul contenuto poi committato in `6c53aaa`.

## Lo strumento locale non ha un deployment, e questo è il punto

Lo strumento locale non ha un server, un servizio o un ambiente di produzione: produce un file che si apre due volte al mese sulla macchina di chi decide. La scelta è deliberata e discende dall'obiettivo, perché uno strumento di valutazione deve funzionare fra due anni senza che nessuno abbia mantenuto un'infrastruttura nel frattempo.

La conseguenza pratica è che l'unico artefatto che conta è `output/Valutazione-Immobile.xlsx`, che non è versionato perché si rigenera in un secondo dal codice. Chi clona la repository ottiene il generatore, non il risultato, ed è corretto così: il risultato contiene i numeri di una trattativa reale.

## Ambiente minimo

Python 3.11 o superiore con `openpyxl`. Nient'altro è obbligatorio.

```
pip install openpyxl
python tools/valuta.py excel --con-annunci
```

Chi preferisce un ambiente isolato usi `pyproject.toml`, che dichiara la stessa dipendenza più `pytest` fra gli extra di sviluppo. Il file `requirements.txt` esiste per chi non vuole toccare nient'altro che `pip`.

## Ambiente di verifica

Per committare serve `gitleaks` 8.19 o superiore, che cerca password e chiavi nei file in stage: su Windows si installa con `winget install Gitleaks.Gitleaks`, poi si riapre il terminale. Dal 27 dicembre 2026 `chiudi` e il passo `segreti` in `.githooks/` fermano il commit se il programma, Python o lo strumento mancano, perché un controllo che non ha potuto guardare non è un controllo superato.

La verifica del workbook richiede Excel installato, perché usa l'automazione COM per aprire il file e forzare il ricalcolo. È un requisito di sviluppo, non d'uso: il workbook si apre anche con LibreOffice o Google Sheets, dove però la validazione a tendina e la formattazione condizionale possono rendere in modo diverso e la verifica automatica non è disponibile.

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\verifica-excel.ps1
python tests\test_calcoli.py
```

I test non richiedono pytest per quattro dei sei file, cioè `test_calcoli.py`, `test_rischio.py`, `test_simulatore.py` e `test_workbook.py`, che si eseguono anche direttamente e riportano quanti sono passati e quali no. `test_catasto.py` e `test_ponte.py` vogliono pytest, e `python -m pytest tests` li esegue tutti grazie alla configurazione in `pyproject.toml`.

## Dipendenze di rete, tutte opzionali

Sette funzioni escono dalla riga di comando verso un altro programma, e nessuna è necessaria al funzionamento del modello.

Il prelievo degli annunci contatta il portale, e solo se il suo `robots.txt` lo consente. La strutturazione del testo di un annuncio contatta un'istanza Ollama, il cui indirizzo predefinito è quello standard in locale e si sovrascrive con la variabile d'ambiente `OLLAMA_HOST` quando il modello è servito da un'altra macchina della propria rete; si verifica con `python tools/valuta.py llm stato`. Lo scarico delle quotazioni OMI storiche contatta il mirror open data su GitHub. La lettura dei tassi correnti e delle serie storiche degli indici contatta il portale dati della Banca centrale europea, senza chiave né registrazione, e la lettura dei prezzi al consumo contatta il servizio SDMX di ISTAT. Le ultime due sono del 25 dicembre 2026: `catasto` contatta Zornade e vuole la chiave personale in `ZORNADE_API_KEY`; `visura` parla con `visura-api` sulla stessa macchina, all'indirizzo `VISURA_API_URL` con la chiave `VISURA_API_KEY`, ed è quel programma, con le credenziali di chi lo ha avviato, a entrare nel portale dell'Agenzia.

Se nessuna risponde, il generatore, il motore di calcolo, il registro annunci e i test continuano a funzionare. È una proprietà voluta e va preservata: nessuna di queste dipendenze deve diventare obbligatoria.

Su questa proprietà va detto come è stata mantenuta nel caso più recente, perché la tentazione era nell'altra direzione. Le note del foglio Simulatore mutuo citano le peggiori risalite storiche dell'Euribor, e la via breve sarebbe stata leggerle dalla BCE durante la generazione del workbook. Avrebbe reso il generatore dipendente dalla rete e la generazione non riproducibile: due file generati in due momenti avrebbero potuto differire senza che nulla lo dichiarasse. I valori sono quindi congelati in `parametri.RISALITE_EURIBOR` con la propria data di verifica, e la rete serve solo al comando che li riverifica. La regola generale che ne discende è che una funzione di rete può informare una decisione ma non deve entrare nella catena che produce un artefatto.

I test, allo stesso modo, non toccano la rete. La scansione delle risalite si verifica sostituendo la funzione di download con una che restituisce una serie sintetica, e il modulo degli indicatori ha un test dedicato al proprio degradare quando la rete non c'è.

## Aggiornamento annuale

L'unica manutenzione prevista è fiscale, e ha una procedura fissa. Si aggiornano i valori in `src/immobiliare/parametri.py` verificandoli sulle fonti di [`docs/fonti.md`](../../docs/fonti.md), si sposta la costante `REVISIONE` in testa al file, si aggiornano le schede di dominio sotto `docs/` nelle parti impattate, si eseguono i test e la verifica del workbook, e si rigenera.

Il prossimo aggiornamento ha due parti con date diverse. Dal 1° gennaio 2027 si applica il nuovo testo unico approvato con d.lgs. 117/2026, che rinumera gli articoli del TUIR citati in [`docs/fonti.md`](../../docs/fonti.md): alcuni sono già riportati, altri restano da rinumerare. La legge di bilancio 2027 al 27 dicembre 2026 non risultava ancora approvata, e potrebbe cambiare almeno la cedolare sui contratti concordati: si recepisce dal testo in Gazzetta Ufficiale e non dalle anticipazioni.

I test sono la rete di sicurezza di questo passaggio: congelano il caso di riferimento e verificano gli scaglioni IRPEF, il minimo di legge del registro e i moltiplicatori catastali, che sono le tre cose che cambiano più spesso e che passerebbero inosservate.

## Manutenzione ricorrente, il promemoria

Le scadenze di questo progetto sono quattro. Le prime tre non sono automatizzabili perché passano da una fonte che richiede una persona; la quarta lo sarebbe, ed è tenuta manuale per la ragione detta sopra, cioè che il generatore non deve dipendere dalla rete.

**Una volta l'anno, dopo la legge di bilancio: aggiornamento fiscale.** È la procedura della sezione precedente. Va fatta a gennaio o febbraio, quando la legge di bilancio è in vigore e le circolari dell'Agenzia sono uscite.

**Due volte l'anno, a semestre chiuso: quotazioni OMI.** Cinque minuti, e vanno messi in calendario perché altrimenti non si fanno. All'importazione va passato `--regione` con la regione che interessa: l'ambito scelto a video non garantisce il contenuto del file, e quello dell'agosto 2026 conteneva anche il Piemonte. Il mirror open data che il modulo scarica da solo si ferma al secondo semestre 2018 ed è utile solo per la serie storica; il dato corrente sta nella fornitura ufficiale, che è gratuita ma vive dietro un'autenticazione personale con SPID, CIE, Entratel o Fisconline, che uno script non può e non deve simulare.

**Una volta l'anno, dopo il 28 ottobre: parametri comunali.** Superato quel termine gli atti del Comune per l'anno non cambiano più, quindi è il momento in cui una lettura diventa definitiva invece che provvisoria. `python tools/valuta.py comune --nome "..."` porta agli atti IMU del Comune e ricorda che cosa risulta già letto; l'aliquota si riporta in `data/comuni-verifiche.csv` con la data. Non è automatizzabile per la stessa ragione delle prime due: il valore sta in un PDF deliberato, non in un servizio.

**Quando la BCE pubblica un semestre nuovo, o dopo un ciclo di rialzi: risalite dell'Euribor.** Un comando e due minuti. `python tools/valuta.py tassi --risalita` ricalcola sulla serie corrente le peggiori risalite su dodici, ventiquattro e trentasei mesi, le confronta con i valori congelati in `parametri.RISALITE_EURIBOR` e dichiara se sono ancora quelli. Se una finestra peggiore è comparsa, si aggiorna la costante, si sposta il suo campo `verificato_il`, che è separato dalla `REVISIONE` fiscale perché le due scadenze sono indipendenti, e si rigenera il workbook, perché tre note del foglio Simulatore mutuo sono interpolate da quei campi. Non è una scadenza di calendario: è una verifica da fare quando i tassi si sono mossi, ed è anche il momento in cui serve, perché è allora che qualcuno rimette in discussione un mutuo variabile.

La procedura è questa, e vale identica ogni volta.

```
1. https://telematici.agenziaentrate.gov.it, accesso con SPID o CIE
2. area riservata, Servizi ipotecari e catastali e Osservatorio del mercato immobiliare
3. Forniture dati OMI, Quotazioni immobiliari
4. semestre, e come ambito territoriale la regione: un raggio di ricerca
   realistico attraversa piu' province, e la regione costa un giro solo
5. python tools/valuta.py omi importa --file "<percorso dello zip scaricato>"
6. python tools/valuta.py omi cerca --comune "<Comune>"    per verificare che sia entrato
```

Il passo cinque normalizza l'archivio nella cartella di cache e riconosce da solo formato e codifica, quindi da lì in avanti tutto si comporta come col mirror. La cartella `data/omi/` non è versionata: i file scaricati restano locali.

Le date utili sono la primavera per il secondo semestre dell'anno precedente e l'autunno per il primo semestre dell'anno in corso, perché la pubblicazione arriva qualche mese dopo la chiusura del semestre. Chi tiene un registro di annunci attivo ha una ragione in più per non saltare il giro: la colonna dello scarto su OMI del foglio Annunci resta vuota finché le quotazioni non sono in cache, e senza quella colonna il confronto fra immobili perde il suo unico riferimento indipendente dal prezzo richiesto.

## La messa in rete dell'applicazione, preparata e non ancora fatta

Quanto detto in testa vale per lo strumento locale. L'applicazione web è invece fatta per rispondere a un indirizzo, e al 25 dicembre 2026 non risponde ancora a nessuno: la catena è scritta e provata in locale, e dei nove passi della procedura sono chiusi i primi due, cioè l'account e la riga di comando autorizzata.

La prima messa in rete è temporanea e gratuita. Usa l'indirizzo `workers.dev` del piano gratuito, che Cloudflare destina a progetti personali o non critici; quando una quota giornaliera finisce le richieste ricevono un errore e non parte un addebito; si smonta con i comandi scritti in fondo alla stessa guida. Vi entrano solo dati inventati, o al più i propri. Per vendere servono un dominio, ambienti separati e copie dei dati, cioè l'ultima tappa di [`roadmap.md`](roadmap.md).

Una misura va presa in esercizio e non prima: il tempo di calcolo dell'elenco degli immobili. Il piano gratuito concede dieci millisecondi a richiesta, e in Node cinquecento immobili con ipotesi da 3.300 caratteri ne hanno chiesti da circa dieci a circa quindici, secondo il carico della macchina. Con ipotesi vicine al massimo di ventimila caratteri il limite si supera anche sotto il tetto, e il rimedio è l'elenco a pagine.

I passi da 3 a 9 spettano al proprietario, perché agiscono sul suo account: creare il database e applicarvi lo schema, la prima distribuzione che deve rispondere di no a tutti, Zero Trust con l'elenco di chi entra, il primo superamministratore, i token. Un agente può preparare i file, cioè riportare l'identificativo del database e i due valori di Access in `app/wrangler.toml`, costruire e provare.

Prima del passo 3 c'era una decisione da prendere, e il 27 dicembre 2026 il proprietario ha scelto di accettare il metodo di pagamento, con ADR-036. La guida ufficiale di Cloudflare chiede i dati di pagamento per creare l'organizzazione Zero Trust anche sul piano gratuito, senza addebito, e questo contraddice la regola del progetto di non collegare mai un metodo di pagamento. Le strade erano due, accettarlo oppure verificare nel Worker un'identità che non passi da Access, che non è sviluppata; stanno in [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md#la-decisione-da-prendere-prima-del-passo-3).

La catena è in tre pezzi. Vite costruisce l'interfaccia da `app/src/` verso `app/statico/`, che non è versionata; wrangler costruisce il Worker da `app/src/server/indice.ts` e lo distribuisce insieme a quelle risorse statiche, in un rilascio solo; le migrazioni in `app/migrazioni/` si applicano prima del codice, perché uno schema vecchio sotto codice nuovo rompe alla prima richiesta mentre uno schema nuovo sotto codice vecchio di norma non rompe niente.

I comandi si lanciano dalla cartella `app/`. La scheda che li spiega uno per uno, con che cosa fanno e che cosa stampano, è [`docs/wrangler.md`](../../docs/wrangler.md); la procedura che dice in quale ordine si eseguono la prima volta è [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md), con in fondo il registro di ciò che è stato fatto.

```
npm run costruisci     costruisce l'interfaccia in app/statico/
npm run sviluppo       interfaccia con ricarica, sulla porta 5173
npm run anteprima      Worker locale con D1 e risorse statiche, sulla porta 8787
npm run migra:locale   applica le migrazioni al D1 locale
npm test               le due suite, in Node e dentro workerd
npm run tipi           controllo dei tipi
```

In sviluppo servono due processi, l'interfaccia sulla 5173 e il Worker sulla 8787. Il rimando di Vite inoltra `/api` al Worker e dichiara un utente di comodo, che il Worker legge solo se `app/.dev.vars`, copiato da `app/.dev.vars.example`, mette la modalità a sviluppo.

La distribuzione automatica è `.github/workflows/distribuzione.yml`, in due lavori con un vincolo fra loro: le prove girano a ogni spinta su `main` e `web` e su ogni richiesta di modifica verso `main`, senza alcun segreto, e la distribuzione parte solo dopo che sono passate, solo dal branch `main` o a comando. Dal 27 dicembre 2026 le prove comprendono quelle Python, che girano anche se un passo prima è caduto, così una corsa mostra tutti i difetti insieme, e un gruppo di concorrenza lascia distribuire una corsa per volta, senza interrompere quella partita: un commit vecchio con le prove più lente non può più arrivare per ultimo. Le due aggiunte sono state lette e non eseguite, perché il flusso non è ancora partito su GitHub con questa forma. Il flusso costruisce l'interfaccia prima di distribuire, applica le migrazioni prima del codice, verifica che i vettori di riscontro non siano scaduti, e rifiuta di distribuire finché `wrangler.toml` porta ancora il segnaposto dell'identificativo del database.

Su quest'ultimo controllo vale una regola di metodo imparata il 14 settembre correggendo un difetto reale. Stava fra le prove, nella forma "se la variabile CI vale true allora l'identificativo non deve essere il segnaposto", e faceva risultare rosso il flusso a ogni singola spinta dal 9 settembre, comprese quelle da cui non si distribuiva niente. Una prova risponde alla domanda "il codice è coerente?", che non dipende da dove gira; "siamo pronti a distribuire?" è una domanda diversa e la risposta la deve dare il passo che distribuisce. Un presidio che suona a ogni corsa non è un presidio severo: è un presidio che si impara a ignorare, e quando suonerà per il motivo vero nessuno lo guarderà.

Le credenziali sono quattro e non vanno confuse. Il token OAuth di wrangler è personale, vive nel profilo utente della macchina di sviluppo e non entra nel repository. Il token di interfaccia di programmazione vive fra i segreti del repository su GitHub con il nome `CLOUDFLARE_API_TOKEN` ed è l'unico segreto della catena di distribuzione. La chiave `ZORNADE_API_KEY`, facoltativa, è un segreto del Worker e si carica con `wrangler secret put`; senza, la parte catastale si dichiara non attiva. Il token di Access è quello di chi usa l'applicazione, dura quanto una richiesta e non si conserva.
