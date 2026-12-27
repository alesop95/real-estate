// Il modello dell'area del finanziamento: quanto costa il mutuo, e che cosa lo cambia.
//
// Tre confini.
//
// L'importo e gli oneri iniziali si scrivono nell'area del costo dell'operazione e qui si leggono
// soltanto, pur stando nella stessa sezione delle ipotesi: un valore modificabile da due schermate
// e' un valore che nessuno sa piu' dove si cambia.
//
// Rata e DSCR vengono da `valutaOperazione`, la stessa funzione del portafoglio e della messa a
// reddito: lo stesso immobile deve mostrare lo stesso numero ovunque.
//
// La bozza passa dai lettori condivisi prima di arrivare al motore. Cosi' anni e mesi diventano
// interi con la regola che varra' anche alla riapertura, e cio' che si calcola e' cio' che si salva.

import type { Immobile, ImmobileInviato, Ipotesi } from "../../condiviso/immobile";
import {
  conSezioni,
  entro,
  leggiAnalisi,
  leggiFinanziamento,
  leggiOperazione,
  leggiSimulatore,
  MASSIMI,
  MESE_MASSIMO,
  SEZIONE,
} from "../../condiviso/ipotesi";
import { valutaOperazione } from "../../motore/analisi";
import { taegApprossimato } from "../../motore/motore";
import { DEBITO_ESTINTO, GRADINI_MASSIMI, mutuo as parametriMutuo } from "../../motore/parametri.generati";
import { simulaMutuo, surroga, tassoDelMese } from "../../motore/simulatore";
import type { Finanziamento, IpotesiSimulatore, Operazione, RataSimulata, Valutazione } from "../../motore/tipi";

import type {
  AnnoDiPiano,
  ConfrontoPiani,
  GradinoBozza,
  Indicatore,
  Piano,
  QuadroFinanziamento,
  QuadroSurroga,
  SchedaFinanziamento,
  SimulatoreBozza,
} from "./tipi";

export const TIPI_MUTUO = ["fisso", "variabile"] as const;

/** Di quanti punti si puo' muovere un gradino, e fin dove si accetta un tasso: oltre e' un refuso. */
export const TASSO_MASSIMO = MASSIMI.finanziamento.tasso_annuo;

// ---------------------------------------------------------------------------
// Lettura e scrittura
// ---------------------------------------------------------------------------

function inOrdine(gradini: readonly GradinoBozza[]): GradinoBozza[] {
  return [...gradini].sort((a, b) => a.dal_mese - b.dal_mese);
}

export function schedaDa(immobile: Immobile): SchedaFinanziamento {
  const simulatore = leggiSimulatore(immobile.ipotesi);
  return {
    finanziamento: leggiFinanziamento(immobile.ipotesi),
    simulatore: { ...simulatore, gradini: inOrdine(simulatore.gradini) },
  };
}

function completo(g: GradinoBozza): boolean {
  return g.dal_mese >= 1 && g.variazione !== null && !Number.isNaN(g.variazione);
}

/** Toglie un tasso che non si legge: non scriverlo lascia quello salvato, invece di inventarne uno. */
function senzaIlleggibile<T extends object>(sezione: T, campo: keyof T): Partial<T> {
  if (!Number.isNaN(sezione[campo])) return sezione;
  const { [campo]: _illeggibile, ...resto } = sezione;
  return resto as Partial<T>;
}

/**
 * I campi del mutuo che quest'area governa. Gli altri li scrive il Costo dell'operazione: salvarne
 * da qui il predefinito farebbe dire al portafoglio che qualcuno li ha dichiarati.
 */
function propri({ tasso_annuo, durata_anni, tipo, polizza_annua }: Finanziamento) {
  return { tasso_annuo, durata_anni, tipo, polizza_annua };
}

