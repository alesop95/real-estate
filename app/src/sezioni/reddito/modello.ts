// Il modello dell'area della messa a reddito: quale regime conviene, e che cosa resta in tasca.
//
// Nessun numero si calcola qui: vengono tutti da `confrontoRegimi` e `valutaOperazione`, che sono
// le stesse funzioni delle altre aree. Di proprio questo modulo ha due cose.
//
// La prima e' la coppia di canoni. Il motore legge `canone_mensile` come il canone della forma
// scelta, quindi passare dal libero al concordato cambiando il solo regime applicherebbe al
// concordato il canone libero: un numero plausibile e diverso da quello della riga appena scelta.
// La scheda tiene percio' i due canoni separati e consegna quello giusto. Il canone libero, che con
// un regime concordato non avrebbe un campo suo, si conserva in `canone_libero_mensile` accanto alla
// gestione, e con lui il segno che dice se uno dei due e' una copia: il motore non li legge.
//
// La seconda e' dire che cosa manca. Senza prezzo la manutenzione vale zero, senza rendita vale
// zero l'IMU, e l'immobile sembrerebbe rendere di piu' proprio perche' se ne sa di meno. Le
// condizioni sono le stesse con cui il portafoglio tace.

import type { Immobile, ImmobileInviato } from "../../condiviso/immobile";
import {
  conSezioni,
  entro,
  leggiAnalisi,
  leggiCanoni,
  leggiGestione,
  leggiOperazione,
  MASSIMI as MASSIMI_IPOTESI,
  SEZIONE,
} from "../../condiviso/ipotesi";
import { confrontoRegimi, valutaOperazione } from "../../motore/analisi";
import type { IpotesiAnalisi, Operazione, Regime, RigaRegime, Valutazione } from "../../motore/tipi";

import type {
  CampoGestione,
  CampoScheda,
  EsitoReddito,
  RigaConfronto,
  RigaConto,
  SchedaReddito,
} from "./tipi";

export const NOMI_REGIME: Readonly<Record<Regime, string>> = {
  cedolare_libero: "Cedolare secca, canone libero",
  cedolare_concordato: "Cedolare secca, canone concordato",
  irpef_ordinario: "IRPEF ordinaria, canone libero",
  irpef_concordato: "IRPEF ordinaria, canone concordato",
  breve_prima_unita: "Locazione breve, prima unità",
  breve_altre_unita: "Locazione breve, seconda unità",
};

/** Il massimo di ogni campo. Oltre, un canone diventa negativo senza che niente fallisca. */
export const MASSIMI: Readonly<Record<CampoGestione | CampoScheda, number>> = {
  ...MASSIMI_IPOTESI.gestione,
  canone_libero: MASSIMI_IPOTESI.gestione.canone_libero_mensile,
  canone_concordato: MASSIMI_IPOTESI.analisi.canone_concordato_mensile,
  reddito_altro: MASSIMI_IPOTESI.analisi.reddito_altro,
};

const eBreve = (regime: Regime) => regime.startsWith("breve");
const eConcordato = (regime: Regime) => regime.includes("concordato");

// ---------------------------------------------------------------------------
// Lettura e scrittura
// ---------------------------------------------------------------------------

export function schedaDa(immobile: Immobile): SchedaReddito {
  const { canone_mensile, ...gestione } = leggiGestione(immobile.ipotesi);
  const analisi = leggiAnalisi(immobile.ipotesi);
  const canoni = leggiCanoni(immobile.ipotesi);
  const concordato = eConcordato(gestione.regime);
  return {
    gestione,
    // Comanda sempre il canone che il motore usa: la copia vale solo dove quello non dice nulla.
    canone_libero: concordato ? canoni.canone_libero_mensile : canone_mensile,
    canone_concordato: concordato ? canone_mensile : analisi.canone_concordato_mensile,
    ripreso: canoni.canone_ripreso,
    reddito_altro: analisi.reddito_altro,
  };
}

