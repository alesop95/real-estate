// Le prove del modello dell'area della messa a reddito.
//
// Quella che conta di piu' e' la coerenza della scelta: il numero che si legge su una riga del
// confronto deve essere quello che si ottiene scegliendola. Il motore legge un canone solo, e
// senza la coppia tenuta dalla scheda passare al concordato gli applicherebbe il canone libero.

import { describe, expect, it } from "vitest";

import type { Immobile } from "../../src/condiviso/immobile";
import { leggiAnalisi, leggiOperazione, SEZIONE } from "../../src/condiviso/ipotesi";
import { GESTIONE_PREDEFINITA } from "../../src/condiviso/predefiniti.generate";
import { confrontoRegimi, valutaOperazione } from "../../src/motore/analisi";
import { REGIMI } from "../../src/motore/parametri.generati";
import {
  conCampo,
  conGestione,
  conRegime,
  esitoReddito,
  limiti,
  schedaDa,
  versoInvio,
} from "../../src/sezioni/reddito/modello";
import { riepilogo, schedaDa as schedaCosto } from "../../src/sezioni/costo/modello";
import { rigaDi } from "../../src/sezioni/portafoglio/modello";
import type { CampoGestione, SchedaReddito } from "../../src/sezioni/reddito/tipi";

import { immobileFinto } from "./finti";

const GESTIONE = { ...GESTIONE_PREDEFINITA, canone_mensile: 800, ricavi_lordi_brevi_annui: 16_000 };
const MUTUO = { importo: 120_000, tasso_annuo: 0.032, durata_anni: 25 };

function affittato(ipotesi: Record<string, unknown> = {}, colonne: Partial<Immobile> = {}): Immobile {
  return immobileFinto({
    ...colonne,
    ipotesi: {
      [SEZIONE.gestione]: GESTIONE,
      [SEZIONE.finanziamento]: MUTUO,
      [SEZIONE.analisi]: { canone_concordato_mensile: 650 },
      ...ipotesi,
    },
  });
}

/** Che cosa vedra' ogni altra area dopo che questa scheda e' stata salvata. */
function valutazioneSalvata(scheda: SchedaReddito, immobile: Immobile) {
  const inviato = versoInvio(scheda, immobile);
  return valutaOperazione(leggiOperazione(inviato), leggiAnalisi(inviato.ipotesi));
}

describe("quest'area non tocca cio' che non governa", () => {
  it("conserva colonne, sezioni altrui e campi che non conosce", () => {
    const immobile = affittato({
      [SEZIONE.gestione]: { ...GESTIONE, campo_futuro: "resta" },
      [SEZIONE.analisi]: { canone_concordato_mensile: 650, orizzonte_anni: 12, campo_futuro: 7 },
      [SEZIONE.verifiche]: { v01: { stato: "fatto", note: "" } },
      terze_parti: { chiunque: "non si tocca" },
    });
    const { ipotesi, ...colonne } = versoInvio(conCampo(schedaDa(immobile), "canone_libero", 900), immobile);
    expect(immobile).toMatchObject(colonne);
    expect(ipotesi[SEZIONE.finanziamento]).toEqual(MUTUO);
    expect(ipotesi[SEZIONE.verifiche]).toEqual(immobile.ipotesi[SEZIONE.verifiche]);
    expect(ipotesi.terze_parti).toEqual({ chiunque: "non si tocca" });
    expect(ipotesi[SEZIONE.gestione]).toMatchObject({ campo_futuro: "resta", canone_mensile: 900 });
    // L'orizzonte e' dell'area della decisione: non si tocca e non si riempie di predefiniti.
    expect(ipotesi[SEZIONE.analisi]).toEqual({
      canone_concordato_mensile: 650,
      reddito_altro: 30_000,
      orizzonte_anni: 12,
      campo_futuro: 7,
    });
  });

  it.each(REGIMI)("un giro completo con %s non perde nessuno dei due canoni", (regime) => {
    const immobile = affittato();
    const scheda = conRegime(schedaDa(immobile), regime);
    const riletta = schedaDa({ ...immobile, ipotesi: versoInvio(scheda, immobile).ipotesi });
    expect(riletta).toEqual(scheda);
    expect(riletta).toMatchObject({ canone_libero: 800, canone_concordato: 650 });
  });

  it("aprire e basta non cambia il conto che le altre aree leggono", () => {
    const concordato = affittato({
      [SEZIONE.gestione]: { ...GESTIONE, regime: "cedolare_concordato", canone_mensile: 700 },
    });
    for (const immobile of [affittato(), concordato, immobileFinto()]) {
      const prima = valutaOperazione(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi));
      expect(valutazioneSalvata(schedaDa(immobile), immobile)).toEqual(prima);
    }
  });
});