/** Le ipotesi dell'immobile con cio' che scrive quest'area, gia' ripulito dai lettori. */
function ipotesiCon(scheda: SchedaFinanziamento, ipotesi: Ipotesi): Ipotesi {
  const grezze = conSezioni(ipotesi, {
    [SEZIONE.finanziamento]: senzaIlleggibile(propri(scheda.finanziamento), "tasso_annuo"),
    // Il motore applica l'ultimo gradino raggiunto nell'ordine della lista, quindi la lista va in
    // ordine di mese. Si ordina qui e non mentre si scrive, o la riga salterebbe sotto le dita.
    [SEZIONE.simulatore]: {
      ...senzaIlleggibile(scheda.simulatore, "surroga_tasso_annuo"),
      gradini: inOrdine(scheda.simulatore.gradini.filter(completo)),
    },
  });
  return conSezioni(grezze, {
    [SEZIONE.finanziamento]: propri(leggiFinanziamento(grezze)),
    [SEZIONE.simulatore]: leggiSimulatore(grezze),
  });
}

/** Le colonne dell'immobile si ricopiano tali e quali: quest'area non le governa. */
export function versoInvio(scheda: SchedaFinanziamento, immobile: Immobile): ImmobileInviato {
  return { ...immobile, ipotesi: ipotesiCon(scheda, immobile.ipotesi) };
}

/** Un mese mentre lo si scrive. Lo zero resta ammesso, perche' e' il campo appena svuotato. */
function mese(valore: number): number {
  return Math.round(entro(valore, MESE_MASSIMO));
}

/** Scrive un campo del mutuo fra quelli di quest'area, dentro i limiti in cui ha senso. */
export function conMutuo(
  scheda: SchedaFinanziamento,
  cambi: Partial<Pick<Finanziamento, "tasso_annuo" | "durata_anni" | "tipo" | "polizza_annua">>,
): SchedaFinanziamento {
  const f = { ...scheda.finanziamento, ...cambi };
  return {
    ...scheda,
    finanziamento: {
      ...f,
      tasso_annuo: Number.isNaN(f.tasso_annuo) ? f.tasso_annuo : entro(f.tasso_annuo, TASSO_MASSIMO),
      durata_anni: Math.round(entro(f.durata_anni, MASSIMI.finanziamento.durata_anni)),
      polizza_annua: entro(f.polizza_annua, MASSIMI.finanziamento.polizza_annua),
    },
  };
}

export function conSimulatore(
  scheda: SchedaFinanziamento,
  cambi: Partial<Omit<SimulatoreBozza, "gradini">>,
): SchedaFinanziamento {
  const s = { ...scheda.simulatore, ...cambi };
  return {
    ...scheda,
    simulatore: {
      ...s,
      versamento_mensile: entro(s.versamento_mensile, MASSIMI.simulatore.versamento_mensile),
      versamento_unico: entro(s.versamento_unico, MASSIMI.simulatore.versamento_unico),
      mese_versamento_unico: mese(s.mese_versamento_unico),
      surroga_mese: mese(s.surroga_mese),
      surroga_mesi: mese(s.surroga_mesi),
      surroga_costi: entro(s.surroga_costi, MASSIMI.simulatore.surroga_costi),
    },
  };
}

function conGradini(scheda: SchedaFinanziamento, gradini: readonly GradinoBozza[]): SchedaFinanziamento {
  return { ...scheda, simulatore: { ...scheda.simulatore, gradini } };
}

/** Aggiunge un gradino un anno dopo l'ultimo, da completare. Oltre il massimo non fa nulla. */
export function conGradinoNuovo(scheda: SchedaFinanziamento): SchedaFinanziamento {
  const { gradini } = scheda.simulatore;
  if (gradini.length >= GRADINI_MASSIMI) return scheda;
  const ultimo = Math.max(1, ...gradini.map((g) => g.dal_mese));
  return conGradini(scheda, [...gradini, { dal_mese: mese(ultimo + 12), variazione: null }]);
}

export function conGradino(
  scheda: SchedaFinanziamento,
  indice: number,
  cambi: Partial<GradinoBozza>,
): SchedaFinanziamento {
  return conGradini(
    scheda,
    scheda.simulatore.gradini.map((g, i) => {
      if (i !== indice) return g;
      const nuovo = { ...g, ...cambi };
      return { ...nuovo, dal_mese: mese(nuovo.dal_mese) };
    }),
  );
}

