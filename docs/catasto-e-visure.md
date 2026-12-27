# Catasto, rischio e visure: due servizi esterni come strumenti di progetto

> Scheda operativa e di riferimento. Descrive i due servizi che dal 25 dicembre 2026 il progetto sa interrogare per sapere di un immobile ciò che nessuna fonte aperta gli diceva: l'API di Zornade per la particella, il rischio e le quotazioni, e `visura-api` per la rendita, la categoria e gli intestatari. L'implementazione è in `src/immobiliare/zornade.py` e `src/immobiliare/visura.py`, l'interfaccia in `tools/valuta.py`. Le caratteristiche dei servizi vengono dalle pagine dei fornitori lette in quella data; nessun dato reale è stato ancora chiesto, e l'ultima sezione dice che cosa ne resta da provare.

## Quali domande si aprono

Il progetto calcolava già il costo dell'operazione, ma su tre punti lavorava alla cieca. Il primo è la rendita catastale, che è il dato bloccante per eccellenza: senza, la regola del prezzo-valore non ha una base e le imposte di registro sono un'ipotesi. Gli annunci non la riportano quasi mai, e finora l'unica via era chiederla all'agenzia. Il secondo è la pericolosità idraulica e da frana del punto in cui l'immobile sorge, che di norma emerge nella verifica tecnica, cioè dopo la proposta, quando ha già un costo. Il terzo è l'andamento delle quotazioni, perché la fornitura OMI[^1] in cache copre un semestre solo e dice dove sta il prezzo ma non in che verso si muove.

I due servizi si dividono queste domande senza sovrapporsi, e conviene ricordare che cosa ciascuno non dà prima di cercarcelo.

| Domanda | Zornade | visura-api |
|---|---|---|
| In quale particella sta l'immobile | sì, da Comune e foglio oppure da un punto | no, vuole foglio e particella |
| Pericolosità sismica, idraulica, da frana, movimento del suolo | sì | no |
| Quotazioni OMI della particella e serie dei semestri | sì | no |
| Rendita catastale, categoria, classe, consistenza | no | sì |
| Intestatari e quote | no | sì |
| Dove gira | servizio in rete di un terzo | programma sulla propria macchina |
| Con quale identità | una chiave personale | le proprie credenziali SISTER[^2] |

Il percorso naturale li usa in fila: dal punto sulla mappa si ricavano foglio e particella con il primo, e con quelli si chiede la rendita al secondo.

## Zornade, passo per passo

