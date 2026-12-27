// I dati di particella, chiesti a Zornade per conto dell'applicazione.
//
// La chiamata passa dal Worker e non parte dal browser per una ragione sola, che e' la chiave: e'
// una credenziale del titolare del prodotto, e nel browser la leggerebbe chiunque apra gli
// strumenti di sviluppo. Vive fra i segreti del Worker, e se non c'e' l'applicazione funziona lo
// stesso e lo dice: il resto non dipende da questo servizio.
//
// Il servizio gemello, visura-api, qui non compare e non deve comparire. Entra in SISTER con le
// credenziali personali di chi lo usa, e il suo stesso manifesto esclude di esporlo a terzi: resta
// uno strumento della riga di comando locale. La ragione per esteso e' in docs/catasto-e-visure.md.

import type {
  Intervallo,
  Particella,
  RicercaParticella,
  SchedaParticella,
  Semestre,
} from "../condiviso/catasto";
import { leggiRicerca } from "../condiviso/catasto";

const BASE = "https://api.zornade.com/api/v2";
const ATTESA_MS = 10_000;
const BLOCCHI = "basic,cadastral,risk,valuation,valuation_history";
/** Quanti semestri si conservano: quattro anni bastano a vedere una direzione. */
const SEMESTRI = 8;

export type RecuperoRemoto = (indirizzo: string, opzioni: RequestInit) => Promise<Response>;

/** Un rifiuto gia' tradotto: lo stato da restituire e la frase da mostrare. */
export class ErroreCatasto extends Error {
  constructor(
    readonly stato: 404 | 429 | 502 | 503,
    messaggio: string,
  ) {
    super(messaggio);
    this.name = "ErroreCatasto";
  }
}

type Oggetto = Record<string, unknown>;

const oggetto = (v: unknown): Oggetto | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;

/** Le voci di un blocco, che puo' arrivare come oggetto o come elenco. Una voce vuota non e' un dato. */
const voci = (v: unknown): Oggetto[] =>
  (Array.isArray(v) ? v : [v]).map(oggetto).filter((o): o is Oggetto => o !== null && Object.keys(o).length > 0);

const testo = (v: unknown): string =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

/** Un numero, anche scritto come testo. Cio' che manca resta null e non diventa zero. */
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Un valore al metro quadro pari a zero non esiste: e' una quotazione che manca. */
function intervallo(v: unknown): Intervallo | null {
  const o = oggetto(v);
  const minimo = numero(o?.min_eur_m2);
  const massimo = numero(o?.max_eur_m2);
  return minimo && massimo ? { minimo, massimo } : null;
}

/**
 * Chiede un documento al servizio e traduce ogni rifiuto.
 *
 * Il 401 e il 403 del fornitore non si inoltrano: parlano della nostra chiave, mentre per chi usa
 * l'applicazione un 401 vuol dire che la sessione e' scaduta, e lo manderebbe a rientrare per un
 * problema che non e' suo.
 */
async function chiedi(recupera: RecuperoRemoto, chiave: string, percorso: string): Promise<Oggetto> {
  let risposta: Response;
  try {
    risposta = await recupera(`${BASE}${percorso}`, {
      headers: { "x-api-key": chiave, Accept: "application/json" },
      // Un rimando porterebbe la chiave verso un indirizzo che non abbiamo scelto noi.
      redirect: "manual",
      signal: AbortSignal.timeout(ATTESA_MS),
    });
  } catch {
    throw new ErroreCatasto(503, "il servizio dei dati catastali non risponde, riprova fra poco");
  }
  if (risposta.ok) {
    const corpo = oggetto(await risposta.json().catch(() => null));
    if (!corpo) throw new ErroreCatasto(502, "il servizio dei dati catastali ha risposto in modo illeggibile");
    return corpo;
  }
  switch (risposta.status) {
    case 401:
    case 403:
      throw new ErroreCatasto(502, "il servizio dei dati catastali ha rifiutato la chiave dell'applicazione");
    case 404:
      throw new ErroreCatasto(404, "particella non trovata");
    case 429:
      throw new ErroreCatasto(429, "troppe richieste ai dati catastali, riprova più tardi");
    case 503:
      throw new ErroreCatasto(503, "il servizio dei dati catastali è occupato, riprova fra poco");
    default:
      throw new ErroreCatasto(502, `il servizio dei dati catastali ha risposto ${risposta.status}`);
  }
}

