# 20. Un documento solo fra registro, applicazione e workbook

> Deep-dive della voce 20 di [`studio-didattico-master.md`](studio-didattico-master.md). Riguarda `src/immobiliare/ponte.py`, `app/src/condiviso/scambio.ts`, `tests/test_ponte.py` e `app/test/scambio.test.ts`. Il pattern vale ogni volta che due programmi scritti in linguaggi diversi devono passarsi dati attraverso un file.

## Tre posti dove vive la stessa casa

A dicembre 2026 un immobile poteva stare nel registro locale, che è un CSV, nell'applicazione, che è una riga di database, e nel workbook, che è un insieme di celle con nome. Ciascuno era nato per conto proprio. Chi voleva provare l'applicazione con gli immobili già raccolti doveva ridigitarli, e chi dall'applicazione voleva un file di Excel pure.

La forma ingenua è un convertitore per ogni coppia. Ne servirebbe uno dal registro all'applicazione e uno dall'applicazione al workbook, ognuno con la propria idea di che cosa sia un immobile, e il giorno in cui un campo cambia nome bisogna ricordarsi di entrambi. La forma scelta è un documento JSON unico, che dichiara che cos'è e quale versione parla.

```python
# src/immobiliare/ponte.py
FORMATO = "valutazione-immobili"
VERSIONE = 1
```

```ts
// app/src/condiviso/scambio.ts
export const FORMATO = "valutazione-immobili";
export const VERSIONE = 1;
```

Le due righe sono ripetute perché Python e TypeScript non possono importarsi a vicenda. È lo stesso confine della voce 17, ma con una soluzione più leggera: per due costanti un generatore sarebbe più grande di ciò che genera, e basta una prova che legga il sorgente dell'altro lato.

```ts
// app/test/scambio.test.ts
it("nome e versione coincidono con il sorgente Python", () => {
  const ponte = readFileSync(new URL("../../src/immobiliare/ponte.py", import.meta.url), "utf-8");
  expect(ponte).toContain(`FORMATO = "${FORMATO}"`);
  expect(ponte).toMatch(new RegExp(`^VERSIONE = ${VERSIONE}\\r?$`, "m"));
});
```

La prova gemella, in `tests/test_ponte.py`, legge dal TypeScript gli stati ammessi e la forma della categoria catastale. Ognuno dei due lati controlla così ciò che riceve dall'altro.

## Che cosa esce dal registro

Il registro contiene il prezzo obiettivo, che è la strategia di chi compra, e poi agenzia, contatto e note, che possono portare recapiti di terzi. Un convertitore scritto con `asdict(annuncio)` li porterebbe fuori tutti, e porterebbe fuori anche il campo riservato che qualcuno aggiungerà fra un anno.

`immobile_da_annuncio` costruisce invece il dizionario campo per campo. Un campo nuovo del registro resta dentro finché qualcuno non scrive la riga che lo fa uscire. La prova cerca i valori riservati nel testo del documento e non le chiavi, perché un recapito può scappare anche dentro un campo dal nome innocuo.

```python
# tests/test_ponte.py
def test_strategia_e_recapiti_non_escono():
    documento, _ = T.documento_da_registro([annuncio(link="https://prova.invalid/1")])
    testo = json.dumps(documento)
    for riservato in ("131313", "Agenzia Finta", "persona@prova.invalid", "chiamare"):
        assert riservato not in testo
```

Indirizzo e prezzo richiesto escono, ed è voluto: sono i dati che l'utente vuole ritrovare nel proprio archivio. Il file prodotto non va quindi in un repository pubblico.

## Il valore che non dà errore

Scrivendo il verso opposto è emerso il difetto più istruttivo. L'applicazione conosce sei regimi di locazione, il workbook quattro, e il workbook sceglie la colonna con una catena di confronti che finisce così.

```python
# src/immobiliare/excel_builder.py
f'=IF(regime_scelto="cedolare_libero",B{riga_noi},IF(regime_scelto="cedolare_concordato",C{riga_noi},IF(regime_scelto="irpef_ordinario",D{riga_noi},E{riga_noi})))'
```

L'ultimo ramo non chiede niente: qualunque testo diverso dai primi tre legge la colonna della locazione breve. La convalida a elenco della cella protegge chi scrive a mano e non chi scrive con una libreria. Un `irpef_concordato` passato così com'è avrebbe quindi dato numeri plausibili di un altro contratto. Il ponte lo traduce e restituisce anche l'avviso da mostrare.

```python
def regime_nel_workbook(regime: str) -> tuple[str, str]:
    if regime.startswith("breve"):
        return "breve", ""
    if regime == "irpef_concordato":
        return "irpef_ordinario", (
            "il workbook non ha l'IRPEF con canone concordato: è stata scelta l'IRPEF ordinaria "
            "sul canone concordato, che paga più imposte"
        )
    return regime, ""
```

## Tutto o niente, e il testo resta testo

`riempi_workbook` percorre i nomi due volte. Al primo giro controlla che ognuno esista e punti a una cella di input, al secondo scrive. Se controllasse mentre scrive, un nome sparito a metà lascerebbe un file con il prezzo di una casa e il canone dell'esempio.

```python
for nome, valore in valori.items():
    celle[nome].value = valore
    # Un titolo che comincia per "=" deve restare un titolo: il testo arriva da un'altra
    # persona, e senza questa riga Excel lo eseguirebbe come formula.
    if isinstance(valore, str):
        celle[nome].data_type = "s"
```

## Importare due volte

Il gesto più probabile di chi importa un file è importarlo di nuovo. `pianifica` divide le voci fra nuove, già presenti e non valide senza creare nulla, e la schermata mostra quel piano prima di chiedere conferma. Il riconoscimento usa solo gli identificativi: due appartamenti dello stesso palazzo hanno indirizzo e titolo simili, e saltarne uno in silenzio sarebbe peggio di un doppione.

C'è un caso che gli identificativi da soli non coprono. Il server ne assegna uno nuovo a ogni creazione, quindi un file esportato da un'organizzazione e importato in un'altra non si riconoscerebbe la seconda volta. `daInviare` scrive perciò fra le ipotesi l'identificativo di origine, e `pianifica` cerca anche quello.

## Come si estende il pattern

Un campo nuovo che deve viaggiare si aggiunge al documento senza cambiare versione, se chi legge può farne a meno: entrambi i lati riempiono ciò che manca con i predefiniti. La versione cresce quando un campo esistente cambia significato, e allora il lato rimasto indietro rifiuta il file con una frase leggibile.

Quando si scrive un valore in un sistema che ne ammette meno di quello di partenza, si va a leggere che cosa fa il sistema di arrivo con un valore che non conosce. Se la risposta è che sceglie qualcosa, la traduzione va scritta prima di collegare i due.
