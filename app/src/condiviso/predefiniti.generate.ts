// Generato da tools/genera-motore.py: non modificare a mano.
//
// I valori vengono dalle dataclass di ingresso di src/immobiliare, che resta la
// sola fonte di verita'. Sono i predefiniti con cui l'interfaccia apre una scheda vuota, e
// devono coincidere con quelli del motore di riferimento: se divergono, lo stesso caso
// lasciato intatto da una parte e dall'altra produce due numeri diversi, e nulla fallisce.

import type {
  Acquirente,
  CostiTrattativa,
  Finanziamento,
  Gestione,
  IpotesiDecisione,
  IpotesiScenario,
  IpotesiSimulatore,
} from "../motore/tipi";

export const ACQUIRENTE_PREDEFINITO: Acquirente = {
  prima_casa: true,
  quota: 1.0,
  residenza_gia_nel_comune: false,
  eta: 35,
  isee: 0.0,
  reddito_imponibile_irpef: 30000.0,
  possiede_altra_prima_casa: false,
  prezzo_valore: true,
};

export const FINANZIAMENTO_PREDEFINITO: Finanziamento = {
  importo: 0.0,
  tasso_annuo: 0.032,
  durata_anni: 25,
  tipo: "fisso",
  spread: 0.0,
  istruttoria: 500.0,
  perizia: 300.0,
  polizza_annua: 180.0,
  notaio_atto_mutuo: 1000.0,
};

export const GESTIONE_PREDEFINITA: Gestione = {
  canone_mensile: 0.0,
  regime: "cedolare_libero",
  mesi_sfitto_annui: 1.0,
  morosita: 0.03,
  condominio_annuo: 1200.0,
  quota_condominio_a_carico_proprietario: 0.4,
  manutenzione_su_valore: 0.01,
  assicurazione_annua: 200.0,
  aliquota_imu: 0.0086,
  gestione_su_canone: 0.0,
  ricavi_lordi_brevi_annui: 0.0,
  costi_variabili_brevi: 0.15,
};

export const COSTI_TRATTATIVA_PREDEFINITI: CostiTrattativa = {
  provvigione_aliquota: 0.03,
  notaio_compravendita: 2000.0,
  altri_costi: 0.0,
};

export const SIMULATORE_PREDEFINITO: IpotesiSimulatore = {
  conversione: "banca",
  effetto: "riduci_durata",
  versamento_mensile: 0.0,
  versamento_unico: 0.0,
  mese_versamento_unico: 37,
  gradini: [],
  surroga_mese: 25,
  surroga_tasso_annuo: null,
  surroga_mesi: 0,
  surroga_costi: 0.0,
};

export const ANALISI_PREDEFINITA: IpotesiDecisione = {
  vol_canone: 0.1,
  vol_sfitto: 1.5,
  vol_tasso: 0.0,
  vol_rivalutazione: 0.04,
  prob_morosita_grave: 0.05,
  mesi_persi_morosita: 12.0,
  correlazione: 0.3,
  orizzonte_anni: 25,
  rivalutazione_immobile: 0.02,
  inflazione: 0.02,
  indicizzazione_canone: 0.0,
  canone_alternativo_mensile: 0.0,
  canone_concordato_mensile: 0.0,
  reddito_altro: 30000.0,
  rendimento_obiettivo: 0.04,
  costi_vendita: 0.03,
  rendimento_portafoglio: 0.06,
  tasso_sconto: 0.03,
  abitazione_principale: false,
};

export const SCENARI_PREDEFINITI: readonly IpotesiScenario[] = [
  { nome: "pessimistico", fattore_canone: 0.85, mesi_sfitto: 3.0, morosita: 0.08, variazione_tasso: 0.015, rivalutazione: -0.01 },
  { nome: "base", fattore_canone: 1.0, mesi_sfitto: null, morosita: null, variazione_tasso: 0.0, rivalutazione: null },
  { nome: "ottimistico", fattore_canone: 1.1, mesi_sfitto: 0.5, morosita: 0.0, variazione_tasso: -0.005, rivalutazione: 0.03 },
];

export const VARIAZIONI_PREZZO_PREDEFINITE: readonly number[] = [-0.2, -0.15, -0.1, -0.05, 0.0, 0.05, 0.1];
