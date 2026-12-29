// Le forme del portafoglio.
//
// Una metrica non e' un numero ma un numero oppure l'elenco di cio' che manca per averlo. E' la
// distinzione su cui si regge la tabella: un immobile senza canone non rende zero, non si sa
// quanto rende, e metterlo in fondo alla graduatoria come se fosse il peggiore e' una bugia.

export type ChiaveMetrica =
  | "prezzo"
  | "prezzoAlMq"
  | "costoTotale"
  | "esborsoIniziale"
  | "rataMensile"
  | "rendimentoLordo"
  | "rendimentoNetto"
  | "cashFlowAnnuo"
  | "verificheAperte";

export type ChiaveColonna = "titolo" | "stato" | ChiaveMetrica;

export type Metrica = { valore: number; manca: null } | { valore: null; manca: string[] };

export type Verso = "ascending" | "descending";

export interface Ordinamento {
  colonna: ChiaveColonna;
  verso: Verso;
}

export interface RigaPortafoglio {
  id: string;
  titolo: string;
  comune: string;
  stato: string;
  metriche: Record<ChiaveMetrica, Metrica>;
  /** La rata a zero vuol dire "senza mutuo", e si scrive cosi'. */
  senzaMutuo: boolean;
  /** Le materie su cui nessuno ha dichiarato niente, quindi interamente predefinite. */
  predefinite: string[];
  /** Le materie dichiarate solo in parte. */
  parziali: string[];
}

/** Com'e' finito il tentativo di creare una voce del file. */
export type EsitoCreazione =
  | { esito: "creata" }
  | { esito: "rifiutata"; motivo: string }
  /** La richiesta e' partita e la risposta no: l'immobile potrebbe esistere. */
  | { esito: "incerta"; motivo: string };

/** Gli esiti per posizione nel file; una voce assente non e' stata tentata. */
export type EsitiImportazione = ReadonlyMap<number, EsitoCreazione>;
