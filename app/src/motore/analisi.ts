// Regimi, proiezione, confronto con l'affitto, prezzo massimo, sensibilita' e scenari, porto di src/immobiliare/calcoli.py.
//
// Ogni funzione prende la stessa coppia, l'operazione e le ipotesi sul futuro, e quando deve
// cambiare un ingresso rivaluta l'operazione intera invece di correggere il risultato con una
// proporzione: e' il modo di non reintrodurre l'approssimazione che ADR-016 ha isolato.
// Valgono le regole di motore.ts su riferimento, ordine delle operazioni e parametri.

import {
  aliquotaTrasferimento,
  contoEconomico,
  costoOperazione,
  detrazioneInteressi,
  imuAnnua,
  interessiPerAnno,
  metriche,
  pianoAmmortamento,
  plusvalenzaSuRivendita,
  rataFrancese,
  tir,
  van,
} from "./motore";
import { costi as costiP, finanza, imposteTrasferimento, REGIMI } from "./parametri.generati";
import type {
  AnnoProiezione,
  ConfrontoRegimi,
  EsitoConfronto,
  EsitoScenarioPrevisto,
  IpotesiAnalisi,
  IpotesiScenario,
  Operazione,
  PrezzoMassimo,
  Proiezione,
  RataAmmortamento,
  RigaPrezzo,
  RigaRegime,
  Valutazione,
} from "./tipi";

/** Costo, conto economico, rata e indicatori, comprese le voci di trattativa dichiarate. */
export function valutaOperazione(
  operazione: Operazione,
  analisi: Pick<IpotesiAnalisi, "reddito_altro">,
): Valutazione {
  const { immobile, acquirente, finanziamento: f, gestione, costi } = operazione;
  const costo = costoOperazione(
    immobile,
    acquirente,
    f,
    costi.provvigione_aliquota,
    costi.notaio_compravendita,
    costi.altri_costi,
  );
  const conto = contoEconomico(immobile, gestione, analisi.reddito_altro);
  const rataMensile = rataFrancese(f.importo, f.tasso_annuo, f.durata_anni);
  const rataAnnua = rataMensile * 12;
  return { costo, conto, rataMensile, rataAnnua, metriche: metriche(costo, conto, rataAnnua) };
}

function aPrezzo(operazione: Operazione, prezzo: number): Operazione {
  return { ...operazione, immobile: { ...operazione.immobile, prezzo } };
}

/** Debito dopo un numero intero di anni. Un piano vuoto non ha rimborsato nulla. */
export function debitoDopoAnni(piano: readonly RataAmmortamento[], importo: number, anni: number): number {
  const ratePagate = Math.min(anni * 12, piano.length);
  return ratePagate > 0 ? piano[ratePagate - 1].debitoResiduo : importo;
}

/**
 * Lo stesso immobile sotto tutti e sei i regimi, ordinato per utile netto.
 *
 * Il canone della gestione appartiene alla forma del regime scelto, cosi' che la riga scelta
 * coincida col conto economico dell'immobile; una riga che deve usare il canone dell'altra
 * forma lo dichiara in `canonePresunto`. Un regime senza ricavi dichiarati non e' in perdita:
 * resta in fondo, senza posizione e con il motivo.
 */
export function confrontoRegimi(operazione: Operazione, analisi: IpotesiAnalisi): ConfrontoRegimi {
  const sceltoConcordato = operazione.gestione.regime.includes("concordato");
  const ordinabili: RigaRegime[] = [];
  const altre: RigaRegime[] = [];
  for (const regime of REGIMI) {
    const breve = regime.startsWith("breve");
    const concordato = regime.includes("concordato");
    let canone = operazione.gestione.canone_mensile;
    let presunto = false;
    if (!breve && concordato !== sceltoConcordato) {
      presunto = true;
      if (concordato && analisi.canone_concordato_mensile > 0) {
        canone = analisi.canone_concordato_mensile;
        presunto = false;
      }
    }
    const gestione = { ...operazione.gestione, regime, canone_mensile: canone };
    const v = valutaOperazione({ ...operazione, gestione }, analisi);
    const confrontabile = v.conto.canonePotenziale > 0;
    let motivo = "";
    if (!confrontabile) {
      motivo = breve ? "ricavi da locazione breve non dichiarati" : "canone mensile non dichiarato";
    }
    (confrontabile ? ordinabili : altre).push({
      regime,
      scelto: regime === operazione.gestione.regime,
      confrontabile,
      motivo,
      canonePresunto: presunto && confrontabile,
      posizione: null,
      conto: v.conto,
      cashFlow: v.metriche.cashFlowAnnuo,
      rendimentoLordo: v.metriche.rendimentoLordo,
      rendimentoNetto: v.metriche.rendimentoNetto,
    });
  }

  ordinabili.sort((a, b) => b.conto.utileNetto - a.conto.utileNetto);
  ordinabili.forEach((riga, indice) => {
    riga.posizione = indice + 1;
  });
  return {
    righe: [...ordinabili, ...altre],
    confrontabili: ordinabili.length,
    migliore: ordinabili.length ? ordinabili[0].regime : null,
  };
}

