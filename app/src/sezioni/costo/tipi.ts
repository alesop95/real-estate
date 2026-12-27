// La forma con cui l'area del costo dell'operazione lavora.
//
// La scheda porta due sezioni intere del documento delle ipotesi perche' il motore le vuole intere.
// Del finanziamento si salvano pero' i soli campi che la schermata mostra: gli altri, per esempio il
// tasso, sono dell'area del finanziamento, e li conserva `conSezioni`.

import type { CostiOperazione } from "../../condiviso/ipotesi";
import type { Finanziamento } from "../../motore/tipi";

export interface SchedaCosto {
  costi: CostiOperazione;
  finanziamento: Finanziamento;
}

/** Il costo dell'operazione voce per voce, come lo restituisce il motore, piu' il rapporto. */
export interface RiepilogoCosto {
  prezzo: number;
  imposteTotali: number;
  regimeImposte: string;
  provvigione: number;
  notaioCompravendita: number;
  notaioMutuo: number;
  sostitutivaMutuo: number;
  istruttoria: number;
  perizia: number;
  altriCosti: number;
  costiAccessori: number;
  /** Prezzo piu' tutti i costi: e' il denominatore corretto dei rendimenti, per ADR-002. */
  costoTotale: number;
  mutuo: number;
  /** La cassa che serve davvero, cioe' il costo totale al netto di cio' che presta la banca. */
  esborsoIniziale: number;
  incidenzaCosti: number;
  rapportoMutuoPrezzo: number;
  oltreRapportoOrdinario: boolean;
  rapportoOrdinarioMassimo: number;
}
