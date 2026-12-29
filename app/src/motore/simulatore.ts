// Simulatore del mutuo mese per mese e surroga, porto di src/immobiliare/calcoli.py.
//
// Valgono le regole di motore.ts: Python e' il riferimento e le operazioni si fanno nello
// stesso ordine. Le somme si accumulano nel ciclo da entrambi i lati, perche' il `sum` di
// Python compensa gli arrotondamenti e `reduce` no.

import { DEBITO_ESTINTO, MESI_MASSIMI_SIMULAZIONE } from "./parametri.generati";
import type {
  ConversioneTasso,
  EsitoSimulazione,
  EsitoSurroga,
  Gradino,
  IpotesiSimulatore,
  RataSimulata,
} from "./tipi";

const SENZA_EVENTI: Pick<
  IpotesiSimulatore,
  "conversione" | "effetto" | "versamento_mensile" | "versamento_unico" | "mese_versamento_unico" | "gradini"
> = {
  conversione: "banca",
  effetto: "riduci_durata",
  versamento_mensile: 0,
  versamento_unico: 0,
  mese_versamento_unico: 0,
  gradini: [],
};

/** Tasso del mese secondo la convenzione dei contratti o quella finanziariamente esatta. */
export function tassoMensile(tassoAnnuo: number, conversione: ConversioneTasso = "banca"): number {
  if (conversione === "composta") return Math.pow(1 + tassoAnnuo, 1 / 12) - 1;
  return tassoAnnuo / 12;
}

function rataInMesi(debito: number, i: number, mesi: number): number {
  if (mesi <= 0) return 0;
  if (i === 0) return debito / mesi;
  return (debito * i) / (1 - Math.pow(1 + i, -mesi));
}

/**
 * Tasso di partenza piu' l'ultimo gradino raggiunto, nell'ordine in cui sono scritti.
 *
 * Vale la posizione e non il mese piu' alto, come nel foglio. Il tasso si ferma a zero.
 */
export function tassoDelMese(tassoAnnuo: number, gradini: readonly Gradino[], mese: number): number {
  let variazione = 0;
  for (const g of gradini) {
    if (mese >= g.dal_mese) variazione = g.variazione;
  }
  return Math.max(tassoAnnuo + variazione, 0);
}

/**
 * Piano mese per mese con percorso del tasso e rimborsi volontari.
 *
 * Riduci durata tiene ferma la rata e sposta la scadenza; riduci rata tiene ferma la scadenza
 * e ricalcola la rata, che e' anche il funzionamento del variabile italiano. Gli interessi
 * sono quelli maturati: pagato piu' debito finale fa sempre importo piu' interessi.
 */
