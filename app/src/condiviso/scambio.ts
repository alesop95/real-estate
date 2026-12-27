// Il documento con cui gli immobili entrano ed escono dall'applicazione.
//
// La forma e' la stessa di src/immobiliare/ponte.py, che la scrive partendo dal registro locale e
// la legge per riempire il workbook. Le due meta' parlano due linguaggi e non possono importarsi:
// una prova di questa cartella rilegge percio' le costanti dal sorgente Python, cosi' che un
// cambio fatto da una parte sola fallisca invece di produrre un file che l'altra rifiuta.
//
// Tutto e' puro, compreso il giudizio su che cosa e' gia' presente: importare due volte lo stesso
// file e' il gesto piu' probabile di tutti, e deve costare un'anteprima e non dieci duplicati.

import { validaImmobile, type Immobile, type ImmobileInviato } from "./immobile";
import { MASSIMO_IMMOBILI } from "./organizzazione";

export const FORMATO = "valutazione-immobili";
export const VERSIONE = 1;

/**
 * Quanto puo' pesare un file da importare, in byte.
 *
 * Il documento delle ipotesi arriva a ventimila caratteri per immobile, quindi qui dentro ne
 * stanno piu' di duecento compilati al massimo. Oltre, e' quasi certamente il file sbagliato, e
 * leggerlo per intero bloccherebbe la pagina prima di poterlo dire.
 */
export const MASSIMO_DOCUMENTO = 5_000_000;

/**
 * Quante voci puo' avere un file da importare.
 *
 * Il limite in byte non basta: di voci da pochi caratteri ne ammette centinaia di migliaia, e
 * l'anteprima, che le elenca una per una, bloccherebbe la pagina. E' il tetto di un'organizzazione:
 * di piu' il server non ne accetterebbe, e un archivio esportato intero ci sta sempre.
 */
export const MASSIMO_VOCI = MASSIMO_IMMOBILI;

export interface ImmobileEsportato extends ImmobileInviato {
  id: string;
}

export interface DocumentoScambio {
  formato: typeof FORMATO;
  versione: typeof VERSIONE;
  esportato_il: string;
  immobili: ImmobileEsportato[];
}

/** Una voce del file, con i suoi errori oppure con cio' che se ne puo' creare. */
export interface VoceLetta {
  /** La posizione nel file, da uno: e' il solo nome certo di una voce malformata. */
  posizione: number;
  titolo: string;
  id: string | null;
  /** L'identificativo nel registro locale, quando la voce viene da li'. */
  registro: string | null;
  errori: string[];
  valore?: ImmobileInviato;
}

export interface VocePresente {
  voce: VoceLetta;
  motivo: string;
}

/** Che cosa succederebbe importando, senza averlo ancora fatto. */
export interface PianoImportazione {
  nuove: VoceLetta[];
  presenti: VocePresente[];
  nonValide: VoceLetta[];
}

// ---------------------------------------------------------------------------
// In uscita
// ---------------------------------------------------------------------------

/** L'organizzazione e le date di servizio restano fuori: descrivono dove sta la riga, non la casa. */
export function documentoDa(immobili: readonly Immobile[], adesso: Date): DocumentoScambio {
  return {
    formato: FORMATO,
    versione: VERSIONE,
    esportato_il: adesso.toISOString(),
    immobili: immobili.map((i) => ({
      id: i.id,
      titolo: i.titolo,
      comune: i.comune,
      indirizzo: i.indirizzo,
      prezzo: i.prezzo,
      superficie_mq: i.superficie_mq,
      categoria: i.categoria,
      rendita_catastale: i.rendita_catastale,
      stato: i.stato,
      ipotesi: i.ipotesi,
    })),
  };
}

export function nomeFile(adesso: Date): string {
  return `${FORMATO}-${adesso.toISOString().slice(0, 10)}.json`;
}

// ---------------------------------------------------------------------------
// In entrata
// ---------------------------------------------------------------------------

