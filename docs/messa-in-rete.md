# Messa in rete, passo per passo

> Procedura operativa per portare l'applicazione dal disco al proprio indirizzo, e registro di ciò che è stato fatto. Ogni passo porta la ragione per cui esiste, l'azione esatta da compiere, che cosa si deve vedere e che cosa fare se non lo si vede. In fondo c'è come tornare indietro e come smontare tutto. Si esegue una volta sola, dall'alto verso il basso, e non si salta un passo perché ciascuno presuppone il precedente. Lo stato di avanzamento è in fondo, e va aggiornato appena un passo si chiude.

## Che cosa vuol dire, qui, temporanea e gratuita

Lo scopo di questa procedura è avere l'applicazione raggiungibile dal proprio browser per il tempo che serve a provarla e a mostrarla, senza spendere e potendo disfare tutto. Non è ancora la messa in vendita, e la differenza sta in quattro risposte.

Che cosa è gratuito. Il Worker, cioè il programma, ha centomila richieste al giorno e dieci millisecondi di calcolo per richiesta; le pagine statiche non consumano quella quota. Il database D1 ha cinque milioni di righe lette e centomila scritte al giorno, cinquecento megabyte per database e il ritorno a un istante qualunque degli ultimi sette giorni. Access, che è il controllo all'ingresso, è gratuito fino a cinquanta persone, soglia che viene da fonti di terzi concordanti e va confermata nel pannello, e protegge anche un indirizzo `workers.dev`, quindi non serve comprare un dominio. I numeri sono stati letti il 25 dicembre 2026 e il confronto con le altre piattaforme sta in [`architettura-web.md`](architettura-web.md#perché-cloudflare-e-non-netlify-vercel-o-gli-altri).

Che cosa succede quando una quota finisce. Si ferma ciò che la consuma, e non arriva una fattura. Finite le richieste del giorno, la pagina si apre ma ogni chiamata ai dati riceve l'errore 1027 di Cloudflare; finite le letture o le scritture di D1, falliscono le interrogazioni. Entrambe ripartono a mezzanotte UTC, cioè all'una di notte in Italia d'inverno e alle due d'estate. La cinquantunesima persona che prova a entrare viene respinta. I dati già scritti restano dove sono.

Che cosa deve cambiare prima di vendere. Serve un dominio proprio, perché Cloudflare destina `workers.dev` a progetti personali o amatoriali non critici, e un dominio si paga. Serve un ambiente di prova separato da quello dei clienti, con un database suo. Serve una copia dei dati che non dipenda dai sette giorni di D1. E serve un accordo scritto con l'agenzia su chi tratta i dati e come, da preparare con un professionista. Fino ad allora vale una regola sola: nell'applicazione entrano immobili inventati, o al più i propri, e mai i dati di un cliente vero.

