// Le prove del documento delle ipotesi, cioe' della struttura che tutte e sei le aree scrivono.
//
// Sono la controparte di una scelta di forma: la conservazione di cio' che un'area non conosce
// non e' affidata alla disciplina di chi scrive un'area nuova, e' l'unico comportamento possibile
// di `conSezione`. Queste prove verificano che lo sia davvero, ai due livelli in cui una perdita
// e' possibile, cioe' fra le sezioni e dentro una sezione.
//
// Il difetto che coprono non fallisce: un'area che salvando cancellasse il lavoro di un'altra non
// produrrebbe nessun errore, soltanto numeri tornati ai predefiniti la volta dopo. E' lo stesso
// carattere del riferimento per coordinata di cella che ADR-013 ha isolato nel workbook.

import { describe, expect, it } from "vitest";

import {
  COSTI_PREDEFINITI,
  conSezione,
  conSezioni,
  leggiAnalisi,
  leggiCanoni,
  leggiCosti,
  leggiFinanziamento,
  leggiGestione,
  leggiOperazione,
  leggiRegime,
  leggiSimulatore,
  leggiVerifiche,
  MASSIMI,
  REGIME_PREDEFINITO,
  SEZIONE,
} from "../src/condiviso/ipotesi";
import {
  ACQUIRENTE_PREDEFINITO,
  ANALISI_PREDEFINITA,
  FINANZIAMENTO_PREDEFINITO,
  GESTIONE_PREDEFINITA,
  SIMULATORE_PREDEFINITO,
} from "../src/condiviso/predefiniti.generate";
import { immobileNuovo, MASSIMO_IPOTESI } from "../src/condiviso/immobile";
import { confrontoRegimi, proiezioneCashFlow, valutaOperazione } from "../src/motore/analisi";
import { costoOperazione } from "../src/motore/motore";
import type { Acquirente, Immobile } from "../src/motore/tipi";

const IMMOBILE: Immobile = {
  prezzo: 180_000,
  rendita_catastale: 620,
  categoria: "A/2",
  superficie_mq: 85,
  comune: "Civitanova Marche",
  nuova_costruzione: false,
  venditore_impresa: false,
};

describe("la scrittura di una sezione conserva tutto il resto", () => {
  it("non tocca le sezioni delle altre aree", () => {
    const prima = {
      [SEZIONE.finanziamento]: { importo: 120_000 },
      [SEZIONE.gestione]: { canone_mensile: 650 },
    };
    const dopo = conSezione(prima, SEZIONE.regime, { prima_casa: false });
    expect(dopo[SEZIONE.finanziamento]).toEqual({ importo: 120_000 });
    expect(dopo[SEZIONE.gestione]).toEqual({ canone_mensile: 650 });
  });

  it("non tocca le chiavi di primo livello che nessuna sezione dichiara", () => {
    const dopo = conSezione({ scritto_da_una_versione_futura: 7 }, SEZIONE.costo, { altri_costi: 900 });
    expect(dopo.scritto_da_una_versione_futura).toBe(7);
  });

  it("conserva anche i campi sconosciuti dentro la sezione che tocca", () => {
    // E' il secondo livello, ed e' quello che si dimentica: un'area che riscrivesse la propria
    // sezione per intero cancellerebbe un campo aggiunto da una versione piu' recente
    // dell'applicazione, che e' esattamente il caso di due persone su due schede diverse.
    const prima = { [SEZIONE.costo]: { altri_costi: 900, campo_futuro: "da tenere" } };
    const dopo = conSezione(prima, SEZIONE.costo, { altri_costi: 1_100 });
    expect(dopo[SEZIONE.costo]).toEqual({ altri_costi: 1_100, campo_futuro: "da tenere" });
  });

  it("scrive piu' sezioni in un colpo solo senza perdere niente", () => {
    const dopo = conSezioni({ altro: 1 }, {
      [SEZIONE.regime]: { prima_casa: false },
      [SEZIONE.costo]: { altri_costi: 500 },
    });
    expect(Object.keys(dopo).sort()).toEqual([SEZIONE.costo, SEZIONE.regime, "altro"].sort());
  });

  it("un giro completo di lettura e scrittura non perde e non inventa nulla", () => {
    const originali = {
      [SEZIONE.regime]: { prima_casa: false, prezzo_valore: false, venditore_impresa: true, nuova_costruzione: true },
      [SEZIONE.costo]: { provvigione_aliquota: 0.02, notaio_compravendita: 2_200, altri_costi: 300 },
      [SEZIONE.finanziamento]: { ...FINANZIAMENTO_PREDEFINITO, importo: 120_000 },
      terze_parti: { chiunque: "non si tocca" },
    };
    const primo = conSezioni(originali, {
      [SEZIONE.regime]: leggiRegime(originali),
      [SEZIONE.costo]: leggiCosti(originali),
      [SEZIONE.finanziamento]: leggiFinanziamento(originali),
    });
    const secondo = conSezioni(primo, {
      [SEZIONE.regime]: leggiRegime(primo),
      [SEZIONE.costo]: leggiCosti(primo),
      [SEZIONE.finanziamento]: leggiFinanziamento(primo),
    });
    expect(secondo).toEqual(primo);
    expect(primo.terze_parti).toEqual(originali.terze_parti);
  });
});