describe("la scelta del regime", () => {
  // Con i due canoni dichiarati, e con uno solo, dove le righe dell'altra forma sono presunte.
  const casi: [string, Immobile][] = [
    ["due canoni", affittato()],
    ["solo il libero", affittato({ [SEZIONE.analisi]: {} })],
    [
      "solo il concordato",
      affittato({ [SEZIONE.gestione]: { ...GESTIONE, regime: "cedolare_concordato", canone_mensile: 650 } }),
    ],
  ];

  it.each(casi)("con %s da' il numero che la riga mostrava", (_, immobile) => {
    const scheda = schedaDa(immobile);
    const { righe } = esitoReddito(scheda, immobile);
    expect(righe).toHaveLength(6);
    for (const riga of righe) {
      const dopo = conRegime(scheda, riga.regime);
      const v = valutazioneSalvata(dopo, immobile);
      expect(riga.utileNetto).toBeCloseTo(v.conto.utileNetto, 8);
      expect(riga.cashFlow).toBeCloseTo(v.metriche.cashFlowAnnuo, 8);
      expect(riga.rendimentoNetto).toBeCloseTo(v.metriche.rendimentoNetto, 12);
      const scelta = esitoReddito(dopo, immobile).scelta;
      expect(scelta?.regime).toBe(riga.regime);
      expect(scelta?.utileNetto).toBeCloseTo(v.conto.utileNetto, 8);
    }
  });

  it("con due canoni dichiarati la graduatoria non dipende da quale regime e' scelto", () => {
    const immobile = affittato();
    const scheda = schedaDa(immobile);
    const ordine = (r: SchedaReddito) => esitoReddito(r, immobile).righe.map((x) => [x.regime, x.utileNetto]);
    const atteso = ordine(scheda);
    for (const regime of REGIMI) {
      const esito = esitoReddito(conRegime(scheda, regime), immobile);
      expect(ordine(conRegime(scheda, regime))).toEqual(atteso);
      expect(esito.canoneDaDichiarare).toBeNull();
      expect(esito.righe.filter((r) => r.scelto).map((r) => r.regime)).toEqual([regime]);
    }
  });

  it("riporta le righe del motore senza riscriverle", () => {
    const immobile = affittato();
    const motore = confrontoRegimi(leggiOperazione(immobile), leggiAnalisi(immobile.ipotesi));
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.righe.map((r) => r.utileNetto)).toEqual(motore.righe.map((r) => r.conto.utileNetto));
    expect(esito.confrontabili).toBe(motore.confrontabili);
  });

  it("dichiara il canone presunto e quale va compilato", () => {
    const immobile = affittato({ [SEZIONE.analisi]: {} });
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.canoneDaDichiarare).toBe("concordato");
    expect(esito.righe.filter((r) => r.canonePresunto).map((r) => r.regime).sort()).toEqual([
      "cedolare_concordato",
      "irpef_concordato",
    ]);
    // Scelta la riga presunta, il canone ripreso si vede nel campo e l'uguaglianza si segnala.
    const dopo = conRegime(schedaDa(immobile), "cedolare_concordato");
    expect(dopo.canone_concordato).toBe(800);
    expect(esitoReddito(dopo, immobile).canoniUguali).toBe(true);
  });

  it("segnala il regime migliore solo se non e' quello scelto", () => {
    const immobile = affittato();
    const scheda = schedaDa(immobile);
    const { righe } = esitoReddito(scheda, immobile);
    expect(esitoReddito(conRegime(scheda, righe[0].regime), immobile).migliore).toBeNull();
    const ultima = esitoReddito(conRegime(scheda, righe[5].regime), immobile).migliore;
    expect(ultima?.nome).toBe(righe[0].nome);
    expect(ultima?.differenza).toBeCloseTo((righe[0].utileNetto ?? 0) - (righe[5].utileNetto ?? 0), 8);
  });
});

