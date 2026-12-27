// Il contratto di un'area, cioe' che cosa il guscio consegna a ciascuna delle sei.
//
// Vale la pena che sia un tipo dichiarato e non una convenzione, perche' fissa una divisione di
// responsabilita' che altrimenti si sposterebbe di area in area. Il guscio possiede tre cose: chi
// sei, quale immobile e' aperto, e come si salva. Un'area non carica l'elenco, non sceglie
// l'immobile e non parla con il server: riceve l'immobile e una funzione che salva, e se avesse
// il cliente potrebbe fare per conto proprio tutto il resto, che e' esattamente cio' che
// produrrebbe sei elenchi caricati sei volte e sei selezioni che si perdono passando da un'area
// all'altra.

import type { Particella, RicercaParticella, SchedaParticella } from "../condiviso/catasto";
import type { Immobile, ImmobileInviato } from "../condiviso/immobile";
import type { LivelloPiattaforma, Ruolo } from "../condiviso/ruoli";

import type { Cliente } from "./cliente";

export interface ProprietaSezione {
  /** L'immobile aperto, oppure null quando si sta creando il primo o uno nuovo. */
  immobile: Immobile | null;
  /** Il ruolo di chi guarda dentro l'organizzazione scelta. */
  ruolo: Ruolo;
  /** Crea o aggiorna, secondo che un immobile sia aperto o no, e restituisce cio' che il server ha. */
  salva: (corpo: ImmobileInviato) => Promise<Immobile>;
  /**
   * Rimuove l'immobile aperto, o null quando non ce n'e' uno.
   *
   * Sta nel contratto e non nell'area perche' e' un'azione sul record e non sulla materia di
   * una schermata, come il salvataggio. Che sia null quando non c'e' nulla di aperto e' cio'
   * che rende impossibile offrire il gesto nel momento in cui non ha bersaglio: l'alternativa,
   * cioe' una funzione che non fa niente, lascerebbe all'area il compito di ricordarsene.
   */
  rimuovi: (() => Promise<void>) | null;
}

/**
 * Da dove l'area immobile prende i dati di particella.
 *
 * E' un'aggiunta al contratto della sola area immobile, e non il cliente: due domande gia' legate
 * all'organizzazione aperta, con cui non si puo' fare altro.
 */
export interface FonteCatasto {
  cerca: (ricerca: RicercaParticella) => Promise<Particella[]>;
  leggi: (fid: string) => Promise<SchedaParticella>;
}

/**
 * Che cosa riceve il portafoglio, che e' una delle sei aree ma lavora su tutti gli immobili.
 *
 * Non riusa `ProprietaSezione` perche' la sua materia non e' l'immobile aperto: e' il confronto fra
 * tutti. Riceve l'elenco gia' caricato dal guscio, un gesto per aprirne uno e uno per crearne, e
 * non riceve il cliente, per la stessa ragione delle altre cinque.
 */
export interface ProprietaPortafoglio {
  immobili: readonly Immobile[];
  ruolo: Ruolo;
  /** Apre l'immobile e porta alla sua scheda. */
  apri: (id: string) => void;
  /** Crea un immobile nuovo senza toccare quello aperto: serve all'importazione del registro. */
  crea: (corpo: ImmobileInviato) => Promise<Immobile>;
}

/**
 * Che cosa riceve la schermata di amministrazione, che non e' una delle sei aree.
 *
 * Ha un contratto proprio e non riusa quello sopra, e la differenza non e' burocratica: le sei
 * aree lavorano su un immobile, questa lavora su chi puo' vedere gli immobili. Allargare
 * `ProprietaSezione` con il cliente e l'organizzazione per farci stare anche questa avrebbe
 * consegnato il cliente anche alle sei, cioe' rimesso in mano a ciascuna la possibilita' di
 * caricarsi l'elenco e scegliersi l'immobile per conto proprio, che e' precisamente cio' che
 * ADR-028 toglie. Due contratti distinti costano una interfaccia in piu' e conservano il
 * vincolo dove serve.
 */
export interface ProprietaAmministrazione {
  cliente: Cliente;
  /** L'organizzazione aperta, o null se chi guarda non appartiene a nessuna. */
  organizzazione: string | null;
  /** Il ruolo dentro quell'organizzazione, o null per la stessa ragione. */
  ruolo: Ruolo | null;
  /** Il livello sulla piattaforma, o null per la stragrande maggioranza di chi entra. */
  livello: LivelloPiattaforma | null;
  /** Dopo aver cambiato membri o organizzazioni, perche' il guscio rilegga le appartenenze. */
  cambiate?: () => Promise<void>;
}
