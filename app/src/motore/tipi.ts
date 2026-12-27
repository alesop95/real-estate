// Le forme di ingresso del motore di calcolo.
//
// Rispecchiano una per una le dataclass di src/immobiliare/calcoli.py, che resta
// l'implementazione di riferimento: stessi campi, stessi valori predefiniti, stessa
// semantica. La corrispondenza non e' estetica, e' la condizione perche' i vettori di
// riscontro generati da quel motore siano ricalcolabili qui senza tradurre nulla.

import type { CONVERSIONI_TASSO, EFFETTI_RIMBORSO, REGIMI } from "./parametri.generati";

/** Regimi di tassazione del canone, dall'elenco generato dal motore Python. */
export type Regime = (typeof REGIMI)[number];

/** Dati dell'immobile e del prezzo trattato. */
export interface Immobile {
  prezzo: number;
  rendita_catastale: number;
  categoria: string;
  superficie_mq: number;
  comune: string;
  nuova_costruzione: boolean;
  /** Vero se si compra da impresa costruttrice con vendita soggetta a IVA. */
  venditore_impresa: boolean;
}

/** Posizione soggettiva di chi compra, che determina le agevolazioni. */
export interface Acquirente {
  prima_casa: boolean;
  /** Quota di acquisto, fra 0 e 1. In acquisto congiunto vale 0,5 per ciascuno. */
  quota: number;
  residenza_gia_nel_comune: boolean;
  eta: number;
  isee: number;
  reddito_imponibile_irpef: number;
  possiede_altra_prima_casa: boolean;
  /** Se chiedere al notaio la tassazione sul valore catastale invece che sul prezzo. */
  prezzo_valore: boolean;
}

/** Condizioni del mutuo ipotecario. */
export interface Finanziamento {
  importo: number;
  tasso_annuo: number;
  durata_anni: number;
  tipo: string;
  spread: number;
  istruttoria: number;
  perizia: number;
  polizza_annua: number;
  notaio_atto_mutuo: number;
}

/** Assunzioni sulla gestione dell'immobile quando viene messo a reddito. */
export interface Gestione {
  canone_mensile: number;
  regime: Regime;
  mesi_sfitto_annui: number;
  morosita: number;
  condominio_annuo: number;
  /** Vale per la locazione lunga. Sulla breve il condominio resta tutto al proprietario. */
  quota_condominio_a_carico_proprietario: number;
  manutenzione_su_valore: number;
  assicurazione_annua: number;
  aliquota_imu: number;
  gestione_su_canone: number;
  ricavi_lordi_brevi_annui: number;
  costi_variabili_brevi: number;
}

export interface ImposteAcquisto {
  imponibile: number;
  iva: number;
  registro: number;
  ipotecaria: number;
  catastale: number;
  regime: string;
  totale: number;
}

export interface CostoOperazione {
  prezzo: number;
  imposte: ImposteAcquisto;
  provvigione: number;
  notaioCompravendita: number;
  notaioMutuo: number;
  sostitutivaMutuo: number;
  istruttoria: number;
  perizia: number;
  altriCosti: number;
  mutuo: number;
  costiAccessori: number;
  /** Prezzo piu' tutti i costi: e' il denominatore corretto dei rendimenti. */
  costoTotale: number;
  /** Cassa che serve davvero al netto della parte finanziata dalla banca. */
  esborsoIniziale: number;
  incidenzaCosti: number;
}

export interface RataAmmortamento {
  numero: number;
  anno: number;
  quotaInteressi: number;
  quotaCapitale: number;
  rata: number;
  debitoResiduo: number;
}

export interface ContoEconomico {
  canonePotenziale: number;
  perditaSfitto: number;
  perditaMorosita: number;
  condominio: number;
  manutenzione: number;
  assicurazione: number;
  imu: number;
  gestione: number;
  imposta: number;
  /** Accantonamento annuo per la ristrutturazione di fine ciclo, per ADR-005. */
  ristrutturazione: number;
  canoneEffettivo: number;
  costiOperativi: number;
  /** Net operating income, prima delle imposte sul reddito e del mutuo. */
  noi: number;
  utileNetto: number;
}

export interface Metriche {
  rendimentoLordo: number;
  rendimentoNetto: number;
  capRate: number;
  cashOnCash: number;
  dscr: number;
  cashFlowAnnuo: number;
  paybackAnni: number;
}

export interface EffettoInflazione {
  inflazione: number;
  rendimentoNettoNominale: number;
  rendimentoNettoReale: number;
  /** Quanto sbaglia la sottrazione r meno i rispetto alla formula esatta. */
  erroreApprossimazione: number;
  erosioneRealeCanone: number;
  rivalutazioneRealeImmobile: number;
  tirNominale: number;
  tirReale: number;
  valoreFinaleNominale: number;
  valoreFinaleReale: number;
  debitoResiduoNominale: number;
  debitoResiduoReale: number;
  scontoInflazioneSulDebito: number;
  rataAnnuaRealeAFineOrizzonte: number;
  canonePersoPerMancataIndicizzazione: number;
}