describe("la lettura tollera un documento scritto da un'altra versione", () => {
  it("un documento assente da' i predefiniti", () => {
    expect(leggiRegime({})).toEqual(REGIME_PREDEFINITO);
    expect(leggiCosti({})).toEqual(COSTI_PREDEFINITI);
    expect(leggiFinanziamento({})).toEqual(FINANZIAMENTO_PREDEFINITO);
    expect(leggiGestione({})).toEqual(GESTIONE_PREDEFINITA);
  });

  it("una sezione scritta male non rompe la scheda", () => {
    expect(leggiRegime({ [SEZIONE.regime]: "si" }).prima_casa).toBe(REGIME_PREDEFINITO.prima_casa);
    expect(leggiRegime({ [SEZIONE.regime]: ["no"] }).prima_casa).toBe(REGIME_PREDEFINITO.prima_casa);
    expect(leggiRegime({ [SEZIONE.regime]: { prima_casa: "forse" } }).prima_casa).toBe(
      REGIME_PREDEFINITO.prima_casa,
    );
  });

  it("un numero che non e' un numero finito non entra nel calcolo", () => {
    // Un valore infinito o non numerico attraverserebbe l'aritmetica senza fallire e
    // comparirebbe come un trattino in fondo a una colonna, dopo aver contaminato ogni somma.
    expect(leggiFinanziamento({ [SEZIONE.finanziamento]: { importo: "centomila" } }).importo).toBe(0);
    expect(leggiCosti({ [SEZIONE.costo]: { altri_costi: Number.POSITIVE_INFINITY } }).altri_costi).toBe(0);
  });

  it("un valore fuori scala si legge uguale per tutte le aree, riportato nel limite", () => {
    const lettori: Record<string, (ipotesi: Parameters<typeof leggiGestione>[0]) => object> = {
      [SEZIONE.costo]: leggiCosti,
      [SEZIONE.finanziamento]: leggiFinanziamento,
      [SEZIONE.simulatore]: leggiSimulatore,
      [SEZIONE.analisi]: leggiAnalisi,
      [SEZIONE.gestione]: (i) => ({ ...leggiGestione(i), ...leggiCanoni(i) }),
    };
    for (const [sezione, massimi] of Object.entries(MASSIMI)) {
      const leggi = lettori[sezione];
      for (const [campo, massimo] of Object.entries(massimi)) {
        expect(leggi({ [sezione]: { [campo]: 1e12 } })).toMatchObject({ [campo]: massimo });
        expect(leggi({ [sezione]: { [campo]: -5 } })).toMatchObject({ [campo]: 0 });
      }
    }
  });

  it("legge il canone messo da parte e il segno della copia, e ignora un segno che non conosce", () => {
    const con = (gestione: object) => leggiCanoni({ [SEZIONE.gestione]: gestione });
    expect(con({ canone_libero_mensile: 800, canone_ripreso: "canone_concordato" })).toEqual({
      canone_libero_mensile: 800,
      canone_ripreso: "canone_concordato",
    });
    for (const g of [{}, { canone_libero_mensile: "800", canone_ripreso: 3 }, { canone_ripreso: "altro" }]) {
      expect(con(g)).toEqual({ canone_libero_mensile: 0, canone_ripreso: null });
    }
  });

  it("scarta gli esiti di verifiche che il catalogo non conosce piu'", () => {
    const letti = leggiVerifiche({
      [SEZIONE.verifiche]: {
        v01: { stato: "fatto", note: "ok" },
        verifica_sparita: { stato: "fatto", note: "resto di una versione vecchia" },
      },
    });
    expect(Object.keys(letti)).toEqual(["v01"]);
  });

  it("scarta uno stato che non esiste invece di mostrarlo", () => {
    expect(leggiVerifiche({ [SEZIONE.verifiche]: { v01: { stato: "quasi" } } })).toEqual({});
  });
});