/**
 * La classe peggiore fra quelle dichiarate, perche' una particella puo' cadere in piu' aree. Una
 * classe sconosciuta prende il posto del "?", dopo quelle che fermano una proposta: prima ne
 * nasconderebbe una, e scartarla farebbe leggere un rischio minore.
 */
function classePeggiore(rischi: Oggetto[], campo: string, dallaPeggiore: string[]): string | null {
  const posto = (c: string) => dallaPeggiore.indexOf(dallaPeggiore.includes(c) ? c : "?");
  const classi = rischi.map((r) => testo(r[campo]).toUpperCase()).filter((c) => c !== "");
  return classi.sort((a, b) => posto(a) - posto(b))[0] ?? null;
}

/** La zona sismica piu' pericolosa, da 2 come da "2B" o "Zona 2". */
function zonaSismica(rischi: Oggetto[]): number | null {
  const zone = rischi.flatMap((r) => testo(r.seismic_zone).match(/(?<!\d)[1-4](?!\d)/g) ?? []);
  return zone.length === 0 ? null : Math.min(...zone.map(Number));
}

/** Di una zona arriva una quotazione per tipologia: serve quella delle case, se c'e'. */
function quotazioneDi(quotazioni: Oggetto[]): Oggetto | null {
  const di = (tipo: RegExp) => quotazioni.find((q) => tipo.test(testo(q.property_type)));
  return di(/^abitazioni civili/i) ?? di(/abitazion|vill/i) ?? quotazioni[0] ?? null;
}

function particellaDa(dati: Oggetto): Particella {
  // I campi di base possono stare in radice oppure dentro `basic` o `cadastral`.
  const presenti = Object.entries(dati).filter(([, v]) => v !== null && v !== "");
  const o: Oggetto = { ...voci(dati.cadastral)[0], ...voci(dati.basic)[0], ...Object.fromEntries(presenti) };
  const comune = oggetto(o.municipality);
  return {
    fid: testo(o.fid),
    riferimento: testo(o.cadastral_reference) || testo(o.gml_id),
    comune: testo(comune?.name) || testo(o.municipality_name),
    provincia: testo(comune?.province),
    foglio: testo(o.foglio),
    particella: testo(o.label),
    superficie_mq: numero(o.area_m2),
  };
}

export async function cercaParticelle(
  recupera: RecuperoRemoto,
  chiave: string,
  ricerca: RicercaParticella,
): Promise<Particella[]> {
  const q = new URLSearchParams({
    comune: ricerca.comune,
    foglio: ricerca.foglio,
    label: ricerca.particella,
    limit: "20",
  });
  const corpo = await chiedi(recupera, chiave, `/parcels/search?${q}`);
  // Il nome del campo che porta l'elenco non e' fra le cose confermate da una chiamata vera, quindi
  // si accettano le forme plausibili; se nessuna c'e' si dice, invece di mostrare zero risultati.
  const dentro = Object.values(oggetto(corpo.data) ?? {});
  const elenco = [corpo.data, corpo.results, corpo.items, corpo.parcels, ...dentro].find(Array.isArray);
  if (!elenco) throw new ErroreCatasto(502, "il servizio dei dati catastali ha risposto in una forma inattesa");
  return (elenco as unknown[])
    .map(oggetto)
    .filter((o): o is Oggetto => o !== null)
    .map(particellaDa)
    .filter((p) => p.fid !== "");
}

