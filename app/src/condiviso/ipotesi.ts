// La forma del documento delle ipotesi, dichiarata una volta per tutte le aree.
//
// Lo schema tiene in colonne i campi su cui si filtra e si ordina, e in un documento JSON tutto
// il resto delle assunzioni di valutazione. E' la forma giusta, perche' evita di migrare una
// tabella ogni volta che il modello cresce, e introduce l'unico problema che con le colonne non
// esisterebbe: quel documento lo scrivono sei aree, e ciascuna ne conosce solo una parte.
//
// L'area immobile, il 14 settembre, aveva risolto il problema da sola, leggendo e riscrivendo le
// proprie due chiavi e conservando le altre. Finche' l'area era una, quella soluzione era la
// soluzione; con la seconda diventa un pattern da ricopiare, e un pattern da ricopiare e' un
// pattern che la quarta area dimentichera'. Qui la conservazione non si ricorda: e' l'unico modo
// di scrivere, perche' `conSezione` e' la sola funzione che produce un documento nuovo e spande
// sempre sia il documento sia la sezione che tocca.
//
// La seconda ragione di questo modulo e' che due sezioni non appartengono a un'area sola. Il
// finanziamento lo legge e lo scrive sia l'area del costo dell'operazione, perche' l'esborso
// iniziale e' il costo totale meno il mutuo, sia l'area del finanziamento, perche' e' la sua
// materia. Una sezione con due autori non e' un difetto se la sua forma e' dichiarata in un posto
// solo: lo diventa se ciascuno dei due la descrive a modo proprio, perche' allora il primo che
// salva cancella i campi che l'altro conosceva e lui no.
//
// I valori predefiniti non si scrivono qui. Vengono da predefiniti.generate.ts, che li emette
// dalle dataclass di calcoli.py, perche' un predefinito ricopiato a mano e' esattamente la specie
// di divergenza silenziosa che questo progetto ha gia' pagato altrove.

import {
  CONVERSIONI_TASSO,
  EFFETTI_RIMBORSO,
  GRADINI_MASSIMI,
  ORIZZONTE_MASSIMO_ANNI,
  REGIMI,
} from "../motore/parametri.generati";
import type {
  CostiTrattativa,
  Finanziamento,
  Gestione,
  Gradino,
  IpotesiDecisione,
  IpotesiSimulatore,
  Operazione,
} from "../motore/tipi";

import type { ImmobileInviato, Ipotesi } from "./immobile";
import {
  ACQUIRENTE_PREDEFINITO,
  ANALISI_PREDEFINITA,
  COSTI_TRATTATIVA_PREDEFINITI,
  FINANZIAMENTO_PREDEFINITO,
  GESTIONE_PREDEFINITA,
  SIMULATORE_PREDEFINITO,
} from "./predefiniti.generate";
import { STATI_VERIFICA, VERIFICHE, type StatoVerifica } from "./verifiche.generate";

/** Le chiavi di primo livello del documento, una per materia e non una per schermata. */
export const SEZIONE = {
  regime: "regime_acquisto",
  verifiche: "verifiche",
  costo: "costo_operazione",
  finanziamento: "finanziamento",
  gestione: "gestione",
  simulatore: "simulatore",
  analisi: "analisi",
  catasto: "catasto",
} as const;

export type ChiaveSezione = (typeof SEZIONE)[keyof typeof SEZIONE];

/**
 * Il regime di acquisto, dichiarato per singolo immobile.
 *
 * Nel workbook questi quattro valori vivono in celle del foglio Immobile, quindi valgono per uno
 * alla volta, e il foglio Confronto immobili li eredita globali: e' uno dei cinque limiti
 * dichiarati del modello. Qui il limite non si aggira, sparisce.
 */
export interface RegimeAcquisto {
  venditore_impresa: boolean;
  nuova_costruzione: boolean;
  prima_casa: boolean;
  prezzo_valore: boolean;
}

/** Le tre voci di costo che non discendono da una norma ma da una trattativa. */
export type CostiOperazione = CostiTrattativa;