/**
 * Il flusso di cassa anno per anno, con la vendita all'ultimo.
 *
 * I ricavi e la loro imposta seguono l'indicizzazione del canone, i costi l'inflazione, e la
 * rata si ferma quando finisce il mutuo.
 */
export function proiezioneCashFlow(operazione: Operazione, analisi: IpotesiAnalisi): Proiezione {
  const v = valutaOperazione(operazione, analisi);
  const f = operazione.finanziamento;
  const prezzo = operazione.immobile.prezzo;
  const esborso = v.costo.esborsoIniziale;
  const piano = pianoAmmortamento(f.importo, f.tasso_annuo, f.durata_anni);
  const interessi = interessiPerAnno(piano);

  let cumulato = -esborso;
  const anni: AnnoProiezione[] = [
    {
      anno: 0,
      ricavoLordo: 0,
      ricavoEffettivo: 0,
      costiOperativi: 0,
      imposta: 0,
      rata: 0,
      detrazione: 0,
      cashFlow: 0,
      cashFlowCumulato: cumulato,
      valoreImmobile: prezzo,
      debitoResiduo: f.importo,
      patrimonioNetto: prezzo - f.importo,
      flusso: -esborso,
    },
  ];
  const flussi = [-esborso];
  let cassa = 0;
  let incasso = 0;
  let impostaPlusvalenza = 0;
  let annoRientro: number | null = null;
  for (let anno = 1; anno <= analisi.orizzonte_anni; anno += 1) {
    const crescitaCanone = Math.pow(1 + analisi.indicizzazione_canone, anno - 1);
    const crescitaCosti = Math.pow(1 + analisi.inflazione, anno - 1);
    const effettivo = v.conto.canoneEffettivo * crescitaCanone;
    const costi = v.conto.costiOperativi * crescitaCosti;
    const imposta = v.conto.imposta * crescitaCanone;
    const rata = anno <= f.durata_anni ? v.rataAnnua : 0;
    const detrazione = detrazioneInteressi(
      interessi.get(anno) ?? 0,
      operazione.acquirente.quota,
      analisi.abitazione_principale,
    );
    const cashFlow = effettivo - costi - imposta - rata + detrazione;
    cassa += cashFlow;
    cumulato += cashFlow;
    if (annoRientro === null && cumulato >= 0) annoRientro = anno;
    const valore = prezzo * Math.pow(1 + analisi.rivalutazione_immobile, anno);
    const debito = debitoDopoAnni(piano, f.importo, anno);
    let flusso = cashFlow;
    if (anno === analisi.orizzonte_anni) {
      impostaPlusvalenza = plusvalenzaSuRivendita(
        valore,
        v.costo.costoTotale,
        anno,
        analisi.abitazione_principale,
      ).imposta;
      incasso = valore * (1 - analisi.costi_vendita) - debito - impostaPlusvalenza;
      flusso += incasso;
    }
    flussi.push(flusso);
    anni.push({
      anno,
      ricavoLordo: v.conto.canonePotenziale * crescitaCanone,
      ricavoEffettivo: effettivo,
      costiOperativi: costi,
      imposta,
      rata,
      detrazione,
      cashFlow,
      cashFlowCumulato: cumulato,
      valoreImmobile: valore,
      debitoResiduo: debito,
      patrimonioNetto: valore - debito,
      flusso,
    });
  }

  let somma = 0;
  for (const flusso of flussi) somma += flusso;
  return {
    anni,
    cassaCumulata: cassa,
    incassoVendita: incasso,
    impostaPlusvalenza,
    // `tir` risponde zero esatto solo quando non trova un cambio di segno.
    tir: tir(flussi) || null,
    van: van(flussi, analisi.tasso_sconto),
    multiplo: esborso > 0 ? somma / esborso + 1 : 0,
    annoRientro,
  };
}

/**
 * I costi annui di chi vive nella casa che ha comprato, rata esclusa.
 *
 * Non sono i costi operativi della locazione: il condominio e' tutto suo, la gestione affidata
 * a terzi non c'e', e l'IMU e' quella della destinazione dichiarata.
 */
export function costiDiChiAbita(
  { immobile, gestione }: Operazione,
  analisi: Pick<IpotesiAnalisi, "reddito_altro" | "abitazione_principale">,
): number {
  const conto = contoEconomico(immobile, gestione, analisi.reddito_altro);
  return (
    gestione.condominio_annuo +
    conto.manutenzione +
    conto.assicurazione +
    conto.ristrutturazione +
    imuAnnua(
      immobile.rendita_catastale,
      gestione.aliquota_imu,
      immobile.categoria,
      analisi.abitazione_principale,
    )
  );
}