La chiave la crea il proprietario del progetto registrandosi su [zornade.com](https://zornade.com) e generandola nella pagina [app.zornade.com/api](https://app.zornade.com/api). Ha la forma `zrn_` seguita da 64 caratteri e si mette nella variabile d'ambiente `ZORNADE_API_KEY`, che è il solo posto da cui il modulo la legge. In PowerShell il modo seguente vale per la sola finestra aperta e non lascia la chiave nella cronologia dei comandi, perché il valore si incolla alla richiesta invece di scriverlo nel comando.

```
$env:ZORNADE_API_KEY = Read-Host "Chiave"
python tools/valuta.py catasto stato
```

Il comando di stato dice se la chiave c'è e se ha la forma giusta, e se il servizio risponde. Non dice se la chiave è valida, perché la prova di raggiungibilità del servizio non la richiede: lo dice la prima ricerca.

```
python tools/valuta.py catasto punto --lat 41.90 --lng 12.50
python tools/valuta.py catasto cerca --comune "NOME DEL COMUNE" --foglio 12 --particella 345
python tools/valuta.py catasto scheda --fid IDENTIFICATIVO
python tools/valuta.py catasto confronta --id house_6 --fid IDENTIFICATIVO
```

`punto` e `cerca` restituiscono l'identificativo della particella, il *fid*, che serve agli altri due. `scheda` apre con ciò che pesa sulla decisione, e solo dopo riporta rischio, quotazioni e serie storica. `confronta` aggiunge lo scarto fra il prezzo al metro quadro dell'annuncio e la quotazione di zona, rifiuta una particella di un altro Comune e segnala una zona OMI registrata in modo diverso. Senza `--fid` può solo proporre candidati a partire dalla via, e lì si ferma: una via non individua un edificio, e sceglierne uno d'ufficio attaccherebbe all'annuncio il rischio di un altro.

Su come si legge la scheda valgono tre avvertenze. Un livello di rischio senza classe significa che la fonte non ne indica una, non che qualcuno abbia escluso il pericolo, e un blocco di rischio non ricevuto viene dichiarato ignoto. L'andamento confronta soltanto semestri della stessa zona, perché le zone OMI vengono ridisegnate e un confronto a cavallo di un ridisegno misurerebbe quello; la variazione è nominale, cioè non sconta l'inflazione. Il movimento del suolo si riporta con il giudizio della fonte e non genera segnalazioni, perché tradurre una velocità in un allarme richiede una soglia che il progetto non ha da una fonte.

## visura-api, passo per passo

[visura-api](https://github.com/zornade/visura-api) è un programma di terzi, letto nella versione 1.4.0, che apre SISTER in un browser automatico con le credenziali di chi lo esegue e ne restituisce i risultati in forma leggibile da un programma. Si installa in una cartella propria, fuori da questo repository, con il file Docker Compose che il progetto fornisce, seguendo le sue istruzioni.

L'accesso passa da SPID[^3] con i gestori Sielte o PosteID, che chiedono la conferma sul telefono, oppure dalle credenziali dirette per chi è titolare di una convenzione SISTER. La carta d'identità elettronica non è supportata. Le credenziali stanno soltanto nella configurazione di quel programma: questo progetto non le chiede, non le legge e non ha un posto dove metterle.

Prima di avviarlo si sistemano tre cose nella sua configurazione. `LOG_PAGES=0` spegne la conservazione delle pagine visitate, che contengono nomi e codici fiscali di terzi. `API_KEY` va impostata a un valore casuale, per esempio quello prodotto dal comando qui sotto, perché senza chiave qualunque programma della macchina potrebbe interrogare il catasto a nome del proprietario. La porta va pubblicata sulla sola macchina locale, nella forma `127.0.0.1:8000:8000`: Docker, quando l'indirizzo non è indicato, la apre a tutta la rete.

```
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Lo stesso valore si mette in `VISURA_API_KEY` dal lato di questo progetto. L'indirizzo predefinito è `http://localhost:8000` e si cambia con `VISURA_API_URL`; un indirizzo in chiaro che non sia la macchina stessa viene rifiutato, perché farebbe viaggiare dati catastali e chiave leggibili sulla rete.

```
python tools/valuta.py visura stato
python tools/valuta.py visura immobile --provincia "..." --comune "..." --foglio 12 --particella 345 --attendi
python tools/valuta.py visura esito --richiesta IDENTIFICATIVO
python tools/valuta.py visura intestati --provincia "..." --comune "..." --foglio 12 --particella 345 --subalterno 4
```

Una visura non è immediata: la richiesta entra in una coda e il risultato arriva dopo. Con `--attendi` il comando aspetta, cinque minuti se non si indica altro con `--secondi`; senza, stampa l'identificativo con cui riprendere l'esito, che il servizio tiene in memoria circa un'ora. Il catasto interrogato è quello dei fabbricati, salvo `--tipo T` per i terreni o `--tipo entrambi`, che però costa due interrogazioni. Nessuna richiesta viene ripetuta da sola, perché ognuna è un accesso a SISTER con la propria identità.

### Portare la rendita nel registro

Con `--aggiorna-annuncio` il comando scrive rendita e categoria nell'annuncio indicato e mostra il valore di prima accanto a quello nuovo.

```
python tools/valuta.py visura immobile --provincia "..." --comune "..." --foglio 12 --particella 345 --subalterno 4 --aggiorna-annuncio house_6
```

La scrittura è prudente in quattro punti. Se la particella ha più unità, tipicamente un appartamento e il suo box, il comando le elenca e non sceglie: si ripete indicando il subalterno. Se il Comune indicato non è quello dell'annuncio, non scrive; con `visura esito` il Comune si conosce solo aggiungendo `--comune`, e quando manca il comando avverte che il confronto non è stato fatto. Se l'annuncio non esiste, lo dice prima di interrogare SISTER. E se la rendita non è leggibile con certezza, per esempio perché la visura riporta solo il valore in lire o separa le migliaia con uno spazio, il campo resta com'era, perché una rendita sbagliata produrrebbe imposte plausibili e false.

Foglio, particella e subalterno non entrano nel registro. Aggiungerli toccherebbe il contratto fra le colonne del registro e quelle del foglio Annunci, descritto in [`refactor-06-contratto-posizionale.md`](../.claude/context/refactor-06-contratto-posizionale.md), e finché li usa un comando alla volta il beneficio non lo giustifica.

### Gli intestatari

Sapere chi risulta proprietario serve a una verifica precisa, cioè che chi firma la proposta come venditore sia chi il catasto indica e nella quota che dichiara. Il catasto però non prova la proprietà: la prova sta nei registri immobiliari, con l'ispezione ipotecaria descritta in [`due-diligence.md`](due-diligence.md).

Sono dati personali di terzi e il comando li tratta così. Li precede sempre un avviso, escono solo a video e non entrano mai nel registro degli annunci. Si conservano soltanto con `--salva`, e in quel caso in `_notes/visure/`, che è esclusa dal versionamento; il file va cancellato quando la verifica è conclusa. Anche `visura esito`, se la risposta ne contiene, dice quanti sono e non li mostra. L'identificativo della richiesta si stampa prima dell'attesa, così che un'interruzione non costringa a una seconda interrogazione.

## Costi, licenze e limiti

**Zornade.** Esiste un piano gratuito, che impone la dicitura visibile "Dati elaborati da Zornade" con il collegamento al sito e le attribuzioni delle fonti originarie: il comando le stampa in coda a ogni risposta, e vanno riportate ovunque i dati vengano mostrati. I termini consentono di conservare i dati per il proprio servizio e vietano di ridistribuirli grezzi o di estrarli in massa, ragione per cui una ricerca si ferma a trecento particelle o a dieci pagine. Il limite dichiarato è di diecimila richieste all'ora per chiave, ma un riquadro dello stesso sito dice mille: ci si regola sul più basso. Non c'è garanzia di continuità, e i dati non sono documenti ufficiali.

**visura-api.** Il programma è gratuito e distribuito sotto AGPL-3.0[^4], una licenza che impone di pubblicare il sorgente a chi ne offre le funzioni in rete. Questo progetto non ne contiene codice e gli parla in HTTP come a un processo separato. Va mantenuto così: nulla di quel repository si copia qui.

**SISTER.** `visura-api` non è affiliato all'Agenzia delle Entrate, e il suo stesso autore avverte che l'accesso automatizzato può violare le condizioni d'uso di SISTER. La responsabilità è di chi mette le proprie credenziali, e la conseguenza possibile è la perdita dell'accesso. Lo stesso programma elenca fra i requisiti l'adesione ai servizi SISTER e un contratto con l'Agenzia, quindi avere SPID può non bastare. Le condizioni e gli eventuali costi delle consultazioni per il proprio profilo si verificano prima del primo uso: qui non sono stati riscontrati. Trento e Bolzano hanno un catasto proprio e restano fuori.

**Applicazione web.** `visura-api` non deve essere raggiungibile da ciò che sta sotto `app/`. Se lo fosse, chiunque abbia un accesso all'applicazione interrogherebbe il catasto con l'identità di una persona sola, e gli intestatari di immobili altrui finirebbero in un servizio destinato a clienti. Una prova in `tests/test_catasto.py` controlla che il codice dell'applicazione non ne nomini l'indirizzo.

Che cosa esce dalla macchina va saputo. A Zornade arrivano il Comune, il foglio, la particella o le coordinate, e con `confronta` senza `--fid` il nome della via dell'annuncio, privato del civico. Non partono né il prezzo né l'obiettivo di trattativa: lo scarto si calcola qui. A SISTER arriva ciò che si chiederebbe a video, a proprio nome.

Chi non vuole usare `visura-api` non perde la rendita. La si chiede all'agenzia insieme agli altri documenti, oppure si consulta il catasto a video con la propria identità, e si scrive con `annunci modifica --id house_6 --rendita 361.52 --categoria A/3`.

## Che cosa non è ancora provato

Al 25 dicembre 2026 la sola chiamata reale è la prova di raggiungibilità di Zornade, che non vuole chiave e ha risposto `ok` nella versione 2.4.0. Nessun dato è stato chiesto, perché non esiste ancora una chiave e il servizio locale non è installato. Le prove automatiche usano risposte costruite sulla documentazione, quindi mostrano che il codice legge quella forma e ne tollera le lacune, non che i servizi rispondano così.

L'involucro delle risposte di Zornade, cioè i dati in `data` e il resto in `meta`, è quello della [specifica pubblica](https://api.zornade.com/api/v2/openapi.json), e la posizione degli intestatari e la provincia per esteso sono quelle degli esempi di `visura-api`. Restano da confermare alla prima esecuzione tre cose: i valori con cui Zornade scrive i livelli di rischio, perché la specifica non ne descrive i blocchi e un livello sconosciuto viene segnalato com'è; le voci della ricerca per via, che la specifica lascia aperte e che il comando stampa come arrivano; e la forma in cui SISTER scrive davvero la rendita, che negli esempi è `500,00`. Se una di queste differisce, il sintomo atteso è una risposta senza righe e non un dato sbagliato, ma anche questo è un ragionamento e non un'osservazione.

La registrazione delle due fonti, con la data di lettura, è in [`fonti.md`](fonti.md).

[^1]: Osservatorio del mercato immobiliare dell'Agenzia delle Entrate.
[^2]: Il portale dell'Agenzia delle Entrate per la consultazione delle banche dati catastale e ipotecaria.
[^3]: Sistema pubblico di identità digitale.
[^4]: GNU Affero General Public License, versione 3.