/** Le due forme di contratto, ciascuna con il proprio canone. */
export const FORME_CANONE = ["canone_libero", "canone_concordato"] as const;

export type FormaCanone = (typeof FORME_CANONE)[number];

/**
 * I due campi della gestione che il motore non legge e che l'area della messa a reddito scrive.
 *
 * `canone_mensile` e' il canone della forma scelta. Con un regime concordato quello libero non
 * avrebbe un posto suo, e sta qui per non perdersi; `canone_ripreso` dice quale dei due e' una
 * copia dell'altro fatta scegliendo il regime, cioe' un numero che nessuno ha dichiarato.
 */
export interface CanoniDichiarati {
  canone_libero_mensile: number;
  canone_ripreso: FormaCanone | null;
}

/**
 * Il massimo dei campi numerici, per sezione. Il minimo e' zero per tutti.
 *
 * Valgono alla lettura, quindi per ogni area: un documento importato con una morosita' del 300%
 * darebbe altrimenti un numero nel portafoglio e un altro dove il campo si modifica. Oltre questi
 * valori c'e' un refuso, non un'ipotesi. `src/immobiliare/ponte.py` ne tiene una copia, e una sua
 * prova rilegge questa tabella: le righe restano percio' nella forma `campo: numero`.
 *
 * Dell'analisi compaiono i soli campi della messa a reddito. Gli altri li controlla l'area della
 * decisione, che li segnala invece di correggerli.
 */
export const MASSIMI = {
  costo_operazione: {
    provvigione_aliquota: 0.1,
    notaio_compravendita: 20_000,
    altri_costi: 100_000,
  },
  finanziamento: {
    importo: 10_000_000,
    tasso_annuo: 0.2,
    durata_anni: 50,
    istruttoria: 10_000,
    perizia: 10_000,
    polizza_annua: 10_000,
    notaio_atto_mutuo: 20_000,
  },
  gestione: {
    canone_mensile: 100_000,
    canone_libero_mensile: 100_000,
    mesi_sfitto_annui: 12,
    morosita: 1,
    condominio_annuo: 100_000,
    quota_condominio_a_carico_proprietario: 1,
    manutenzione_su_valore: 0.2,
    assicurazione_annua: 100_000,
    aliquota_imu: 0.02,
    gestione_su_canone: 1,
    ricavi_lordi_brevi_annui: 1_000_000,
    costi_variabili_brevi: 1,
  },
  simulatore: {
    versamento_mensile: 100_000,
    versamento_unico: 10_000_000,
    surroga_costi: 100_000,
  },
  analisi: {
    canone_concordato_mensile: 100_000,
    reddito_altro: 10_000_000,
  },
} as const;

/** Lo stato di una verifica su questo immobile, piu' le note di chi l'ha seguita. */
export interface EsitoVerifica {
  stato: StatoVerifica;
  note: string;
}

export const REGIME_PREDEFINITO: RegimeAcquisto = {
  venditore_impresa: false,
  nuova_costruzione: false,
  prima_casa: ACQUIRENTE_PREDEFINITO.prima_casa,
  prezzo_valore: ACQUIRENTE_PREDEFINITO.prezzo_valore,
};

/**
 * I predefiniti delle tre voci di trattativa, generati come gli altri.
 *
 * Una prova chiama il motore con questi valori e senza, e pretende lo stesso esito: gli argomenti
 * predefiniti di `costoOperazione` sono scritti altrove e potrebbero spostarsi da soli.
 */
export const COSTI_PREDEFINITI: CostiOperazione = COSTI_TRATTATIVA_PREDEFINITI;

// ---------------------------------------------------------------------------
// Lettura: tollerante, perche' il documento e' scritto da versioni diverse nel tempo
// ---------------------------------------------------------------------------

function grezza(ipotesi: Ipotesi, chiave: string): Record<string, unknown> {
  const v = ipotesi[chiave];
  if (v === null || typeof v !== "object" || Array.isArray(v)) return {};
  return v as Record<string, unknown>;
}