export interface EsitoConfronto {
  patrimonioComprando: number;
  patrimonioAffittando: number;
  /** I costi annui di chi compra, al primo anno: poi crescono con l'inflazione. */
  costiProprietario: number;
  differenza: number;
  convieneComprare: boolean;
}

// ---------------------------------------------------------------------------
// L'operazione intera e le ipotesi sul futuro
// ---------------------------------------------------------------------------

/** Le tre voci di costo che discendono da una trattativa e non da una norma. */
export interface CostiTrattativa {
  /** Quota del prezzo che spetta alla mediazione, al netto dell'IVA che il motore aggiunge. */
  provvigione_aliquota: number;
  notaio_compravendita: number;
  /** Tutto cio' che l'operazione richiede e che nessuna delle altre voci copre. */
  altri_costi: number;
}

/** Tutto cio' che descrive l'acquisto da valutare, meno le ipotesi sul futuro. */
export interface Operazione {
  immobile: Immobile;
  acquirente: Acquirente;
  finanziamento: Finanziamento;
  gestione: Gestione;
  costi: CostiTrattativa;
}

/** Le ipotesi sul futuro, comuni a proiezione, scenari, prezzo massimo e regimi. */
export interface IpotesiAnalisi {
  orizzonte_anni: number;
  rivalutazione_immobile: number;
  inflazione: number;
  /** Zero con la cedolare secca, che esclude l'aggiornamento ISTAT del canone. */
  indicizzazione_canone: number;
  /** Quanto si pagherebbe restando in affitto. Zero significa non dichiarato. */
  canone_alternativo_mensile: number;
  /** Il canone a canone concordato. Zero significa non dichiarato. */
  canone_concordato_mensile: number;
  reddito_altro: number;
  rendimento_obiettivo: number;
  costi_vendita: number;
  rendimento_portafoglio: number;
  tasso_sconto: number;
  /**
   * Vero se ci si va a vivere: abilita la detrazione degli interessi, e nel confronto con
   * l'affitto toglie l'IMU salvo che sulle categorie di lusso.
   */
  abitazione_principale: boolean;
}

/** Quanto ci si sbaglia nel prevedere. Gli stessi campi di `Incertezze` in Python. */
export interface Incertezze {
  vol_canone: number;
  vol_sfitto: number;
  vol_tasso: number;
  vol_rivalutazione: number;
  prob_morosita_grave: number;
  mesi_persi_morosita: number;
  /** Intensita' del fattore comune, letta come correlazione. Vedi ADR-023. */
  correlazione: number;
}

/** Le ipotesi sul futuro e quanto sono incerte: si passa intera a ogni funzione di analisi. */
export interface IpotesiDecisione extends IpotesiAnalisi, Incertezze {}

export interface Valutazione {
  costo: CostoOperazione;
  conto: ContoEconomico;
  rataMensile: number;
  rataAnnua: number;
  metriche: Metriche;
}

// ---------------------------------------------------------------------------
// Simulatore del mutuo e surroga
// ---------------------------------------------------------------------------

export type ConversioneTasso = (typeof CONVERSIONI_TASSO)[number];
export type EffettoRimborso = (typeof EFFETTI_RIMBORSO)[number];

/** Da quale mese vale quale variazione, misurata sul tasso di partenza e non sul precedente. */
export interface Gradino {
  dal_mese: number;
  variazione: number;
}

/** Percorso del tasso, rimborsi volontari e surroga da simulare su un mutuo. */
export interface IpotesiSimulatore {
  conversione: ConversioneTasso;
  effetto: EffettoRimborso;
  versamento_mensile: number;
  versamento_unico: number;
  mese_versamento_unico: number;
  gradini: readonly Gradino[];
  surroga_mese: number;
  /** Assente finche' non lo si dichiara: un'offerta inventata sarebbe un risparmio inventato. */
  surroga_tasso_annuo: number | null;
  /** Durata del nuovo mutuo. Zero significa i mesi che restano al vecchio. */
  surroga_mesi: number;
  surroga_costi: number;
}

export interface RataSimulata {
  mese: number;
  anno: number;
  tassoAnnuo: number;
  debitoIniziale: number;
  /** Interessi maturati nel mese, anche quando la rata non basta a coprirli. */
  interessi: number;
  rata: number;
  versamentoExtra: number;
  pagato: number;
  /** Negativa quando la rata non copre gli interessi e il debito cresce. */
  quotaCapitale: number;
  debitoResiduo: number;
}

export interface EsitoSimulazione {
  rate: RataSimulata[];
  rataIniziale: number;
  /** Solo la rata dovuta: e' il numero da confrontare con il reddito. */
  rataMassima: number;
  massimoEsborso: number;
  interessiTotali: number;
  interessiPianoBase: number;
  interessiRisparmiati: number;
  totalePagato: number;
  mesiEffettivi: number;
  mesiRisparmiati: number;
  debitoFinale: number;
  /** Falso se il debito non si estingue entro i mesi modellati: i totali sono troncati. */
  siChiude: boolean;
}

