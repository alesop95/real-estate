// La forma con cui l'area del finanziamento lavora.
//
// Come nell'area del costo, la scheda porta sezioni intere delle ipotesi, perche' il calcolo le usa
// intere; sul server tornano i soli campi che questa schermata modifica.

import type { EsitoSimulazione, EsitoSurroga, Finanziamento, IpotesiSimulatore, RataSimulata } from "../../motore/tipi";

/** Un gradino mentre lo si scrive. `null` e' un campo ancora vuoto, `NaN` uno che non si legge. */
export interface GradinoBozza {
  dal_mese: number;
  variazione: number | null;
}

export type SimulatoreBozza = Omit<IpotesiSimulatore, "gradini"> & { gradini: readonly GradinoBozza[] };

/**
 * Due sezioni intere delle ipotesi. Un tasso `NaN` e' un campo che non si legge, non un tasso zero;
 * quello di surroga puo' anche essere `null`, che vuol dire nessuna offerta.
 */
export interface SchedaFinanziamento {
  finanziamento: Finanziamento;
  simulatore: SimulatoreBozza;
}

/** Un numero, oppure il motivo per cui non c'e'. */
export type Indicatore = { valore: number; manca: null } | { valore: null; manca: string };

/** Il piano senza eventi e quello simulato, con la stessa conversione del tasso. */
export interface ConfrontoPiani {
  base: EsitoSimulazione;
  simulato: EsitoSimulazione;
  /** `null` se il piano simulato non si chiude: gli interessi sarebbero troncati. */
  interessiRisparmiati: number | null;
  /** `null` per la stessa ragione. Negativo se il piano si allunga. */
  mesiRisparmiati: number | null;
}

export type QuadroSurroga =
  | { stato: "non dichiarata" }
  | { stato: "non calcolabile"; motivo: string }
  | {
      stato: "calcolata";
      esito: EsitoSurroga;
      /** Quante rate nuove servono per arrivare al pareggio, o `null` se non ci si arriva. */
      ratePerPareggio: number | null;
      /** La rata scende ma in tutto si paga di piu', per la durata allungata o per i costi. */
      rataIngannevole: boolean;
    };

export interface Piano {
  chiave: "base" | "simulato" | "surroga";
  nome: string;
  rate: readonly RataSimulata[];
}

export interface AnnoDiPiano {
  anno: number;
  rate: number;
  versamentiExtra: number;
  interessi: number;
  quotaCapitale: number;
  debitoResiduo: number;
}

export interface QuadroFinanziamento {
  /** Che cosa manca per avere una rata. Se non e' vuoto i numeri del piano sono `null`. */
  manca: readonly string[];
  rataMensile: number | null;
  interessiTotali: number | null;
  totalePagato: number | null;
  tassoEffettivo: Indicatore;
  ltv: Indicatore;
  fasciaLtv: "ordinaria" | "con garanzia" | "oltre la garanzia" | null;
  dscr: Indicatore;
  redditoCopreRata: boolean | null;
  /** La rata di partenza con la conversione esatta, solo quando e' quella scelta. */
  rataComposta: number | null;
  confronto: ConfrontoPiani | null;
  surroga: QuadroSurroga;
  piani: readonly Piano[];
  /** Ipotesi scritte che il calcolo non puo' usare, o che dicono altro da cio' che sembra. */
  avvisi: readonly string[];
}