function booleano(d: Record<string, unknown>, campo: string, predefinito: boolean): boolean {
  const v = d[campo];
  return typeof v === "boolean" ? v : predefinito;
}

function numero(d: Record<string, unknown>, campo: string, predefinito: number): number {
  const v = d[campo];
  return typeof v === "number" && Number.isFinite(v) ? v : predefinito;
}

/** Riporta un valore fra gli estremi; cio' che non e' un numero vale zero, come un campo svuotato. */
export function entro(valore: number, massimo: number, minimo = 0): number {
  return Number.isFinite(valore) ? Math.min(Math.max(valore, minimo), massimo) : 0;
}

/** I campi di una sezione che hanno un massimo, letti e riportati nei limiti. */
function limitati<M extends Readonly<Record<string, number>>>(
  d: Record<string, unknown>,
  massimi: M,
  predefiniti: Readonly<Record<keyof M, number>>,
): Record<keyof M, number> {
  return Object.fromEntries(
    Object.entries(massimi).map(([c, massimo]) => [c, entro(numero(d, c, predefiniti[c]), massimo)]),
  ) as Record<keyof M, number>;
}

/** Un numero riportato dentro un intervallo, e a un intero: mesi e anni fanno da indice. */
function intero(
  d: Record<string, unknown>,
  campo: string,
  predefinito: number,
  minimo: number,
  massimo: number,
): number {
  return Math.min(Math.max(Math.round(numero(d, campo, predefinito)), minimo), massimo);
}

/** Un valore di un elenco chiuso. Uno sconosciuto farebbe fallire il calcolo, non la lettura. */
function scelta<T extends string>(
  d: Record<string, unknown>,
  campo: string,
  ammessi: readonly T[],
  predefinito: T,
): T {
  const v = d[campo];
  return ammessi.includes(v as T) ? (v as T) : predefinito;
}

function testo(d: Record<string, unknown>, campo: string, predefinito: string): string {
  const v = d[campo];
  return typeof v === "string" ? v : predefinito;
}

export function leggiRegime(ipotesi: Ipotesi): RegimeAcquisto {
  const d = grezza(ipotesi, SEZIONE.regime);
  return {
    venditore_impresa: booleano(d, "venditore_impresa", REGIME_PREDEFINITO.venditore_impresa),
    nuova_costruzione: booleano(d, "nuova_costruzione", REGIME_PREDEFINITO.nuova_costruzione),
    prima_casa: booleano(d, "prima_casa", REGIME_PREDEFINITO.prima_casa),
    prezzo_valore: booleano(d, "prezzo_valore", REGIME_PREDEFINITO.prezzo_valore),
  };
}

export function leggiCosti(ipotesi: Ipotesi): CostiOperazione {
  return limitati(grezza(ipotesi, SEZIONE.costo), MASSIMI.costo_operazione, COSTI_PREDEFINITI);
}

export function leggiFinanziamento(ipotesi: Ipotesi): Finanziamento {
  const d = grezza(ipotesi, SEZIONE.finanziamento);
  const p = FINANZIAMENTO_PREDEFINITO;
  return {
    ...limitati(d, MASSIMI.finanziamento, p),
    // Anni interi, come nel motore: di una mezza annualita' la proiezione perderebbe le rate.
    durata_anni: intero(d, "durata_anni", p.durata_anni, 0, MASSIMI.finanziamento.durata_anni),
    tipo: testo(d, "tipo", p.tipo),
    spread: numero(d, "spread", p.spread),
  };
}

export function leggiGestione(ipotesi: Ipotesi): Gestione {
  const d = grezza(ipotesi, SEZIONE.gestione);
  const p = GESTIONE_PREDEFINITA;
  const { canone_libero_mensile: _altroCanone, ...massimi } = MASSIMI.gestione;
  return { ...limitati(d, massimi, p), regime: scelta(d, "regime", REGIMI, p.regime) };
}

