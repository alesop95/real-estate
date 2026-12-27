// Le prove del modello del portafoglio: i numeri di ogni riga, l'ordine, e l'importazione.

import { describe, expect, it, vi } from "vitest";

import type { Immobile, ImmobileInviato } from "../../src/condiviso/immobile";
import {
  COSTI_PREDEFINITI,
  REGIME_PREDEFINITO,
  SEZIONE,
} from "../../src/condiviso/ipotesi";
import {
  ACQUIRENTE_PREDEFINITO,
  FINANZIAMENTO_PREDEFINITO,
  GESTIONE_PREDEFINITA,
} from "../../src/condiviso/predefiniti.generate";
import type { VoceLetta } from "../../src/condiviso/scambio";
import { ErroreApi } from "../../src/interfaccia/cliente";
import { esitoCompleto } from "../../src/motore/esito";
import { conFinanziamento, riepilogo, schedaDa, versoInvio as inviaCosto } from "../../src/sezioni/costo/modello";
import { schedaDa as schedaMutuo, versoInvio as inviaMutuo } from "../../src/sezioni/finanziamento/modello";
import {
  contaStati,
  dopoClic,
  importa,
  ordina,
  ORDINE_INIZIALE,
  rigaDi,
  rimanenti,
} from "../../src/sezioni/portafoglio/modello";
import type { EsitoCreazione } from "../../src/sezioni/portafoglio/tipi";

import { immobileFinto } from "./finti";

const locato = (canone: number, parziale: Partial<Immobile> = {}) =>
  immobileFinto({ ipotesi: { [SEZIONE.gestione]: { canone_mensile: canone } }, ...parziale });

describe("i numeri di una riga", () => {
  it("con i costi predefiniti sono quelli dell'esito completo del motore", () => {
    const finanziamento = { ...FINANZIAMENTO_PREDEFINITO, importo: 120_000 };
    const gestione = { ...GESTIONE_PREDEFINITA, canone_mensile: 750 };
    const i = immobileFinto({
      ipotesi: { [SEZIONE.finanziamento]: finanziamento, [SEZIONE.gestione]: gestione },
    });
    const atteso = esitoCompleto({
      immobile: { ...i, nuova_costruzione: false, venditore_impresa: false },
      acquirente: ACQUIRENTE_PREDEFINITO,
      finanziamento,
      gestione,
      orizzonte_anni: 10,
      reddito_altro: ACQUIRENTE_PREDEFINITO.reddito_imponibile_irpef,
      rivalutazione_immobile: 0,
      canone_alternativo_mensile: 0,
      inflazione: 0,
      indicizzazione_canone: 0,
    });
    const { metriche: m } = rigaDi(i);
    expect(m.costoTotale.valore).toBe(atteso.costo.costoTotale);
    expect(m.esborsoIniziale.valore).toBe(atteso.costo.esborsoIniziale);
    expect(m.rataMensile.valore).toBe(atteso.mutuo.rataMensile);
    expect(m.rendimentoLordo.valore).toBe(atteso.metriche.rendimentoLordo);
    expect(m.rendimentoNetto.valore).toBe(atteso.metriche.rendimentoNetto);
    expect(m.cashFlowAnnuo.valore).toBe(atteso.metriche.cashFlowAnnuo);
    expect(m.prezzoAlMq.valore).toBeCloseTo(180_000 / 85, 9);
  });

  it("usano i costi dichiarati su quell'immobile, e coincidono con l'area del costo", () => {
    const i = immobileFinto({
      ipotesi: {
        [SEZIONE.costo]: { provvigione_aliquota: 0, notaio_compravendita: 3_500, altri_costi: 9_000 },
      },
    });
    const riga = rigaDi(i);
    const area = riepilogo(schedaDa(i), i);
    expect(riga.metriche.costoTotale.valore).toBe(area.costoTotale);
    expect(riga.metriche.esborsoIniziale.valore).toBe(area.esborsoIniziale);
    expect(riga.metriche.costoTotale.valore).not.toBe(rigaDi(immobileFinto()).metriche.costoTotale.valore);
  });

  it("due immobili uguali con regimi diversi hanno costi diversi", () => {
    const seconda = immobileFinto({ ipotesi: { [SEZIONE.regime]: { prima_casa: false } } });
    expect(rigaDi(seconda).metriche.costoTotale.valore!).toBeGreaterThan(
      rigaDi(immobileFinto()).metriche.costoTotale.valore!,
    );
  });

  it("con l'IRPEF conta l'altro reddito di quell'immobile, e se non c'e' si dice", () => {
    const con = (analisi: object) =>
      rigaDi(immobileFinto({
        ipotesi: {
          [SEZIONE.gestione]: { canone_mensile: 750, regime: "irpef_ordinario" },
          [SEZIONE.analisi]: analisi,
        },
      }));
    const ricco = con({ reddito_altro: 90_000 });
    expect(ricco.metriche.cashFlowAnnuo.valore!).toBeLessThan(con({}).metriche.cashFlowAnnuo.valore!);
    expect(ricco.predefinite).not.toContain("altro reddito");
    expect(con({}).predefinite).toContain("altro reddito");
    expect(rigaDi(locato(750)).predefinite).not.toContain("altro reddito");
  });
});