export function senzaGradino(scheda: SchedaFinanziamento, indice: number): SchedaFinanziamento {
  return conGradini(
    scheda,
    scheda.simulatore.gradini.filter((_, i) => i !== indice),
  );
}

/** Il tasso che si paga da quel gradino in poi, con la regola del motore. */
export function tassoDalGradino(scheda: SchedaFinanziamento, g: GradinoBozza): Indicatore {
  const partenza = scheda.finanziamento.tasso_annuo;
  if (Number.isNaN(partenza) || g.variazione === null || Number.isNaN(g.variazione)) {
    return { valore: null, manca: "da indicare" };
  }
  const gradino = { dal_mese: g.dal_mese, variazione: g.variazione };
  return { valore: tassoDelMese(partenza, [gradino], g.dal_mese), manca: null };
}

// ---------------------------------------------------------------------------
// I numeri
// ---------------------------------------------------------------------------

/** Toglie il residuo di arrotondamento, che altrimenti si leggerebbe "-0,00". */
function netto(valore: number): number {
  return Math.abs(valore) < DEBITO_ESTINTO ? 0 : valore;
}

function indicatore(valore: number, ...condizioni: (string | false)[]): Indicatore {
  const manca = condizioni.filter((c): c is string => c !== false);
  if (manca.length === 0 && Number.isFinite(valore)) return { valore, manca: null };
  return { valore: null, manca: manca.length ? `manca: ${manca.join(", ")}` : "non calcolabile" };
}

const SENZA_MUTUO: Indicatore = { valore: null, manca: "senza mutuo" };

/**
 * Il reddito operativo sulla rata. Senza canone o senza rendita non si mostra: nel primo caso
 * sarebbe negativo per una dichiarazione che manca, nel secondo l'IMU varrebbe zero e l'immobile
 * sembrerebbe coprire la rata meglio di quanto faccia.
 */
function dscrDi(
  { immobile, finanziamento, gestione }: Operazione,
  v: Valutazione,
  senzaTasso: boolean,
): Indicatore {
  if (finanziamento.importo <= 0) return SENZA_MUTUO;
  return indicatore(
    v.metriche.dscr,
    senzaTasso && "tasso",
    finanziamento.durata_anni <= 0 && "durata del mutuo",
    immobile.prezzo <= 0 && "prezzo",
    v.conto.canonePotenziale <= 0 &&
      (gestione.regime.startsWith("breve") ? "ricavi della locazione breve" : "canone"),
    gestione.aliquota_imu > 0 && immobile.rendita_catastale <= 0 && "rendita catastale",
  );
}

/**
 * Il tasso effettivo stimato, con gli stessi ingressi di `esitoCompleto` e quindi del foglio Mutuo:
 * imposta sostitutiva, istruttoria e perizia all'inizio, polizza ogni anno.
 */
function tassoEffettivoDi(f: Finanziamento, v: Valutazione, manca: readonly string[]): Indicatore {
  if (f.importo <= 0) return SENZA_MUTUO;
  const oneri = v.costo.sostitutivaMutuo + v.costo.istruttoria + v.costo.perizia;
  // Con oneri pari all'erogato non esiste un tasso, e la ricerca del motore risponderebbe zero.
  if (oneri >= f.importo) return { valore: null, manca: "gli oneri superano l'importo" };
  const stimato = taegApprossimato(f.importo, f.tasso_annuo, f.durata_anni, oneri, f.polizza_annua);
  // L'imposta sostitutiva c'e' sempre, quindi il risultato supera il TAN. Se no la ricerca non ha
  // trovato nulla e ha risposto zero: succede quando gli oneri sono quasi quanto l'importo.
  if (manca.length === 0 && stimato <= f.tasso_annuo) return indicatore(Number.NaN);
  return indicatore(stimato, ...manca);
}

/** Le soglie vengono dai parametri; le fonti sono in docs/fonti.md, riga Consap, e in docs/guida-tecnica. */
function fasciaLtvDi(ltv: number | null): QuadroFinanziamento["fasciaLtv"] {
  if (ltv === null) return null;
  if (ltv <= parametriMutuo.ltvOrdinarioMax) return "ordinaria";
  return ltv <= parametriMutuo.ltvConFondoConsap ? "con garanzia" : "oltre la garanzia";
}

