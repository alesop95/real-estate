// Il modello del portafoglio: una riga per immobile, e l'importazione voce per voce.
//
// Nel workbook la materia sta nel foglio Confronto immobili, che applica a tutti lo stesso mutuo,
// gli stessi costi e la stessa gestione. Qui ogni riga usa le ipotesi del proprio immobile, le
// stesse che si leggono aprendolo.
//
// Per questo non si chiama `esitoCompleto`: quella funzione calcola il costo con provvigione,
// notaio e altri costi predefiniti, e ignorerebbe quelli dichiarati sull'immobile.
// `valutaOperazione` li prende dalle ipotesi, e gli ingressi li monta `leggiOperazione`, che e' la
// stessa per tutte le aree: due montaggi darebbero due esborsi diversi per la stessa casa.

import { STATI_IMMOBILE, type Immobile, type ImmobileInviato, type Ipotesi } from "../../condiviso/immobile";
import {
  leggiAnalisi,
  leggiCosti,
  leggiFinanziamento,
  leggiGestione,
  leggiOperazione,
  leggiRegime,
  SEZIONE,
} from "../../condiviso/ipotesi";
import { daInviare, type VoceLetta } from "../../condiviso/scambio";
import { ErroreApi } from "../../interfaccia/cliente";
import { valutaOperazione } from "../../motore/analisi";
import { schedaDa, verificheAperte } from "../immobile/modello";

import type {
  ChiaveColonna,
  EsitiImportazione,
  EsitoCreazione,
  Metrica,
  Ordinamento,
  RigaPortafoglio,
} from "./tipi";

// ---------------------------------------------------------------------------
// La riga
// ---------------------------------------------------------------------------

/** Senza lo spread, che nessun calcolo usa e nessuna area chiede: resterebbe sempre predefinito. */
function mutuoDichiarabile(ipotesi: Ipotesi) {
  const { spread: _spread, ...resto } = leggiFinanziamento(ipotesi);
  return resto;
}

const MATERIE = [
  { chiave: SEZIONE.regime, nome: "regime di acquisto", leggi: leggiRegime },
  { chiave: SEZIONE.costo, nome: "costi", leggi: leggiCosti },
  { chiave: SEZIONE.finanziamento, nome: "mutuo", leggi: mutuoDichiarabile },
  { chiave: SEZIONE.gestione, nome: "gestione", leggi: leggiGestione },
];

function sezioneDi(immobile: Immobile, chiave: string): Record<string, unknown> {
  return Object(immobile.ipotesi[chiave]) as Record<string, unknown>;
}

/** Quali materie poggiano sui predefiniti, per intero o in parte. */
function materiePredefinite(immobile: Immobile): { predefinite: string[]; parziali: string[] } {
  const predefinite: string[] = [];
  const parziali: string[] = [];
  for (const { chiave, nome, leggi } of MATERIE) {
    const sezione = sezioneDi(immobile, chiave);
    const campi = Object.entries(leggi(immobile.ipotesi));
    // Dichiarato e' cio' che la lettura ha tenuto: un tipo sbagliato o un regime che non esiste li
    // sostituisce con il predefinito, e a decidere quali deve essere lei sola.
    // Un numero fuori scala resta dichiarato anche se la lettura lo riporta nei limiti.
    const dichiarati = campi.filter(([campo, letto]) =>
      typeof letto === "number" ? Number.isFinite(sezione[campo]) : sezione[campo] === letto,
    ).length;
    if (dichiarati === 0) predefinite.push(nome);
    else if (dichiarati < campi.length) parziali.push(nome);
  }
  // L'altro reddito entra in questi numeri solo con l'IRPEF, dove decide lo scaglione.
  const irpef = leggiOperazione(immobile).gestione.regime.startsWith("irpef");
  if (irpef && typeof sezioneDi(immobile, SEZIONE.analisi).reddito_altro !== "number") {
    predefinite.push("altro reddito");
  }
  return { predefinite, parziali };
}

function metrica(valore: number, ...condizioni: (string | false)[]): Metrica {
  const manca = [...new Set(condizioni.filter((c): c is string => c !== false))];
  if (manca.length) return { valore: null, manca };
  if (!Number.isFinite(valore)) return { valore: null, manca: ["un'ipotesi calcolabile"] };
  return { valore, manca: null };
}

export function rigaDi(immobile: Immobile): RigaPortafoglio {
  const operazione = leggiOperazione(immobile);
  const { acquirente, finanziamento: mutuo, gestione } = operazione;
  const { costo, rataMensile, metriche: m } = valutaOperazione(operazione, leggiAnalisi(immobile.ipotesi));

  const breve = gestione.regime.startsWith("breve");
  const senzaPrezzo = immobile.prezzo <= 0 && "prezzo";
  const senzaSuperficie = immobile.superficie_mq <= 0 && "superficie";
  const senzaCanone = breve
    ? gestione.ricavi_lordi_brevi_annui <= 0 && "ricavi della locazione breve"
    : gestione.canone_mensile <= 0 && "canone";
  const senzaDurata = mutuo.importo > 0 && mutuo.durata_anni <= 0 && "durata del mutuo";
  // La rendita manca in due modi diversi. Per il costo conta solo con il prezzo-valore da
  // privato, dove il motore ripiegherebbe sul prezzo gonfiando l'imposta; per la gestione conta
  // sempre, perche' senza rendita l'IMU risulta zero e l'immobile sembra rendere di piu'.
  const senzaRendita = immobile.rendita_catastale <= 0 && "rendita catastale";
  const renditaPerCosto = acquirente.prezzo_valore && !operazione.immobile.venditore_impresa && senzaRendita;
  const renditaPerImu = gestione.aliquota_imu > 0 && senzaRendita;

  return {
    id: immobile.id,
    titolo: immobile.titolo,
    comune: immobile.comune,
    stato: immobile.stato,
    metriche: {
      prezzo: metrica(immobile.prezzo, senzaPrezzo),
      prezzoAlMq: metrica(immobile.prezzo / immobile.superficie_mq, senzaPrezzo, senzaSuperficie),
      costoTotale: metrica(costo.costoTotale, senzaPrezzo, renditaPerCosto),
      esborsoIniziale: metrica(costo.esborsoIniziale, senzaPrezzo, renditaPerCosto),
      rataMensile: metrica(rataMensile, senzaDurata),
      rendimentoLordo: metrica(m.rendimentoLordo, senzaPrezzo, senzaCanone),
      rendimentoNetto: metrica(m.rendimentoNetto, senzaPrezzo, senzaCanone, renditaPerCosto, renditaPerImu),
      cashFlowAnnuo: metrica(m.cashFlowAnnuo, senzaPrezzo, senzaCanone, renditaPerImu, senzaDurata),
      verificheAperte: metrica(verificheAperte(schedaDa(immobile))),
    },
    senzaMutuo: mutuo.importo <= 0,
    ...materiePredefinite(immobile),
  };
}

