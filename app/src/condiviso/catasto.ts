// La particella e la sua scheda, nella forma che l'applicazione usa.
//
// Non e' la forma del fornitore, ed e' deliberato: Zornade restituisce una ventina di blocchi, e
// qui se ne tengono i tre che cambiano una decisione di acquisto, cioe' il rischio, i valori di
// zona e il loro andamento. Tradurre in un posto solo significa anche che, se un giorno il
// fornitore cambia o si sostituisce, cambia il modulo del server e non la schermata.

/** Una particella trovata dalla ricerca, quanto basta per riconoscerla e sceglierla. */
export interface Particella {
  fid: string;
  riferimento: string;
  comune: string;
  provincia: string;
  foglio: string;
  particella: string;
  superficie_mq: number | null;
}

/** Un intervallo di valori al metro quadro. Per l'affitto e' al mese. */
export interface Intervallo {
  minimo: number;
  massimo: number;
}

export interface RischioParticella {
  /** Zona sismica da 1, la piu' pericolosa, a 4. */
  sismica: number | null;
  /** Classe di alluvione: HPH alta, MPH media, LPH bassa, null se non mappata. */
  alluvione: string | null;
  /** Classe di frana: da P1 a P4, AA per area di attenzione, null se non mappata. */
  frana: string | null;
}

export interface ValoriZona {
  zona: string;
  descrizione: string;
  tipologia: string;
  stato: string;
  acquisto: Intervallo | null;
  affitto: Intervallo | null;
}

/** Un semestre della serie, con i soli valori medi al metro quadro. */
export interface Semestre {
  semestre: string;
  /** La zona OMI di quel semestre: vengono ridisegnate, e due zone non si confrontano. */
  zona: string;
  acquisto: number | null;
  affitto: number | null;
}

export interface SchedaParticella {
  particella: Particella;
  rischio: RischioParticella | null;
  valori: ValoriZona | null;
  andamento: Semestre[];
  /** Le attribuzioni alle fonti, che vanno mostrate insieme ai dati. */
  fonti: string[];
  letta_il: string;
}

const registrazione = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/**
 * La scheda conservata fra le ipotesi, o null se non c'e' o non si riconosce.
 *
 * Il documento lo scrivono versioni diverse dell'applicazione, quindi una scheda malformata si
 * tratta come assente: si rilegge dal servizio con un clic, mentre un campo mancante farebbe
 * cadere l'intera schermata dell'immobile.
 */
export function leggiSchedaCatasto(v: unknown): SchedaParticella | null {
  const o = registrazione(v);
  const p = registrazione(o?.particella);
  if (!o || !p || typeof p.fid !== "string" || typeof o.letta_il !== "string") return null;
  if (!Array.isArray(o.andamento) || !Array.isArray(o.fonti)) return null;
  if (!o.andamento.every((s) => registrazione(s) !== null)) return null;
  if (o.rischio !== null && !registrazione(o.rischio)) return null;
  if (o.valori !== null && !registrazione(o.valori)) return null;
  return v as SchedaParticella;
}

/** Cio' che si chiede per trovare una particella. */
export interface RicercaParticella {
  comune: string;
  foglio: string;
  particella: string;
}

/**
 * Controlla la richiesta e la restituisce ripulita, oppure dice che cosa non va.
 *
 * Il foglio e la particella sono testo e non numeri, perche' esistono particelle con un suffisso
 * letterale o con una barra, e perche' uno zero iniziale tolto da una conversione produrrebbe una
 * ricerca diversa senza dirlo.
 */
export function leggiRicerca(
  grezza: Partial<Record<keyof RicercaParticella, unknown>>,
): { ricerca: RicercaParticella; errori: string[] } {
  const testo = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const ricerca = {
    comune: testo(grezza.comune),
    foglio: testo(grezza.foglio),
    particella: testo(grezza.particella),
  };
  const errori: string[] = [];
  if (ricerca.comune.length < 2 || ricerca.comune.length > 60) errori.push("indica il comune");
  if (!/^[0-9A-Za-z]{1,8}$/.test(ricerca.foglio)) errori.push("il foglio è un numero, per esempio 12");
  if (!/^[0-9A-Za-z/.]{1,12}$/.test(ricerca.particella)) {
    errori.push("la particella è un numero, per esempio 345");
  }
  return { ricerca, errori };
}