function haEventi(s: IpotesiSimulatore): boolean {
  return s.versamento_mensile > 0 || s.versamento_unico > 0 || s.gradini.length > 0;
}

function confrontoDi(f: Finanziamento, s: IpotesiSimulatore): ConfrontoPiani {
  const mesi = f.durata_anni * 12;
  // La base usa la stessa conversione del simulato: la differenza misura gli eventi e nient'altro.
  const base = simulaMutuo(f.importo, f.tasso_annuo, mesi, {
    ...s,
    effetto: "riduci_durata",
    versamento_mensile: 0,
    versamento_unico: 0,
    gradini: [],
  });
  const simulato = simulaMutuo(f.importo, f.tasso_annuo, mesi, s);
  return {
    base,
    simulato,
    interessiRisparmiati: simulato.siChiude ? netto(simulato.interessiRisparmiati) : null,
    mesiRisparmiati: simulato.siChiude ? simulato.mesiRisparmiati : null,
  };
}

function surrogaDi(f: Finanziamento, s: IpotesiSimulatore, manca: readonly string[]): QuadroSurroga {
  if (s.surroga_tasso_annuo === null) return { stato: "non dichiarata" };
  if (manca.length) return { stato: "non calcolabile", motivo: `Manca: ${manca.join(", ")}.` };
  const mesi = f.durata_anni * 12;
  const esito = surroga(
    f.importo,
    f.tasso_annuo,
    mesi,
    s.surroga_mese,
    s.surroga_tasso_annuo,
    s.surroga_mesi,
    s.surroga_costi,
  );
  if (esito === null) {
    return {
      stato: "non calcolabile",
      motivo: `Al mese ${s.surroga_mese} non c'è più un debito da trasferire: il piano base finisce al mese ${mesi}.`,
    };
  }
  const risparmioTotale = netto(esito.risparmioTotale);
  // A tasso e durata uguali le due rate differiscono per arrotondamento: non e' una rata che scende.
  const risparmioRata = netto(esito.risparmioRata);
  return {
    stato: "calcolata",
    esito: { ...esito, risparmioRata, risparmioTotale },
    ratePerPareggio: esito.mesePareggio === null ? null : esito.mesePareggio - esito.mese + 1,
    rataIngannevole: risparmioRata > 0 && risparmioTotale < 0,
  };
}

function avvisiDi(
  scheda: SchedaFinanziamento,
  s: IpotesiSimulatore,
  confronto: ConfrontoPiani | null,
): string[] {
  const avvisi: string[] = [];
  const bozza = scheda.simulatore;
  if (bozza.gradini.some((g) => !completo(g))) {
    avvisi.push("Un gradino senza mese o senza variazione non entra nel calcolo e non viene salvato.");
  }
  if (s.gradini.length > 0 && scheda.finanziamento.tipo === "fisso") {
    avvisi.push(
      "Il mutuo è dichiarato a tasso fisso, e un tasso fisso non si muove: i gradini descrivono un mutuo diverso da questo.",
    );
  }
  if (new Set(s.gradini.map((g) => g.dal_mese)).size < s.gradini.length) {
    avvisi.push("Due gradini partono dallo stesso mese: vale l'ultimo dei due.");
  }
  if (s.versamento_unico > 0 && bozza.mese_versamento_unico < 1) {
    avvisi.push("Il mese del versamento una tantum non è indicato: il calcolo usa il primo.");
  }
  if (s.surroga_tasso_annuo !== null && bozza.surroga_mese < 1) {
    avvisi.push("Il mese della surroga non è indicato: il calcolo usa il primo.");
  }
  if (confronto) {
    const fine = confronto.simulato.mesiEffettivi;
    if (s.versamento_unico > 0 && s.mese_versamento_unico > fine) {
      avvisi.push(`Il versamento una tantum cade dopo la fine del piano, al mese ${fine}, e non ha effetto.`);
    }
    if (s.gradini.some((g) => g.dal_mese > fine)) {
      avvisi.push(`Almeno un gradino parte dopo la fine del piano, al mese ${fine}, e non ha effetto.`);
    }
  }
  return avvisi;
}