Come si torna indietro. Si cancellano il Worker, il database e l'applicazione di Access, e non resta niente di raggiungibile: l'ordine e i comandi stanno in fondo, nella sezione [Smontare tutto](#smontare-tutto).

## La decisione da prendere prima del passo 3

Presa il 27 dicembre 2026: il proprietario accetta di collegare un metodo di pagamento, cioè la prima delle due strade qui sotto, registrata in ADR-036. Il ragionamento resta scritto perché dice quali difese restano da allora in poi.

C'è un punto in cui la gratuità di questa procedura non è quella che il progetto si era data, e va saputo prima di creare qualunque cosa. La regola scritta finora era di non collegare mai un metodo di pagamento. La [guida di Cloudflare](https://developers.cloudflare.com/cloudflare-one/setup/), letta il 25 dicembre 2026, dice però che la creazione dell'organizzazione Zero Trust, che è il passo 6, si completa inserendo i dati di pagamento anche quando si sceglie il piano gratuito, e che in quel caso non si addebita niente. Nel forum di Cloudflare alcuni utenti riferiscono che alla conferma compare anche un consenso ad addebitare l'uso oltre la quota gratuita: quelle discussioni non si sono potute aprire, se ne conosce solo il riassunto di un motore di ricerca, quindi il testo va letto a video quando compare.

Il fatto contraddice la regola, e la scelta spettava al proprietario. Le strade erano due.

La prima è accettare la richiesta. In questo caso la garanzia cambia natura. Il piano gratuito di Workers e di D1 continua a rispondere con un errore quando la quota finisce, ma una spesa smette di essere impossibile e diventa la conseguenza di un piano o di un servizio attivato. Le difese che restano sono non passare mai a un piano a pagamento, tenere gli ingressi entro le cinquanta persone, e non attivare altri prodotti dal pannello: R2, per esempio, ha una quota gratuita ma quello che la supera si paga. Il controllo automatico in `app/test/limiti.test.ts` rifiuta una configurazione che dichiari R2, Workers KV, Workers AI o gli altri prodotti del suo elenco, ma legge il file e non il pannello: ciò che si attiva cliccando non lo vede.

La seconda è un accesso senza carta, verificato nel Worker. L'applicazione controllerebbe da sé un'identità rilasciata da un altro fornitore, per esempio Google, invece del token di Access. Non è sviluppato. Una parte del codice si riusa, cioè la verifica della firma in `app/src/server/jwt.ts`, che non sa niente di Access; restano da scrivere la pagina di ingresso, la sessione e l'elenco di chi può entrare, cioè la parte che si era scelto di non scrivere perché un errore lì non si vede. Vanno inoltre verificate sulla documentazione del fornitore le condizioni per usarlo, che qui non sono state lette. In cambio la regola di non collegare un metodo di pagamento resterebbe intera.

I passi da 3 a 5 si fermano a un'applicazione che dice di no a tutti, proprietario compreso: senza Access, che arriva al passo 6, non c'è modo di entrare, ed è voluto.

## Come funziona questa procedura

I comandi si lanciano in PowerShell, dalla cartella `app/` del repository, salvo dove è scritto altrimenti. Per aprirla lì basta il tasto destro sulla cartella `app` in Esplora file, «Apri nel terminale». Se la finestra si apre altrove, ogni comando fallisce o, peggio, usa un'altra versione di wrangler.

Ci sono cose che può fare soltanto il proprietario dell'account, perché richiedono la sua identità: creare l'account, autorizzare la riga di comando, decidere sul metodo di pagamento, configurare Access e l'elenco di chi entra, creare i token e incollare i segreti. Anche i comandi con `--remote`, la distribuzione e le cancellazioni agiscono con la sua autorizzazione, quindi li lancia lui o qualcuno a cui lo ha chiesto in quel momento. Il resto, cioè riportare un valore in un file, costruire e provare, può farlo anche un agente che lavora sul repository. Nessun token, nessuna password e nessuna chiave si incolla in una conversazione.

Dal passo 3 ogni passo ha la stessa forma: perché esiste, che cosa fare, che cosa si deve vedere, che cosa fare se non si vede. Se ciò che si vede non corrisponde ci si ferma lì, perché ogni passo presuppone il precedente. Chiuso un passo, si compila la sua riga nel [registro](#registro-delle-azioni). Le voci del pannello sono quelle della documentazione letta il 25 dicembre 2026, ancora da confrontare con il pannello vero: se un nome è cambiato, conta che cosa si sta cercando.

L'ordine protegge due volte. Fra il passo 5 e il passo 7 l'indirizzo è pubblico, ma il codice risponde «non autenticato» a ogni richiesta di dati finché `ACCESS_TEAM` e `ACCESS_AUD` sono vuoti, e il database è vuoto fino al passo 8. Quando il passo 7 li riempie, davanti c'è già Access. Se un giorno Access venisse tolto per errore, alle richieste mancherebbe il token firmato e l'applicazione tornerebbe a rifiutarle. Nell'intervallo resta visibile a chiunque la pagina, cioè il guscio dell'interfaccia e il modello di calcolo, che è pubblico in questo repository.

## Passo 1. L'account, e la verifica che non possa costare

Perché esiste. Tutto il resto vive dentro un account Cloudflare, e la scelta dell'account non è neutrale: un account che ha già un metodo di pagamento collegato, tipicamente perché vi è stato comprato un dominio, rende possibile per distrazione un abbonamento a pagamento. La verifica va fatta adesso, non dopo aver costruito sopra.

Che cosa fare. Se non esiste un account, registrarne uno su `dash.cloudflare.com/sign-up` con un indirizzo di posta che resterà raggiungibile: sarà l'indirizzo con cui si amministra il servizio e con cui arriveranno gli avvisi di superamento delle quote. La registrazione non chiede una carta, e non va aggiunta neppure quando l'interfaccia la propone. Se un account esiste già, entrare e guardare due cose: alla voce di fatturazione, se risulta un metodo di pagamento; e alla voce Workers, se il piano indicato è quello gratuito o quello a pagamento.

Che cosa riportare. Se l'account è nuovo, basta dirlo. Se è preesistente, riportare se ha un metodo di pagamento collegato e quale piano Workers risulta attivo, perché nel primo caso conviene valutare un account separato per questo progetto, e nel secondo la garanzia strutturale non c'è più e la scelta va rifatta con cognizione.

Come si verifica. Alla voce Workers del pannello il piano indicato è "Free". Nella sezione di fatturazione non compare alcun metodo di pagamento.

## Passo 2. Autorizzare la riga di comando

Perché esiste. Da qui in avanti si potrebbe fare tutto dal pannello a video, e sarebbe la strada sbagliata: ogni configurazione fatta cliccando esiste in un posto solo, non lascia traccia nel repository e non si può rifare su un altro account senza ricordarsela. Con la riga di comando, invece, la configurazione atterra in `app/wrangler.toml`, che è versionato, e la stessa applicazione si ricrea da zero altrove eseguendo gli stessi comandi. È lo stesso principio per cui in questo progetto il workbook si genera da codice invece di essere modificato a mano.

Che cosa fare. Dalla cartella `app/`, eseguire il comando di accesso. Si apre il browser, si conferma l'autorizzazione con l'account del passo uno, e la riga di comando conserva un token locale. Che cosa succeda esattamente in quei pochi secondi, dove finisca il token e che cosa significhi ciascuno dei permessi che la pagina elenca, sta in [`wrangler.md`](wrangler.md), che è la scheda da leggere la prima volta che si esegue un comando di questo strumento.

```
npx wrangler login
```

Che cosa riportare. L'esito del comando di verifica seguente, che stampa l'account autorizzato.

```
npx wrangler whoami
```

Come si verifica. Il comando `whoami` mostra l'indirizzo di posta dell'account e l'identificativo dell'account stesso, che è la stringa esadecimale nella colonna "Account ID". Non va trascritto: serve solo se un comando si lamenta di non sapere quale account usare.

Dopo l'aggiornamento di wrangler alla versione 4 questo passo va ricontrollato, perché la versione nuova chiede tre permessi che l'accesso di settembre non aveva. Se `whoami` avvisa che ne mancano alcuni, si può ripetere `npx wrangler login`; quei tre riguardano prodotti che qui non si usano, quindi l'avviso non blocca i passi che seguono.

Se si cambia computer il passo si ripete, perché il token resta sulla macchina dove è stato rilasciato: nel registro è la riga 2 bis. Sulla macchina che non si usa più si lancia `npx wrangler logout`.

## Passo 3. Creare il database

Perché esiste. D1 è il database dell'applicazione. La creazione restituisce un identificativo che deve finire in `app/wrangler.toml`, dove oggi c'è un segnaposto: finché quel segnaposto è lì i comandi remoti falliscono, ed è voluto, perché un comando che fallisce è meglio di un comando che scrive nel database sbagliato.

Che cosa fare. Prima si installano le dipendenze alla versione del repository e si guarda di essere sull'account giusto, poi si crea il database. L'opzione chiede a Cloudflare di metterlo in Europa occidentale: è un'indicazione di preferenza sul luogo, non un vincolo legale.

```powershell
npm ci
npx wrangler --version
npx wrangler whoami
npx wrangler d1 create valutazione-immobili --location weur
```

Il comando stampa un blocco di configurazione e non modifica nessun file, perché wrangler sa scrivere da sé soltanto nelle configurazioni in formato JSON. Da quel blocco si copia una cosa sola, il valore di `database_id`, al posto di `da-compilare-alla-creazione` in `app/wrangler.toml`. Il blocco intero non va incollato: propone come nome del legame `valutazione_immobili`, mentre il codice cerca `DB`. L'identificativo non è un segreto e può stare nel repository: si committa sul ramo di lavoro quando il passo 4 è chiuso, e lo stesso si fa con i due valori del passo 7.

Che cosa si deve vedere. La versione 4.35.0, il proprio indirizzo in `whoami`, il messaggio «Successfully created DB», e poi il database in questo elenco, una volta sola e con lo stesso identificativo scritto nel file.

```powershell
npx wrangler d1 list
```

Se non si vede. Se wrangler dice che non si è autenticati, si ripete il passo 2. Se il comando dice che un database con quel nome esiste già, non se ne crea un altro: si prende l'identificativo da `d1 list`. Se la versione non è la 4.35.0, non si è nella cartella `app/` o manca `npm ci`.

Un effetto da conoscere: anche il database di prova sulla propria macchina è legato all'identificativo, quindi dopo la sostituzione quello locale appare vuoto. Il passo 4 lo ricrea.

## Passo 4. Applicare lo schema al database vero

Perché esiste. Lo schema sta in `app/migrazioni/` come sequenza di file, e wrangler tiene nel database stesso il conto di quelli già applicati. Così lo stesso schema si ricrea identico in locale, in esercizio e su un account nuovo, cosa che non succede incollando comandi a mano.

Che cosa fare. Prima in locale, che non tocca l'account, poi in remoto. Senza una delle due opzioni wrangler 4 lavora in locale: per questo si scrivono sempre.

```powershell
npx wrangler d1 migrations apply valutazione-immobili --local
npx wrangler d1 migrations apply valutazione-immobili --remote
```

Ogni comando elenca le migrazioni che sta per applicare e chiede conferma.

Che cosa si deve vedere. Un segno di spunta accanto a ogni file di `app/migrazioni/`, che oggi sono `0001_schema.sql` e `0002_gestori.sql`. Il comando seguente elenca le tabelle del database remoto: devono esserci `organizzazioni`, `membri`, `immobili` e `gestori`, oltre a `d1_migrations`, che è il conto delle migrazioni, e a qualche tabella di servizio il cui nome comincia per `sqlite_` o `_cf_`.

```powershell
npx wrangler d1 execute valutazione-immobili --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

Se non si vede. Un errore sull'identificativo del database vuol dire che il segnaposto è ancora in `wrangler.toml` o che la copia è incompleta. Se una migrazione fallisce a metà si rilegge il messaggio e si rilancia lo stesso comando, che riparte da quella; non si corregge la tabella a mano. Se le tabelle non ci sono ma il comando diceva di aver finito, si è lavorato in locale: si guarda che ci sia `--remote`.

## Passo 5. La prima distribuzione, che deve rispondere di no a tutti

Perché esiste. Distribuire prima di configurare l'accesso sembra pericoloso e non lo è, per una proprietà del codice riscontrata il 25 dicembre 2026 nel sorgente, nelle prove automatiche e con il Worker costruito e avviato in locale in modalità di esercizio: finché la configurazione di Access è vuota l'identità resta «nessuno», e ogni rotta dei dati risponde quattrocentouno, anche a chi si inventa l'intestazione usata in sviluppo o un token finto. Questo passo lo riprova sull'indirizzo vero, dove conta.

Che cosa fare. Prima si controllano le prove e si costruisce l'interfaccia, che wrangler carica così come la trova e che senza costruzione mancherebbe o sarebbe vecchia. La prova a vuoto mostra che cosa partirebbe senza caricarlo.

```powershell
npm test
npm run costruisci
npx wrangler deploy --dry-run
```

Nell'elenco dei legami devono comparire `env.MODALITA ("esercizio")`, e `env.ACCESS_TEAM` ed `env.ACCESS_AUD` vuoti. Se la modalità è un'altra non si distribuisce, perché in modalità di sviluppo chiunque può dichiararsi chi vuole. Se torna tutto, si distribuisce.

```powershell
npx wrangler deploy
```

La prima volta, su un account che non ha ancora un sottodominio, wrangler propone di registrarne uno e ne chiede il nome. Entra nell'indirizzo pubblico, quindi conviene un nome neutro, che non sia il proprio.

Che cosa si deve vedere. In fondo compare l'indirizzo, nella forma `https://valutazione-immobili.<sottodominio>.workers.dev`. Aprendolo si vede la pagina «Non è stato possibile riconoscerti». Poi si interroga l'interfaccia di programmazione, senza niente e fingendosi qualcuno, mettendo il proprio indirizzo al posto di quello d'esempio.

```powershell
curl.exe -i https://valutazione-immobili.esempio.workers.dev/api/io
curl.exe -i -H "X-Utente-Sviluppo: prova@example.com" https://valutazione-immobili.esempio.workers.dev/api/io
```

Tutte e due le risposte devono avere stato 401 e corpo `{"errore":"non autenticato"}`.

Se non si vede. Se una delle due risponde 200 o restituisce qualunque dato la procedura si ferma: si toglie il Worker con `npx wrangler delete` e si guarda il codice prima di riprovare. Se compare `L'interfaccia non e' costruita` manca `npm run costruisci`. Se l'indirizzo non risponde affatto si aspetta qualche minuto, perché un sottodominio appena registrato ci mette un po' a propagarsi. Se la distribuzione fallisce sul database, l'identificativo in `wrangler.toml` non corrisponde a quello di `d1 list`.

Conviene fare i passi 5, 6 e 7 nella stessa seduta. Fermarsi qui non espone dati, ma lascia un indirizzo pubblico che chiunque può interrogare consumando la quota del giorno.

## Passo 6. Zero Trust, cioè chi può entrare

Perché esiste. Sostituisce un sistema di credenziali scritto da noi, che è la parte in cui un errore non si vede e costa tutto. Access riconosce la persona prima che la richiesta arrivi al Worker e consegna all'applicazione un token firmato che dice chi è. Questo passo si fa nel pannello e lo può fare soltanto il proprietario dell'account.

Prima di cominciare si attiva la verifica in due passaggi sull'account Cloudflare, dalle impostazioni del proprio profilo. La guida di Cloudflare la mette fra i prerequisiti, e qui conta di più: con la politica scelta sotto, chi entra in quell'account entra anche nell'applicazione.

Che cosa fare, prima parte: l'organizzazione. Nel [pannello di Cloudflare](https://dash.cloudflare.com/) si apre Zero Trust, si sceglie un nome di squadra breve e neutro, perché comparirà nell'indirizzo della pagina di accesso e in un file pubblico, e si sceglie il piano Free. Qui arriva la richiesta dei dati di pagamento di cui parla [la decisione da prendere prima del passo 3](#la-decisione-da-prendere-prima-del-passo-3): si controlla che il totale sia zero e si legge il testo che si sta accettando.

Seconda parte: il modo di riconoscersi. Le organizzazioni nuove partono con l'accesso tramite account Cloudflare, che basta al proprietario. Per chi un account Cloudflare non ce l'ha si aggiunge il codice monouso spedito per posta: Zero Trust, Integrations, Identity providers, Add new identity provider, One-time PIN.

Terza parte: la protezione. In Workers & Pages si apre `valutazione-immobili`, poi la scheda Access e Protect this Worker behind Access. Si sceglie All traffic, che copre l'indirizzo pubblico e ogni altro indirizzo dello stesso Worker, e come politica Cloudflare account, che ammette i soli membri del proprio account. La politica Email domain non va scelta con un dominio di posta pubblico: ammetterebbe chiunque abbia una casella presso quel fornitore.

Quarta parte: l'elenco delle persone. Per far entrare qualcun altro si va in Zero Trust, Access controls, Applications, si modifica l'applicazione appena nata e le si dà una politica con azione Allow e, come regola di inclusione, Emails con gli indirizzi uno per uno. Finché si è soli non serve.

Quinta parte, che serve sempre: i due valori. In Zero Trust, Access controls, Applications, si apre con Edit l'applicazione appena nata e sotto Additional settings si copia l'Application Audience (AUD) Tag. Il nome della squadra si rilegge in Zero Trust, Settings. Sono i due valori del passo 7, e nessuno dei due è un segreto.

Sesta parte: il cookie. Nella stessa applicazione, sotto Advanced settings, alla voce Cookie settings, si mette SameSite su Lax e si accende HttpOnly. Senza la prima impostazione il browser allega l'accesso anche alle richieste che partono da un altro sito; l'applicazione rifiuta già le scritture che un altro sito può mandare, cioè quelle il cui corpo non è dichiarato JSON, e questa è la seconda difesa. La seconda impedisce a uno script della pagina di leggere il cookie. I valori di partenza sono None e spento, secondo la [pagina di Cloudflare sul cookie di autorizzazione](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/), letta il 26 dicembre 2026.

Che cosa si deve vedere. In una finestra anonima l'indirizzo dell'applicazione porta alla pagina di accesso di Cloudflare e non più a quella dell'applicazione. Anche il controllo da terminale cambia: la risposta non è più 401 ma un rinvio, con stato 302 e un'intestazione `Location` verso `<squadra>.cloudflareaccess.com`.

```powershell
curl.exe -i https://valutazione-immobili.esempio.workers.dev/api/io
```

Dopo l'accesso si vede ancora «Non è stato possibile riconoscerti», ed è giusto: Access ha riconosciuto la persona, l'applicazione non sa ancora di chi fidarsi.

Se non si vede. Se in finestra anonima compare ancora la pagina dell'applicazione, la protezione copre soltanto le anteprime, cioè è stato scelto Previews only, oppure non è stata applicata: non si passa al passo 7 finché il rinvio non c'è. Se il codice monouso non arriva, l'indirizzo non è nella politica: la pagina dice comunque di averlo spedito.

## Passo 7. Dire all'applicazione chi è la sua guardia

Perché esiste. L'applicazione verifica il token di Access solo se sa da quale organizzazione aspettarselo e per quale destinatario. Il controllo sul destinatario difende da un token valido emesso per un'altra applicazione della stessa organizzazione.

Che cosa fare. In `app/wrangler.toml` si compilano le due righe vuote. In `ACCESS_TEAM` va il solo nome della squadra, senza `https://` e senza `.cloudflareaccess.com`, che aggiunge il codice; in `ACCESS_AUD` l'etichetta copiata, intera. `MODALITA` resta `esercizio`. Poi si distribuisce di nuovo.

```powershell
npm run costruisci
npx wrangler deploy
```

Che cosa si deve vedere. Dopo l'accesso, l'indirizzo seguito da `/api/io` risponde con la propria posta, `organizzazioni` vuoto e `livello` nullo, e la pagina dice «Sei entrato, ma non appartieni ancora a nessuna organizzazione». Il comando del passo 6, lanciato senza accesso, deve dare ancora il rinvio.

Se non si vede. Se dopo l'accesso la risposta è ancora «non autenticato», uno dei due valori è sbagliato: gli errori tipici sono l'indirizzo completo al posto del nome della squadra e un'etichetta copiata a metà o di un'altra applicazione. L'applicazione non dice quale dei due, perché direbbe qualcosa anche a chi prova a entrare. Se i valori sono giusti, si esce da `https://<squadra>.cloudflareaccess.com/cdn-cgi/access/logout` e si rientra. Che il token arrivi davvero al Worker è la sola cosa che in locale non si è potuta provare, quindi questo è il primo riscontro reale.

## Passo 8. Il primo superamministratore, e tutto il resto dal pannello

Perché esiste. Chi entra senza appartenere a un'organizzazione non vede niente, per costruzione. La prima organizzazione non può crearla una rotta aperta a chiunque entri, perché il primo arrivato se la fabbricherebbe. Serve quindi una sola scrittura a mano, una volta nella vita del sistema: quella che dice chi amministra la piattaforma.

Il perimetro di quel livello, fissato in ADR-029, va conosciuto prima di attribuirlo: un superamministratore crea e rimuove organizzazioni e ne nomina il primo amministratore, e non vede gli immobili di un'organizzazione di cui non è membro. Per vederli deve farsi aggiungere da un amministratore di quell'organizzazione, e l'aggiunta lascia una riga. È tracciabilità e non impossibilità, e al cliente va detto così.

Che cosa fare. L'indirizzo di posta è quello con cui `/api/io` ha risposto al passo 7, tutto in minuscolo: si copia da lì invece di riscriverlo, e si mette al posto di quello d'esempio.

```powershell
npx wrangler d1 execute valutazione-immobili --remote --command "INSERT INTO gestori (email, livello, aggiunto_il) VALUES ('nome@example.com', 'superamministratore', datetime('now'))"
npx wrangler d1 execute valutazione-immobili --remote --command "SELECT email, livello FROM gestori"
```

Poi si ricarica l'applicazione, che si apre sull'amministrazione, e si crea la prima organizzazione con identificativo, nome e primo amministratore, che è obbligatorio. Indicando sé stessi si diventa anche membri, quindi si vedono gli immobili di quella organizzazione, ma solo dopo aver ricaricato la pagina: fino ad allora in alto resta scritto «nessuna organizzazione» e non si può inserire niente. Il primo amministratore serve perché è il solo ruolo che può eliminare un immobile e cambiare chi fa parte dell'organizzazione, e l'ultimo non si può né revocare né retrocedere.

Da qui in avanti non si scrive più nel database a mano. Per provare si inseriscono immobili inventati, oppure il caso di esempio del progetto; i dati di un'agenzia o di un suo cliente no, nemmeno per una dimostrazione.

Che cosa si deve vedere. `/api/io` riporta `livello` uguale a `superamministratore` e, creata l'organizzazione, la elenca con il ruolo `amministratore`. Un immobile di prova si salva e si ritrova dopo aver ricaricato la pagina.

Se non si vede. Se il livello resta nullo, la posta nella tabella non coincide con quella di `/api/io`: si confronta con il secondo comando. Un errore di unicità sull'inserimento vuol dire che la riga c'è già. Se il secondo comando restituisce un elenco vuoto, l'inserimento è finito nel database locale perché mancava `--remote`.

## Passo facoltativo. La chiave dei dati di particella

Perché esiste. L'area dell'immobile sa chiedere a Zornade il rischio e le quotazioni di una particella. Senza chiave tutto il resto funziona e quella parte dichiara di non essere attiva, quindi il passo si può saltare o fare in qualunque momento dopo il passo 8. Che cosa fornisce il servizio, con quali condizioni d'uso, sta in [`catasto-e-visure.md`](catasto-e-visure.md).

Che cosa fare. La chiave la crea il proprietario da `app.zornade.com/api`. È un segreto vero: si carica con il comando qui sotto, che la chiede senza mostrarla, e non si scrive in `wrangler.toml`, nel comando o in una conversazione.

```powershell
npx wrangler secret put ZORNADE_API_KEY
```

Il segreto diventa attivo subito, senza una nuova distribuzione, e le distribuzioni successive lo conservano. Per lo sviluppo locale la stessa chiave si mette in `app/.dev.vars`, che git ignora.

Che cosa si deve vedere. «Success! Uploaded secret ZORNADE_API_KEY», e il solo nome della chiave in `npx wrangler secret list`. Nell'applicazione la ricerca di una particella restituisce un elenco invece dell'avviso «i dati catastali non sono attivi».

Se non si vede. Se wrangler dice che non esiste un Worker con quel nome e propone di crearlo si risponde di no: si è saltato il passo 5 o si è sull'account sbagliato. Se l'applicazione dice che il servizio ha rifiutato la chiave, è stata copiata male o revocata, e si ripete il comando. Per toglierla c'è `npx wrangler secret delete ZORNADE_API_KEY`.

L'altro servizio catastale, `visura-api`, non si distribuisce mai: entra nel portale dell'Agenzia delle Entrate con le credenziali personali di chi lo usa, e in rete farebbe interrogare il catasto a suo nome da chiunque abbia un accesso.

## Passo 9. La distribuzione automatica dal repository

Perché esiste. Con un token fra i segreti del repository la distribuzione diventa la conseguenza di una spinta su `main`, e la versione in esercizio corrisponde sempre a un commit. Per una prova temporanea non serve: bastano i passi fino all'8, ridistribuendo a mano. Si fa quando l'applicazione resta in piedi.

Il flusso esiste già in `.github/workflows/distribuzione.yml` ed è in due lavori. Le prove girano a ogni spinta su `main` e `web` e su ogni richiesta di modifica verso `main`, senza segreti. La distribuzione parte solo dopo che sono passate, solo da `main` o da un avvio manuale, rifiuta il segnaposto del database e applica le migrazioni prima di caricare il codice, perché uno schema vecchio sotto codice nuovo rompe alla prima richiesta. Le corse che possono distribuire vanno una per volta, e se più di una aspetta parte soltanto l'ultima arrivata: una corsa annullata mentre era in attesa non è un guasto. Fra le prove ci sono anche quelle Python dello strumento locale.

Che cosa fare. Tre cose, tutte del proprietario e in quest'ordine, perché la terza fa partire da sé una distribuzione e senza le prime due fallirebbe. La prima è il token. Nel pannello di Cloudflare, dalle impostazioni del proprio profilo, API tokens, si crea un token utente partendo dal modello Edit Cloudflare Workers. Si tolgono i permessi che non servono e restano, sul solo account di questo progetto, Workers Scripts in modifica, D1 in modifica, che va aggiunto perché il modello non lo comprende, e Account Settings in lettura; sull'utente resta Memberships in lettura, con cui wrangler ricava l'account da sé. Si imposta una scadenza, per esempio novanta giorni. Il valore si vede una volta sola.

La seconda è conservarlo su GitHub, in Settings, Secrets and variables, Actions, con il nome esatto `CLOUDFLARE_API_TOKEN`. Non va in un file né in una conversazione, e se si sospetta che sia uscito si revoca invece di cambiargli i permessi.

La terza è portare il flusso su `main`: il 25 dicembre 2026 sta solo sui branch di lavoro, e GitHub mostra il pulsante di avvio manuale soltanto per i flussi presenti nel branch predefinito. La fusione arriva con `wrangler.toml` già compilato, cioè con i valori dei passi 3 e 7. Finché questo passo non si fa, la richiesta di unione resta aperta: senza il token la distribuzione si ferma, e senza i valori del passo 7 metterebbe in rete un'applicazione che rifiuta tutti.

Che cosa si deve vedere. Nella scheda Actions, la corsa partita con la fusione su `main` arriva in fondo a entrambi i lavori, e così un avvio manuale; l'indirizzo continua a chiedere l'accesso e a mostrare i dati di prima.

Se non si vede. Se wrangler chiede un `CLOUDFLARE_API_TOKEN`, il segreto manca o ha un altro nome. Se il flusso si ferma sul segnaposto, l'identificativo del database non è arrivato su `main`. Se wrangler dice di non riuscire a ricavare gli account, al token manca la lettura delle appartenenze: la si aggiunge, oppure si toglie il commento alla riga `account_id` di `wrangler.toml` e vi si scrive il valore di `whoami`. Un errore di autorizzazione sulle migrazioni vuol dire che manca D1 in modifica. Se falliscono le prove non si aggira il controllo: il flusso sta facendo il suo mestiere.

## Tornare alla versione precedente

Se una distribuzione rompe qualcosa, `npx wrangler rollback` rimette in esercizio la versione prima, dopo una conferma. Riporta indietro il programma e non il database. Per il database c'è il ritorno nel tempo, entro sette giorni: il primo comando mostra lo stato attuale, il secondo riporta tutto all'istante indicato e sovrascrive ciò che è stato scritto dopo. La `Z` finale vuol dire ora UTC, che è un'ora indietro rispetto a quella italiana d'inverno e due d'estate: le dieci scritte qui sotto sono le undici in Italia. Finito il ripristino il comando stampa il segnalibro con cui annullarlo, che conviene conservare.

```powershell
npx wrangler d1 time-travel info valutazione-immobili
npx wrangler d1 time-travel restore valutazione-immobili --timestamp=2026-12-25T10:00:00Z
```

## Smontare tutto

Lo smontaggio lo fa il proprietario, in quest'ordine, che toglie per prima cosa ciò che potrebbe ricreare il resto e lascia Access in piedi finché c'è qualcosa da proteggere. Le cancellazioni del Worker e del database sono definitive.

Se è stato fatto il passo 9, si comincia da lì: si elimina il segreto `CLOUDFLARE_API_TOKEN` da GitHub e si revoca il token nel pannello, altrimenti la prossima spinta su `main` proverebbe a rimettere tutto in piedi.

Se si vogliono conservare i dati, si esportano prima di cancellare, in una cartella fuori dal repository, perché il file contiene in chiaro posta e immobili e git non lo ignorerebbe.

```powershell
npx wrangler d1 export valutazione-immobili --remote --output "$HOME/valutazione-immobili.sql"
```

Se è stata caricata la chiave dei dati di particella si revoca anche da dove è stata creata, perché cancellare il Worker ne toglie la copia e non la validità.

Poi si cancellano il Worker, che porta con sé i suoi segreti, e il database, con cui spariscono anche i sette giorni di ritorno nel tempo. Ciascun comando chiede conferma.

```powershell
npx wrangler delete
npx wrangler d1 delete valutazione-immobili
npx wrangler d1 list
```

L'ultimo elenco non deve più contenere il database, e l'indirizzo pubblico non deve più rispondere con l'applicazione.

Nel pannello, in Zero Trust, Access controls, Applications, si elimina l'applicazione, e in Policies la politica se ne è stata creata una a parte. Se al passo 6 è stato registrato un metodo di pagamento, dalla sezione di fatturazione si annulla il piano Zero Trust gratuito e si toglie il metodo: in quale ordine il pannello lo consenta non è stato verificato.

Infine `app/wrangler.toml` torna com'era, con `database_id` uguale a `da-compilare-alla-creazione`, scritto esattamente così perché il flusso cerca quella stringa, e con `ACCESS_TEAM` e `ACCESS_AUD` vuoti. Se non si lavora più da quella macchina si chiude anche l'accesso con `npx wrangler logout`. Lo smontaggio si annota nel registro con la data.

Per una pausa non serve smontare: un'applicazione ferma non costa. Se si vuole soltanto spegnere l'indirizzo, nel pannello del Worker, sotto Settings e Domains & Routes, si disattiva `workers.dev`; la distribuzione successiva lo riaccende.

## Registro delle azioni

Una riga per passo, con la data e l'esito. Si aggiorna appena un passo si chiude, e resta come storia: quando fra sei mesi qualcosa non tornerà, la domanda sarà che cosa era stato fatto, non come si fa.

| Passo | Stato | Data | Esito e valori |
|---|---|---|---|
| 1. Account senza metodo di pagamento | fatto | 2026-09-14 | Account nuovo, creato con una registrazione ordinaria. Nessun metodo di pagamento collegato, e nessuno da scollegare. Resta così fino al passo 6, dove Zero Trust lo chiede. |
| 2. Riga di comando autorizzata | fatto | 2026-09-14 | Accesso OAuth concesso dal browser e token salvato nel profilo utente della macchina di sviluppo. `whoami` conferma l'account della registrazione del passo 1, con i quindici permessi predefiniti di Wrangler. L'identificativo dell'account non è trascritto qui perché il repository è pubblico e perché non serve: con l'accesso interattivo wrangler lo ricava da sé, e la riga che lo dichiarerebbe in `app/wrangler.toml` resta commentata. |
| Decisione sul metodo di pagamento per Zero Trust | presa | 2026-12-27 | Si collega un metodo di pagamento, solo al passo 6 e solo per il piano Free di Zero Trust (ADR-036). |
| 2 bis. Riga di comando autorizzata sulla postazione in uso | da fare | | Il token del passo 2 è rimasto sull'altra macchina, quindi l'accesso si ripete su questa. |
| 3. Database creato | da fare | | |
| 4. Schema applicato in locale e in remoto | da fare | | |
| 5. Prima distribuzione, rifiuto predefinito verificato | da fare | | |
| 6. Zero Trust e politica di accesso | da fare | | |
| 7. Applicazione configurata con squadra e destinatario | da fare | | |
| 8. Primo superamministratore, e prima organizzazione dal pannello | da fare | | |
| Facoltativo. Chiave dei dati di particella | da fare | | |
| 9. Distribuzione automatica dal repository | da fare | | |

## Dove finiscono i valori

I valori che questa procedura produce si dividono in quattro destinazioni, e la divisione non è formale.

Vanno in `app/wrangler.toml`, che è versionato, l'identificativo del database, il nome della squadra e l'etichetta del destinatario di Access: non sono segreti, sono configurazione, e stanno nel repository perché servono a chiunque debba ricostruire l'applicazione.

Vanno in `app/.dev.vars`, che non è versionato, le variabili dello sviluppo locale, prima di tutto la modalità: è il file che dice all'applicazione in esecuzione sulla propria macchina di accettare l'identità dall'intestazione di comodo invece che da un token. Il modello si chiama `app/.dev.vars.example` ed è versionato.

Va fra i segreti del Worker, caricata con `wrangler secret put`, la chiave facoltativa dei dati di particella. In locale la stessa chiave sta in `app/.dev.vars`.

Va fra i segreti del repository su GitHub, e in nessun altro posto, il token di interfaccia della distribuzione. Non in un file, non in una nota, non in chat.

Non va da nessuna parte, e vale dirlo perché è la domanda che si fa, l'identificativo dell'account: con l'accesso interattivo del passo due, o con un token che può leggere le appartenenze dell'utente, wrangler lo ricava da sé quando l'account è uno solo. La riga che lo dichiarerebbe esiste in `app/wrangler.toml` commentata, e le si toglie il commento soltanto se un comando si lamenta di non sapere quale account usare.
