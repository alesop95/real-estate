// Chi fa parte di un'organizzazione, e chi puo' cambiarlo.
//
// Queste rotte esistono per togliere di mezzo l'ultima scrittura a mano nel database. Fino al 14
// settembre 2026 la prima appartenenza si creava con un comando SQL, e la procedura di messa in
// rete lo dichiarava come cosa provvisoria, in attesa di "un pannello di amministrazione con un
// ruolo che la protegge". Il ruolo c'e' sempre stato, cioe' `amministratore`; mancavano le rotte.
//
// L'invariante che questo file difende, e che nessun altro puo' difendere al posto suo, e' che
// un'organizzazione non resti senza amministratori. Lo schema non lo puo' esprimere, perche' e'
// una condizione su un insieme di righe e non su una riga; il browser non lo puo' garantire,
// perche' chiunque puo' parlare all'interfaccia di programmazione senza passarci. Resta qui, e
// resta scritto una volta sola in `NON_ULTIMO_AMMINISTRATORE`, perche' le operazioni che possono
// violarlo sono due, cioe' la revoca e la retrocessione, e scrivere due volte lo stesso controllo
// significa che una delle due versioni prima o poi cambiera' da sola. E' una condizione dentro la
// scrittura e non una domanda fatta prima: due amministratori che si retrocedono nello stesso
// momento otterrebbero entrambi un si'.
//
// Il caso concreto da cui nasce non e' teorico: l'unico amministratore che si retrocede a membro
// per provare come si vede l'applicazione con meno permessi, e poi non puo' piu' rimettersi
// amministratore, perche' per farlo servirebbe il ruolo che si e' appena tolto.

import { normalizzaEmail, type Membro } from "../condiviso/organizzazione";
import { validaAppartenenza } from "../condiviso/organizzazione";

import { appartenenza, type Contesto } from "./autorizzazione";

/** I membri di un'organizzazione, gli amministratori per primi e poi in ordine di indirizzo. */
export async function elencaMembri(ctx: Contesto): Promise<Response> {
  const esito = await ctx.db
    .prepare(
      `SELECT email, ruolo, aggiunto_il
         FROM membri
        WHERE organizzazione_id = ?
        ORDER BY CASE ruolo WHEN 'amministratore' THEN 0 WHEN 'membro' THEN 1 ELSE 2 END, email`,
    )
    .bind(ctx.organizzazione)
    .all<Membro>();
  return Response.json({ membri: esito.results ?? [] });
}

/**
 * Vero, dentro una scrittura su `membri`, se togliere quella riga o retrocederla lascia comunque un
 * amministratore: perche' non lo e', o perche' ce n'e' un altro.
 */
const NON_ULTIMO_AMMINISTRATORE = `(membri.ruolo <> 'amministratore' OR EXISTS (
  SELECT 1 FROM membri AS altro
   WHERE altro.organizzazione_id = membri.organizzazione_id
     AND altro.ruolo = 'amministratore' AND altro.email <> membri.email))`;

/**
 * Aggiunge un membro o ne cambia il ruolo.
 *
 * E' una sola operazione e non due, e la ragione e' che dal punto di vista di chi amministra lo
 * sono: si dichiara quale ruolo una persona deve avere in questa organizzazione, e che ci fosse
 * gia' o no e' un dettaglio. Due rotte distinte obbligherebbero l'interfaccia a sapere prima se
 * la riga esiste, cioe' a fare una lettura per scegliere quale scrittura fare, e fra la lettura e
 * la scrittura qualcun altro potrebbe averla creata.
 */
export async function scriviMembro(ctx: Contesto, corpo: unknown, adesso: string): Promise<Response> {
  const { errori, valore } = validaAppartenenza(corpo);
  if (!valore) return Response.json({ errori }, { status: 422 });

  const esito = await ctx.db
    .prepare(
      `INSERT INTO membri (organizzazione_id, email, ruolo, aggiunto_il)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (organizzazione_id, email) DO UPDATE SET ruolo = excluded.ruolo
         WHERE excluded.ruolo = 'amministratore' OR ${NON_ULTIMO_AMMINISTRATORE}`,
    )
    .bind(ctx.organizzazione, valore.email, valore.ruolo, adesso)
    .run();
  // Una riga nuova si scrive sempre: se non ne e' cambiata nessuna l'ha fermata la condizione.
  if (!esito.meta.changes) {
    return Response.json(
      {
        errore:
          "è l'ultimo amministratore dell'organizzazione: nominane un altro prima di retrocedere questo",
      },
      { status: 409 },
    );
  }

  return elencaMembri(ctx);
}

/** Revoca un'appartenenza, se non e' l'ultima che tiene in piedi l'organizzazione. */
export async function rimuoviMembro(ctx: Contesto, emailGrezza: string): Promise<Response> {
  const email = normalizzaEmail(emailGrezza);

  const esito = await ctx.db
    .prepare(`DELETE FROM membri WHERE organizzazione_id = ? AND email = ? AND ${NON_ULTIMO_AMMINISTRATORE}`)
    .bind(ctx.organizzazione, email)
    .run();
  if (esito.meta.changes) return elencaMembri(ctx);

  if (!(await appartenenza(ctx.db, ctx.organizzazione, email))) {
    return Response.json({ errore: "membro non trovato" }, { status: 404 });
  }
  return Response.json(
    {
      errore:
        "è l'ultimo amministratore dell'organizzazione: nominane un altro prima di revocare questo",
    },
    { status: 409 },
  );
}