describe("che cosa risulta dichiarato dopo un salvataggio", () => {
  it("il mutuo resta predefinito in parte finche' non lo scrivono entrambe le aree", () => {
    const vuoto = immobileFinto();
    const mutuo = (i: Immobile) => {
      const { predefinite, parziali } = rigaDi(i);
      return predefinite.includes("mutuo") ? "predefinito" : parziali.includes("mutuo") ? "in parte" : "dichiarato";
    };
    const dopoCosto = { ...vuoto, ...inviaCosto(conFinanziamento(schedaDa(vuoto), "importo", 140_000), vuoto) };
    const dopoMutuo = { ...vuoto, ...inviaMutuo(schedaMutuo(vuoto), vuoto) };
    const dopoEntrambe = { ...vuoto, ...inviaMutuo(schedaMutuo(dopoCosto), dopoCosto) };
    expect([vuoto, dopoCosto, dopoMutuo, dopoEntrambe].map(mutuo)).toEqual([
      "predefinito", "in parte", "in parte", "dichiarato",
    ]);
    expect(dopoEntrambe.ipotesi[SEZIONE.finanziamento]).toMatchObject({ importo: 140_000 });
  });
});

describe("cio' che manca", () => {
  it("senza canone non c'e' rendimento, e non e' zero", () => {
    const { metriche: m } = rigaDi(immobileFinto());
    expect(m.rendimentoLordo).toEqual({ valore: null, manca: ["canone"] });
    expect(m.rendimentoNetto.manca).toEqual(["canone"]);
    expect(m.cashFlowAnnuo.manca).toEqual(["canone"]);
    expect(m.costoTotale.manca).toBeNull();
  });

  it("nella locazione breve cio' che manca sono i ricavi, e il canone non li sostituisce", () => {
    const i = immobileFinto({
      ipotesi: { [SEZIONE.gestione]: { canone_mensile: 700, regime: "breve_prima_unita" } },
    });
    expect(rigaDi(i).metriche.rendimentoLordo.manca).toEqual(["ricavi della locazione breve"]);
  });

  it("senza prezzo e senza superficie si dicono entrambi", () => {
    const { metriche: m } = rigaDi(locato(600, { prezzo: 0, superficie_mq: 0 }));
    expect(m.prezzo.manca).toEqual(["prezzo"]);
    expect(m.prezzoAlMq.manca).toEqual(["prezzo", "superficie"]);
    expect(m.esborsoIniziale.manca).toEqual(["prezzo"]);
  });

  it("la rendita manca al costo solo con il prezzo-valore da privato", () => {
    const con = (regime: object) =>
      rigaDi(locato(600, {
        rendita_catastale: 0,
        ipotesi: { [SEZIONE.regime]: regime, [SEZIONE.gestione]: { canone_mensile: 600 } },
      })).metriche;
    expect(con({}).costoTotale.manca).toEqual(["rendita catastale"]);
    expect(con({ prezzo_valore: false }).costoTotale.manca).toBeNull();
    expect(con({ venditore_impresa: true }).costoTotale.manca).toBeNull();
    // Senza rendita l'IMU varrebbe zero: il netto resta sconosciuto, il lordo no.
    expect(con({ prezzo_valore: false }).rendimentoNetto.manca).toEqual(["rendita catastale"]);
    expect(con({ prezzo_valore: false }).cashFlowAnnuo.manca).toEqual(["rendita catastale"]);
    expect(con({}).rendimentoLordo.manca).toBeNull();
  });

  it("senza mutuo la rata e' zero davvero, senza durata invece manca", () => {
    expect(rigaDi(immobileFinto())).toMatchObject({ senzaMutuo: true, metriche: { rataMensile: { valore: 0 } } });
    const i = immobileFinto({ ipotesi: { [SEZIONE.finanziamento]: { importo: 90_000, durata_anni: 0 } } });
    expect(rigaDi(i).metriche.rataMensile.manca).toEqual(["durata del mutuo"]);
  });

  it("un regime inventato non fa cadere la tabella", () => {
    const i = immobileFinto({ ipotesi: { [SEZIONE.gestione]: { canone_mensile: 600, regime: "inventato" } } });
    expect(rigaDi(i).metriche.rendimentoNetto.valore).toBe(rigaDi(locato(600)).metriche.rendimentoNetto.valore);
  });

  it("un valore fuori scala da' lo stesso numero delle altre aree, e resta dichiarato", () => {
    const con = (morosita: number) =>
      immobileFinto({
        ipotesi: {
          [SEZIONE.costo]: { ...COSTI_PREDEFINITI, provvigione_aliquota: 3 },
          [SEZIONE.gestione]: { ...GESTIONE_PREDEFINITA, canone_mensile: 700, morosita },
        },
      });
    expect(rigaDi(con(3)).metriche).toEqual(rigaDi(con(1)).metriche);
    expect(rigaDi(con(3)).metriche.costoTotale.valore).toBe(riepilogo(schedaDa(con(3)), con(3)).costoTotale);
    const { predefinite, parziali } = rigaDi(con(3));
    expect([...predefinite, ...parziali]).not.toContain("gestione");
    expect([...predefinite, ...parziali]).not.toContain("costi");
  });

  it("dichiara quali materie poggiano sui predefiniti, per intero o in parte", () => {
    expect(rigaDi(immobileFinto()).predefinite).toEqual(["regime di acquisto", "costi", "mutuo", "gestione"]);
    const i = immobileFinto({
      ipotesi: {
        [SEZIONE.regime]: REGIME_PREDEFINITO,
        [SEZIONE.costo]: COSTI_PREDEFINITI,
        [SEZIONE.gestione]: { canone_mensile: 600 },
      },
    });
    expect(rigaDi(i)).toMatchObject({ predefinite: ["mutuo"], parziali: ["gestione"] });
  });

  it("un valore che la lettura scarta conta come non dichiarato", () => {
    const con = (gestione: object) => rigaDi(immobileFinto({ ipotesi: { [SEZIONE.gestione]: gestione } }));
    expect(con({ regime: "inventato" }).predefinite).toContain("gestione");
    expect(con({ ...GESTIONE_PREDEFINITA, regime: "inventato" }).parziali).toContain("gestione");
    expect(con(Object.values(GESTIONE_PREDEFINITA)).predefinite).toContain("gestione");
  });
});