describe("i predefiniti non sono una seconda verita'", () => {
  it("il regime predefinito segue l'acquirente predefinito del motore", () => {
    expect(REGIME_PREDEFINITO.prima_casa).toBe(ACQUIRENTE_PREDEFINITO.prima_casa);
    expect(REGIME_PREDEFINITO.prezzo_valore).toBe(ACQUIRENTE_PREDEFINITO.prezzo_valore);
  });

  it("i costi predefiniti coincidono con quelli che il motore usa quando non glieli si passa", () => {
    // E' la prova che tiene insieme COSTI_PREDEFINITI e i valori predefiniti degli argomenti di
    // `costoOperazione`, che il generatore non puo' emettere perche' non sono campi di una
    // dataclass. Senza di essa la coincidenza resterebbe affidata all'occhio, e il giorno in cui
    // uno dei due cambiasse l'interfaccia mostrerebbe un costo diverso da quello del motore.
    const acquirente: Acquirente = { ...ACQUIRENTE_PREDEFINITO };
    const senza = costoOperazione(IMMOBILE, acquirente, FINANZIAMENTO_PREDEFINITO);
    const con = costoOperazione(
      IMMOBILE,
      acquirente,
      FINANZIAMENTO_PREDEFINITO,
      COSTI_PREDEFINITI.provvigione_aliquota,
      COSTI_PREDEFINITI.notaio_compravendita,
      COSTI_PREDEFINITI.altri_costi,
    );
    expect(con).toEqual(senza);
  });
});