/**
 * Confronta il patrimonio finale nei due scenari, a parita' di esborso.
 *
 * Chi compra immobilizza l'esborso e ogni anno paga rata e costi, meno la detrazione degli
 * interessi se ci abita; chi affitta investe lo stesso esborso e ogni anno la differenza fra
 * quelle uscite e il canone. Costi e canone crescono con l'inflazione, la rata no. L'immobile si
 * conta al netto dei costi di vendita e del debito, il portafoglio al netto dell'imposta sul
 * guadagno. E' lo stesso calcolo del foglio Confronto affitto.
 */
export function confrontoCompraOAffitta(
  operazione: Operazione,
  analisi: Pick<
    IpotesiAnalisi,
    | "orizzonte_anni"
    | "rivalutazione_immobile"
    | "inflazione"
    | "canone_alternativo_mensile"
    | "reddito_altro"
    | "costi_vendita"
    | "rendimento_portafoglio"
    | "abitazione_principale"
  >,
): EsitoConfronto {
  const f = operazione.finanziamento;
  const v = valutaOperazione(operazione, analisi);
  const piano = pianoAmmortamento(f.importo, f.tasso_annuo, f.durata_anni);
  const interessi = interessiPerAnno(piano);
  const costiProprietario = costiDiChiAbita(operazione, analisi);

  let portafoglio = v.costo.esborsoIniziale;
  let versato = v.costo.esborsoIniziale;
  for (let anno = 1; anno <= analisi.orizzonte_anni; anno += 1) {
    const crescita = Math.pow(1 + analisi.inflazione, anno - 1);
    const rata = anno <= f.durata_anni ? v.rataAnnua : 0;
    const detrazione = detrazioneInteressi(
      interessi.get(anno) ?? 0,
      operazione.acquirente.quota,
      analisi.abitazione_principale,
    );
    const canone = analisi.canone_alternativo_mensile * 12 * crescita;
    const saldo = rata + costiProprietario * crescita - detrazione - canone;
    portafoglio = portafoglio * (1 + analisi.rendimento_portafoglio) + saldo;
    versato += saldo;
  }

  const valore = operazione.immobile.prezzo * Math.pow(1 + analisi.rivalutazione_immobile, analisi.orizzonte_anni);
  const debito = debitoDopoAnni(piano, f.importo, analisi.orizzonte_anni);
  const patrimonioComprando = valore * (1 - analisi.costi_vendita) - debito;
  const guadagno = Math.max(portafoglio - versato, 0);
  const patrimonioAffittando = portafoglio - guadagno * finanza.tassazioneRenditeFinanziarie;
  const differenza = patrimonioComprando - patrimonioAffittando;
  return {
    patrimonioComprando,
    patrimonioAffittando,
    costiProprietario,
    differenza,
    convieneComprare: differenza > 0,
  };
}

/**
 * Il prezzo a cui il rendimento netto e' esattamente quello obiettivo, a mutuo fermo.
 *
 * Soluzione chiusa di ADR-016, con in piu' il tratto in cui il registro e' quello minimo di
 * legge: li' l'imposta passa fra i costi fissi e l'equazione si riscrive.
 */
export function prezzoMassimo(operazione: Operazione, analisi: IpotesiAnalisi): PrezzoMassimo {
  const t = imposteTrasferimento;
  const { immobile, acquirente } = operazione;
  const v = valutaOperazione(operazione, analisi);
  const obiettivo = analisi.rendimento_obiettivo;
  const imposte = v.costo.imposte;

  const aliquota = aliquotaTrasferimento(immobile, acquirente);
  const suValoreCatastale =
    !immobile.venditore_impresa && acquirente.prezzo_valore && immobile.rendita_catastale > 0;
  let k = operazione.costi.provvigione_aliquota * (1 + costiP.ivaSuProvvigione);
  let c =
    imposte.ipotecaria +
    imposte.catastale +
    v.costo.notaioCompravendita +
    v.costo.altriCosti +
    v.costo.notaioMutuo +
    v.costo.sostitutivaMutuo +
    v.costo.istruttoria +
    v.costo.perizia;
  if (immobile.venditore_impresa || suValoreCatastale) c += imposte.registro;
  const m =
    operazione.gestione.manutenzione_su_valore +
    costiP.ristrutturazioneSuValore / costiP.anniFraRistrutturazioni;

  const risolvi = (quota: number, fissi: number): number | null => {
    const denominatore = obiettivo * (1 + quota) + m;
    if (denominatore <= 0) return null;
    return (v.conto.utileNetto + immobile.prezzo * m - obiettivo * fissi) / denominatore;
  };

  let alMinimo = suValoreCatastale && imposte.registro === t.registroMinimo;
  let prezzo: number | null;
  if (suValoreCatastale) {
    prezzo = risolvi(k, c);
  } else {
    prezzo = risolvi(k + aliquota, c);
    if (!immobile.venditore_impresa && prezzo !== null && prezzo * aliquota < t.registroMinimo) {
      alMinimo = true;
      c += t.registroMinimo;
      prezzo = risolvi(k, c);
    } else {
      k += aliquota;
    }
  }

  const verificato =
    prezzo === null ? null : valutaOperazione(aPrezzo(operazione, prezzo), analisi).metriche.rendimentoNetto;
  return {
    rendimentoObiettivo: obiettivo,
    prezzo,
    raggiungibile: prezzo !== null && prezzo > 0,
    scartoDalPrezzo: prezzo === null ? null : prezzo - immobile.prezzo,
    costoTotaleSostenibile: obiettivo > 0 ? v.conto.utileNetto / obiettivo : null,
    quotaCostiSulPrezzo: k,
    costiFissi: c,
    costiAnnuiSulPrezzo: m,
    registroAlMinimo: alMinimo,
    rendimentoVerificato: verificato,
    scartoVerifica: verificato === null ? null : verificato - obiettivo,
  };
}

