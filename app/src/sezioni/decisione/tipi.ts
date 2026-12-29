// Le forme con cui l'area della decisione lavora.
//
// La sezione "analisi" del documento la scrivono piu' aree: canone concordato e altro reddito
// appartengono alla messa a reddito. Qui si dichiarano i soli campi che quest'area governa, e i due
// esclusi non si riscrivono nemmeno uguali: salvarne il predefinito farebbe dire al portafoglio che
// qualcuno li ha dichiarati.

import type { BaseSimulazione, SintesiRischio, VoceTornado } from "../../motore/rischio";
import type {
  EsitoConfronto,
  EsitoScenarioPrevisto,
  IpotesiDecisione,
  Operazione,
  Proiezione,
  RigaPrezzo,
} from "../../motore/tipi";

export type SchedaDecisione = Omit<IpotesiDecisione, "canone_concordato_mensile" | "reddito_altro">;

export type CampoNumerico = Exclude<keyof SchedaDecisione, "abitazione_principale">;

/** Che cosa manca, per ciascuna famiglia di numeri. Vuoto vuol dire che si puo' calcolare. */
export interface Mancanze {
  lordo: readonly string[];
  netto: readonly string[];
  flusso: readonly string[];
  /** Per cio' che ha bisogno insieme di costo, reddito e rata. */
  tutto: readonly string[];
  /** Per il confronto con l'affitto, che del canone incassato non ha bisogno. */
  possesso: readonly string[];
}

export interface Ingressi {
  operazione: Operazione;
  analisi: IpotesiDecisione;
  manca: Mancanze;
}

export interface Indicatore {
  nome: string;
  /** Null quando non si puo' calcolare: allora `motivo` dice perche'. */
  valore: number | null;
  forma: "percentuale" | "euro" | "volte" | "anni";
  motivo: string;
  significato: string;
  segno?: "positivo" | "negativo";
}

export interface PrezzoObiettivo {
  obiettivo: number;
  prezzo: number | null;
  motivo: string;
  /** Prezzo massimo meno prezzo attuale: negativo e' lo sconto da ottenere. */
  scarto: number;
  scartoSulPrezzo: number;
  /** Che cosa rende il prezzo poco realistico, vuoto se niente. */
  avviso: string;
}

export interface RigaObiettivo extends RigaPrezzo {
  raggiunto: boolean;
}

export interface EsitoProiezione extends Proiezione {
  conDetrazione: boolean;
  /** L'anno in cui la cassa ripaga l'esborso, o la frase che dice perche' non c'e'. */
  rientro: string;
}

export interface EsitoScenari {
  righe: readonly EsitoScenarioPrevisto[];
  /** Vero quando il mutuo e' a tasso fisso e gli scenari non lo muovono. */
  tassoFermo: boolean;
  senzaMutuo: boolean;
  /** Falso sulla locazione breve, dove il ricavo dichiarato e' gia' quello delle notti occupate. */
  conOccupazione: boolean;
  /** Presente quando l'ordine fra i tre scenari non e' quello che i nomi promettono. */
  avviso: string;
}

export interface EsitoRischio {
  base: BaseSimulazione;
  sintesi: SintesiRischio;
  /** Dalla variabile che sposta di piu' a quella che sposta di meno. */
  voci: readonly VoceTornado[];
  centro: number;
  /** Falso se il mutuo copre tutto: non c'e' niente da perdere ne' da investire altrove. */
  conCapitale: boolean;
  avvisi: readonly string[];
}

export interface EsitoAffitto extends EsitoConfronto {
  avvisi: readonly string[];
}

export interface VerificheAperte {
  primaDellAcquisto: number;
  /** Quelle che servono solo a chi affitta: sommate alle altre danno il numero del portafoglio. */
  perAffittare: number;
  perFase: readonly { fase: string; aperte: number }[];
}