describe("il canone ripreso dall'altra forma", () => {
  it("si toglie se si torna indietro: provare un regime non dichiara un canone", () => {
    const immobile = affittato({ [SEZIONE.analisi]: {} });
    const partenza = schedaDa(immobile);
    const provata = conRegime(partenza, "cedolare_concordato");
    for (const ritorno of ["cedolare_libero", "breve_prima_unita"] as const) {
      const tornata = conRegime(provata, ritorno);
      expect(tornata.canone_concordato).toBe(0);
      expect(versoInvio(tornata, immobile)).toEqual(versoInvio(conRegime(partenza, ritorno), immobile));
      // Cambiato il canone libero, la riga concordata lo segue e resta etichettata.
      const esito = esitoReddito(conCampo(tornata, "canone_libero", 1000), immobile);
      const riga = esito.righe.find((r) => r.regime === "cedolare_concordato");
      expect(riga).toMatchObject({ canonePresunto: true });
      expect(riga?.rendimentoLordo).toBeCloseTo(12_000 / 180_000, 12);
    }
  });

  it("vale anche dal lato opposto, senza perdere il concordato dichiarato", () => {
    const immobile = affittato({
      [SEZIONE.gestione]: { ...GESTIONE, regime: "cedolare_concordato", canone_mensile: 650 },
    });
    const provata = conRegime(schedaDa(immobile), "irpef_ordinario");
    expect(provata).toMatchObject({ canone_libero: 650, canone_concordato: 650 });
    expect(conRegime(provata, "cedolare_concordato")).toEqual(schedaDa(immobile));
  });

  it("resta segnalato anche se poi cambia l'altro canone, finche' non lo si scrive", () => {
    const immobile = affittato({ [SEZIONE.analisi]: {} });
    const provata = conRegime(schedaDa(immobile), "cedolare_concordato");
    const cambiata = conCampo(provata, "canone_libero", 900);
    expect(esitoReddito(cambiata, immobile)).toMatchObject({ canoneRipreso: "concordato", canoniUguali: false });
    // Fra i due regimi della stessa forma il canone ripreso resta quello che la riga mostrava.
    expect(conRegime(cambiata, "irpef_concordato").canone_concordato).toBe(800);
    const scritta = conCampo(cambiata, "canone_concordato", 700);
    expect(esitoReddito(scritta, immobile).canoneRipreso).toBeNull();
    expect(conRegime(scritta, "cedolare_libero").canone_concordato).toBe(700);
  });

  it("scegliere il regime gia' scelto non cambia niente", () => {
    const scheda = conCampo(conRegime(schedaDa(affittato()), "cedolare_concordato"), "canone_concordato", 0);
    expect(conRegime(scheda, "cedolare_concordato")).toBe(scheda);
  });
});

