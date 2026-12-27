# 23. Lo stato che appartiene a un'organizzazione porta la sua chiave

> Deep-dive della voce 23 di [`studio-didattico-master.md`](studio-didattico-master.md). Riguarda `app/src/interfaccia/applicazione.tsx`, `app/src/interfaccia/bozza.ts`, `app/src/sezioni/immobile/hook.ts` e `app/test/interfaccia/guscio.test.tsx`. Il pattern vale per ogni interfaccia in cui si cambia contesto senza ricaricare la pagina.

## Un difetto che il server non può vedere

Chi appartiene a due organizzazioni passa dall'una all'altra con un menu a tendina. Il server autorizza ogni richiesta sull'organizzazione dichiarata e risponde sempre bene. Quello che resta sullo schermo dopo il cambio, però, lo decide il browser, e il browser può mostrare i dati di un archivio sotto il nome di un altro senza che nessuna rotta sbagli.

La difesa che c'era azzerava una cosa sola, l'immobile aperto.

```tsx
// app/src/interfaccia/applicazione.tsx, prima
useEffect(() => {
  setSceltoId(null);
}, [organizzazione]);
```

Il commento sopra l'effetto diceva che si tornava alla scheda vuota invece di mostrare i dati di prima. Era vero per la scheda di un immobile esistente, e due casi restavano fuori.

## I due casi che passavano

Il primo è la bozza di un immobile nuovo. Il ciclo di modifica della voce 18 riparte quando cambia l'impronta dell'immobile aperto, e per una scheda non ancora salvata l'impronta è una costante.

```ts
// app/src/interfaccia/bozza.ts
function impronta(immobile: Immobile | null): string {
  return immobile ? `${immobile.id}@${immobile.aggiornato_il}` : "nuovo";
}
```

Prima e dopo il cambio l'impronta vale `"nuovo"`, quindi niente riparte: titolo e prezzo scritti per la prima organizzazione restano nei campi, e il pulsante Salva li manda alla seconda.

Il secondo è la risposta in volo. L'elenco degli immobili si difendeva già dalle letture sovrapposte, con un contrassegno per ogni caricamento. La creazione no.

```ts
// app/src/sezioni/immobile/hook.ts
const crea = useCallback(
  async (corpo: ImmobileInviato) => {
    if (!organizzazione) throw new Error("nessuna organizzazione selezionata");
    const salvato = await cliente.creaImmobile(organizzazione, corpo);
    inserisci(salvato);
    return salvato;
  },
  [cliente, organizzazione, inserisci],
);
```

La richiesta parte per la prima organizzazione, l'utente cambia, la risposta arriva, e `inserisci` aggiunge la riga all'elenco che in quel momento è della seconda. Nel database l'immobile sta al posto giusto; sullo schermo no.

## Il salto: buttare via tutto insieme

Si potevano aggiungere altri azzeramenti: uno per la bozza, un contrassegno per la creazione, uno per l'aggiornamento, un altro per l'anteprima di importazione che il portafoglio stava introducendo proprio in quei giorni. Ognuno va ricordato, e quello dimenticato non fallisce. È la stessa trappola della voce 18.

React offre una forma che non chiede di ricordare. Un componente con una `key` diversa è un altro componente: il vecchio viene smontato con tutto il suo stato e ne nasce uno vuoto.

```tsx
// app/src/interfaccia/applicazione.tsx, dopo
<Scrivania
  // La chiave la rimonta quando cambia l'organizzazione: immobile aperto, bozze, anteprime e
  // risposte ancora in volo appartengono all'archivio di prima e non devono comparire in un altro.
  key={organizzazione ?? ""}
  cliente={cliente}
  io={io}
  organizzazione={organizzazione}
```

La risposta in ritardo arriva ancora, ma chiama l'aggiornamento di stato di un componente che non c'è più, e non succede niente. L'effetto di prima è stato tolto, perché non gli resta nulla da fare.

## Che cosa deve sopravvivere

Rimontare butta via anche ciò che si voleva tenere, e la domanda si rovescia: invece di elencare che cosa azzerare si elenca che cosa conservare. Qui è una cosa sola, l'area in cui ci si trova, perché chi confronta due archivi non vuole tornare ogni volta alla prima schermata. È salita di un livello, dove il cambio di chiave non arriva.

```tsx
// Sta qui e non nella scrivania, che si rimonta a ogni cambio di organizzazione: chi confronta
// due archivi deve restare nell'area in cui si trova.
const [area, setArea] = useState<string | null>(null);
```

La differenza fra i due elenchi è ciò che succede quando sono incompleti. Dimenticare un azzeramento mostra i dati di un cliente a un altro contesto di lavoro. Dimenticare una conservazione riporta alla schermata iniziale, e qualcuno se ne lamenta subito.

## Buttare via, ma dopo aver chiesto

Smontare tutto ha un costo che l'azzeramento di prima non aveva: chi cambia archivio per errore perde ciò che stava scrivendo. Lo stesso giorno il guscio ha imparato a chiedere. La bozza dice a chi la ospita se differisce da ciò che il server ha, e ogni modo di lasciarla passa da una funzione sola.

```tsx
// app/src/interfaccia/applicazione.tsx
const lascia = (vai: () => void) => {
  if (modificata) setInAttesa({ vai });
  else vai();
};
```

Le due difese non si sostituiscono. La domanda protegge chi scrive da una perdita involontaria, ma chi risponde di proseguire cambia archivio lo stesso, e da lì in poi è la chiave a impedire che la bozza e le risposte in volo lo seguano.

## La prova, e la verifica della prova

```tsx
// app/test/interfaccia/guscio.test.tsx
await waitFor(() => expect(creaImmobile).toHaveBeenCalledTimes(1));
passaA("b");
prosegui();
await screen.findAllByText("Casa di b");
await act(async () => concludi(immobileFinto({ id: "volo", organizzazione: "a", titolo: "In volo" })));
expect(screen.queryAllByText("In volo")).toHaveLength(0);
```

La creazione resta sospesa in una promessa che la prova conclude quando vuole, quindi l'ordine degli eventi è deciso e non sperato. `prosegui` risponde alla domanda sulle modifiche non salvate, che durante la creazione ci sono ancora.

Che la prova misuri il difetto è stato controllato il 25 dicembre 2026 sostituendo la chiave con una costante mentre le prove giravano, senza toccare i sorgenti: delle undici prove del guscio fallisce soltanto quella della creazione in volo, e con la chiave vera sono tutte verdi. Una prova provvisoria sulla bozza di un immobile nuovo si è comportata allo stesso modo, e questo conferma il primo dei due casi.

Quella seconda prova non è nel repository. La prova che c'è, sul cambio di organizzazione con modifiche non salvate, parte da un immobile esistente e resta verde anche senza la chiave, perché passando a un altro archivio l'immobile aperto non si trova più e l'impronta cambia da sé. Il caso della scheda nuova va quindi aggiunto.

## Come si estende il pattern

Prima di scrivere un effetto che azzera uno stato quando cambia qualcosa, ci si chiede di chi è quello stato. Se appartiene per intero alla cosa che cambia, la chiave lo dice in una riga e vale anche per lo stato che verrà aggiunto domani. L'effetto resta la scelta giusta quando solo una parte deve ripartire, come nel ciclo di bozza, dove cambiare immobile deve rinnovare i campi senza smontare la schermata.
