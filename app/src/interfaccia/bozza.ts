// Il ciclo di modifica e salvataggio di una scheda, comune a tutte le aree.
//
// Ogni area lavora allo stesso modo: prende l'immobile scelto, ne ricava una bozza tipizzata, la
// si modifica, e a un certo punto la si salva. Attorno a questo ci sono cinque cose che non hanno
// niente a che vedere con la materia dell'area e che pure andrebbero riscritte in ciascuna:
// azzerare la bozza quando cambia l'immobile scelto, applicare la validazione condivisa prima di
// partire, tenere lo stato di attesa, portare fuori il rifiuto del server in una forma leggibile,
// e sapere se ci sono modifiche non salvate.
//
// Scritte sei volte diventerebbero sei varianti, e la variante che si perde per prima e' sempre
// la stessa: l'azzeramento quando cambia l'immobile. Un'area che se lo dimentica mostra i dati
// dell'immobile precedente sotto il nome del nuovo, e chi salva sovrascrive il secondo con il
// primo. Su un prodotto multiproprieta' e' il guasto peggiore di questa categoria, perche' non
// fallisce e non si vede finche' qualcuno non riapre la scheda.
//
// La seconda cosa che si perderebbe e' cio' che si scrive mentre un salvataggio e' in volo, e la
// terza e' la bozza stessa quando si cambia schermata. Per questo il ciclo confronta la bozza con
// quella inviata prima di ripartire dal server, e dice a chi ospita l'area se c'e' qualcosa di non
// salvato: decidere se lasciare la pagina e' del guscio, saperlo e' di qui.
//
// La validazione applicata qui e' quella di src/condiviso/immobile.ts, cioe' la stessa che il
// Worker riapplichera'. Non e' una difesa: e' l'anticipo di una risposta che si puo' dare senza un
// giro di rete, per ADR-027.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { Immobile, ImmobileInviato } from "../condiviso/immobile";
import { validaImmobile } from "../condiviso/immobile";

import { ErroreApi } from "./cliente";
import { quando } from "./formato";

/** Come un'area dice a chi la ospita che lasciarla adesso farebbe perdere delle modifiche. */
export const SegnalaBozza = createContext<(modificata: boolean) => void>(() => undefined);

export interface Bozza<S> {
  bozza: S;
  /** Modifica la bozza, e toglie conferma ed errori: parlavano di quella di prima. */
  cambia: (aggiorna: (precedente: S) => S) => void;
  errori: readonly string[];
  messaggio: string | null;
  salvataggio: boolean;
  /** Vero se la bozza differisce da cio' che il server ha, o porta un campo che non si legge. */
  modificata: boolean;
  salva: () => Promise<void>;
}

/**
 * L'impronta di un immobile ai fini della bozza.
 *
 * Non e' l'oggetto e non e' il solo identificativo. L'oggetto cambia identita' a ogni ricarica
 * dell'elenco, e farlo osservare butterebbe via cio' che si sta scrivendo; il solo identificativo
 * non basta, perche' dopo un salvataggio l'immobile e' lo stesso ma il contenuto no, e la bozza
 * deve ripartire da cio' che il server ha davvero accettato.
 */
function impronta(immobile: Immobile | null): string {
  return immobile ? `${immobile.id}@${immobile.aggiornato_il}` : "nuovo";
}

/**
 * Vero se nella bozza c'e' un `NaN`, che e' come un campo dice "c'e' scritto qualcosa che non leggo".
 *
 * In JSON diventerebbe `null`, e alla riapertura il predefinito: un dato perso e uno inventato.
 */
function haIlleggibili(bozza: unknown): boolean {
  let trovato = false;
  JSON.stringify(bozza, (_chiave, valore: unknown) => {
    if (typeof valore === "number" && !Number.isFinite(valore)) trovato = true;
    return valore;
  });
  return trovato;
}