/** I due campi che il motore non legge. Un documento che non li ha non dichiara niente. */
export function leggiCanoni(ipotesi: Ipotesi): CanoniDichiarati {
  const d = grezza(ipotesi, SEZIONE.gestione);
  const ripreso = d.canone_ripreso as FormaCanone;
  return {
    canone_libero_mensile: entro(
      numero(d, "canone_libero_mensile", 0),
      MASSIMI.gestione.canone_libero_mensile,
    ),
    canone_ripreso: FORME_CANONE.includes(ripreso) ? ripreso : null,
  };
}

/** Oltre i cinquant'anni di rate non esiste un mutuo, e un mese fuori scala e' un refuso. */
export const MESE_MASSIMO = 600;

function leggiGradini(v: unknown): Gradino[] {
  if (!Array.isArray(v)) return [];
  const gradini: Gradino[] = [];
  for (const riga of v as unknown[]) {
    if (gradini.length === GRADINI_MASSIMI) break;
    if (riga === null || typeof riga !== "object") continue;
    const { dal_mese, variazione } = riga as Record<string, unknown>;
    if (typeof dal_mese !== "number" || !Number.isFinite(dal_mese) || dal_mese < 1) continue;
    if (typeof variazione !== "number" || !Number.isFinite(variazione)) continue;
    const punti = MASSIMI.finanziamento.tasso_annuo;
    gradini.push({ dal_mese: Math.round(dal_mese), variazione: entro(variazione, punti, -punti) });
  }
  return gradini;
}

export function leggiSimulatore(ipotesi: Ipotesi): IpotesiSimulatore {
  const d = grezza(ipotesi, SEZIONE.simulatore);
  const p = SIMULATORE_PREDEFINITO;
  const tasso = d.surroga_tasso_annuo;
  return {
    conversione: scelta(d, "conversione", CONVERSIONI_TASSO, p.conversione),
    effetto: scelta(d, "effetto", EFFETTI_RIMBORSO, p.effetto),
    ...limitati(d, MASSIMI.simulatore, p),
    mese_versamento_unico: intero(d, "mese_versamento_unico", p.mese_versamento_unico, 1, MESE_MASSIMO),
    gradini: leggiGradini(d.gradini),
    surroga_mese: intero(d, "surroga_mese", p.surroga_mese, 1, MESE_MASSIMO),
    surroga_tasso_annuo:
      typeof tasso === "number" && Number.isFinite(tasso)
        ? entro(tasso, MASSIMI.finanziamento.tasso_annuo)
        : p.surroga_tasso_annuo,
    surroga_mesi: intero(d, "surroga_mesi", p.surroga_mesi, 0, MESE_MASSIMO),
  };
}

export function leggiAnalisi(ipotesi: Ipotesi): IpotesiDecisione {
  const d = grezza(ipotesi, SEZIONE.analisi);
  const p = ANALISI_PREDEFINITA;
  return {
    // L'orizzonte conta gli anni di una tabella: zero, frazioni e valori enormi la romperebbero.
    orizzonte_anni: intero(d, "orizzonte_anni", p.orizzonte_anni, 1, ORIZZONTE_MASSIMO_ANNI),
    rivalutazione_immobile: numero(d, "rivalutazione_immobile", p.rivalutazione_immobile),
    inflazione: numero(d, "inflazione", p.inflazione),
    indicizzazione_canone: numero(d, "indicizzazione_canone", p.indicizzazione_canone),
    canone_alternativo_mensile: numero(d, "canone_alternativo_mensile", p.canone_alternativo_mensile),
    ...limitati(d, MASSIMI.analisi, p),
    rendimento_obiettivo: numero(d, "rendimento_obiettivo", p.rendimento_obiettivo),
    costi_vendita: numero(d, "costi_vendita", p.costi_vendita),
    rendimento_portafoglio: numero(d, "rendimento_portafoglio", p.rendimento_portafoglio),
    tasso_sconto: numero(d, "tasso_sconto", p.tasso_sconto),
    abitazione_principale: booleano(d, "abitazione_principale", p.abitazione_principale),
    vol_canone: numero(d, "vol_canone", p.vol_canone),
    vol_sfitto: numero(d, "vol_sfitto", p.vol_sfitto),
    vol_tasso: numero(d, "vol_tasso", p.vol_tasso),
    vol_rivalutazione: numero(d, "vol_rivalutazione", p.vol_rivalutazione),
    prob_morosita_grave: numero(d, "prob_morosita_grave", p.prob_morosita_grave),
    mesi_persi_morosita: numero(d, "mesi_persi_morosita", p.mesi_persi_morosita),
    correlazione: numero(d, "correlazione", p.correlazione),
  };
}