function andamentoDa(v: unknown): Semestre[] {
  const semestri = voci(oggetto(v)?.semesters ?? v);
  const medio = (x: unknown): number | null => {
    const o = oggetto(x);
    const dato = numero(o?.mid);
    if (dato !== null) return dato;
    const min = numero(o?.min);
    const max = numero(o?.max);
    return min && max ? (min + max) / 2 : null;
  };
  return semestri
    .map((o) => ({
      // "1/2025" si gira, altrimenti l'ordine alfabetico non sarebbe quello del tempo.
      semestre: testo(o.semester).replace(/^([12])\D(\d{4})$/, "$2-$1"),
      zona: testo(o.zone),
      acquisto: medio(o.purchase),
      affitto: medio(o.rental),
    }))
    .filter((s) => s.semestre !== "")
    .sort((a, b) => a.semestre.localeCompare(b.semestre))
    .slice(-SEMESTRI);
}

function fontiDa(meta: Oggetto | null): string[] {
  const licenze = meta?.licenses;
  const elenco = Array.isArray(licenze) ? licenze : Object.values(oggetto(licenze) ?? {});
  const nomi = elenco.map((v) => {
    const o = oggetto(v);
    return o ? testo(o.attribution) || testo(o.name) || testo(o.source) : testo(v);
  });
  return [...new Set(nomi.filter((n) => n !== ""))].slice(0, 10);
}

export async function leggiParticella(
  recupera: RecuperoRemoto,
  chiave: string,
  fid: string,
  adesso: string,
): Promise<SchedaParticella> {
  const corpo = await chiedi(recupera, chiave, `/parcels/${encodeURIComponent(fid)}?include=${BLOCCHI}`);
  const dati = voci(corpo.data)[0] ?? corpo;
  const rischi = voci(dati.risk);
  const valori = quotazioneDi(voci(dati.valuation));
  return {
    particella: { ...particellaDa(dati), fid },
    rischio: rischi.length === 0 ? null : {
      sismica: zonaSismica(rischi),
      alluvione: classePeggiore(rischi, "flood_level", ["HPH", "?", "MPH", "LPH"]),
      frana: classePeggiore(rischi, "landslide_level", ["P4", "P3", "?", "P2", "P1", "AA"]),
    },
    valori: valori && {
      zona: testo(valori.zone),
      descrizione: testo(valori.zone_description),
      tipologia: testo(valori.property_type),
      stato: testo(valori.condition),
      acquisto: intervallo(valori.purchase),
      affitto: intervallo(valori.rental),
    },
    andamento: andamentoDa(dati.valuation_history),
    fonti: fontiDa(oggetto(corpo.meta) ?? oggetto(dati.meta)),
    letta_il: adesso,
  };
}

const RECUPERO: RecuperoRemoto = (indirizzo, opzioni) => fetch(indirizzo, opzioni);

const SENZA_CHIAVE = "i dati catastali non sono attivi: manca la chiave del servizio";

async function rispondi<T>(esegui: () => Promise<T>): Promise<Response> {
  try {
    return Response.json(await esegui());
  } catch (e) {
    if (e instanceof ErroreCatasto) return Response.json({ errore: e.message }, { status: e.stato });
    throw e;
  }
}

export async function rottaCerca(
  chiave: string | undefined,
  domanda: Record<string, string>,
  recupera: RecuperoRemoto = RECUPERO,
): Promise<Response> {
  const { ricerca, errori } = leggiRicerca(domanda);
  if (errori.length > 0) return Response.json({ errori }, { status: 400 });
  if (!chiave) return Response.json({ errore: SENZA_CHIAVE }, { status: 503 });
  return rispondi(async () => ({ particelle: await cercaParticelle(recupera, chiave, ricerca) }));
}

export async function rottaScheda(
  chiave: string | undefined,
  fid: string,
  adesso: string,
  recupera: RecuperoRemoto = RECUPERO,
): Promise<Response> {
  if (!/^[0-9A-Za-z._-]{1,80}$/.test(fid)) {
    return Response.json({ errori: ["identificativo di particella non valido"] }, { status: 400 });
  }
  if (!chiave) return Response.json({ errore: SENZA_CHIAVE }, { status: 503 });
  return rispondi(() => leggiParticella(recupera, chiave, fid, adesso));
}