/** Le colonne dell'immobile si ricopiano tali e quali: quest'area non le governa. */
export function versoInvio(scheda: SchedaReddito, immobile: Immobile): ImmobileInviato {
  const { gestione, canone_libero, canone_concordato, ripreso, reddito_altro } = scheda;
  return {
    ...immobile,
    ipotesi: conSezioni(immobile.ipotesi, {
      [SEZIONE.gestione]: {
        ...gestione,
        canone_mensile: eConcordato(gestione.regime) ? canone_concordato : canone_libero,
        canone_libero_mensile: canone_libero,
        canone_ripreso: ripreso,
      },
      // Due campi soli: il resto delle ipotesi sul futuro e' dell'area della decisione.
      [SEZIONE.analisi]: { canone_concordato_mensile: canone_concordato, reddito_altro },
    }),
  };
}

/** Un `NaN` si conserva: e' una percentuale che non si legge, e uno zero sarebbe inventato. */
export function conGestione(scheda: SchedaReddito, campo: CampoGestione, valore: number): SchedaReddito {
  const nuovo = Number.isNaN(valore) ? valore : entro(valore, MASSIMI[campo]);
  return { ...scheda, gestione: { ...scheda.gestione, [campo]: nuovo } };
}

export function conCampo(scheda: SchedaReddito, campo: CampoScheda, valore: number): SchedaReddito {
  // Un canone scritto a mano e' dichiarato, anche se prima era una copia.
  const ripreso = campo === scheda.ripreso ? null : scheda.ripreso;
  return { ...scheda, ripreso, [campo]: entro(valore, MASSIMI[campo]) };
}

/**
 * Sceglie un regime, in modo che il conto economico dia il numero che la sua riga mostrava.
 *
 * Una riga a canone presunto usa il canone dell'altra forma. Sceglierla lo riporta nel campo che
 * le mancava, dove si vede e si corregge: lasciarlo vuoto farebbe sparire il numero al clic.
 * Lasciata quella forma la copia si toglie, altrimenti il solo provare un regime lascerebbe
 * scritto, e non piu' etichettato come presunto, un canone che nessuno ha dichiarato.
 */
export function conRegime(scheda: SchedaReddito, regime: Regime): SchedaReddito {
  if (regime === scheda.gestione.regime) return scheda;
  const esito = { ...scheda, gestione: { ...scheda.gestione, regime } };
  const usato = eBreve(regime) ? null : eConcordato(regime) ? "canone_concordato" : "canone_libero";
  if (esito.ripreso && esito.ripreso !== usato) {
    esito[esito.ripreso] = 0;
    esito.ripreso = null;
  }
  if (usato && esito[usato] === 0) {
    esito[usato] = esito[usato === "canone_libero" ? "canone_concordato" : "canone_libero"];
    if (esito[usato] > 0) esito.ripreso = usato;
  }
  return esito;
}

// ---------------------------------------------------------------------------
// L'esito
// ---------------------------------------------------------------------------

/**
 * Le sei righe del motore, con entrambi i canoni quando sono dichiarati entrambi.
 *
 * Con un regime concordato il motore non ha dove leggere il canone libero e lo presume. Avendolo,
 * gli si chiede lo stesso confronto dal lato del libero e si riporta la scelta sulla riga giusta:
 * la graduatoria resta cosi' la stessa qualunque regime si scelga.
 */
function righeDelMotore(scheda: SchedaReddito, operazione: Operazione, analisi: IpotesiAnalisi): RigaRegime[] {
  const { regime } = operazione.gestione;
  const { canone_libero: libero, canone_concordato: concordato } = scheda;
  if (!eConcordato(regime) || libero <= 0) return confrontoRegimi(operazione, analisi).righe;
  if (concordato > 0) {
    const gestione = { ...operazione.gestione, regime: "cedolare_libero" as const, canone_mensile: libero };
    return confrontoRegimi({ ...operazione, gestione }, analisi).righe.map((r) => ({
      ...r,
      scelto: r.regime === regime,
    }));
  }
  // Qui il canone libero c'e': dirlo non dichiarato, come farebbe il motore, sarebbe falso.
  return confrontoRegimi(operazione, analisi).righe.map((r) =>
    eBreve(r.regime) || eConcordato(r.regime)
      ? r
      : { ...r, motivo: "in attesa del canone concordato, da cui parte il regime scelto" },
  );
}

