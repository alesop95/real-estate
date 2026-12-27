# real-estate

> Istruzioni di team, versionate. Questo file è l'indice del progetto: indicizza i soli file satellite tracciati e descrive la procedura di ripresa. Le preferenze personali vivono in [`CLAUDE.local.md`](CLAUDE.local.md), ignorato da git, non qui.

## Cos'è questo progetto

Strumento locale per valutare l'acquisto di un immobile residenziale in Italia, in tutte e tre le destinazioni possibili: abitazione propria, messa a reddito, investimento puro. Produce un workbook Excel di ventun fogli con formule vive, quindi interattivo, che copre il cruscotto di sintesi, il costo reale dell'operazione, il mutuo con simulatore e piano di ammortamento, i regimi fiscali della locazione a confronto, la proiezione del flusso di cassa, gli indicatori di rendimento, il confronto con l'alternativa di non comprare, le tabelle di sensibilità, la simulazione probabilistica su mille scenari con analisi a tornado, la ripartizione fra comproprietari, la checklist delle verifiche legali e tecniche, il dossier dei documenti da farsi consegnare in trattativa, il costo reale di un'aggiudicazione all'asta, il registro degli immobili in valutazione e il registro delle fonti.

Il perimetro è deliberatamente definito. Sono coperti l'acquisto da privato e da impresa con IVA, la prima casa e le altre, l'acquisto in quota da parte di più soggetti, la nuova costruzione con le tutele del d.lgs. 122/2005. Non è coperta la ristrutturazione come progetto a sé, per scelta esplicita; resta invece modellata la ristrutturazione periodica di fine ciclo, perché è un costo ricorrente e ignorarlo falsa il rendimento.

Dal 4 settembre 2026 il progetto ha un secondo scopo, che convive con il primo e ne cambia i requisiti: lo stesso motore diventa un'applicazione web autenticata da vendere a un'agenzia immobiliare. La valutazione personale resta il banco di prova, perché uno strumento che non serve a chi lo scrive non serve a nessuno, ma da qui in avanti ogni scelta tecnica va giudicata anche come scelta di prodotto: costo di esercizio nullo, isolamento fra clienti, e termini di licenza della piattaforma che ammettano l'uso commerciale. La direzione, le piattaforme misurate e le alternative scartate stanno in [`docs/architettura-web.md`](docs/architettura-web.md), e il lavoro vive sul branch `web`.

Il progetto adotta il sistema di progetto portabile del template `template-claude-developing`, allineato al commit registrato in `.claude/allineamento-template.json`: memoria e schede di contesto versionate, regole modulari, e il pacchetto `studio-didattico`, cioè il registro delle evoluzioni di progetto con i relativi approfondimenti nel codice reale.

Due invarianti del generatore, imparate correggendo difetti reali e non scelte a priori, vanno conosciute prima di toccare `excel_builder.py`. Un riferimento da un foglio a un altro si scrive per nome definito e mai per coordinata di cella; la riga di una tabella costruita da un helper si prende dal valore che l'helper restituisce e mai calcolandola come ancoraggio più una costante. La ragione, distesa in ADR-013 e nella voce 8 dello studio didattico, è che le due forme vietate non sbagliano rumorosamente: producono un riferimento valido a una cella diversa, quindi un numero plausibile su un foglio che si apre senza errori.

## Contesto operativo

```
OS sviluppo:    Windows
Python:         3.13, dipendenza unica openpyxl
Verifica Excel: automazione COM tramite PowerShell, richiede Excel installato
LLM locale:     Ollama, opzionale; host in OLLAMA_HOST, default http://localhost:11434
LaTeX:          TinyTeX user-local, engine pdflatex; manifesto in tex-packages.txt,
                script in scripts/, skill latex-build. Serve solo alla trattazione
                matematica: il resto del progetto non dipende da esso
Identita' git:  da impostare locale al repository, vedi CLAUDE.local.md
```

L'identità git, l'indirizzo dell'istanza Ollama e il remoto sono specifici della macchina e vivono in `CLAUDE.local.md`, che non è versionato. Questo file, che finisce in una repository pubblica, non porta indirizzi di posta, recapiti, indirizzi di rete interni né percorsi personali.

## Procedura di ripresa in una sessione nuova

Lo stato del progetto è interamente recuperabile su disco. Si legge per primo [`.claude/memory/index.md`](.claude/memory/index.md), che dà branch, stato di verifica di ogni scheda e punto di ripresa. Si legge poi [`.claude/context/current-work.md`](.claude/context/current-work.md) se c'è una feature attiva. Le schede di dominio sotto `docs/` si aprono solo quando il task tocca la materia che descrivono, mai tutte insieme. Il registro [`.claude/memory/progress.md`](.claude/memory/progress.md) e quello delle decisioni [`.claude/memory/decisions.md`](.claude/memory/decisions.md) forniscono storia e motivazioni quando servono.