describe("ordine e stati", () => {
  const righe = [
    rigaDi(locato(400, { id: "basso", titolo: "Basso" })),
    rigaDi(immobileFinto({ id: "ignoto", titolo: "Ignoto", stato: "trattativa" })),
    rigaDi(locato(900, { id: "alto", titolo: "Alto", stato: "scartato" })),
    // Un rendimento negativo vero sta sopra a uno sconosciuto.
    rigaDi(locato(50, { id: "negativo", titolo: "Negativo" })),
  ];
  const id = (verso: "ascending" | "descending") =>
    ordina(righe, { colonna: "rendimentoNetto", verso }).map((r) => r.id);

  it("chi manca del dato sta in fondo in entrambi i versi", () => {
    expect(righe[3].metriche.rendimentoNetto.valore!).toBeLessThan(0);
    expect(id("descending")).toEqual(["alto", "basso", "negativo", "ignoto"]);
    expect(id("ascending")).toEqual(["negativo", "basso", "alto", "ignoto"]);
  });

  it("lo stato si ordina lungo il percorso e il titolo per alfabeto", () => {
    expect(ordina(righe, { colonna: "stato", verso: "ascending" }).map((r) => r.id)).toEqual([
      "basso", "negativo", "ignoto", "alto",
    ]);
    expect(ordina(righe, { colonna: "titolo", verso: "descending" })[0].id).toBe("negativo");
  });

  it("il secondo clic rovescia, e una colonna nuova parte dal verso che le si addice", () => {
    expect(dopoClic(ORDINE_INIZIALE, "rendimentoNetto").verso).toBe("ascending");
    expect(dopoClic(ORDINE_INIZIALE, "prezzo")).toEqual({ colonna: "prezzo", verso: "ascending" });
    expect(dopoClic(ORDINE_INIZIALE, "cashFlowAnnuo").verso).toBe("descending");
  });

  it("conta gli stati presenti e tace gli altri", () => {
    expect(contaStati(righe)).toEqual([
      { stato: "da valutare", quanti: 2 },
      { stato: "trattativa", quanti: 1 },
      { stato: "scartato", quanti: 1 },
    ]);
  });
});

