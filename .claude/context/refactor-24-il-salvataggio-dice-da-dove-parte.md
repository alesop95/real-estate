# 24. Un salvataggio dice da quale versione è partito

> Deep-dive della voce 24 di [`studio-didattico-master.md`](studio-didattico-master.md). Riguarda `app/src/server/immobili.ts`, `app/src/sezioni/immobile/hook.ts`, `app/src/interfaccia/bozza.ts` e le prove in `app/test/server/rotte.test.ts`, `app/test/interfaccia/guscio.test.tsx` e `app/test/interfaccia/bozza.test.tsx`. Il pattern vale ovunque due persone possano aprire lo stesso documento.

## Un lavoro che spariva con risposta 200

Due colleghi aprono lo stesso immobile. Il primo cambia il prezzo e salva. Il secondo, che ha ancora a video la copia di prima, scrive una nota e salva a sua volta. La richiesta porta l'intero immobile, quindi porta anche il prezzo vecchio.

```ts
// app/src/server/immobili.ts, prima
`UPDATE immobili
    SET titolo = ?, comune = ?, indirizzo = ?, prezzo = ?, superficie_mq = ?,
        categoria = ?, rendita_catastale = ?, stato = ?, ipotesi = ?, aggiornato_il = ?
  WHERE id = ? AND organizzazione_id = ?`
```

Il server scrive, risponde 200, e il prezzo del primo non c'è più. Nessuno dei due riceve un segnale. Le prove erano verdi, perché ognuna salvava da sola; il difetto è uscito dalla revisione finale del 26 dicembre 2026, leggendo il codice.

## Il server: la versione sta dentro la scrittura

La copia da cui si parte ha già una data, `aggiornato_il`. Basta rimandarla e pretendere che la riga l'abbia ancora.

```ts
// app/src/server/immobili.ts, dopo
const letto = (corpo as { aggiornato_il?: unknown }).aggiornato_il;
if (typeof letto !== "string") {
  return Response.json({ errori: ["aggiornato_il: manca la versione da cui si è partiti"] }, { status: 422 });
}
// Due scritture nello stesso millesimo avrebbero la stessa data, e la seconda copia sembrerebbe
// aggiornata senza esserlo.
const adesso = ora === letto ? new Date(Date.parse(ora) + 1).toISOString() : ora;
// ...
//   WHERE id = ? AND organizzazione_id = ? AND aggiornato_il = ?
// ...
const rimasto = await leggiImmobile(ctx, id);
if (esito.meta.changes || rimasto.status === 404) return rimasto;
return Response.json(
  { errore: "l'immobile è stato modificato da qualcun altro dopo che lo hai aperto: ricaricalo e riprova" },
  { status: 409 },
);
```

La condizione sta nella clausola `WHERE` e non in una lettura fatta prima. Leggere, confrontare e poi scrivere lascerebbe fra i due passi lo spazio per un altro salvataggio. Lo stesso giro ha applicato la forma a due regole vicine, il tetto di immobili per organizzazione e l'ultimo amministratore: il controllo è una condizione della scrittura, e l'esito si legge da quante righe sono cambiate.

Chi non dichiara la versione riceve 422. Accettare la sua richiesta come valida lascerebbe aperta la strada di prima a qualunque chiamante che se ne dimentica.

## Il browser: il rifiuto porta con sé la versione nuova

Un 409 da solo scarica il problema sull'utente, che dovrebbe ricaricare e riscrivere. L'hook dell'elenco invece rilegge subito l'immobile e lo mette al posto di quello vecchio, poi lascia passare l'errore.

```ts
// app/src/sezioni/immobile/hook.ts
} catch (e: unknown) {
  // Qualcun altro ha salvato nel frattempo: si mette in elenco la sua versione, a cui la
  // bozza aperta unisce cio' che si e' scritto, e il rifiuto arriva comunque a chi salvava.
  if (e instanceof ErroreApi && e.stato === 409) {
    inserisci(await cliente.leggiImmobile(organizzazione, id));
  }
  throw e;
}
```

L'immobile nuovo cambia l'impronta che il ciclo di bozza osserva, e l'effetto di `bozza.ts` riparte. Prima buttava via la bozza e ricominciava dal server. Adesso la unisce, campo per campo, confrontando tre cose: la copia da cui si era partiti, ciò che c'è scritto ora, ciò che il server ha.

```ts
// app/src/interfaccia/bozza.ts
function unisci<T>(prima: T, ora: T, server: T): T {
  if (Object.is(prima, ora)) return server;
  // Senza un prima conta come scritto tutto cio' che la bozza porta, un campo per volta.
  const [p, o, s] = [campi(prima) ?? {}, campi(ora), campi(server)];
  // Una scheda del catasto e' una lettura fatta in un momento: mescolare due particelle ne darebbe
  // una terza, che non esiste.
  if (!o || !s || "letta_il" in o) return ora;
  const esito = { ...s };
  for (const chiave of Object.keys(o)) {
    if (!Object.is(p[chiave], o[chiave])) esito[chiave] = unisci(p[chiave], o[chiave], s[chiave]);
  }
  return esito as T;
}
```

