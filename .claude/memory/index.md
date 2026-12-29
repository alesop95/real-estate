# Indice di stato

> Da leggere per primo a inizio sessione. Dice a che punto è il progetto, da dove si riprende e se le schede sono allineate al codice. Il racconto dei passi sta in [`progress.md`](progress.md), le decisioni in [`decisions.md`](decisions.md), la direzione in [`roadmap.md`](../context/roadmap.md).

## Stato

```
Branch attivo:         web-allineamento-catasto
Commit di riferimento: c17483b
Data snapshot:         2026-12-27
Albero autorevole:     unico
```

Aggiornato il 27 dicembre 2026. Il lavoro è sul branch `web-allineamento-catasto`, aperto da `web`. Il lavoro fatto dal 25 dicembre è in otto commit, da `991028f` a `c17483b`, pubblicati il 27 dicembre, e su `2449d8c` le verifiche di GitHub sono passate tutte, prove Python su Linux comprese; la [richiesta di unione verso `main`](https://github.com/alesop95/real-estate/pull/1) è aperta e si fonde al passo 9 della messa in rete, perché la fusione avvia la distribuzione, che senza l'identificativo del database e senza il token fra i segreti del repository fallisce.

Lo strumento locale è completo. Genera un workbook di ventun fogli con formule vive, e dal 25 dicembre ha tre comandi in più: `catasto` e `visura` per i dati di due servizi esterni facoltativi, `app` per scambiare gli immobili con l'applicazione. La revisione fiscale è quella del 28 agosto 2026, con le risalite dell'Euribor verificate il primo settembre.

L'applicazione web è scritta e provata in locale, e in rete non c'è ancora niente. Il motore TypeScript copre anche simulatore, surroga, sei regimi, proiezione, prezzo massimo e scenari; il server ha le rotte sugli immobili, sui membri, sulle organizzazioni e sui dati di particella; le sei aree sono tutte presenti; gli immobili passano fra registro, applicazione e workbook con un solo documento JSON. Il giro completo in un browser è stato fatto il 25 dicembre su un immobile inventato, anche a larghezza di telefono. Il servizio Zornade non è mai stato chiamato con una chiave e `visura-api` non è mai stato interrogato davvero: le loro prove girano su risposte costruite.

Le misure del 27 dicembre, prese sull'albero di lavoro fra le 11:59 e le 12:04: 349 prove Python passate su `tests/`, in tre gruppi; 435 prove di motore e interfaccia e 91 delle rotte passate con le configurazioni di `npm run test:motore` e `npm run test:server`; controllo dei tipi senza errori; sei file generati dal motore e nessuno scaduto secondo `python tools/genera-motore.py --check`. Le prove Python sono state rieseguite verso le 17:30, dopo un'ultima correzione al foglio Confronto immobili, e sono ancora 349, tutte passate. Alla stessa ora il workbook rigenerato e aperto con Excel non aveva celle in errore, e cinque workbook di prova davano gli stessi numeri del motore: le misure sono in [`progress.md`](progress.md).

Della messa in rete sono chiusi i passi 1 e 2 dei nove, cioè l'account senza metodo di pagamento e la riga di comando autorizzata, entrambi del 14 settembre. L'accesso della riga di comando va ripetuto sulla postazione in uso dal 24 dicembre, dove il 27 dicembre `npx wrangler whoami` rispondeva di non essere autenticato. Lo stato di ogni passo sta nel registro in fondo a [`docs/messa-in-rete.md`](../../docs/messa-in-rete.md).

## Punto di ripresa

Il giro nel browser delle sei aree è fatto, e lo stesso immobile dà in Excel gli stessi numeri. I rilievi della revisione finale sono stati corretti il 27 dicembre e riletti da un secondo agente, comprese le ultime due correzioni, sull'IRPEF del canone concordato e sulla gestione affidata a terzi. Si riprende dalla messa in rete: prima il passo 2 bis, cioè `npx wrangler login` del proprietario, poi il passo 3. Le decisioni e i pochi punti ancora aperti sono elencati in [`current-work.md`](../context/current-work.md).

Aspettano il proprietario, e soltanto la prima voce ferma la messa in rete: il login della riga di comando, che apre i passi da 3 a 8, sbloccati dalla scelta del 27 dicembre di accettare il metodo di pagamento chiesto per Zero Trust, ADR-036; la conferma delle decisioni da ADR-030 ad ADR-035, che sono proposte dall'agente; la chiave di Zornade, senza la quale la parte catastale resta spenta; la licenza, perché MIT permette a chiunque di rivendere lo stesso codice; la pulizia della storia git dai dati reali già pubblicati. Dal 27 dicembre se ne aggiungono cinque, spiegate nella scheda del lavoro in corso: se il superamministratore possa nominare un amministratore in un'organizzazione esistente; se escludere o modellare le categorie non abitative; se mostrare o togliere gli effetti dell'inflazione; se offrire «salva come nuovo» quando un collega elimina l'immobile aperto; quando recepire la legge di bilancio 2027 e la rinumerazione del TUIR, che vale dal 1° gennaio 2027.

Restano da verificare su una fonte due fatti. Il limite di cinquanta utenti del controllo di accesso di Cloudflare viene da fonti di terzi concordanti e non dal fornitore. L'imposta di soggiorno registrata viene dalla pagina del concessionario e non dalla delibera comunale, che va aperta.

Sull'uso dello strumento manca la rendita catastale degli immobili a registro, che è il dato da cui dipende il prezzo-valore.

## Stato delle schede

La tabella è generata da `python tools/verifica-schede.py --tabella` e confronta l'ancora di ogni scheda con l'ultimo commit. Le modifiche non committate non vi compaiono: con l'opzione `--albero` lo strumento confronta invece i file sul disco. Le schede di dominio sotto `docs/` non hanno ancora, e il loro elenco sta in [`docs/README.md`](../../docs/README.md).

<!-- verifica-schede:tabella:inizio -->
Generata da `verifica-schede.py --tabella` dai frontmatter; lo stato rispetto a HEAD lo dà `verifica-schede.py`.

| Scheda | last-verified-commit | covers-paths |
|---|---|---|
| STACK.md | 2449d8c | 4 |
| current-work.md | 2449d8c | 4 |
| deployment.md | 2449d8c | 6 |
| design-and-security.md | 6c53aaa | 9 |
| dev-testing.md | 2449d8c | 5 |
| roadmap.md | 2449d8c | 2 |
| studio-didattico-master.md | a0b3420 | 2 |
<!-- verifica-schede:tabella:fine -->