Prima di toccare un parametro fiscale si legge [`docs/fonti.md`](docs/fonti.md) e si verifica la fonte: nessun numero entra nel modello senza una fonte citata e una data di verifica.

## Comandi

```
python tools/valuta.py excel --con-annunci        genera il workbook e vi riversa gli annunci
python tools/valuta.py riepilogo --prezzo ...      calcolo rapido a video, senza Excel
python tools/valuta.py annunci elenca              registro degli immobili in valutazione
python tools/valuta.py annunci confronta            graduatoria per scarto sulla zona OMI
python tools/valuta.py annunci mancanti             che cosa manca su ogni immobile, e cosa blocca
python tools/valuta.py excel --da-annuncio ID      workbook precompilato coi dati di un immobile
python tools/valuta.py scheda --id ID              scheda LaTeX di una pagina per la trattativa
python tools/valuta.py annunci importa --file ...  struttura un annuncio col modello locale
python tools/valuta.py tassi --tasso 0.032        tassi correnti di mercato e confronto
python tools/valuta.py tassi --risalita             peggiori risalite storiche dell'Euribor
python tools/valuta.py indicatori                  euro short-term rate e inflazione ISTAT
python tools/valuta.py omi cerca --comune ...      quotazioni OMI della zona
python tools/valuta.py comune --nome ...           atti IMU e imposta di soggiorno del Comune
python tools/valuta.py catasto stato               particella, rischio, quotazioni da Zornade, con chiave
python tools/valuta.py visura stato                rendita e intestatari, da visura-api in locale
python tools/valuta.py app esporta                 dal registro a un file per l'applicazione
python tools/valuta.py app workbook --file ...     da un file dell'applicazione a un workbook
python tools/valuta.py llm stato                   raggiungibilita' del modello locale
python tools/genera-motore.py                      parametri, vettori, verifiche e predefiniti
python tools/genera-motore.py --check              dice se i vettori sono scaduti
cd app && npm test                                 le due suite: test:motore in Node, test:server in workerd
cd app && npm run tipi                             controllo dei tipi dell'applicazione
cd app && npm run costruisci                       costruisce l'interfaccia in app/statico/
cd app && npm run sviluppo                         interfaccia con ricarica, sulla porta 5173
cd app && npm run anteprima                        Worker locale con D1 e risorse statiche
powershell -NoProfile -ExecutionPolicy Bypass -File tools\verifica-excel.ps1
```

L'ultimo comando è la verifica del workbook: apre il file con Excel, forza il ricalcolo completo e segnala ogni cella in errore. Va eseguito dopo ogni modifica a `excel_builder.py`, perché la libreria che genera il file scrive le formule ma non le valuta. I test automatici si eseguono con `python -m pytest tests`.

Il materiale personale, cioè il dossier delle trattative, i riferimenti di terzi e i segnalibri, vive sotto `_notes/` ed è interamente ignorato da git. La mappa di cosa contiene, con trascritta l'informazione dei file che sono vuoti e la portano nel nome, sta in [`_notes/INDICE-MATERIALE.md`](_notes/INDICE-MATERIALE.md).

## Indice dei file satellite tracciati

Documenti pubblici, in radice.

```
README.md    descrizione del progetto per chi lo incontra la prima volta
LICENSE      licenza MIT, con la nota che delimita cosa la licenza non garantisce
```

Schede di dominio, sotto `docs/`. Sono la parte di conoscenza del progetto: spiegano la materia, non il codice. L'indice di questa cartella, con che cos'è ciascun file, per chi è scritto e quando si apre, sta in [`docs/README.md`](docs/README.md): è il file da aprire quando non si sa dove cercare.