Un campo che non si è toccato prende il valore del collega; uno che si è toccato tiene il proprio. Non c'è un secondo salvataggio automatico: l'avviso dice che le due versioni sono state unite, e chi scriveva ricontrolla e preme Salva.

## Tre cose che l'unione sbagliava

La prima stesura non conosceva la riga su `letta_il`, e univa il foglio catastale del collega alla particella propria. Ogni campo era vero, l'insieme indicava un terreno che non esiste. Quando un gruppo di valori ha senso solo tutto insieme, l'unione lo tratta come un valore solo.

La seconda riguardava le verifiche. Chi cambiava lo stato di una verifica mai salvata si trovava nella bozza anche una nota vuota, messa lì per riempire il campo. Per l'unione quella nota era stata scritta, e cancellava quella del collega mentre l'avviso diceva che le modifiche erano state unite. Ora la bozza tiene soltanto i campi toccati, e i valori iniziali si aggiungono quando la si mostra e quando la si invia.

La terza era una frase. L'avviso dava la colpa a un collega, ma se la risposta a un salvataggio riuscito si perde per strada, chi riprova trova la versione che ha scritto lui stesso. Il testo di oggi nomina i due casi.

## La finestra di un istante, e useLayoutEffect

Fra l'arrivo della versione nuova e l'unione passa un momento. Con `useEffect`, React disegna prima la pagina e poi esegue l'effetto: per quell'istante sullo schermo c'è la bozza vecchia con la data nuova. Un clic su Salva proprio lì manderebbe la copia superata con una versione che il server accetta, cioè il difetto di partenza senza più il controllo a fermarlo.

```tsx
// app/src/interfaccia/bozza.ts
// Prima che la pagina torni disponibile, e non dopo: fra la versione nuova a schermo e la sua
// unione con la bozza, un clic su Salva manderebbe la bozza vecchia con la data nuova.
useLayoutEffect(() => {
```

`useLayoutEffect` gira prima che il browser ridisegni e risponda ai clic, e l'aggiornamento di stato che contiene viene applicato nello stesso passaggio.

## La prova che guarda la pagina mentre cambia

Il codice era già giusto quando la revisione si è accorta che nessuna prova lo pretendeva: rimettendo `useEffect` restavano tutte verdi. Le prove dell'interfaccia guardano la pagina quando si è fermata, e a quel punto le due forme danno lo stesso risultato. Serviva qualcosa che guardasse nel mezzo.

```tsx
// app/test/interfaccia/bozza.test.tsx
const visti: string[] = [];
// Guarda la pagina appena cambia, prima che React abbia finito il resto.
const occhio = new MutationObserver(() => visti.push(stato()));
occhio.observe(document.body, { subtree: true, childList: true, characterData: true });
setTimeout(() => arriva(immobileFinto({ prezzo: 2, aggiornato_il: "2026-12-25T09:00:00.000Z" })));
await waitFor(() => expect(stato()).toBe("2 2"));
occhio.disconnect();
expect(visti).toEqual(["2 2"]);
```

La pagina di prova scrive accanto il prezzo dell'immobile e quello della bozza. Un `MutationObserver` viene chiamato a ogni modifica del documento e registra ciò che trova. Il 27 dicembre 2026 la prova è stata eseguita sostituendo `useEffect` al volo, senza toccare il sorgente: su quattordici prove del file cade soltanto questa, e i valori visti sono `"2 1"` e poi `"2 2"`. Il primo è la versione nuova con la bozza vecchia. La `setTimeout` ha uno scopo: fa arrivare la versione fuori da `act`, che altrimenti eseguirebbe tutti gli effetti prima di lasciar guardare.

## Che cosa resta scoperto

Se il collega ha eliminato l'immobile, la risposta è un 404. La bozza resta a video, ma non esiste un gesto per salvarla come immobile nuovo: è una decisione del proprietario. Nell'area Messa a reddito c'è un caso raro letto nel codice e non eseguito: scegliere un regime concordato copia il canone libero nel campo del concordato, e se intanto un collega ha scritto il canone concordato vero, l'unione tiene la copia. L'avviso invita a ricontrollare e il canone resta segnato come ripreso.

## Come si estende il pattern

Per un altro documento che più persone modificano servono quattro passi. Si sceglie un campo che cambia a ogni scrittura e lo si restituisce sempre. Lo si pretende nella richiesta, rifiutando chi lo omette. Lo si mette nella condizione della scrittura e si legge l'esito da quante righe sono cambiate. Nel browser, a un 409 si rilegge e si unisce rispetto alla copia di partenza, che va quindi conservata insieme alla bozza.

Prima di unire si guarda se nel documento ci sono gruppi da tenere interi e se la bozza contiene valori che nessuno ha scritto. Sono i due punti in cui un'unione produce un risultato plausibile e falso.