/**
 * L'operazione da valutare, messa insieme dalle colonne dell'immobile e dalle sue ipotesi.
 *
 * Sta qui perche' la montano piu' aree: due che lo facessero ciascuna a modo proprio
 * mostrerebbero due cash flow diversi dello stesso immobile.
 */
export function leggiOperazione(immobile: ImmobileInviato): Operazione {
  const regime = leggiRegime(immobile.ipotesi);
  return {
    immobile: {
      prezzo: immobile.prezzo,
      rendita_catastale: immobile.rendita_catastale,
      categoria: immobile.categoria,
      superficie_mq: immobile.superficie_mq,
      comune: immobile.comune,
      nuova_costruzione: regime.nuova_costruzione,
      venditore_impresa: regime.venditore_impresa,
    },
    acquirente: {
      ...ACQUIRENTE_PREDEFINITO,
      prima_casa: regime.prima_casa,
      prezzo_valore: regime.prezzo_valore,
    },
    finanziamento: leggiFinanziamento(immobile.ipotesi),
    gestione: leggiGestione(immobile.ipotesi),
    costi: leggiCosti(immobile.ipotesi),
  };
}

/** Gli esiti delle verifiche, scartando le chiavi che il catalogo non conosce piu'. */
export function leggiVerifiche(ipotesi: Ipotesi): Record<string, EsitoVerifica> {
  const d = grezza(ipotesi, SEZIONE.verifiche);
  const conosciute = new Set(VERIFICHE.map((v) => v.id));
  const esito: Record<string, EsitoVerifica> = {};
  for (const [id, valore] of Object.entries(d)) {
    if (!conosciute.has(id)) continue;
    if (valore === null || typeof valore !== "object" || Array.isArray(valore)) continue;
    const riga = valore as Record<string, unknown>;
    const stato = riga.stato;
    if (typeof stato !== "string" || !(STATI_VERIFICA as readonly string[]).includes(stato)) continue;
    esito[id] = { stato: stato as StatoVerifica, note: testo(riga, "note", "") };
  }
  return esito;
}

// ---------------------------------------------------------------------------
// Scrittura: conservativa, e lo e' per costruzione
// ---------------------------------------------------------------------------

/**
 * Scrive una sezione conservando tutto il resto, al primo e al secondo livello.
 *
 * E' la sola funzione con cui si produce un documento nuovo, ed e' scritta in modo che
 * dimenticare la conservazione non sia possibile invece che sconsigliato. Il primo spargimento
 * tiene le sezioni delle altre aree, il secondo tiene i campi che un'altra versione
 * dell'applicazione aveva scritto dentro questa sezione e che oggi nessuno legge: cancellarli
 * sarebbe la stessa perdita silenziosa, un piano piu' in basso.
 */
export function conSezione(ipotesi: Ipotesi, chiave: ChiaveSezione, valore: object): Ipotesi {
  return { ...ipotesi, [chiave]: { ...grezza(ipotesi, chiave), ...valore } };
}

/** Scrive piu' sezioni in un colpo solo, con la stessa conservazione. */
export function conSezioni(
  ipotesi: Ipotesi,
  cambi: Partial<Record<ChiaveSezione, object>>,
): Ipotesi {
  let esito = ipotesi;
  for (const [chiave, valore] of Object.entries(cambi)) {
    if (valore) esito = conSezione(esito, chiave as ChiaveSezione, valore);
  }
  return esito;
}