describe("coerenza con le altre aree", () => {
  const casi: [string, Record<string, unknown>][] = [
    ["mutuo e trattativa dichiarata", { [SEZIONE.costo]: { provvigione_aliquota: 0.02, altri_costi: 5_000 } }],
    ["contanti", { [SEZIONE.finanziamento]: { importo: 0 } }],
    ["contanti e durata zero", { [SEZIONE.finanziamento]: { importo: 0, durata_anni: 0 } }],
    ["tasso zero", { [SEZIONE.finanziamento]: { ...MUTUO, tasso_annuo: 0 } }],
    ["acquisto da impresa", { [SEZIONE.regime]: { venditore_impresa: true } }],
  ];

  it.each(casi)("con %s i numeri sono quelli di costo e portafoglio", (_, ipotesi) => {
    const immobile = affittato(ipotesi);
    for (const regime of REGIMI) {
      const scheda = conRegime(schedaDa(immobile), regime);
      const salvato = { ...immobile, ipotesi: versoInvio(scheda, immobile).ipotesi };
      const { scelta } = esitoReddito(scheda, immobile);
      const { metriche } = rigaDi(salvato);
      expect(scelta?.rendimentoLordo).toBe(metriche.rendimentoLordo.valore);
      expect(scelta?.rendimentoNetto).toBe(metriche.rendimentoNetto.valore);
      expect(scelta?.cashFlow).toBe(metriche.cashFlowAnnuo.valore);
      const { costoTotale } = riepilogo(schedaCosto(salvato), salvato);
      expect((scelta?.utileNetto ?? NaN) / costoTotale).toBeCloseTo(scelta?.rendimentoNetto ?? NaN, 12);
    }
  });

  it("un vantaggio che si scriverebbe zero euro non e' un regime migliore", () => {
    const immobile = affittato();
    // Ricavi brevi scelti perche' le due righe differiscano di pochi centesimi.
    const utile = (ricavi: number) => {
      const s = conGestione(schedaDa(immobile), "ricavi_lordi_brevi_annui", ricavi);
      const { righe } = esitoReddito(s, immobile);
      return { s, di: (r: string) => righe.find((x) => x.regime === r)?.utileNetto ?? NaN };
    };
    let [basso, alto] = [0.01, 100_000];
    for (let i = 0; i < 60; i += 1) {
      const medio = (basso + alto) / 2;
      const { di } = utile(medio);
      if (di("breve_prima_unita") < Math.max(di("cedolare_libero"), di("cedolare_concordato")) + 0.2) basso = medio;
      else alto = medio;
    }
    const { s } = utile(alto);
    const { righe } = esitoReddito(s, immobile);
    expect((righe[0].utileNetto ?? 0) - (righe[1].utileNetto ?? 0)).toBeCloseTo(0.2, 3);
    expect(esitoReddito(conRegime(s, righe[1].regime), immobile).migliore).toBeNull();
  });
});

describe("cio' che manca si dice", () => {
  it("senza ricavi le sei righe restano fuori graduatoria, senza numeri", () => {
    const immobile = immobileFinto();
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.righe).toHaveLength(6);
    expect(esito.confrontabili).toBe(0);
    expect(esito.conto).toEqual([]);
    expect(esito.migliore).toBeNull();
    for (const r of esito.righe) {
      expect(r.motivo).not.toBe("");
      expect([r.posizione, r.utileNetto, r.cashFlow, r.rendimentoLordo, r.rendimentoNetto]).toEqual([
        null, null, null, null, null,
      ]);
    }
  });

  it("senza prezzo o senza rendita non mostra un conto a cui mancano dei costi", () => {
    const immobile = affittato({}, { prezzo: 0, rendita_catastale: 0 });
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.manca).toHaveLength(2);
    expect(esito.righe).toEqual([]);
    expect(esito.conto).toEqual([]);
  });

  it("senza la durata del mutuo tace il solo cash flow", () => {
    const immobile = affittato({ [SEZIONE.finanziamento]: { ...MUTUO, durata_anni: 0 } });
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.mancaCashFlow).toContain("durata del mutuo");
    expect(esito.scelta?.cashFlow).toBeNull();
    expect(esito.scelta?.utileNetto).not.toBeNull();
    expect(esito.conto.at(-1)?.voce).toBe("Utile netto");
  });

  it("senza rendita e con IMU a zero tace il solo rendimento netto", () => {
    const immobile = affittato(
      { [SEZIONE.gestione]: { ...GESTIONE, aliquota_imu: 0 } },
      { rendita_catastale: 0 },
    );
    const esito = esitoReddito(schedaDa(immobile), immobile);
    expect(esito.manca).toEqual([]);
    expect(esito.mancaRendimentoNetto).toContain("rendita catastale");
    expect(esito.scelta?.rendimentoNetto).toBeNull();
    expect(esito.scelta?.rendimentoLordo).toBeCloseTo((800 * 12) / 180_000, 12);
  });

  it("col concordato scelto e vuoto non dice non dichiarato il canone libero, che c'e'", () => {
    const immobile = affittato();
    const scheda = conCampo(conRegime(schedaDa(immobile), "cedolare_concordato"), "canone_concordato", 0);
    const righe = esitoReddito(scheda, immobile).righe;
    const motivo = (regime: string) => righe.find((r) => r.regime === regime)?.motivo;
    expect(motivo("cedolare_libero")).toContain("in attesa del canone concordato");
    expect(motivo("cedolare_concordato")).toBe("canone mensile non dichiarato");
    expect(motivo("breve_prima_unita")).toBe("");
  });
});

