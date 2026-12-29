// Come si scrive un numero quando lo legge una persona.
//
// Sta in un modulo perche' la formattazione e' una decisione e non un dettaglio: il
// separatore delle migliaia, quante cifre si mostrano e quando si arrotonda cambiano che
// cosa il lettore crede di sapere. Mostrare un rendimento come 5,4% o come 5,42% non e' lo
// stesso: la seconda forma promette una precisione che il modello non ha, perche' dipende da
// un canone stimato e da un tasso che cambiera'.
//
// I formattatori si costruiscono una volta e non a ogni chiamata: costruirne uno dentro una
// funzione chiamata per ogni cella di una tabella e' uno dei modi piu' silenziosi di rendere
// lenta un'interfaccia che ricalcola mentre si digita.

const EURO_INTERO = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const EURO_CENTESIMI = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const NUMERO = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });

const PERCENTUALE = new Intl.NumberFormat("it-IT", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const DATA = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" });

/** Un importo che si legge a colpo d'occhio: senza centesimi, che su un prezzo non dicono nulla. */
export function euro(valore: number): string {
  if (!Number.isFinite(valore)) return "-";
  return EURO_INTERO.format(valore);
}

/** Un importo dove i centesimi contano davvero, per esempio una rata. */
export function euroPreciso(valore: number): string {
  if (!Number.isFinite(valore)) return "-";
  return EURO_CENTESIMI.format(valore);
}

export function numero(valore: number): string {
  if (!Number.isFinite(valore)) return "-";
  return NUMERO.format(valore);
}

/** Una frazione mostrata come percentuale. Riceve 0,054 e scrive 5,4%. */
export function percentuale(frazione: number): string {
  if (!Number.isFinite(frazione)) return "-";
  return PERCENTUALE.format(frazione);
}

/**
 * La percentuale con davanti la preposizione, che dipende da come si pronuncia il numero: il 3,0%,
 * l'8,0%, lo 0,5%.
 */
export function conArticolo(preposizione: "il" | "del" | "al", frazione: number): string {
  const testo = percentuale(frazione);
  const base = preposizione === "il" ? "l" : preposizione === "del" ? "dell" : "all";
  if (/^(8|11?(?!\d))/.test(testo)) return `${base}'${testo}`;
  if (testo.startsWith("0")) return `${base}o ${testo}`;
  return `${preposizione} ${testo}`;
}

/**
 * Quanti decimali servono perche' il numero scritto stia dalla stessa parte delle soglie di quello
 * calcolato. Un DSCR di 0,998 scritto 1,00 accanto a "sotto uno" smentisce il proprio avviso.
 */
function decimaliPer(valore: number, soglie: readonly number[], partenza: number, massimo: number): number {
  // Sotto questa distanza la differenza e' il resto di una divisione, non un'informazione.
  const lato = (v: number, soglia: number) => (Math.abs(v - soglia) < 1e-9 ? 0 : Math.sign(v - soglia));
  // Si rilegge cio' che si scrivera' davvero, e non `toFixed`, che arrotonda in un altro modo: di
  // 0,995 fa 0,99, mentre la forma scritta e' 1,00.
  const scritto = (cifre: number) =>
    Number(valore.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: cifre }));
  let decimali = partenza;
  while (decimali < massimo && soglie.some((s) => lato(scritto(decimali), s) !== lato(valore, s))) {
    decimali += 1;
  }
  return decimali;
}

/** Un rapporto, come il DSCR: due decimali, o quanti ne servono per non contraddire la soglia. */
export function rapporto(valore: number, soglia: number): string {
  if (!Number.isFinite(valore)) return "-";
  const decimali = decimaliPer(valore, [soglia], 2, 9);
  return valore.toLocaleString("it-IT", {
    minimumFractionDigits: decimali,
    maximumFractionDigits: decimali,
  });
}

/** Una percentuale che si confronta con delle soglie, come il mutuo sul prezzo. */
export function percentualeConSoglie(frazione: number, ...soglie: number[]): string {
  if (!Number.isFinite(frazione)) return "-";
  const decimali = decimaliPer(frazione, soglie, 3, 9) - 2;
  return frazione.toLocaleString("it-IT", {
    style: "percent",
    minimumFractionDigits: decimali,
    maximumFractionDigits: decimali,
  });
}

/**
 * Una data ISO come la scrive il server, mostrata nel fuso di chi guarda.
 *
 * Il server scrive sempre in tempo universale, che e' la sola scelta che non si rompe quando
 * due colleghi della stessa agenzia lavorano da due fusi diversi: la conversione si fa qui,
 * dove si sa chi sta leggendo, e non li' dove non si sa.
 */
export function quando(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : DATA.format(d);
}