```
docs/README.md               indice della documentazione: percorsi di lettura, documenti per
                              tipo di domanda, sovrapposizioni note
docs/da-zero.md              avvio da zero: cosa installare, quali documenti procurarsi,
                              la prima valutazione completa in sette passi
docs/fiscalita-acquisto.md   imposte di trasferimento, prezzo-valore, prima casa, mutuo,
                              detrazione degli interessi, plusvalenza, IMU
docs/fiscalita-locazione.md  i quattro regimi a confronto, novita' 2026 sulle locazioni
                              brevi, oneri della registrazione, rischi non catturati
docs/due-diligence.md        verifiche per fase, conformita' catastale e urbanistica,
                              Salva Casa, clausole della proposta, condominio, costruttore
docs/perizia-pre-acquisto.md documentazione tecnica da farsi consegnare in trattativa:
                              otto famiglie, chi rilascia, norma, costo, come si chiede
docs/aste-immobiliari.md     vendita giudiziaria: i quattro rischi che il prezzo deve
                              pagare, come si legge un avviso, quanto sconto serve
docs/metodo-e-metriche.md    scelte metodologiche, denominatore dei rendimenti, metriche
                              e loro lettura, limiti dichiarati del modello
docs/raccolta-annunci.md     registro degli annunci, vincoli dell'acquisizione automatica,
                              quotazioni OMI, riconoscimento dei duplicati
docs/catasto-e-visure.md     Zornade e visura-api: che cosa danno, configurazione, costi, rischi
                              sulle condizioni d'uso, che cosa non e' ancora provato
docs/comprare-in-piu-persone.md
                              acquisto in comproprieta': comunione o societa', maggioranze,
                              scioglimento, fisco pro quota, quando serve una societa'
docs/guida-al-workbook.md    guida d'uso completa del foglio di calcolo, in tre parti: il giro
                              guidato scheda per scheda, il riferimento delle celle di input
                              una per una, e come si legge il risultato con un giro
                              su un esempio inventato
docs/matematica/matematica-finanziaria.tex
                              trattazione LaTeX: ogni formula del modello derivata da zero,
                              dalla capitalizzazione alla graduatoria, con la tavola che lega
                              simbolo, cella del workbook e funzione Python. Si compila con
                              scripts/build.ps1 -Main docs\matematica\matematica-finanziaria.tex
docs/manuale-operativo.md    guida d'uso completa: installazione, ogni comando con ogni
                              opzione, ogni campo del registro, ogni foglio, manutenzione
                              ricorrente, diagnostica degli errori
docs/guida-tecnica(catena-calcolo-e-normativa).md
                              architettura, catena di calcolo, riferimento di ogni voce con
                              formula e norma, punti di intervento, verifica
docs/vault-obsidian.md       il vault Obsidian aperto sulla radice: struttura, hub, frontmatter,
                              che cosa si rompe, e la forma del grafo misurata
docs/architettura-web.md     studio dello stack per portare lo strumento in rete: fasce gratuite
                              misurate, confronto con Netlify e Vercel, dove vive il motore
docs/struttura-del-progetto.md
                              mappa di dove vive ogni cosa e perche': le due basi di codice e il
                              presidio che le lega, le tre decisioni di architettura, come si prova
docs/messa-in-rete.md        procedura passo per passo per portare l'applicazione in rete, con la
                              decisione aperta sul metodo di pagamento e il registro dei passi
docs/wrangler.md             lo strumento a riga di comando di Cloudflare spiegato da zero: che cosa
                              succede durante l'accesso, dove vive il token, i diciotto permessi,
                              locale contro remoto, ogni comando e la sua diagnostica
docs/fonti.md                registro completo delle fonti: cosa fornisce ciascuna, dove
                              atterra nel codice o nel workbook, stato di verifica, lacune
```

Memoria e meta-stato, sotto `.claude/memory/`, letti sempre a inizio sessione.

```
.claude/memory/index.md       snapshot e tabella di sincronizzazione, da leggere per primo
.claude/memory/progress.md    work-log append-only di passi e riconciliazioni
.claude/memory/decisions.md   registro ADR-lite delle decisioni
```

Schede tecniche, sotto `.claude/context/`, con frontmatter di riconciliazione.

```
.claude/context/STACK.md                stack, moduli, flussi di codice
.claude/context/design-and-security.md  paradigmi di design e limiti legali dell'acquisizione
.claude/context/deployment.md           ambiente, esecuzione, e le quattro scadenze ricorrenti:
                                        fiscale, OMI, parametri comunali, Euribor
.claude/context/dev-testing.md          come si verifica il modello, doppia implementazione
.claude/context/current-work.md         feature attiva, definition of done, domande aperte
.claude/context/roadmap.md              direzione e priorita'
```

Pacchetto `studio-didattico`, sotto `.claude/context/`. È il registro delle evoluzioni di progetto: il file master porta le voci numerate in ordine cronologico, ciascuna con contesto, com'era e perché era fragile, il salto compiuto e il rimando all'approfondimento. Gli approfondimenti mostrano il codice reale, prima e dopo, e chiudono con il modo di estendere il pattern. Si legge quando si deve capire perché una scelta è fatta così, prima di rifarla diversamente.

