// Le rotte degli immobili: dal database alla risposta, e ritorno.
//
// Il file si occupa di una cosa sola, cioe' di leggere e scrivere righe dentro il perimetro
// dell'organizzazione gia' risolta dal contesto. La forma di cio' che arriva dal browser non
// si decide qui: sta in src/condiviso/immobile.ts, che il Worker e l'interfaccia importano
// entrambi, perche' una regola di validazione scritta due volte e' una regola che al primo
// aggiornamento esiste in due versioni e fa accettare al modulo cio' che il server rifiuta.
//
// Quel che resta qui, e che non puo' stare altrove, e' la clausola sull'organizzazione:
// compare in ogni interrogazione di questo file, comprese quelle che seguono una lettura
// gia' filtrata, ed e' la ragione per cui l'indice del database e' costruito su quella
// colonna per prima.

import { validaImmobile } from "../condiviso/immobile";
import { MASSIMO_IMMOBILI } from "../condiviso/organizzazione";

import type { Contesto } from "./autorizzazione";

export type { ImmobileInviato } from "../condiviso/immobile";
export { validaImmobile } from "../condiviso/immobile";

interface RigaImmobile {
  id: string;
  organizzazione_id: string;
  titolo: string;
  comune: string;
  indirizzo: string;
  prezzo: number;
  superficie_mq: number;
  categoria: string;
  rendita_catastale: number;
  stato: string;
  ipotesi: string;
  creato_il: string;
  aggiornato_il: string;
}

/**
 * Dalla riga del database al JSON di un `Immobile`, che e' la forma condivisa.
 *
 * Il documento delle ipotesi e' gia' JSON nella colonna, e si inserisce com'e'. Leggerlo per
 * riscriverlo identico costerebbe, su un elenco di centinaia di immobili, piu' dei 10 ms di
 * calcolo che il piano concede a una richiesta.
 */
function inJson(riga: RigaImmobile): string {
  const { ipotesi, organizzazione_id, ...resto } = riga;
  const campi = JSON.stringify({ ...resto, organizzazione: organizzazione_id });
  return `${campi.slice(0, -1)},"ipotesi":${ipotesi}}`;
}

function rispondi(json: string): Response {
  return new Response(json, { headers: { "Content-Type": "application/json" } });
}

export async function elencaImmobili(ctx: Contesto): Promise<Response> {
  const esito = await ctx.db
    .prepare(
      "SELECT * FROM immobili WHERE organizzazione_id = ? ORDER BY aggiornato_il DESC, id ASC",
    )
    .bind(ctx.organizzazione)
    .all<RigaImmobile>();
  return rispondi(`{"immobili":[${(esito.results ?? []).map(inJson).join(",")}]}`);
}

export async function leggiImmobile(ctx: Contesto, id: string): Promise<Response> {
  const riga = await ctx.db
    .prepare("SELECT * FROM immobili WHERE id = ? AND organizzazione_id = ?")
    .bind(id, ctx.organizzazione)
    .first<RigaImmobile>();
  if (!riga) return Response.json({ errore: "immobile non trovato" }, { status: 404 });
  return rispondi(inJson(riga));
}

export async function creaImmobile(ctx: Contesto, corpo: unknown, id: string, adesso: string): Promise<Response> {
  const { errori, valore } = validaImmobile(corpo);
  if (!valore) return Response.json({ errori }, { status: 422 });

  // Il conto sta dentro la scrittura: fatto prima, due creazioni insieme supererebbero il tetto.
  const esito = await ctx.db
    .prepare(
      `INSERT INTO immobili
         (id, organizzazione_id, titolo, comune, indirizzo, prezzo, superficie_mq,
          categoria, rendita_catastale, stato, ipotesi, creato_il, aggiornato_il)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM immobili WHERE organizzazione_id = ?) < ?`,
    )
    .bind(
      id,
      ctx.organizzazione,
      valore.titolo,
      valore.comune,
      valore.indirizzo,
      valore.prezzo,
      valore.superficie_mq,
      valore.categoria,
      valore.rendita_catastale,
      valore.stato,
      JSON.stringify(valore.ipotesi),
      adesso,
      adesso,
      ctx.organizzazione,
      MASSIMO_IMMOBILI,
    )
    .run();
  if (!esito.meta.changes) {
    return Response.json(
      { errore: `l'organizzazione ha già ${MASSIMO_IMMOBILI} immobili, che è il massimo: per aggiungerne altri un amministratore deve prima eliminarne uno` },
      { status: 409 },
    );
  }
  return leggiImmobile(ctx, id);
}

/**
 * Riscrive un immobile, se nel frattempo non l'ha cambiato qualcun altro.
 *
 * Il corpo porta l'intero documento, preparato su una copia letta prima, quindi dice anche quale:
 * `aggiornato_il` e' la data di quella copia. Se la riga ne ha un'altra si risponde 409 e non si
 * scrive, perche' scrivere cancellerebbe in silenzio il lavoro di un collega.
 */
export async function aggiornaImmobile(ctx: Contesto, id: string, corpo: unknown, ora: string): Promise<Response> {
  const { errori, valore } = validaImmobile(corpo);
  if (!valore) return Response.json({ errori }, { status: 422 });
  const letto = (corpo as { aggiornato_il?: unknown }).aggiornato_il;
  if (typeof letto !== "string") {
    return Response.json({ errori: ["aggiornato_il: manca la versione da cui si è partiti"] }, { status: 422 });
  }
  // Due scritture nello stesso millesimo avrebbero la stessa data, e la seconda copia sembrerebbe
  // aggiornata senza esserlo.
  const adesso = ora === letto ? new Date(Date.parse(ora) + 1).toISOString() : ora;

  // La clausola sull'organizzazione sta anche qui, e non solo nella lettura che la precede:
  // un aggiornamento che si fidasse di un controllo fatto prima sarebbe corretto oggi e
  // scoperto domani, il giorno in cui qualcuno riordina le righe.
  const esito = await ctx.db
    .prepare(
      `UPDATE immobili
          SET titolo = ?, comune = ?, indirizzo = ?, prezzo = ?, superficie_mq = ?,
              categoria = ?, rendita_catastale = ?, stato = ?, ipotesi = ?, aggiornato_il = ?
        WHERE id = ? AND organizzazione_id = ? AND aggiornato_il = ?`,
    )
    .bind(
      valore.titolo,
      valore.comune,
      valore.indirizzo,
      valore.prezzo,
      valore.superficie_mq,
      valore.categoria,
      valore.rendita_catastale,
      valore.stato,
      JSON.stringify(valore.ipotesi),
      adesso,
      id,
      ctx.organizzazione,
      letto,
    )
    .run();

  const rimasto = await leggiImmobile(ctx, id);
  if (esito.meta.changes || rimasto.status === 404) return rimasto;
  return Response.json(
    { errore: "l'immobile è stato modificato da qualcun altro dopo che lo hai aperto: ricaricalo e riprova" },
    { status: 409 },
  );
}

export async function rimuoviImmobile(ctx: Contesto, id: string): Promise<Response> {
  const esito = await ctx.db
    .prepare("DELETE FROM immobili WHERE id = ? AND organizzazione_id = ?")
    .bind(id, ctx.organizzazione)
    .run();
  if (!esito.meta.changes) return Response.json({ errore: "immobile non trovato" }, { status: 404 });
  return new Response(null, { status: 204 });
}
