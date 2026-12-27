// Il modello dell'area della decisione: che cosa si ipotizza sul futuro, e che cosa ne discende.
//
// Nessun numero nasce qui. Le funzioni del motore rispondono sempre qualcosa, anche quando manca il
// canone o il mutuo copre tutto, e quel qualcosa e' uno zero o un infinito: il mestiere di questo
// file e' decidere quando la risposta ha senso e, quando non ne ha, dire perche'.
//
// Che cosa manchi lo stabilisce `rigaDi` del portafoglio e non una seconda regola: due elenchi di
// condizioni mostrerebbero lo stesso rendimento in un'area e una casella vuota nell'altra.

import type { Immobile, ImmobileInviato } from "../../condiviso/immobile";
import { conSezioni, leggiAnalisi, leggiOperazione, SEZIONE } from "../../condiviso/ipotesi";
import { SCENARI_PREDEFINITI, VARIAZIONI_PREZZO_PREDEFINITE } from "../../condiviso/predefiniti.generate";
import { FASI_VERIFICA } from "../../condiviso/verifiche.generate";
import { conArticolo, euro, numero, percentuale } from "../../interfaccia/formato";
import {
  confrontoCompraOAffitta,
  prezzoMassimo,
  proiezioneCashFlow,
  scenari,
  sensibilitaPrezzo,
  valutaOperazione,
} from "../../motore/analisi";
import { imuAnnua } from "../../motore/motore";
import {
  baseDaOperazione,
  cashFlowRiferimento,
  simula,
  tornado,
  type Estrazione,
} from "../../motore/rischio";
import { schedaDa as schedaImmobile, verificheInScheda } from "../immobile/modello";
import { rigaDi } from "../portafoglio/modello";

import { CAMPI, type Campo } from "./campi";
import type {
  EsitoAffitto,
  EsitoProiezione,
  EsitoRischio,
  EsitoScenari,
  Indicatore,
  Ingressi,
  PrezzoObiettivo,
  RigaObiettivo,
  SchedaDecisione,
  VerificheAperte,
} from "./tipi";

/** Quante estrazioni e da quale seme: fissi, perche' gli stessi dati diano gli stessi numeri. */
export const ESTRAZIONI = 1000;
export const SEME = 20260831;

// ---------------------------------------------------------------------------
// La bozza
// ---------------------------------------------------------------------------

export function schedaDa(immobile: Pick<Immobile, "ipotesi">): SchedaDecisione {
  const { canone_concordato_mensile: _c, reddito_altro: _r, ...propri } = leggiAnalisi(immobile.ipotesi);
  return propri;
}

/** Il documento con la bozza dentro, riletto: cio' che esce e' gia' intero e finito. */
function ipotesiCon(scheda: SchedaDecisione, immobile: Immobile) {
  const grezze = conSezioni(immobile.ipotesi, { [SEZIONE.analisi]: scheda });
  return conSezioni(immobile.ipotesi, { [SEZIONE.analisi]: schedaDa({ ipotesi: grezze }) });
}

export function versoInvio(scheda: SchedaDecisione, immobile: Immobile): ImmobileInviato {
  return { ...immobile, ipotesi: ipotesiCon(scheda, immobile) };
}

function problema(campo: Campo, valore: number): string | null {
  const dentro = Number.isFinite(valore) && valore >= campo.minimo && valore <= campo.massimo;
  if (dentro && (!campo.intero || Number.isInteger(valore))) return null;
  const scrivi = campo.percentuale ? percentuale : numero;
  const forma = campo.intero ? "un numero intero fra" : "un valore fra";
  return `${campo.etichetta}: serve ${forma} ${scrivi(campo.minimo)} e ${scrivi(campo.massimo)}.`;
}

/** Che cosa non va nella bozza, campo per campo. Vuoto se e' valida. */
export function problemi(scheda: SchedaDecisione): string[] {
  return CAMPI.map((c) => problema(c, scheda[c.chiave])).filter((p): p is string => p !== null);
}