function campi(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * La bozza riportata su cio' che il server ha adesso: resta cio' che si e' scritto dopo `prima`, e
 * tutto il resto viene dal server.
 *
 * Tenere la bozza intera non basta: un'area scrive sezioni che ne contengono campi di un'altra, e
 * al salvataggio dopo rimetterebbe il valore vecchio di quelli.
 */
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

// Non accusa un collega e basta: se la risposta a una scrittura riuscita si perde, chi riprova trova
// la versione che ha scritto lui stesso.
const CAMBIATO_INTANTO =
  "Salvataggio rifiutato: questo immobile è cambiato dopo che lo hai aperto, per mano di un collega " +
  "o di un tuo salvataggio rimasto senza risposta. Le due versioni sono state unite: ricontrolla i " +
  "campi e salva di nuovo.";

export function useBozza<S>(
  immobile: Immobile | null,
  daImmobile: (immobile: Immobile | null) => S,
  versoInvio: (bozza: S, immobile: Immobile | null) => ImmobileInviato,
  salvaSulServer: (corpo: ImmobileInviato) => Promise<Immobile>,
): Bozza<S> {
  const [bozza, setBozza] = useState<S>(() => daImmobile(immobile));
  const [errori, setErrori] = useState<readonly string[]>([]);
  const [messaggio, setMessaggio] = useState<string | null>(null);
  const [salvataggio, setSalvataggio] = useState(false);

  // Le due funzioni arrivano ridefinite a ogni resa, perche' le aree le passano come letterali.
  // Tenerle in un riferimento le rende utilizzabili dentro l'effetto senza che l'effetto
  // riparta a ogni battitura, che e' precisamente cio' che cancellerebbe la bozza.
  const converti = useRef(daImmobile);
  converti.current = daImmobile;
  const invia = useRef(versoInvio);
  invia.current = versoInvio;
  const salvaOra = useRef(salvaSulServer);
  salvaOra.current = salvaSulServer;

  // L'impronta dell'ultimo salvataggio riuscito. Serve a non cancellare la conferma appena
  // mostrata: il salvataggio fa arrivare un immobile nuovo, l'impronta cambia, e senza questo
  // confronto l'effetto che riazzera la bozza spegnerebbe il messaggio che dice che e' andata.
  const appenaSalvato = useRef<string | null>(null);
  const inviata = useRef<S | null>(null);
  // L'avviso di un salvataggio rifiutato perche' l'immobile era cambiato: la versione nuova arriva
  // insieme al rifiuto, e senza questo l'effetto qui sotto lo cancellerebbe prima che si legga.
  const conflitto = useRef<string | null>(null);
  // Da dove e' partita la bozza che si vede, e di quale immobile: serve a sapere che cosa si e' scritto.
  const partenza = useRef<{ id: string | undefined; bozza: S } | null>(null);
  // Quante volte e' cambiato cio' che si guarda: una risposta che arriva dopo non parla piu' di qui.
  const giro = useRef(0);
  const attuale = impronta(immobile);
  const aperta = useRef(attuale);
  aperta.current = attuale;

  // Prima che la pagina torni disponibile, e non dopo: fra la versione nuova a schermo e la sua
  // unione con la bozza, un clic su Salva manderebbe la bozza vecchia con la data nuova.
  useLayoutEffect(() => {
    const proprio = appenaSalvato.current === attuale;
    appenaSalvato.current = null;
    giro.current += 1;
    // L'immobile e' cambiato sotto la bozza: per il salvataggio di qui, mentre si continuava a
    // scrivere, o per quello di un'altra area, finito dopo che la si e' lasciata.
    const stesso = partenza.current !== null && partenza.current.id === immobile?.id;
    const prima = proprio ? inviata.current : stesso ? partenza.current!.bozza : null;
    const server = converti.current(immobile);
    partenza.current = { id: immobile?.id, bozza: server };
    setBozza((ora) => (prima === null ? server : unisci(prima, ora, server)));
    setErrori(conflitto.current === null ? [] : [conflitto.current]);
    conflitto.current = null;
    if (!proprio) setMessaggio(null);
    // Si osserva l'impronta e non l'immobile, per la ragione scritta sopra la funzione.
  }, [attuale]);

  const cambia = useCallback((aggiorna: (precedente: S) => S) => {
    setBozza(aggiorna);
    setMessaggio(null);
    setErrori([]);
  }, []);

  const illeggibile = haIlleggibili(bozza);
  const modificata =
    illeggibile ||
    JSON.stringify(versoInvio(bozza, immobile)) !==
    JSON.stringify(versoInvio(daImmobile(immobile), immobile));

  const segnala = useContext(SegnalaBozza);
  useEffect(() => {
    if (!modificata) return;
    segnala(true);
    // Alla chiusura della scheda una conferma in pagina non farebbe in tempo: qui serve il browser.
    const trattieni = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", trattieni);
    return () => {
      window.removeEventListener("beforeunload", trattieni);
      segnala(false);
    };
  }, [modificata, segnala]);

  const salva = useCallback(async () => {
    if (illeggibile) {
      setErrori(["Un campo non si riesce a leggere: correggilo dove è segnalato, poi salva."]);
      return;
    }
    const corpo = invia.current(bozza, immobile);
    const { errori: problemi } = validaImmobile(corpo);
    if (problemi.length) {
      setErrori(problemi);
      return;
    }
    setErrori([]);
    setSalvataggio(true);
    inviata.current = bozza;
    const partito = giro.current;
    try {
      const salvato = await salvaOra.current(corpo);
      if (giro.current === partito) appenaSalvato.current = impronta(salvato);
      else if (aperta.current !== impronta(salvato)) return;
      setMessaggio(`Salvato il ${quando(salvato.aggiornato_il)}.`);
    } catch (e: unknown) {
      if (e instanceof ErroreApi && e.stato === 409 && aperta.current.startsWith(`${immobile?.id}@`)) {
        if (giro.current === partito) conflitto.current = CAMBIATO_INTANTO;
        setErrori([CAMBIATO_INTANTO]);
        return;
      }
      if (giro.current !== partito) return;
      setErrori([e instanceof Error ? e.message : "errore imprevisto nel salvataggio"]);
    } finally {
      setSalvataggio(false);
    }
  }, [bozza, immobile, illeggibile]);

  return { bozza, cambia, errori, messaggio, salvataggio, modificata, salva };
}