export interface EsitoSurroga {
  mese: number;
  debitoTrasferito: number;
  rataAttuale: number;
  rataNuova: number;
  risparmioRata: number;
  mesiResidui: number;
  mesiNuovi: number;
  interessiResidui: number;
  interessiNuovi: number;
  costi: number;
  /** Interessi evitati meno i costi. Negativo se la surroga allunga troppo il debito. */
  risparmioTotale: number;
  /**
   * Mese, contato dall'erogazione, da cui gli interessi evitati superano i costi e non tornano
   * sotto. `null` quando a fine piano la surroga non fa risparmiare.
   */
  mesePareggio: number | null;
  /** Il vecchio piano fino al mese prima, poi il nuovo, numerati di seguito. */
  rate: RataSimulata[];
}

// ---------------------------------------------------------------------------
// Regimi, proiezione, prezzo, scenari
// ---------------------------------------------------------------------------

export interface RigaRegime {
  regime: Regime;
  scelto: boolean;
  confrontabile: boolean;
  /** Perche' la riga non e' confrontabile, vuoto se lo e'. */
  motivo: string;
  /** Vero se la riga usa il canone dell'altra forma contrattuale, non dichiarato per questa. */
  canonePresunto: boolean;
  posizione: number | null;
  conto: ContoEconomico;
  cashFlow: number;
  rendimentoLordo: number;
  rendimentoNetto: number;
}

export interface ConfrontoRegimi {
  /** Prima le confrontabili per utile netto decrescente, poi le altre. */
  righe: RigaRegime[];
  confrontabili: number;
  migliore: Regime | null;
}

/** Una riga del foglio Cash flow. Costi, imposta e rata sono importi positivi. */
export interface AnnoProiezione {
  anno: number;
  ricavoLordo: number;
  ricavoEffettivo: number;
  costiOperativi: number;
  imposta: number;
  rata: number;
  detrazione: number;
  cashFlow: number;
  /** Parte dall'esborso iniziale con segno negativo, senza contare la vendita. */
  cashFlowCumulato: number;
  valoreImmobile: number;
  debitoResiduo: number;
  patrimonioNetto: number;
  /** Il flusso per il tasso interno: nell'ultimo anno comprende la vendita. */
  flusso: number;
}

export interface Proiezione {
  /** L'anno zero e' l'acquisto, poi un elemento per ogni anno dell'orizzonte. */
  anni: AnnoProiezione[];
  cassaCumulata: number;
  /** Valore finale meno costi di vendita, debito residuo e imposta sulla plusvalenza. */
  incassoVendita: number;
  impostaPlusvalenza: number;
  /** `null` se i flussi non hanno un tasso interno: zero sarebbe un rendimento, non un vuoto. */
  tir: number | null;
  van: number;
  multiplo: number;
  /** Primo anno in cui la cassa cumulata ripaga l'esborso senza vendere. */
  annoRientro: number | null;
}

export interface PrezzoMassimo {
  rendimentoObiettivo: number;
  /** Negativo se nessun prezzo raggiunge l'obiettivo, assente se l'equazione non ha soluzione. */
  prezzo: number | null;
  raggiungibile: boolean;
  /** Prezzo massimo meno prezzo trattato: negativo e' lo sconto da ottenere. */
  scartoDalPrezzo: number | null;
  costoTotaleSostenibile: number | null;
  quotaCostiSulPrezzo: number;
  costiFissi: number;
  costiAnnuiSulPrezzo: number;
  /** Vero se a quel prezzo l'imposta di registro e' quella minima di legge. */
  registroAlMinimo: boolean;
  /** Rendimento ricalcolato a quel prezzo con il modello intero. */
  rendimentoVerificato: number | null;
  scartoVerifica: number | null;
}

export interface RigaPrezzo {
  variazione: number;
  prezzo: number;
  imposte: number;
  costiAccessori: number;
  costoTotale: number;
  esborsoIniziale: number;
  utileNetto: number;
  rendimentoNetto: number;
  cashFlow: number;
}

/** Che cosa cambia rispetto alla base. `null` significa che resta il valore della base. */
export interface IpotesiScenario {
  nome: string;
  fattore_canone: number;
  mesi_sfitto: number | null;
  morosita: number | null;
  variazione_tasso: number;
  rivalutazione: number | null;
}

export interface EsitoScenarioPrevisto {
  nome: string;
  canoneMensile: number;
  mesiSfitto: number;
  morosita: number;
  tassoAnnuo: number;
  rivalutazione: number;
  ricavoEffettivo: number;
  costiOperativi: number;
  noi: number;
  imposta: number;
  utileNetto: number;
  rataAnnua: number;
  cashFlow: number;
  rendimentoNetto: number;
  /** Infinito senza mutuo. */
  dscr: number;
  valoreFinale: number;
  debitoResiduo: number;
  /** A fine orizzonte, al netto dei costi di vendita e del debito. */
  patrimonioNetto: number;
}