function contoRigaPerRiga(v: Valutazione, breve: boolean, conRata: boolean): RigaConto[] {
  const c = v.conto;
  const voce = (nome: string, importo: number, origine: string): RigaConto => ({
    voce: nome,
    importo,
    origine,
    totale: false,
  });
  const totale = (nome: string, importo: number): RigaConto => ({
    voce: nome,
    importo,
    origine: "",
    totale: true,
  });
  // 0 - x e non -x, che di un costo nullo farebbe uno zero negativo, scritto "-0".
  const meno = (importo: number) => 0 - importo;
  const righe = [
    voce(breve ? "Ricavi lordi potenziali" : "Canone potenziale", c.canonePotenziale, "qui"),
    // Sulla breve l'occupazione sta gia' nei ricavi dichiarati: due righe a zero direbbero che
    // sfitto e morosita' non esistono, e non che sono contati altrove.
    ...(breve
      ? []
      : [voce("Sfitto", meno(c.perditaSfitto), "qui"), voce("Morosità", meno(c.perditaMorosita), "qui")]),
    totale("Ricavo effettivo", c.canoneEffettivo),
    voce("Condominio a carico del proprietario", meno(c.condominio), "qui"),
    voce("Manutenzione ordinaria", meno(c.manutenzione), "qui la quota, prezzo in Immobile"),
    voce("Assicurazione", meno(c.assicurazione), "qui"),
    voce("IMU", meno(c.imu), "qui l'aliquota, rendita in Immobile"),
    voce(breve ? "Gestione e costi variabili" : "Gestione", meno(c.gestione), "qui"),
    voce("Ristrutturazione periodica, quota annua", meno(c.ristrutturazione), "modello, sul prezzo in Immobile"),
    totale("Reddito operativo netto", c.noi),
    voce("Imposta sul canone", meno(c.imposta), "regime scelto qui"),
    totale("Utile netto", c.utileNetto),
  ];
  if (!conRata) return righe;
  return [
    ...righe,
    voce("Rate del mutuo", meno(v.rataAnnua), "Costo dell'operazione e Finanziamento"),
    totale("Cash flow dopo la rata", v.metriche.cashFlowAnnuo),
  ];
}

