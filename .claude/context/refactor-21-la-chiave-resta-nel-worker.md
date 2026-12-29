# 21. La chiave del fornitore resta nel Worker

> Deep-dive della voce 21 di [`studio-didattico-master.md`](studio-didattico-master.md). Riguarda `app/src/server/catasto.ts`, `app/src/server/indice.ts`, `app/src/interfaccia/applicazione.tsx`, `src/immobiliare/zornade.py` e `app/test/server/catasto.test.ts`. Il pattern vale per ogni servizio esterno che si paga o si misura con una credenziale del titolare.

## La strada corta

L'API di Zornade restituisce per una particella la geometria, le classi di rischio e i valori di zona. Si interroga con una richiesta HTTP e una chiave in un'intestazione. Dal browser sarebbero poche righe, e la chiave finirebbe nel codice scaricato da chiunque apra la pagina, o nella scheda di rete degli strumenti di sviluppo. Offuscarla non cambia niente, perché il browser deve pur inviarla.

La chiave è una sola per tutta l'installazione, e con essa la quota. Chi la copia consuma la quota di tutte le organizzazioni.

## La rotta, e il ruolo che chiede

La richiesta passa quindi dal Worker, che la chiave la legge dai propri segreti. L'area dell'immobile non lo sa: riceve dal guscio due funzioni, `cerca` e `leggi`, secondo il contratto della voce 18.

```ts
// app/src/server/indice.ts
// I dati di particella. Chiedono il ruolo di membro e non di lettore anche se non scrivono nulla,
// perche' ogni richiesta consuma la quota del servizio, che e' una per tutta l'applicazione.
const PARTICELLE = "/api/organizzazioni/:org/catasto/particelle";

rotta(app, "get", PARTICELLE, "membro", (_ctx, c) => rottaCerca(c.env.ZORNADE_API_KEY, c.req.query()));
```

Il ruolo minimo merita una sosta. La regola istintiva è che una lettura chiede il ruolo di lettore. Qui la lettura non modifica l'archivio ma spende una risorsa comune, e il ruolo segue la spesa.

## La chiave non va nell'indirizzo e non segue i rinvii

```ts
// app/src/server/catasto.ts
risposta = await recupera(`${BASE}${percorso}`, {
  headers: { "x-api-key": chiave, Accept: "application/json" },
  // Un rimando porterebbe la chiave verso un indirizzo che non abbiamo scelto noi.
  redirect: "manual",
  signal: AbortSignal.timeout(ATTESA_MS),
});
```

Un indirizzo finisce nei registri di chi sta in mezzo, un'intestazione di norma no. Sul rinvio il rischio è meno noto: se il client ripete la richiesta altrove con le stesse intestazioni, consegna la credenziale a chi il rinvio ha indicato. Lo stesso problema esiste nel client Python, che usa `urllib`, e là la difesa è una classe.

```python
# src/immobiliare/zornade.py
class SenzaRinvii(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None
```

La prova controlla le due proprietà sulla richiesta in partenza, attraverso la funzione di recupero iniettata, senza che serva la rete.

```ts
// app/test/server/catasto.test.ts
expect(viste[0].indirizzo).not.toContain(CHIAVE);
expect(new Headers(viste[0].opzioni.headers).get("x-api-key")).toBe(CHIAVE);
expect(viste[0].opzioni.redirect).toBe("manual");
```

## Un rifiuto altrui non si inoltra

Chi fa da tramite è tentato di restituire al browser lo stesso stato ricevuto dal fornitore. Con il 401 sarebbe un errore. Per il fornitore vuol dire che la nostra chiave non va bene; per l'interfaccia vuol dire che la sessione dell'utente è scaduta, e lo manderebbe a rientrare per un problema che non è suo e che rientrando non si risolve.

```ts
switch (risposta.status) {
  case 401:
  case 403:
    throw new ErroreCatasto(502, "il servizio dei dati catastali ha rifiutato la chiave dell'applicazione");
  case 404:
    throw new ErroreCatasto(404, "particella non trovata");
  case 429:
    throw new ErroreCatasto(429, "troppe richieste ai dati catastali, riprova piu' tardi");
```

Il tipo di `ErroreCatasto` ammette quattro soli stati, `404 | 429 | 502 | 503`, quindi un 401 non si può restituire nemmeno per distrazione: non compila.

## Senza chiave si dice, e il resto funziona

`ZORNADE_API_KEY` è facoltativa nel tipo dell'ambiente. Quando manca la rotta risponde 503 con una frase che lo spiega, e le altre rotte non se ne accorgono. Un servizio di terzi può sparire, e la valutazione di un immobile non deve dipenderne.

## Che cosa non è ancora provato

Nessuna chiamata vera è stata fatta, perché una chiave non c'è. Le risposte usate nelle prove sono costruite sulla documentazione del fornitore: dicono che il codice regge ciò che la documentazione promette, e tacciono su ciò che il servizio manda davvero. Il codice ne tiene conto nel punto in cui il dubbio farebbe più danno. Se nessuno dei campi plausibili contiene l'elenco delle particelle, la rotta dichiara una forma inattesa: mostrare zero risultati farebbe credere che la particella non esista.

## Come si estende il pattern

Per un servizio nuovo le domande sono di chi è la credenziale, chi paga la quota, e che cosa significano i suoi errori per chi sta davanti allo schermo. La prima può anche dire di non collegarlo affatto. Il servizio gemello, visura-api, entra in SISTER con le credenziali personali di chi lo lancia: portarlo nel Worker avrebbe voluto dire custodire le credenziali di altri, e per ADR-031 resta uno strumento della riga di comando.