describe("le sezioni del simulatore e dell'analisi", () => {
  it("un documento assente da' i predefiniti generati da Python", () => {
    expect(leggiSimulatore({})).toEqual(SIMULATORE_PREDEFINITO);
    expect(leggiAnalisi({})).toEqual(ANALISI_PREDEFINITA);
  });

  it("un giro di scrittura e lettura restituisce cio' che si e' scritto", () => {
    const simulatore = {
      ...SIMULATORE_PREDEFINITO,
      conversione: "composta" as const,
      effetto: "riduci_rata" as const,
      gradini: [{ dal_mese: 25, variazione: 0.0126 }, { dal_mese: 29, variazione: -0.002 }],
      surroga_tasso_annuo: 0.025,
    };
    const analisi = { ...ANALISI_PREDEFINITA, orizzonte_anni: 12, abitazione_principale: true, vol_tasso: 0.01 };
    const documento = conSezioni({}, { [SEZIONE.simulatore]: simulatore, [SEZIONE.analisi]: analisi });
    const riletto = JSON.parse(JSON.stringify(documento));
    expect(leggiSimulatore(riletto)).toEqual(simulatore);
    expect(leggiAnalisi(riletto)).toEqual(analisi);
  });

  it("scarta i gradini malformati e non ne tiene piu' di sei", () => {
    const buono = { dal_mese: 13, variazione: 0.01 };
    const gradini = [null, "x", { dal_mese: 0, variazione: 0.01 }, { dal_mese: 5 }, ...Array(9).fill(buono)];
    expect(leggiSimulatore({ [SEZIONE.simulatore]: { gradini } }).gradini).toEqual(Array(6).fill(buono));
    expect(leggiSimulatore({ [SEZIONE.simulatore]: { gradini: "molti" } }).gradini).toEqual([]);
  });

  it("riporta mesi e anni a interi entro i limiti delle tabelle", () => {
    // Un orizzonte frazionario o enorme non darebbe un numero sbagliato: farebbe cadere la pagina.
    const anni = (v: unknown) => leggiAnalisi({ [SEZIONE.analisi]: { orizzonte_anni: v } }).orizzonte_anni;
    expect([anni(0), anni(-3), anni(12.4), anni(1e9), anni("dieci")]).toEqual([1, 1, 12, 40, 25]);
    expect(leggiSimulatore({ [SEZIONE.simulatore]: { surroga_mese: 0 } }).surroga_mese).toBe(1);
  });

  it("un valore fuori dall'elenco torna al predefinito invece di fermare il calcolo", () => {
    expect(leggiGestione({ [SEZIONE.gestione]: { regime: "forfettario" } }).regime).toBe("cedolare_libero");
    const s = leggiSimulatore({ [SEZIONE.simulatore]: { conversione: "x", effetto: 3 } });
    expect([s.conversione, s.effetto]).toEqual(["banca", "riduci_durata"]);
  });

  it("tutte le sezioni numeriche piene stanno larghe nel limite del documento", () => {
    const documento = conSezioni({}, {
      [SEZIONE.finanziamento]: FINANZIAMENTO_PREDEFINITO,
      [SEZIONE.gestione]: GESTIONE_PREDEFINITA,
      [SEZIONE.simulatore]: {
        ...SIMULATORE_PREDEFINITO,
        gradini: Array(6).fill({ dal_mese: 120, variazione: 0.0126 }),
      },
      [SEZIONE.analisi]: ANALISI_PREDEFINITA,
    });
    expect(JSON.stringify(documento).length).toBeLessThan(MASSIMO_IPOTESI / 5);
  });

  it("la durata del mutuo si legge in anni interi, cosi' la proiezione conta tutte le rate", () => {
    const con = (durata_anni: number) => ({ [SEZIONE.finanziamento]: { importo: 90_000, durata_anni } });
    expect(leggiFinanziamento(con(22.5)).durata_anni).toBe(23);
    expect(leggiFinanziamento(con(-3)).durata_anni).toBe(0);
    expect(leggiFinanziamento(con(1e9)).durata_anni).toBe(50);
    const operazione = leggiOperazione({ ...immobileNuovo(), prezzo: 120_000, ipotesi: con(22.5) });
    const { anni } = proiezioneCashFlow(operazione, leggiAnalisi({}));
    const versato = anni.reduce((somma, a) => somma + a.rata, 0);
    expect(versato).toBeCloseTo(valutaOperazione(operazione, leggiAnalisi({})).rataMensile * 23 * 12, 6);
  });

  it("monta l'operazione da un immobile appena creato senza rompere il calcolo", () => {
    const vuota = leggiOperazione(immobileNuovo());
    const analisi = leggiAnalisi({});
    expect(proiezioneCashFlow(vuota, analisi).anni).toHaveLength(26);
    expect(confrontoRegimi(vuota, analisi).migliore).toBeNull();
    const compilata = leggiOperazione({
      ...immobileNuovo(),
      prezzo: 180_000,
      ipotesi: { [SEZIONE.costo]: { altri_costi: 900 }, [SEZIONE.regime]: { venditore_impresa: true } },
    });
    const { costo } = valutaOperazione(compilata, analisi);
    expect(costo.altriCosti).toBe(900);
    expect(costo.imposte.iva).toBeGreaterThan(0);
  });
});