// ---------------------------------------------------------------------------
// Gli ingressi del motore, e che cosa manca
// ---------------------------------------------------------------------------

export function ingressiDa(scheda: SchedaDecisione, immobile: Immobile): Ingressi {
  const bozza: Immobile = { ...immobile, ipotesi: ipotesiCon(scheda, immobile) };
  const operazione = leggiOperazione(bozza);
  const analisi = leggiAnalisi(bozza.ipotesi);
  const { metriche: m } = rigaDi(bozza);

  const unisci = (...elenchi: (readonly string[] | null)[]) => [
    ...new Set(elenchi.flatMap((e) => e ?? [])),
  ];
  // L'IMU senza rendita risulterebbe zero. A chi ci abita di norma lo e' davvero, ma non nelle
  // categorie di lusso: se sia dovuta lo dice il motore, provato con una rendita qualunque.
  const imuDovuta =
    imuAnnua(1000, operazione.gestione.aliquota_imu, immobile.categoria, analisi.abitazione_principale) > 0;
  const senzaImu = imuDovuta && immobile.rendita_catastale <= 0;
  return {
    operazione,
    analisi,
    manca: {
      lordo: unisci(m.rendimentoLordo.manca),
      netto: unisci(m.rendimentoNetto.manca),
      flusso: unisci(m.cashFlowAnnuo.manca),
      tutto: unisci(m.rendimentoNetto.manca, m.cashFlowAnnuo.manca),
      possesso: unisci(m.costoTotale.manca, m.rataMensile.manca, senzaImu ? ["rendita catastale"] : null),
    },
  };
}

function eBreve({ operazione }: Ingressi): boolean {
  return operazione.gestione.regime.startsWith("breve");
}

/** Le ipotesi che non stanno insieme. Il motore le calcola lo stesso, quindi va detto qui. */
export function avvisiIndicatori({ operazione, analisi }: Ingressi): string[] {
  const { conto } = valutaOperazione(operazione, analisi);
  const avvisi: string[] = [];
  if (analisi.abitazione_principale && conto.canonePotenziale > 0) {
    avvisi.push(
      "Hai dichiarato insieme un canone e l'abitazione principale: i numeri sommano un affitto e una detrazione che di norma non stanno insieme. Tieni la destinazione vera.",
    );
  }
  if (operazione.gestione.regime.startsWith("cedolare") && analisi.indicizzazione_canone > 0) {
    avvisi.push(
      `Il regime scelto è la cedolare secca, che esclude l'aggiornamento del canone, ma l'indicizzazione è ${conArticolo("al", analisi.indicizzazione_canone)}: TIR, VAN, multiplo e proiezione fanno crescere il canone lo stesso e risultano troppo alti.`,
    );
  }
  return avvisi;
}

// ---------------------------------------------------------------------------
// Gli indicatori
// ---------------------------------------------------------------------------

const SENZA_CAPITALE = "non calcolabile: il mutuo copre tutto il costo";

/** La frase al posto del numero, o vuota se il numero si puo' mostrare. */
function perche(manca: readonly string[], ...altri: (string | false)[]): string {
  if (manca.length) return `manca: ${manca.join(", ")}`;
  return altri.find((a): a is string => a !== false) ?? "";
}