describe("il conto economico riga per riga", () => {
  it.each(REGIMI)("con %s le voci sommate danno i totali", (regime) => {
    const immobile = affittato();
    const scheda = conRegime(schedaDa(immobile), regime);
    const { conto } = esitoReddito(scheda, immobile);
    let somma = 0;
    for (const riga of conto) {
      if (riga.totale) expect(riga.importo).toBeCloseTo(somma, 8);
      else {
        somma += riga.importo;
        expect(riga.origine).not.toBe("");
      }
      expect(Object.is(riga.importo, -0)).toBe(false);
    }
    const v = valutazioneSalvata(scheda, immobile);
    expect(conto.at(-1)?.importo).toBe(v.metriche.cashFlowAnnuo);
    expect(conto.some((r) => r.voce === "Sfitto")).toBe(!regime.startsWith("breve"));
  });
});

describe("la bozza arriva al motore gia' pulita", () => {
  it("riporta nei limiti i valori impossibili", () => {
    const scheda = schedaDa(affittato());
    expect(conCampo(scheda, "canone_libero", Number.NaN).canone_libero).toBe(0);
    expect(conCampo(scheda, "canone_libero", -5).canone_libero).toBe(0);
    expect(conCampo(scheda, "reddito_altro", Infinity).reddito_altro).toBe(0);
    expect(conGestione(scheda, "mesi_sfitto_annui", 20).gestione.mesi_sfitto_annui).toBe(12);
    expect(conGestione(scheda, "morosita", 3).gestione.morosita).toBe(1);
  });

  it("anche al massimo di ogni campo non esce un numero non finito", () => {
    const immobile = affittato();
    let scheda = schedaDa(immobile);
    for (const campo of Object.keys(scheda.gestione)) {
      if (campo !== "regime") scheda = conGestione(scheda, campo as CampoGestione, 1e12);
    }
    for (const r of esitoReddito(scheda, immobile).righe) {
      expect(r.utileNetto).not.toBeNull();
      expect(Number.isFinite(r.utileNetto)).toBe(true);
    }
  });
});

describe("i limiti dichiarati", () => {
  it("seguono il regime scelto", () => {
    expect(limiti("breve_prima_unita").join(" ")).toContain("due unità");
    expect(limiti("cedolare_concordato").join(" ")).toMatch(/ISTAT.*attestazione/);
    expect(limiti("irpef_ordinario").join(" ")).not.toContain("ISTAT");
    // In IRPEF il concordato non ha un'aliquota propria: ha un abbattimento maggiore.
    expect(limiti("irpef_concordato").join(" ")).not.toContain("aliquota ridotta");
  });
});