// ---------------------------------------------------------------------------
// Ordine e filtro
// ---------------------------------------------------------------------------

/** Si apre sul rendimento netto, che e' la domanda per cui si confrontano gli immobili. */
export const ORDINE_INIZIALE: Ordinamento = { colonna: "rendimentoNetto", verso: "descending" };

/** Gli stati nascosti all'apertura: di uno scartato si e' gia' deciso. */
export const NASCOSTI_INIZIALI: ReadonlySet<string> = new Set(["scartato"]);

/** Le colonne in cui il numero piu' alto e' il migliore cominciano da quello. */
const PRIMA_IL_MAGGIORE: ReadonlySet<ChiaveColonna> = new Set<ChiaveColonna>([
  "rendimentoLordo",
  "rendimentoNetto",
  "cashFlowAnnuo",
]);

/** Il clic su un'intestazione: rovescia la colonna gia' scelta, o ne sceglie un'altra. */
export function dopoClic(corrente: Ordinamento, colonna: ChiaveColonna): Ordinamento {
  if (corrente.colonna === colonna) {
    return { colonna, verso: corrente.verso === "ascending" ? "descending" : "ascending" };
  }
  return { colonna, verso: PRIMA_IL_MAGGIORE.has(colonna) ? "descending" : "ascending" };
}

function confronta(a: RigaPortafoglio, b: RigaPortafoglio, { colonna, verso }: Ordinamento): number {
  const segno = verso === "ascending" ? 1 : -1;
  if (colonna === "titolo") return segno * a.titolo.localeCompare(b.titolo, "it");
  if (colonna === "stato") {
    // L'ordine degli stati e' quello del percorso, non l'alfabeto.
    const posto = (r: RigaPortafoglio) => (STATI_IMMOBILE as readonly string[]).indexOf(r.stato);
    return segno * (posto(a) - posto(b));
  }
  const x = a.metriche[colonna].valore;
  const y = b.metriche[colonna].valore;
  // Chi manca del dato sta in fondo in entrambi i versi: non e' ne' il migliore ne' il peggiore.
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return segno * (x - y);
}

export function ordina(righe: readonly RigaPortafoglio[], ordine: Ordinamento): RigaPortafoglio[] {
  return [...righe].sort(
    (a, b) =>
      confronta(a, b, ordine) || a.titolo.localeCompare(b.titolo, "it") || a.id.localeCompare(b.id),
  );
}

/** Quanti immobili ci sono per stato, nell'ordine del percorso e senza gli stati vuoti. */
export function contaStati(righe: readonly RigaPortafoglio[]): { stato: string; quanti: number }[] {
  return STATI_IMMOBILE.map((stato) => ({
    stato,
    quanti: righe.filter((r) => r.stato === stato).length,
  })).filter((s) => s.quanti > 0);
}

// ---------------------------------------------------------------------------
// L'importazione
// ---------------------------------------------------------------------------

/**
 * Crea le voci una per volta, e di ciascuna dice com'e' finita.
 *
 * Un rifiuto del server e' certo e non ferma le altre. Una risposta che non arriva no: la riga
 * potrebbe essere stata scritta, e ritentarla da soli la duplicherebbe. Ci si ferma li', cosi' che
 * ogni tentativo ne lasci al massimo una e il controllo a mano sia possibile.
 */
export async function importa(
  voci: readonly VoceLetta[],
  crea: (corpo: ImmobileInviato) => Promise<unknown>,
  avanza: (posizione: number, esito: EsitoCreazione) => void,
): Promise<void> {
  for (const voce of voci) {
    const corpo = daInviare(voce);
    if (!corpo) continue;
    try {
      await crea(corpo);
      avanza(voce.posizione, { esito: "creata" });
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "errore imprevisto";
      const certo = e instanceof ErroreApi && e.stato < 500;
      avanza(voce.posizione, { esito: certo ? "rifiutata" : "incerta", motivo });
      if (!certo) return;
    }
  }
}

/** Le voci che resta sensato creare; quella incerta solo se chi guarda ha controllato che manchi. */
export function rimanenti(
  nuove: readonly VoceLetta[],
  esiti: EsitiImportazione,
  ancheIncerta: boolean,
): VoceLetta[] {
  return nuove.filter((v) => {
    const esito = esiti.get(v.posizione)?.esito;
    return esito !== "creata" && (esito !== "incerta" || ancheIncerta);
  });
}
