// La forma con cui l'area della messa a reddito lavora.
//
// La scheda porta due canoni e non uno, perche' lo stesso immobile si affitta a due prezzi diversi
// secondo la forma del contratto. Il motore ne riceve uno solo, quello della forma scelta: quale dei
// due consegnargli lo decide il modello, e chi compila non deve saperlo.

import type { FormaCanone } from "../../condiviso/ipotesi";
import type { Gestione, Regime } from "../../motore/tipi";

export interface SchedaReddito {
  gestione: Omit<Gestione, "canone_mensile">;
  /** Il canone del contratto a canone libero. Zero significa non dichiarato. */
  canone_libero: number;
  /** Il canone del contratto a canone concordato. Zero significa non dichiarato. */
  canone_concordato: number;
  /** Il canone copiato dall'altra forma scegliendo il regime, che nessuno ha ancora scritto. */
  ripreso: FormaCanone | null;
  reddito_altro: number;
}

export type CampoGestione = Exclude<keyof SchedaReddito["gestione"], "regime">;
export type CampoScheda = Exclude<keyof SchedaReddito, "gestione" | "ripreso">;

/** Un numero, oppure null quando manca un ingresso: in tabella non diventa mai uno zero. */
export type Valore = number | null;

export interface RigaConfronto {
  regime: Regime;
  nome: string;
  scelto: boolean;
  /** Null per i regimi fuori dalla graduatoria. */
  posizione: number | null;
  /** Perche' la riga non e' confrontabile, vuoto se lo e'. */
  motivo: string;
  canonePresunto: boolean;
  utileNetto: Valore;
  cashFlow: Valore;
  rendimentoLordo: Valore;
  rendimentoNetto: Valore;
}

/** Una riga del conto economico: cio' che esce ha segno negativo, cosi' che la colonna si sommi. */
export interface RigaConto {
  voce: string;
  importo: number;
  /** Dove si cambia il dato da cui la riga dipende, vuoto per i totali. */
  origine: string;
  totale: boolean;
}

export interface EsitoReddito {
  /** Gli ingressi senza i quali nessun numero dell'area sta in piedi. */
  manca: string[];
  /** Vero quando un campo non si legge: calcolare lo stesso userebbe un valore che nessuno vede. */
  illeggibile: boolean;
  righe: RigaConfronto[];
  confrontabili: number;
  /** La riga scelta, sempre presente quando `manca` e' vuoto. */
  scelta: RigaConfronto | null;
  /** Il regime che rende di piu', se non e' quello scelto, e di quanto. */
  migliore: { nome: string; differenza: number; canonePresunto: boolean } | null;
  /** Vuoto quando il regime scelto non ha un ricavo dichiarato. */
  conto: RigaConto[];
  /** Che cosa manca al solo cash flow, e al solo rendimento netto. */
  mancaCashFlow: string | null;
  mancaRendimentoNetto: string | null;
  /** Quale dei due canoni va dichiarato perche' nessuna riga sia presunta. */
  canoneDaDichiarare: "libero" | "concordato" | null;
  canoniUguali: boolean;
  /** Quale dei due canoni della bozza e' una copia dell'altro, e non una dichiarazione. */
  canoneRipreso: "libero" | "concordato" | null;
}
