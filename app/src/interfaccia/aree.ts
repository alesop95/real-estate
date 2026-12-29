// Le sei aree in cui si traducono i ventun fogli del workbook.
//
// Ciascuna dichiara i propri fogli, perche' chi arriva dal workbook deve poter ritrovare dove e'
// finito quello che usava.
//
// L'ordine e' quello del percorso di valutazione e non l'alfabetico, per la stessa ragione per
// cui l'indice del workbook raggruppa i fogli in fasi: si comincia dall'immobile e si finisce
// dalla decisione, e il portafoglio sta in fondo perche' e' il passo che si fa quando di
// immobili ce ne sono molti.

export interface Area {
  chiave: string;
  nome: string;
  /** Che cosa ci si fa, in una riga: e' quanto serve a scegliere dove andare. */
  descrizione: string;
  /** Quali fogli del workbook confluiscono qui, per chi arriva da quello. */
  fogli: string;
}

export const AREE: readonly Area[] = [
  {
    chiave: "immobile",
    nome: "Immobile",
    descrizione: "I dati dell'immobile, il regime di acquisto e le verifiche da chiudere prima di firmare.",
    fogli: "Immobile, Checklist",
  },
  {
    chiave: "costo",
    nome: "Costo dell'operazione",
    descrizione: "Imposte, provvigione, notaio e accessori: quanto serve davvero per comprare.",
    fogli: "Immobile, Mutuo",
  },
  {
    chiave: "finanziamento",
    nome: "Finanziamento",
    descrizione: "Mutuo, simulatore del tasso e piano di ammortamento fino a chiusura.",
    fogli: "Mutuo, Simulatore mutuo, Ammortamento",
  },
  {
    chiave: "reddito",
    nome: "Messa a reddito",
    descrizione: "I sei regimi di tassazione del canone a confronto, e il conto economico.",
    fogli: "Locazione",
  },
  {
    chiave: "decisione",
    nome: "Decisione",
    descrizione: "Indicatori, proiezione anno per anno, scenari, rischio su mille simulazioni e confronto con l'affitto.",
    fogli: "Cruscotto, Cash flow, Metriche, Scenari, Rischio, Confronto affitto",
  },
  {
    chiave: "portafoglio",
    nome: "Portafoglio",
    descrizione: "Tutti gli immobili a confronto, ciascuno con le proprie ipotesi, e lo scambio dei dati con un file.",
    fogli: "Annunci, Confronto immobili",
  },
];