function oggetto(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function identificativo(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function registroDi(ipotesi: unknown): string | null {
  return identificativo(oggetto(oggetto(ipotesi)?.registro)?.id);
}

/** L'identificativo che la casa aveva nell'organizzazione da cui e' partita. */
function origineDi(ipotesi: unknown): string | null {
  return identificativo(oggetto(oggetto(ipotesi)?.origine)?.id);
}

/**
 * Cio' che si manda al server per creare una voce, con scritto da dove viene.
 *
 * Il server da' a ogni immobile un id nuovo, e senza questa nota un file esportato da un'altra
 * organizzazione non si riconoscerebbe alla seconda importazione. Una voce del registro ha gia' il
 * proprio identificativo, e una che ha gia' un'origine conserva la prima.
 */
export function daInviare(voce: VoceLetta): ImmobileInviato | undefined {
  const { id, registro, valore } = voce;
  if (!valore || id === null || registro !== null || origineDi(valore.ipotesi) !== null) return valore;
  const segnato = { ...valore, ipotesi: { ...valore.ipotesi, origine: { id } } };
  // Se la nota porta il documento oltre il limite si rinuncia alla nota, non all'immobile.
  return validaImmobile(segnato).valore ?? valore;
}

function leggiVoce(grezza: unknown, posizione: number): VoceLetta {
  const d = oggetto(grezza);
  const { errori, valore } = validaImmobile(d);
  return {
    posizione,
    titolo: identificativo(d?.titolo)?.slice(0, 200) ?? `voce ${posizione} del file`,
    id: identificativo(d?.id),
    registro: registroDi(d?.ipotesi),
    errori,
    valore,
  };
}

/** Un file oltre il limite si rifiuta dalla sua dimensione, prima di leggerlo. */
export function erroreDimensione(byte: number): string | null {
  if (byte <= MASSIMO_DOCUMENTO) return null;
  return `il file supera ${MASSIMO_DOCUMENTO / 1_000_000} milioni di byte: non sembra un'esportazione di immobili`;
}

/**
 * Legge il testo di un file: o un errore che riguarda il documento intero, o le sue voci.
 *
 * Una voce malformata non fa cadere le altre, perche' chi importa trenta immobili deve sapere
 * quale correggere e non soltanto che qualcosa non va.
 */
export function leggiDocumento(testo: string): { errore: string } | { errore: null; voci: VoceLetta[] } {
  const troppo = erroreDimensione(testo.length);
  if (troppo) return { errore: troppo };

  let grezzo: unknown;
  try {
    // Un file passato da un editor di Windows puo' cominciare con il segno di ordine dei byte.
    grezzo = JSON.parse(testo.replace(/^\uFEFF/, ""));
  } catch {
    return { errore: "il file non è JSON, oppure è incompleto" };
  }

  const d = oggetto(grezzo);
  if (!d || d.formato !== FORMATO) {
    return { errore: "il file non è un'esportazione di questa applicazione né del registro locale" };
  }
  if (d.versione !== VERSIONE) {
    return {
      // Il valore viene dal file e puo' essere lungo quanto vuole: se ne mostra l'inizio.
      errore: `il file dichiara la versione ${JSON.stringify(d.versione)?.slice(0, 40) ?? "assente"} del formato, e qui si legge la ${VERSIONE}`,
    };
  }
  if (!Array.isArray(d.immobili)) return { errore: "nel file manca l'elenco degli immobili" };
  if (d.immobili.length > MASSIMO_VOCI) {
    return { errore: `il file ha troppe voci: ${d.immobili.length}, e se ne leggono al massimo ${MASSIMO_VOCI} per volta` };
  }
  return { errore: null, voci: d.immobili.map((v, i) => leggiVoce(v, i + 1)) };
}

/**
 * Divide le voci fra quelle da creare, quelle che ci sono gia' e quelle che non si possono usare.
 *
 * Il riconoscimento usa i soli identificativi e mai il titolo o l'indirizzo: due appartamenti
 * dello stesso palazzo si somigliano in tutto, e saltarne uno in silenzio e' peggio che chiedere.
 */
export function pianifica(voci: readonly VoceLetta[], esistenti: readonly Immobile[]): PianoImportazione {
  const perId = new Map<string, string>();
  const perRegistro = new Map<string, string>();
  for (const i of esistenti) {
    perId.set(i.id, i.titolo);
    const origine = origineDi(i.ipotesi);
    if (origine) perId.set(origine, i.titolo);
    const registro = registroDi(i.ipotesi);
    if (registro) perRegistro.set(registro, i.titolo);
  }

  const piano: PianoImportazione = { nuove: [], presenti: [], nonValide: [] };
  const idVisti = new Set<string>();
  const registriVisti = new Set<string>();
  for (const voce of voci) {
    if (!voce.valore) {
      piano.nonValide.push(voce);
      continue;
    }
    const { registro } = voce;
    // La stessa casa puo' presentarsi con l'id che ha qui o con quello che aveva all'origine.
    const id = [voce.id, origineDi(voce.valore.ipotesi)].filter((x) => x !== null);
    const presente = id.find((x) => perId.has(x));
    if (registro !== null && perRegistro.has(registro)) {
      piano.presenti.push({ voce, motivo: `già in elenco come "${perRegistro.get(registro)}", stessa riga del registro (${registro})` });
    } else if (presente !== undefined) {
      piano.presenti.push({ voce, motivo: `già in elenco come "${perId.get(presente)}"` });
    } else if ((registro !== null && registriVisti.has(registro)) || id.some((x) => idVisti.has(x))) {
      piano.presenti.push({ voce, motivo: "ripetuta nel file: vale la prima" });
    } else {
      piano.nuove.push(voce);
      for (const x of id) idVisti.add(x);
      if (registro !== null) registriVisti.add(registro);
    }
  }
  return piano;
}
