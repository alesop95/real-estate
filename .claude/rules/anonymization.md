# Anonimizzazione dei file tracciati

> Regola modulare, da caricare sempre. È l'istanza, adattata a questo progetto, della regola del pacchetto `anonymization`; il testo esteso sta in `.claude/templates/anonymization/rules/anonymization.md` e i casi osservati che lo giustificano in `.claude/norme/anonymization.md`, e nessuno dei due si carica all'avvio.

## Perché serve qui

Il repository è pubblico e la materia appartiene in parte a qualcun altro: venditori, agenzie, comproprietari, immobili in trattativa. Ciò che entra in un file tracciato resta visibile anche dopo una correzione, perché la storia git è consultabile finché non viene riscritta. La visibilità verificata sta nei vincoli di team del `CLAUDE.md`, con la data.

## Che cosa non entra mai in un file tracciato

I nomi, i recapiti e le caselle di posta delle persone fisiche. L'indirizzo di un immobile reale, il link al suo annuncio e il nome dell'agenzia che lo tratta, perché insieme al prezzo dicono chi sta trattando che cosa. I numeri di una trattativa: prezzo richiesto e offerto, prezzo obiettivo, prezzo massimo sostenibile, canone in essere, caparra, provvigione. I dati catastali identificativi di un immobile reale, cioè foglio, particella e subalterno, e il contenuto di una visura, che porta l'intestatario con il suo codice fiscale. Gli IBAN, i codici fiscali, le partite IVA, le chiavi e i token.

Il criterio è che il *fatto operativo* si racconta e il *dato* no: si scrive che la catena è stata provata su un immobile a registro privo di zona OMI, non quale immobile, dove sta e quanto costa.

## Che cosa resta reale

Le norme, le aliquote, i massimali e le soglie di legge. Le quotazioni OMI, le tariffe e le delibere comunali, che sono dati pubblici. I numeri del caso di riferimento sintetico, quello precaricato nel workbook e usato dalle prove. Il nome e la casella dell'autore dei commit, che stanno comunque nei metadati di ogni commit. I nomi delle piattaforme e dei fornitori citati come fonte.

## I segnaposto

Le persone diventano `Persona-A`, `Persona-B`, oppure un ruolo quando dice di più, per esempio `Venditore-1`. Le agenzie diventano `Agenzia-A`. Un immobile reale si cita con il suo identificativo di registro, `house_1`, senza l'indirizzo e senza i suoi prezzi. Gli identificativi catastali d'esempio si inventano e si dichiarano tali. Gli indirizzi di rete d'esempio vengono dagli intervalli di RFC 5737, cioè `192.0.2.0/24`, `198.51.100.0/24` e `203.0.113.0/24`, e le caselle di posta d'esempio dai domini riservati `example.com` ed `esempio.invalid`.

La corrispondenza fra segnaposto e valore reale vive soltanto in `_notes/.anonymization-map.md`, ignorato da git, ed è il file più sensibile del progetto. La convenzione non si illustra con una coppia vera, nemmeno come esempio.

## Il controllo

```
python tools/Test-Anonymization.py
python tools/Test-Anonymization.py --solo-percorsi    # file e riga senza stampare il valore
```

Si esegue prima di ogni commit, e lo esegue anche `tools/chiudi-sessione.ps1`. Il perimetro è ciò che sta per essere pubblicato, cioè i file tracciati più quelli nuovi e non ignorati, e si controlla tutto e non i soli file toccati, perché un residuo si eredita. I valori da cercare stanno in `_notes/.anonymization-patterns.json`, anch'esso ignorato; la forma è quella di `.claude/templates/anonymization/patterns.example.json`. Se il file manca lo strumento si ferma e lo dichiara, quindi su un clone pulito e in CI non dà un verde.

Quando `data/annunci.csv` riceve un immobile nuovo, il suo indirizzo, l'agenzia e il contatto si aggiungono ai pattern nello stesso giro. Un'esclusione si dichiara con il prefisso, la categoria e il motivo, e non si aggiunge per far tornare verde un riscontro vero. Un verde misura i pattern e non il repository: ciò per cui nessuno ha scritto un pattern passa inosservato, e va cercato leggendo.

## Se un valore reale è già pubblicato

Si segnala al proprietario, si aggiunge ai pattern, si corregge nel file corrente e si annota la pulizia della storia come lavoro a parte. La storia condivisa non si riscrive di propria iniziativa.