export function indicatori(ingressi: Ingressi): Indicatore[] {
  const { operazione, analisi, manca } = ingressi;
  const { costo, metriche: m } = valutaOperazione(operazione, analisi);
  const p = proiezioneCashFlow(operazione, analisi);
  const senzaMutuo = operazione.finanziamento.importo <= 0;
  // Con un esborso nullo o negativo un rapporto sul capitale proprio divide per niente.
  const senzaCapitale = costo.esborsoIniziale <= 0 && SENZA_CAPITALE;
  const verso = (v: number) => (v < 0 ? "negativo" : v > 0 ? "positivo" : undefined);

  const voci: (Omit<Indicatore, "valore"> & { valore: number })[] = [
    {
      nome: "Rendimento lordo",
      forma: "percentuale",
      valore: m.rendimentoLordo,
      motivo: perche(manca.lordo),
      significato:
        "Canone annuo sul prezzo. È il numero degli annunci: ignora sfitto, costi, imposte e spese d'acquisto.",
    },
    {
      nome: "Rendimento netto",
      forma: "percentuale",
      valore: m.rendimentoNetto,
      motivo: perche(manca.netto),
      significato: `Quanto resta dopo costi e imposte, sul costo totale. L'obiettivo dichiarato è ${percentuale(analisi.rendimento_obiettivo)}.`,
    },
    {
      nome: "Cap rate",
      forma: "percentuale",
      valore: m.capRate,
      motivo: perche(manca.netto),
      significato:
        "Reddito operativo sul costo totale, prima dell'imposta sul canone e della rata: serve a confrontare immobili con regimi e mutui diversi. Dentro restano l'IMU e le spese iniziali del mutuo.",
    },
    {
      nome: "Flusso di cassa annuo",
      forma: "euro",
      valore: m.cashFlowAnnuo,
      motivo: perche(manca.flusso),
      segno: verso(m.cashFlowAnnuo),
      significato: "Che cosa resta in tasca il primo anno, pagata anche la rata. Negativo vuol dire che ci metti tu.",
    },
    {
      nome: "Cash on cash",
      forma: "percentuale",
      valore: m.cashOnCash,
      motivo: perche(manca.tutto, senzaCapitale),
      segno: verso(m.cashOnCash),
      significato: "Il flusso di cassa annuo sul denaro tuo messo all'inizio.",
    },
    {
      nome: "Copertura della rata (DSCR)",
      forma: "volte",
      valore: m.dscr,
      motivo: perche(manca.flusso, senzaMutuo && "senza mutuo"),
      segno: m.dscr < 1 ? "negativo" : undefined,
      significato: "Quante volte il reddito operativo copre la rata. Sotto 1 non la copre.",
    },
    {
      nome: "Rientro dell'esborso",
      forma: "anni",
      valore: m.paybackAnni,
      motivo: perche(
        manca.tutto,
        senzaCapitale,
        m.cashFlowAnnuo <= 0 && "non rientra: il flusso di cassa non è positivo",
      ),
      significato: "Anni per riavere l'esborso con il solo flusso di cassa del primo anno, senza vendere.",
    },
    {
      nome: "Tasso interno di rendimento (TIR)",
      forma: "percentuale",
      valore: p.tir ?? NaN,
      motivo: perche(manca.tutto, senzaCapitale, p.tir === null && "non calcolabile"),
      significato: `Rendimento annuo composto, vendita compresa. Il portafoglio alternativo dichiarato rende ${percentuale(analisi.rendimento_portafoglio)} lordo, con rischi diversi.`,
    },
    {
      nome: "Valore attuale netto (VAN)",
      forma: "euro",
      valore: p.van,
      motivo: perche(manca.tutto),
      segno: verso(p.van),
      significato: `Quanto vale oggi l'operazione in più di un impiego ${conArticolo("al", analisi.tasso_sconto)} annuo. Sotto zero rende meno di quello.`,
    },
    {
      nome: "Multiplo del capitale",
      forma: "volte",
      valore: p.multiplo,
      motivo: perche(manca.tutto, senzaCapitale),
      significato: "Quanti euro tornano per ogni euro messo all'inizio, vendita compresa. A 1 si è ripreso quanto messo.",
    },
  ];

  return voci.map((v) => {
    if (v.motivo) return { ...v, valore: null, segno: undefined };
    if (!Number.isFinite(v.valore)) return { ...v, valore: null, segno: undefined, motivo: "non calcolabile" };
    return v;
  });
}

// ---------------------------------------------------------------------------
// Prezzo, scenari, proiezione
// ---------------------------------------------------------------------------