describe("l'importazione voce per voce", () => {
  const voce = (posizione: number): VoceLetta => {
    const { id: _i, organizzazione: _o, creato_il: _c, aggiornato_il: _a, ...valore } = immobileFinto({
      titolo: `Casa ${posizione}`,
    });
    return { posizione, titolo: valore.titolo, id: null, registro: null, errori: [], valore };
  };
  const tre = [voce(1), voce(2), voce(3)];

  async function esegui(crea: (c: ImmobileInviato) => Promise<unknown>, voci = tre) {
    const esiti = new Map<number, EsitoCreazione>();
    await importa(voci, crea, (p, e) => esiti.set(p, e));
    return esiti;
  }

  it("ne crea una per volta, nell'ordine del file", async () => {
    let aperte = 0;
    const titoli: string[] = [];
    await esegui(async (c) => {
      aperte += 1;
      expect(aperte).toBe(1);
      await Promise.resolve();
      titoli.push(c.titolo);
      aperte -= 1;
    });
    expect(titoli).toEqual(["Casa 1", "Casa 2", "Casa 3"]);
  });

  it("un rifiuto certo non ferma le altre, e si ritenta solo quello", async () => {
    const esiti = await esegui(async (c) => {
      if (c.titolo === "Casa 2") throw new ErroreApi(422, ["titolo"], "titolo: non va");
    });
    expect([...esiti.values()].map((e) => e.esito)).toEqual(["creata", "rifiutata", "creata"]);
    expect(rimanenti(tre, esiti, false).map((v) => v.posizione)).toEqual([2]);
  });

  it.each([
    ["la rete che cade", new TypeError("rete assente")],
    ["un guasto del server", new ErroreApi(503, [], "il server ha risposto 503")],
  ])("%s ferma tutto, e la voce incerta non si ritenta da sola", async (_nome, guasto) => {
    const crea = vi.fn(async (c: ImmobileInviato) => {
      if (c.titolo === "Casa 2") throw guasto;
    });
    const esiti = await esegui(crea);
    expect(crea).toHaveBeenCalledTimes(2);
    expect(esiti.get(2)?.esito).toBe("incerta");
    expect(rimanenti(tre, esiti, false).map((v) => v.posizione)).toEqual([3]);
    expect(rimanenti(tre, esiti, true).map((v) => v.posizione)).toEqual([2, 3]);
  });
});
