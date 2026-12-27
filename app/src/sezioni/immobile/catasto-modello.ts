// Che cosa significano, per chi compra, i dati di particella.

import type { Intervallo, SchedaParticella } from "../../condiviso/catasto";

/** Dove cade un prezzo al metro quadro rispetto ai valori di zona. */
export function posizionePrezzo(prezzoAlMq: number, zona: Intervallo): string {
  if (prezzoAlMq < zona.minimo) return "sotto i valori di zona";
  if (prezzoAlMq > zona.massimo) return "sopra i valori di zona";
  return "dentro i valori di zona";
}

/** "2025_1", "2025-1", "2025S1" e "20251" diventano "1o semestre 2025". */
function semestreLeggibile(s: string): string {
  const m = /^(\d{4})\D?([12])$/.exec(s);
  return m ? `${m[2]}o semestre ${m[1]}` : s;
}

/**
 * Quanto sono cambiati i valori fra il primo e l'ultimo semestre conservati, se sono due.
 *
 * Si confrontano solo i semestri nella zona dell'ultimo: fra due zone diverse la differenza
 * misurerebbe il confine ridisegnato e non il mercato.
 */
export function variazioneValori(
  scheda: SchedaParticella,
): { da: string; a: string; quota: number } | null {
  const valutati = scheda.andamento.filter((s) => s.acquisto !== null && s.acquisto > 0);
  const con = valutati.filter((s) => s.zona === valutati[valutati.length - 1].zona);
  if (con.length < 2) return null;
  const primo = con[0];
  const ultimo = con[con.length - 1];
  return {
    da: semestreLeggibile(primo.semestre),
    a: semestreLeggibile(ultimo.semestre),
    quota: (ultimo.acquisto as number) / (primo.acquisto as number) - 1,
  };
}

const ALLUVIONE: Record<string, string> = {
  HPH: "Pericolosità di alluvione alta: chiedi al comune i vincoli e fatti quotare la polizza prima della proposta.",
  MPH: "Pericolosità di alluvione media: chiedi al comune i vincoli prima della proposta.",
  LPH: "Pericolosità di alluvione bassa.",
};

const FRANA: Record<string, string> = {
  P4: "Pericolosità di frana molto elevata: serve un tecnico prima della proposta.",
  P3: "Pericolosità di frana elevata: serve un tecnico prima della proposta.",
  P2: "Pericolosità di frana media: chiedi al comune i vincoli sull'area.",
  P1: "Pericolosità di frana moderata.",
  AA: "Area di attenzione per le frane: chiedi al comune se ci sono approfondimenti.",
};

/**
 * Le frasi da leggere prima di firmare.
 *
 * Un rischio non mappato si dichiara e non si tace: il servizio restituisce niente sia dove il
 * rischio e' stato escluso sia dove nessuno ha guardato, e il silenzio si leggerebbe come un si'.
 */
export function avvisiCatasto(scheda: SchedaParticella): string[] {
  const r = scheda.rischio;
  if (!r) return ["Nessun dato di rischio per questa particella: non vuol dire che il rischio non ci sia."];
  const avvisi: string[] = [];
  if (r.alluvione) avvisi.push(ALLUVIONE[r.alluvione] ?? `Pericolosità di alluvione: classe ${r.alluvione}.`);
  if (r.frana) avvisi.push(FRANA[r.frana] ?? `Pericolosità di frana: classe ${r.frana}.`);
  if (!r.alluvione || !r.frana) {
    const quali = [!r.alluvione && "alluvione", !r.frana && "frana"].filter(Boolean).join(" e ");
    avvisi.push(`Per ${quali} la particella non risulta in un'area mappata: non è una garanzia di assenza.`);
  }
  if (r.sismica === null) {
    avvisi.push("Manca la zona sismica: chiedila al comune, che ne ha sempre una.");
  } else {
    avvisi.push(
      r.sismica <= 2
        ? `Zona sismica ${r.sismica}, fra le più pericolose: chiedi l'anno di costruzione e gli interventi strutturali.`
        : `Zona sismica ${r.sismica}.`,
    );
  }
  return avvisi;
}