export function prezzoObiettivo({ operazione, analisi }: Ingressi): PrezzoObiettivo {
  const m = prezzoMassimo(operazione, analisi);
  const attuale = operazione.immobile.prezzo;
  let motivo = "";
  if (!m.raggiungibile || m.prezzo === null) {
    motivo = `Con questi ricavi e questi costi nessun prezzo raggiunge ${conArticolo("il", m.rendimentoObiettivo)} netto: non c'è uno sconto che basti.`;
  } else if (Math.abs(m.scartoVerifica ?? 0) > 1e-6) {
    // Il motore rivaluta l'operazione al prezzo trovato: se non torna, il prezzo non va mostrato.
    motivo = "Il prezzo trovato non supera la verifica di calcolo, quindi non viene mostrato.";
  }
  const prezzo = motivo ? null : m.prezzo;
  const scarto = prezzo === null ? 0 : prezzo - attuale;
  return {
    obiettivo: m.rendimentoObiettivo,
    prezzo,
    motivo,
    scarto,
    scartoSulPrezzo: attuale > 0 ? scarto / attuale : 0,
    avviso:
      prezzo !== null && prezzo < operazione.finanziamento.importo
        ? `Il prezzo massimo è più basso del mutuo dichiarato, ${euro(operazione.finanziamento.importo)}: a quel prezzo l'importo va ridotto, e i numeri vanno rifatti.`
        : "",
  };
}

export function righePrezzo({ operazione, analisi }: Ingressi): RigaObiettivo[] {
  return sensibilitaPrezzo(operazione, analisi, VARIAZIONI_PREZZO_PREDEFINITE).map((r) => ({
    ...r,
    // La tolleranza serve al prezzo massimo stesso, che torna sull'obiettivo a meno di un resto.
    raggiunto: r.rendimentoNetto >= analisi.rendimento_obiettivo - 1e-9,
  }));
}

/** I tre scenari. Un tasso fisso e' gia' bloccato, e muoverlo descriverebbe un altro mutuo. */
export function treScenari(ingressi: Ingressi): EsitoScenari {
  const { operazione, analisi } = ingressi;
  const tassoFermo = operazione.finanziamento.tipo === "fisso";
  const ipotesi = tassoFermo
    ? SCENARI_PREDEFINITI.map((s) => ({ ...s, variazione_tasso: 0 }))
    : SCENARI_PREDEFINITI;
  const righe = scenari(operazione, analisi, ipotesi);
  const [peggiore, base, migliore] = righe;
  // Gli scenari hanno valori propri e non scarti dalla base: chi parte da ipotesi gia' estreme
  // leggerebbe "pessimistico" sopra un numero migliore del suo.
  const supera = (a: typeof base, b: typeof base) =>
    a.cashFlow > b.cashFlow + 0.01 || a.patrimonioNetto > b.patrimonioNetto + 0.01;
  const fuoriOrdine = supera(peggiore, base) || supera(base, migliore);
  return {
    righe,
    tassoFermo,
    senzaMutuo: operazione.finanziamento.importo <= 0,
    conOccupazione: !eBreve(ingressi),
    avviso: fuoriOrdine
      ? "Le tue ipotesi sono già oltre quelle di uno scenario, che usa valori fissi e non scarti dai tuoi: in almeno una colonna il pessimistico è migliore del tuo caso, o l'ottimistico peggiore."
      : "",
  };
}

export function proiezione({ operazione, analisi }: Ingressi): EsitoProiezione {
  const p = proiezioneCashFlow(operazione, analisi);
  // Senza esborso il cumulato parte gia' sopra zero, e il motore risponderebbe "anno 1".
  const senzaCapitale = p.anni[0].cashFlowCumulato >= 0;
  return {
    ...p,
    conDetrazione: p.anni.some((a) => a.detrazione > 0),
    rientro: senzaCapitale
      ? SENZA_CAPITALE
      : p.annoRientro === null
        ? `non entro ${analisi.orizzonte_anni === 1 ? "un anno" : `${analisi.orizzonte_anni} anni`}`
        : String(p.annoRientro),
  };
}