/** Tutto cio' che la schermata mostra, calcolato sulla bozza ripulita. */
export function quadro(scheda: SchedaFinanziamento, immobile: Immobile): QuadroFinanziamento {
  const ipotesi = ipotesiCon(scheda, immobile.ipotesi);
  const operazione = leggiOperazione({ ...immobile, ipotesi });
  const valutazione = valutaOperazione(operazione, leggiAnalisi(ipotesi));
  const simulatore = leggiSimulatore(ipotesi);
  const f = operazione.finanziamento;

  const senzaTasso = Number.isNaN(scheda.finanziamento.tasso_annuo);
  const manca: string[] = [];
  if (f.importo <= 0) manca.push("l'importo, che si dichiara nell'area Costo dell'operazione (senza mutuo resta a zero)");
  if (senzaTasso) manca.push("il tasso annuo");
  if (f.durata_anni <= 0) manca.push("la durata in anni");
  const calcolabile = manca.length === 0;

  const base = calcolabile ? simulaMutuo(f.importo, f.tasso_annuo, f.durata_anni * 12) : null;
  const confronto = calcolabile && haEventi(simulatore) ? confrontoDi(f, simulatore) : null;
  // Nelle ipotesi ripulite c'e' ancora l'offerta salvata, che non e' quella che si legge nel campo.
  const esitoSurroga: QuadroSurroga = Number.isNaN(scheda.simulatore.surroga_tasso_annuo)
    ? { stato: "non calcolabile", motivo: "Il tasso offerto non si riesce a leggere: correggilo nel campo." }
    : surrogaDi(f, simulatore, manca);
  const ltv =
    f.importo <= 0 ? SENZA_MUTUO : indicatore(f.importo / immobile.prezzo, immobile.prezzo <= 0 && "prezzo");

  const dscr = dscrDi(operazione, valutazione, senzaTasso);

  const piani: Piano[] = [];
  if (base) piani.push({ chiave: "base", nome: "Piano base", rate: base.rate });
  if (confronto) piani.push({ chiave: "simulato", nome: "Piano simulato", rate: confronto.simulato.rate });
  if (esitoSurroga.stato === "calcolata") {
    piani.push({ chiave: "surroga", nome: "Piano con la surroga", rate: esitoSurroga.esito.rate });
  }

  return {
    manca,
    rataMensile: calcolabile ? valutazione.rataMensile : null,
    interessiTotali: base ? base.interessiTotali : null,
    totalePagato: base ? base.totalePagato : null,
    tassoEffettivo: tassoEffettivoDi(f, valutazione, manca),
    ltv,
    fasciaLtv: fasciaLtvDi(ltv.valore),
    dscr,
    // La soglia di uno e' in docs/guida-tecnica, voce DSCR, e in docs/guida-al-workbook.md.
    redditoCopreRata: dscr.valore === null ? null : dscr.valore >= 1,
    rataComposta:
      calcolabile && simulatore.conversione === "composta"
        ? simulaMutuo(f.importo, f.tasso_annuo, f.durata_anni * 12, { ...simulatore, gradini: [] }).rataIniziale
        : null,
    confronto,
    surroga: esitoSurroga,
    piani,
    avvisi: avvisiDi(scheda, simulatore, confronto),
  };
}

/** Le rate di un piano sommate per anno di ammortamento, che non e' l'anno solare. */
export function perAnno(rate: readonly RataSimulata[]): AnnoDiPiano[] {
  const anni: AnnoDiPiano[] = [];
  for (const r of rate) {
    let riga = anni[anni.length - 1];
    if (!riga || riga.anno !== r.anno) {
      riga = { anno: r.anno, rate: 0, versamentiExtra: 0, interessi: 0, quotaCapitale: 0, debitoResiduo: 0 };
      anni.push(riga);
    }
    riga.rate += r.rata;
    riga.versamentiExtra += r.versamentoExtra;
    riga.interessi += r.interessi;
    riga.quotaCapitale += r.quotaCapitale;
    riga.debitoResiduo = r.debitoResiduo;
  }
  return anni;
}