Il punto d'ingresso è [`studio-didattico-master.md`](.claude/context/studio-didattico-master.md), con le voci numerate e il rimando di ciascuna alla propria scheda `refactor-NN-<argomento>.md` nella stessa cartella. L'elenco delle schede non si ricopia qui: lo tiene il master, e `tools/lint-didattica.py` segnala una scheda che il master non cita.

Regole modulari sotto `.claude/rules/`. Le prime si caricano a ogni sessione, le seconde portano un `paths` nel frontmatter e si caricano solo quando si legge un file che vi corrisponde.

```
interaction-style.md         stile di ogni file scritto qui: registro, paragrafo su riga unica,
                             tipografia italiana
chat-non-e-memoria.md        che cosa si persiste nei file e quando, invece di lasciarlo in chat
anonymization.md             che cosa non entra in un file tracciato di un repository pubblico
documenti-personali.md       trattamento dei documenti personali incontrati lavorando
git-commands-format.md       come si consegnano all'utente i comandi git, un comando per riga
recupero-dei-fatti.md        dove cercare un fatto prima di chiederlo o di affermarlo
revisione-del-codice.md      quando e come si rilegge il codice prima di consegnarlo
token-economy.md             uso del contesto e degli strumenti di lettura
artefatti-temporanei.md      dove vivono i file di lavoro e quando si cancellano
browser-senza-finestra.md    niente finestre del browser aperte sullo schermo dell'utente

con paths:
security-permissions.md      modalità di permesso e limiti del sandbox
markdown-format.md           forma dei file Markdown
manual-screenshots.md        schermate per i passi manuali e visivi
disclosure-progressiva.md    livelli di dettaglio nei documenti
parita-client.md             parità fra Claude Code e Codex
design-non-generico.md       scelte visive dell'interfaccia in app/
```

I casi osservati che giustificano le regole stanno in `.claude/norme/`, che non si carica all'avvio. Lo standard di sistema completo è [`.claude/PROJECT-SYSTEM.md`](.claude/PROJECT-SYSTEM.md). I pacchetti adottati, rifiutati e rimandati, ciascuno con il motivo, sono in `.claude/pacchetti.json`. [`AGENTS.md`](AGENTS.md), `.agents/` e `.codex/` sono la versione per Codex: si rigenerano con `python .claude/templates/tools/codex-parita.py --project-root .` e non si modificano a mano.

Norme caricate su richiesta, una riga per situazione con le parole con cui si presenta, così che il caricamento non dipenda dal ricordare che la norma esista.

- `git worktree list` mostra più di un albero, se ne crea o se ne rimuove uno, si deve decidere da dove leggere la memoria versionata: skill `alberi-di-lavoro`.
- Va prodotto, modificato o convertito un artefatto visivo o documentale, cioè un documento, una presentazione, un PDF, un'immagine, un'animazione, un audio o un impaginato, oppure si sta per scrivere uno script o installare una libreria per farlo: skill `craft-apps`, che prima verifica in locale le applicazioni Craft installate e le usa senza rete né token.
- Un recupero web fallisce con 403 o con una pagina di verifica anti-bot, la fonte sta su Reddit o su Discord, serve la trascrizione di un video, si sta per annotare una fonte non letta: skill `fonti-non-recuperabili`.
- Apertura di sessione: le righe di `python .claude/templates/tools/verifica-pacchetti.py --riepilogo` entrano nella prima risposta; se dicono «Gate dovuto» si avvia la skill `gate-pacchetti`.
- Si imposta o si verifica user.name e user.email, si collega o si cambia il remoto o l'alias SSH, si inizializza un repository, un push fallisce per permessi, `/status` mostra un account Claude diverso da quello atteso, si autentica o si usa `gh`: skill `identita-git`.
- Il progetto gira su una VM o su un server, si sta sviluppando sulla macchina remota, si sposta lo sviluppo sulla postazione, si rilascia sulla macchina, si ammette un client o un nome, si irrobustisce la macchina: skill `progetti-su-vm`.
- Si scrive o si valuta una prova automatica, si chiude un difetto, una verifica manuale smentisce una suite verde, si sta per dichiarare completo un intervento il cui scopo era un effetto misurabile, si progetta il controllo in esercizio di un servizio, si indaga un guasto e si deve stabilire che cosa dicono davvero le prove raccolte: skill `prove-che-misurano`.
- Si inizializza o si allinea il progetto, oppure cambia il modo in cui si prova e si rilascia, e va deciso come separare test e produzione: skill `separazione-ambienti`.
- Si aggiunge o si cambia un controllo prima del commit, un passo di `.github/workflows/` o la distribuzione su Cloudflare: skill `pipeline-app`.
- Si aggiorna il `README.md`, o cambia qualcosa che il README afferma: skill `sync-readme`.
- Si compila o si modifica la trattazione in `docs/matematica/`: skill `latex-build`.
- Si riapre il lavoro, o si vuole sapere dove eravamo: skill `riprendi`; se il codice coperto da una scheda è cambiato: skill `sync-context`.
- Si sta per scrivere uno strumento non specifico del progetto: skill `cerca-pacchetto`.