export function simulaMutuo(
  importo: number,
  tassoAnnuo: number,
  mesi: number,
  ipotesi: typeof SENZA_EVENTI = SENZA_EVENTI,
): EsitoSimulazione {
  if (importo <= 0 || mesi <= 0) {
    const debito = Math.max(importo, 0);
    return {
      rate: [],
      rataIniziale: 0,
      rataMassima: 0,
      massimoEsborso: 0,
      interessiTotali: 0,
      interessiPianoBase: 0,
      interessiRisparmiati: 0,
      totalePagato: 0,
      mesiEffettivi: 0,
      mesiRisparmiati: 0,
      debitoFinale: debito,
      siChiude: debito === 0,
    };
  }

  const rataIniziale = rataInMesi(importo, tassoMensile(tassoAnnuo, ipotesi.conversione), mesi);
  const rate: RataSimulata[] = [];
  let debito = importo;
  let interessiTotali = 0;
  let totalePagato = 0;
  let rataMassima = 0;
  let massimoEsborso = 0;
  const ultimo = Math.max(mesi, MESI_MASSIMI_SIMULAZIONE);
  for (let mese = 1; mese <= ultimo && debito > 0; mese += 1) {
    const tasso = tassoDelMese(tassoAnnuo, ipotesi.gradini, mese);
    const i = tassoMensile(tasso, ipotesi.conversione);
    const interessi = debito * i;
    const dovuto = debito + interessi;
    let rata = rataIniziale;
    if (ipotesi.effetto === "riduci_rata") rata = rataInMesi(debito, i, Math.max(mesi - mese + 1, 1));
    rata = Math.min(rata, dovuto);
    let extra = ipotesi.versamento_mensile;
    if (mese === ipotesi.mese_versamento_unico) extra += ipotesi.versamento_unico;
    extra = Math.max(Math.min(extra, dovuto - rata), 0);
    const pagato = rata + extra;
    const quotaCapitale = pagato - interessi;
    let residuo = debito - quotaCapitale;
    if (residuo <= DEBITO_ESTINTO) residuo = 0;
    rate.push({
      mese,
      anno: Math.floor((mese - 1) / 12) + 1,
      tassoAnnuo: tasso,
      debitoIniziale: debito,
      interessi,
      rata,
      versamentoExtra: extra,
      pagato,
      quotaCapitale,
      debitoResiduo: residuo,
    });
    interessiTotali += interessi;
    totalePagato += pagato;
    rataMassima = Math.max(rataMassima, rata);
    massimoEsborso = Math.max(massimoEsborso, pagato);
    debito = residuo;
  }

  const interessiPianoBase = rataIniziale * mesi - importo;
  return {
    rate,
    rataIniziale,
    rataMassima,
    massimoEsborso,
    interessiTotali,
    interessiPianoBase,
    interessiRisparmiati: interessiPianoBase - interessiTotali,
    totalePagato,
    mesiEffettivi: rate.length,
    mesiRisparmiati: mesi - rate.length,
    debitoFinale: debito,
    siChiude: debito === 0,
  };
}

/**
 * Trasferisce il debito a un nuovo tasso: dal mese indicato la rata e' quella nuova.
 *
 * Il pareggio si misura sugli interessi e non sulle rate, perche' con una durata piu' lunga la
 * rata scende anche quando il debito costa di piu'. Ed e' quello definitivo: un piano piu' lungo
 * puo' evitare interessi nei primi mesi e pagarne di piu' dopo. Restituisce `null` quando in
 * quel mese non c'e' un debito da trasferire.
 */
export function surroga(
  importo: number,
  tassoAnnuo: number,
  mesi: number,
  mese: number,
  nuovoTassoAnnuo: number,
  nuoviMesi = 0,
  costi = 0,
): EsitoSurroga | null {
  if (mese < 1 || mese > mesi) return null;
  const vecchio = simulaMutuo(importo, tassoAnnuo, mesi).rate;
  if (vecchio.length < mese) return null;
  const debito = vecchio[mese - 1].debitoIniziale;
  const mesiResidui = mesi - mese + 1;
  const mesiNuovi = nuoviMesi > 0 ? nuoviMesi : mesiResidui;
  const resto = vecchio.slice(mese - 1);
  const nuovo = simulaMutuo(debito, nuovoTassoAnnuo, mesiNuovi).rate;

  let interessiResidui = 0;
  let interessiNuovi = 0;
  let mesePareggio: number | null = null;
  for (let k = 0; k < Math.max(resto.length, nuovo.length); k += 1) {
    if (k < resto.length) interessiResidui += resto[k].interessi;
    if (k < nuovo.length) interessiNuovi += nuovo[k].interessi;
    // Mezzo centesimo di margine: due piani identici differiscono per arrotondamento.
    if (interessiResidui - interessiNuovi - costi <= DEBITO_ESTINTO) mesePareggio = null;
    else if (mesePareggio === null) mesePareggio = mese + k;
  }

  const rate = [
    ...vecchio.slice(0, mese - 1),
    ...nuovo.map((r) => {
      const numero = mese - 1 + r.mese;
      return { ...r, mese: numero, anno: Math.floor((numero - 1) / 12) + 1 };
    }),
  ];
  return {
    mese,
    debitoTrasferito: debito,
    rataAttuale: resto[0].rata,
    rataNuova: nuovo[0].rata,
    risparmioRata: resto[0].rata - nuovo[0].rata,
    mesiResidui,
    mesiNuovi,
    interessiResidui,
    interessiNuovi,
    costi,
    risparmioTotale: interessiResidui - interessiNuovi - costi,
    mesePareggio,
    rate,
  };
}