/** Rendimento e cassa al variare del prezzo, a mutuo fermo, rivalutando ogni riga per intero. */
export function sensibilitaPrezzo(
  operazione: Operazione,
  analisi: IpotesiAnalisi,
  variazioni: readonly number[],
): RigaPrezzo[] {
  return variazioni.map((variazione) => {
    const prezzo = operazione.immobile.prezzo * (1 + variazione);
    const v = valutaOperazione(aPrezzo(operazione, prezzo), analisi);
    return {
      variazione,
      prezzo,
      imposte: v.costo.imposte.totale,
      costiAccessori: v.costo.costiAccessori,
      costoTotale: v.costo.costoTotale,
      esborsoIniziale: v.costo.esborsoIniziale,
      utileNetto: v.conto.utileNetto,
      rendimentoNetto: v.metriche.rendimentoNetto,
      cashFlow: v.metriche.cashFlowAnnuo,
    };
  });
}

/**
 * La stessa operazione sotto ipotesi diverse, ciascuna rivalutata per intero.
 *
 * Vale il regime scelto. Sulla locazione breve il fattore agisce sui ricavi dichiarati, e
 * sfitto e morosita' non entrano perche' quel ricavo e' gia' quello delle notti occupate.
 */
export function scenari(
  operazione: Operazione,
  analisi: IpotesiAnalisi,
  ipotesi: readonly IpotesiScenario[],
): EsitoScenarioPrevisto[] {
  const g = operazione.gestione;
  const f = operazione.finanziamento;
  return ipotesi.map((s) => {
    const gestione = {
      ...g,
      canone_mensile: g.canone_mensile * s.fattore_canone,
      ricavi_lordi_brevi_annui: g.ricavi_lordi_brevi_annui * s.fattore_canone,
      mesi_sfitto_annui: s.mesi_sfitto ?? g.mesi_sfitto_annui,
      morosita: s.morosita ?? g.morosita,
    };
    const finanziamento = { ...f, tasso_annuo: Math.max(f.tasso_annuo + s.variazione_tasso, 0) };
    const rivalutazione = s.rivalutazione ?? analisi.rivalutazione_immobile;
    const v = valutaOperazione({ ...operazione, gestione, finanziamento }, analisi);
    const piano = pianoAmmortamento(f.importo, finanziamento.tasso_annuo, f.durata_anni);
    const valore = operazione.immobile.prezzo * Math.pow(1 + rivalutazione, analisi.orizzonte_anni);
    const debito = debitoDopoAnni(piano, f.importo, analisi.orizzonte_anni);
    return {
      nome: s.nome,
      canoneMensile: gestione.canone_mensile,
      mesiSfitto: gestione.mesi_sfitto_annui,
      morosita: gestione.morosita,
      tassoAnnuo: finanziamento.tasso_annuo,
      rivalutazione,
      ricavoEffettivo: v.conto.canoneEffettivo,
      costiOperativi: v.conto.costiOperativi,
      noi: v.conto.noi,
      imposta: v.conto.imposta,
      utileNetto: v.conto.utileNetto,
      rataAnnua: v.rataAnnua,
      cashFlow: v.metriche.cashFlowAnnuo,
      rendimentoNetto: v.metriche.rendimentoNetto,
      dscr: v.metriche.dscr,
      valoreFinale: valore,
      debitoResiduo: debito,
      patrimonioNetto: valore * (1 - analisi.costi_vendita) - debito,
    };
  });
}