// ---------------------------------------------------------------------------
// Rischio
// ---------------------------------------------------------------------------

function avvisiRischio(ingressi: Ingressi): string[] {
  const { finanziamento: mutuo } = ingressi.operazione;
  const { vol_tasso } = ingressi.analisi;
  const avvisi: string[] = [];
  if (eBreve(ingressi)) {
    avvisi.push(
      "Il regime scelto è una locazione breve, ma l'incertezza sullo sfitto e la morosità grave di questa simulazione sono pensate per la locazione lunga: qui descrivono male il rischio di stagione e di occupazione, e i risultati vanno letti come indicativi.",
    );
  }
  if (mutuo.importo > 0 && mutuo.tipo === "fisso" && vol_tasso > 0) {
    avvisi.push(
      "Il mutuo è a tasso fisso ma l'incertezza sul tasso non è zero: la simulazione lo fa variare lo stesso. Ha senso solo finché il tasso non è bloccato.",
    );
  }
  if (mutuo.importo > 0 && mutuo.tipo !== "fisso" && vol_tasso === 0) {
    avvisi.push(
      "Il mutuo non è a tasso fisso ma l'incertezza sul tasso è zero: la simulazione lo tiene fermo, e il rischio di un rialzo qui non c'è.",
    );
  }
  return avvisi;
}

/** La simulazione e il tornado, o null se manca un dato. E' il calcolo pesante dell'area. */
export function rischioDi(ingressi: Ingressi, estrazioni: readonly Estrazione[]): EsitoRischio | null {
  if (ingressi.manca.tutto.length) return null;
  const base = baseDaOperazione(ingressi.operazione, ingressi.analisi);
  return {
    base,
    sintesi: simula(base, ingressi.analisi, estrazioni),
    // Chi non sposta niente, come il tasso quando non c'e' un mutuo, non e' una leva.
    voci: tornado(base)
      .filter((v) => v.ampiezza > 0)
      .sort((a, b) => b.ampiezza - a.ampiezza),
    centro: cashFlowRiferimento(base),
    conCapitale: base.esborso > 0,
    avvisi: avvisiRischio(ingressi),
  };
}

// ---------------------------------------------------------------------------
// Comprare o restare in affitto
// ---------------------------------------------------------------------------

/** I due patrimoni a fine orizzonte, o null se il canone alternativo non e' dichiarato. */
export function compraOAffitta({ operazione, analisi }: Ingressi): EsitoAffitto | null {
  if (analisi.canone_alternativo_mensile <= 0) return null;
  const avvisi: string[] = [];
  if (!analisi.abitazione_principale) {
    avvisi.push(
      "Questo confronto riguarda la casa in cui si abita, e l'abitazione principale non è dichiarata: i costi comprendono l'IMU e la detrazione degli interessi non è contata.",
    );
  }
  if (operazione.finanziamento.importo <= 0) {
    avvisi.push(
      "Senza mutuo la domanda diventa un'altra, cioè immobilizzare il capitale o investirlo: per quella si guarda il TIR accanto al rendimento del portafoglio.",
    );
  }
  return { ...confrontoCompraOAffitta(operazione, analisi), avvisi };
}

// ---------------------------------------------------------------------------
// Verifiche
// ---------------------------------------------------------------------------

export function verificheAperte(immobile: Immobile): VerificheAperte {
  const aperte = verificheInScheda(schedaImmobile(immobile)).filter(
    (v) => v.stato === "da fare" || v.stato === "in corso",
  );
  const perFase = FASI_VERIFICA.map((fase) => ({
    fase: fase as string,
    aperte: aperte.filter((v) => v.fase === fase).length,
  })).filter((f) => f.aperte > 0);
  const perAffittare = aperte.filter((v) => v.fase === "Se si affitta").length;
  return { primaDellAcquisto: aperte.length - perAffittare, perAffittare, perFase };
}