Gli strumenti di verifica portati dai pacchetti stanno sotto `tools/`, e [`tools/README.md`](tools/README.md) dice di ciascuno che cosa controlla e se riscrive. Prima di consegnare si eseguono tutti insieme con `powershell -NoProfile -ExecutionPolicy Bypass -File tools/chiudi-sessione.ps1 -SoloControlli`, che non committa e non pulisce niente; senza quell'opzione lo script esegue anche commit, push e pulizia della sessione, e lo lancia soltanto l'utente.

## Vincoli di team

Il repository è pubblico: verificato il 25 dicembre 2026 con una lettura anonima dell'API di GitHub. Nessun dato di terzi né numero di trattativa entra in un file tracciato, secondo [`.claude/rules/anonymization.md`](.claude/rules/anonymization.md).
<!-- visibilita: public, verificata il 2026-12-25 -->

Il perimetro della riservatezza è cambiato il 4 settembre 2026, e va letto per intero perché prima vietava ciò che ora è previsto. Lo strumento diventa un'applicazione web autenticata, e lo diventa con due scopi dichiarati: usarlo dal browser invece che da un file, e venderlo a un'agenzia immobiliare. Ne segue che pubblicare non è più vietato in blocco, ma è vietato pubblicare le cose sbagliate, e la distinzione è questa. Può stare in rete il modello di calcolo, che è pubblico per costruzione e documentato in questo repository, e possono starci i dati che un utente inserisce nel proprio account, protetti dall'autenticazione e isolati per organizzazione. Non ci stanno, e non ci vanno messi nemmeno per comodità di prova, il registro `data/annunci.csv` con la colonna del prezzo obiettivo, il materiale sotto `_notes/`, i recapiti di terzi e qualunque documento di una trattativa reale: quelli restano su questa macchina, e nell'applicazione entrano solo se e quando l'utente li inserisce come propri dati. Resta vietato pubblicare la documentazione su piattaforme di terzi, che era e resta una scelta separata dal servire un'applicazione.

Poiché lo strumento sarà venduto, due conseguenze diventano vincoli e non opinioni. La piattaforma scelta deve permettere l'uso commerciale sulla propria fascia gratuita, ed è la ragione per cui il piano Hobby di Vercel è escluso invece di essere solo sconsigliato. E i dati di un cliente non sono materiale di prova: gli ambienti di sviluppo e di esercizio restano separati, e nessun dato reale di un'agenzia entra in un ambiente di sviluppo.

Le operazioni di `git add`, commit e push restano manuali dell'utente: l'agente prepara i file, non committa. L'identità git va impostata a livello locale del repository secondo [`.claude/skills/identita-git/RIFERIMENTO.md`](.claude/skills/identita-git/RIFERIMENTO.md). Lo stile di documentazione e di interazione è quello di [`.claude/rules/interaction-style.md`](.claude/rules/interaction-style.md), e vale per ogni file scritto qui dentro. I file di memoria e di contesto li aggiorna l'agente da sé, nel giro in cui il contenuto nasce, secondo [`.claude/rules/chat-non-e-memoria.md`](.claude/rules/chat-non-e-memoria.md): il controllo dell'utente sta sul diff e sul commit.

Il materiale personale, raccolto sotto `_notes/` dopo il riordino del 28 agosto 2026, non è versionato e non va pubblicato: contiene documentazione di trattative reali, fogli di calcolo di terzi e conversazioni. Nemmeno `data/annunci.csv` entra in git, perché porta i link agli immobili in trattativa e la colonna del prezzo obiettivo, che è la propria strategia di acquisto e non ha ragione di stare in una repository pubblica.

## Avvertenza sul contenuto

Il progetto produce uno strumento di analisi personale, non una consulenza fiscale, legale o finanziaria. Le aliquote implementate sono quelle vigenti alla data di revisione dichiarata in `src/immobiliare/parametri.py` e cambiano con ogni legge di bilancio. Prima di qualunque firma le posizioni soggettive vanno confermate da un notaio e da un commercialista, e la conformità urbanistica da un tecnico abilitato.