export function esitoReddito(scheda: SchedaReddito, immobile: Immobile): EsitoReddito {
  // Si passa dalla forma che si salvera': la bozza non puo' cosi' mostrare un numero diverso da
  // quello che le altre aree mostreranno dopo il salvataggio.
  const inviato = versoInvio(scheda, immobile);
  const operazione = leggiOperazione(inviato);
  const analisi = leggiAnalisi(inviato.ipotesi);
  const { gestione, finanziamento, acquirente } = operazione;

  const senzaRendita = immobile.rendita_catastale <= 0;
  const manca: string[] = [];
  if (immobile.prezzo <= 0) manca.push("il prezzo");
  if (senzaRendita && gestione.aliquota_imu > 0) {
    manca.push("la rendita catastale, senza la quale l'IMU risulterebbe zero");
  }
  const mancaCashFlow =
    finanziamento.importo > 0 && finanziamento.durata_anni <= 0
      ? "la durata del mutuo, che si scrive nell'area Finanziamento"
      : null;
  const mancaRendimentoNetto =
    senzaRendita && acquirente.prezzo_valore && !operazione.immobile.venditore_impresa
      ? "la rendita catastale, che si scrive nell'area Immobile e da cui dipendono le imposte d'acquisto"
      : null;

  const illeggibile = Object.values(scheda.gestione).some(Number.isNaN);

  const vuoto: EsitoReddito = {
    manca,
    illeggibile,
    righe: [],
    confrontabili: 0,
    scelta: null,
    migliore: null,
    conto: [],
    mancaCashFlow,
    mancaRendimentoNetto,
    canoneDaDichiarare: null,
    canoniUguali: scheda.canone_libero > 0 && scheda.canone_libero === scheda.canone_concordato,
    canoneRipreso: scheda.ripreso && (scheda.ripreso === "canone_libero" ? "libero" : "concordato"),
  };
  if (manca.length || illeggibile) return vuoto;

  const righe = righeDelMotore(scheda, operazione, analisi).map((r): RigaConfronto => {
    const se = (valore: number, bloccato: string | null = null) =>
      r.confrontabile && !bloccato && Number.isFinite(valore) ? valore : null;
    return {
      regime: r.regime,
      nome: NOMI_REGIME[r.regime],
      scelto: r.scelto,
      posizione: r.posizione,
      motivo: r.motivo,
      canonePresunto: r.canonePresunto,
      utileNetto: se(r.conto.utileNetto),
      cashFlow: se(r.cashFlow, mancaCashFlow),
      rendimentoLordo: se(r.rendimentoLordo),
      rendimentoNetto: se(r.rendimentoNetto, mancaRendimentoNetto),
    };
  });
  const scelta = righe.find((r) => r.scelto) ?? null;
  const prima = righe[0];
  const presunta = righe.find((r) => r.canonePresunto);
  const differenza = (prima.utileNetto ?? 0) - (scelta?.utileNetto ?? 0);

  return {
    ...vuoto,
    righe,
    confrontabili: righe.filter((r) => r.posizione !== null).length,
    scelta,
    // A pari utile non c'e' un regime migliore da segnalare, e sotto il mezzo euro il vantaggio
    // si leggerebbe "0 euro in piu'".
    migliore:
      scelta?.utileNetto != null && differenza >= 0.5
        ? { nome: prima.nome, differenza, canonePresunto: prima.canonePresunto }
        : null,
    conto:
      scelta?.posizione != null
        ? contoRigaPerRiga(valutaOperazione(operazione, analisi), eBreve(gestione.regime), !mancaCashFlow)
        : [],
    canoneDaDichiarare: presunta ? (eConcordato(presunta.regime) ? "concordato" : "libero") : null,
  };
}

// ---------------------------------------------------------------------------
// Che cosa i numeri non dicono
// ---------------------------------------------------------------------------

/** I limiti del regime scelto, da docs/fiscalita-locazione.md, dal piu' generale al piu' specifico. */
export function limiti(regime: Regime): string[] {
  const note = [
    eBreve(regime)
      ? "La locazione breve non è un investimento passivo, è un'attività: ospiti, pulizie e problemi richiedono presenza, e il costo del proprio lavoro qui non è contato."
      : "Il lavoro proprio non è contato: registrare i contratti, seguire le assemblee, rincorrere le manutenzioni.",
  ];
  if (eBreve(regime)) {
    note.push(
      "Il ricavo lordo non è un canone contrattuale ma una tariffa per un tasso di occupazione: va costruito sui dati della zona e non sul picco stagionale.",
      "Dal 2026 il regime vale fino a due unità: dalla terza scatta la presunzione di attività d'impresa, con partita IVA, e questi conti non valgono più.",
      "Restano fuori il codice identificativo nazionale, la comunicazione degli alloggiati e i dispositivi di sicurezza. L'imposta di soggiorno, dove il Comune l'ha istituita, è denaro di terzi, ma ne risponde il proprietario se non la riversa.",
    );
    return note;
  }
  note.push(
    "Sfitto e morosità sono medie annue. Un inquilino che smette di pagare non costa la media: i tempi dello sfratto si misurano in anni, e intanto le spese continuano a uscire.",
  );
  if (regime.startsWith("cedolare")) {
    note.push(
      "Con la cedolare secca si rinuncia all'aggiornamento ISTAT del canone per tutta la durata dell'opzione: il canone di oggi, fra otto anni, varrà meno.",
    );
  } else {
    note.push(
      "In IRPEF i canoni non incassati possono restare imponibili finché la morosità non è accertata nelle forme di legge, mentre qui l'imposta si calcola sul solo incassato.",
    );
  }
  if (eConcordato(regime)) {
    note.push(
      "Il canone concordato lo fissa l'accordo territoriale del Comune e serve l'attestazione di un'associazione firmataria: senza, i benefici fiscali decadono, compreso lo sconto sull'IMU.",
    );
  }
  return note;
}
